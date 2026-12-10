package com.naguibselim.commissionsapp.data

import android.content.Context
import android.text.Html
import android.webkit.CookieManager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.net.HttpURLConnection
import java.net.URL

/** One announcement in the seller's Odoo list (/my/announcements). */
data class Announcement(val id: String, val subject: String, val from: String, val date: String, val odooUnread: Boolean)

/**
 * The seller's own session on the Odoo portal, kept by the app's WebView cookies (we never see their password).
 * Everything here reads pages as the seller would in a browser; the only thing it ends is their session.
 */
object OdooSession {
    const val ANNOUNCEMENTS = "/my/announcements"

    @Volatile
    private var cachedBase: String? = null

    /** The portal address (from our server, once). */
    suspend fun base(api: ApiClient): String? = cachedBase ?: api.fetchOdooPortalUrl()?.also { cachedBase = it }

    private fun cookies(base: String): String? = runCatching { CookieManager.getInstance().getCookie(base) }.getOrNull()?.ifBlank { null }

    /** A portal page as the seller sees it, following Odoo's redirects such as /my → /ar/my. Null when signed out. */
    private fun page(base: String, path: String): String? {
        val cookies = cookies(base) ?: return null
        var url = URL(base + path)
        repeat(4) {
            val connection = (url.openConnection() as HttpURLConnection).apply {
                instanceFollowRedirects = false
                connectTimeout = 10_000
                readTimeout = 15_000
                setRequestProperty("Cookie", cookies)
            }
            try {
                when (connection.responseCode) {
                    200 -> return connection.inputStream.bufferedReader().use { it.readText() }
                    in 300..399 -> {
                        val next = URL(url, connection.getHeaderField("Location") ?: return null)
                        if (next.host != url.host || next.path.contains("/web/login")) return null
                        url = next
                    }
                    else -> return null
                }
            } finally {
                connection.disconnect()
            }
        }
        return null
    }

    /** True when the seller is signed in to the portal on this phone. */
    suspend fun isSignedIn(base: String): Boolean = withContext(Dispatchers.IO) { runCatching { page(base, "/my") != null }.getOrDefault(false) }

    /** Ends the seller's Odoo session (on Odoo too) and forgets it on this phone. */
    suspend fun signOut(base: String) {
        val cookies = cookies(base)
        withContext(Dispatchers.IO) {
            runCatching {
                val connection = (URL("$base/web/session/logout").openConnection() as HttpURLConnection).apply {
                    instanceFollowRedirects = false
                    connectTimeout = 10_000
                    readTimeout = 10_000
                    if (cookies != null) setRequestProperty("Cookie", cookies)
                }
                connection.responseCode
                connection.disconnect()
            }
        }
        runCatching {
            CookieManager.getInstance().removeAllCookies(null)
            CookieManager.getInstance().flush()
        }
    }

    private fun text(html: String): String =
        Html.fromHtml(html.replace(Regex("<[^>]*>"), " "), Html.FROM_HTML_MODE_LEGACY).toString().replace(Regex("\\s+"), " ").trim()

    /** The seller's announcements, newest first (null = signed out or unreachable). Odoo marks unread rows in bold. */
    suspend fun announcements(base: String): List<Announcement>? = withContext(Dispatchers.IO) {
        runCatching {
            val html = page(base, ANNOUNCEMENTS) ?: return@runCatching null
            val body = html.substringAfter("<tbody", "").substringBefore("</tbody>")
            Regex("<tr([^>]*)>(.*?)</tr>", RegexOption.DOT_MATCHES_ALL).findAll(body).mapNotNull { row ->
                val id = Regex("/my/announcements/(\\d+)").find(row.groupValues[2])?.groupValues?.get(1) ?: return@mapNotNull null
                val cells = Regex("<td[^>]*>(.*?)</td>", RegexOption.DOT_MATCHES_ALL).findAll(row.groupValues[2]).map { text(it.groupValues[1]) }.toList()
                Announcement(
                    id = id,
                    subject = cells.getOrNull(1).orEmpty(),
                    from = cells.getOrNull(2).orEmpty(),
                    date = cells.getOrNull(3).orEmpty(),
                    odooUnread = row.groupValues[1].contains("fw-bold")
                )
            }.distinctBy { it.id }.toList()
        }.getOrNull()
    }
}

/**
 * The seller's read / unread / favourite marks on announcements, kept on the phone. Read = Odoo says read or the
 * seller opened / marked it here; "mark all unread" brings them back as unread here (Odoo itself is not changed).
 */
class AnnouncementMarks(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences("odoo_announcement_marks", Context.MODE_PRIVATE)
    private fun set(name: String) = prefs.getStringSet(name, emptySet())?.toSet() ?: emptySet()
    private fun save(read: Set<String>, unread: Set<String>) = prefs.edit().putStringSet("read", read).putStringSet("unread", unread).apply()

    val favorites: Set<String> get() = set("favorites")

    fun isUnread(item: Announcement): Boolean = item.id in set("unread") || (item.odooUnread && item.id !in set("read"))

    fun unreadCount(items: List<Announcement>): Int {
        val read = set("read")
        val unread = set("unread")
        return items.count { it.id in unread || (it.odooUnread && it.id !in read) }
    }

    fun markRead(ids: Collection<String>) = save(set("read") + ids, set("unread") - ids.toSet())

    fun markUnread(ids: Collection<String>) = save(set("read") - ids.toSet(), set("unread") + ids)

    fun setFavorite(ids: Collection<String>, on: Boolean) {
        prefs.edit().putStringSet("favorites", if (on) favorites + ids else favorites - ids.toSet()).apply()
    }
}
