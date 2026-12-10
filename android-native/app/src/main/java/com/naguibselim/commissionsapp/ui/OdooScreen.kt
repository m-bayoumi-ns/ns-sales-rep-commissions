package com.naguibselim.commissionsapp.ui

import android.annotation.SuppressLint
import android.app.Activity
import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Environment
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.ArrowForward
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.automirrored.outlined.Logout
import androidx.compose.material.icons.outlined.AddCircleOutline
import androidx.compose.material.icons.outlined.Assignment
import androidx.compose.material.icons.outlined.Campaign
import androidx.compose.material.icons.outlined.ConfirmationNumber
import androidx.compose.material.icons.outlined.Inventory2
import androidx.compose.material.icons.outlined.OpenInBrowser
import androidx.compose.material.icons.outlined.Palette
import androidx.compose.material.icons.outlined.ReceiptLong
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.TaskAlt
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.net.HttpURLConnection
import java.net.URL

/**
 * "Odoo" section: our own screen (tiles, top bar, colours) around the seller's own Odoo portal.
 * The seller signs in to Odoo with their Odoo user inside the app — like a browser; everything they create
 * (tickets, leads…) is done by them in Odoo. The portal pages are re-skinned with our look (OdooSkin).
 */
private data class OdooTile(val path: String, val icon: ImageVector, val color: Color, val ar: String, val en: String, val subAr: String, val subEn: String)

private const val ANNOUNCEMENTS = "/my/announcements"

/** Last item: the seller's account in our app (password, language, theme, sign-out) — not an Odoo page. */
private val ACCOUNT_TILE = OdooTile("account", LucideIcons.UserCog, Color(0xFF744C27), "الحساب", "Account", "كلمة السر واللغة والمظهر والخروج", "Password, language, theme and sign-out")

private val TILES = listOf(
    OdooTile("/my/tickets/new", Icons.Outlined.AddCircleOutline, Color(0xFF2563EB), "تذكرة جديدة", "New ticket", "اطلب أو اسأل أي قسم", "Ask or request from any team"),
    OdooTile("/my/tickets", Icons.Outlined.ConfirmationNumber, Color(0xFF7C3AED), "تذاكري", "My tickets", "تابع تذاكرك وردودها", "Follow your tickets and replies"),
    OdooTile("/my/crm_leads", Icons.Outlined.Assignment, Color(0xFF0D9488), "الليدز والأوردرات", "Leads & orders", "مرحلة كل أوردر", "Where each order stands"),
    OdooTile("/my/product_search", Icons.Outlined.Inventory2, Color(0xFFEA580C), "توفر الأصناف", "Product availability", "الكمية في المخازن والسعر", "Stock by warehouse and price"),
    OdooTile("/my/product_search_template", Icons.Outlined.Palette, Color(0xFFDB2777), "ألوان الصنف", "Product colours", "كل ألوان الصنف في مخزن", "All colours in one warehouse"),
    OdooTile("/my/partner_ledger", Icons.Outlined.ReceiptLong, Color(0xFF16A34A), "كشف حساب عميل", "Customer statement", "رصيد وحركة العميل", "Customer balance and entries"),
    OdooTile("/my/announcements", Icons.Outlined.Campaign, Color(0xFFDC2626), "التعاميم", "Announcements", "رسائل الإدارة والعروض", "Management messages and offers"),
    OdooTile("/my/activities", Icons.Outlined.TaskAlt, Color(0xFFCA8A04), "المهام", "Activities", "المطلوب منك", "What's assigned to you")
)

@Composable
fun OdooScreen(onExit: () -> Unit, onOpenAccount: () -> Unit) {
    val c = LocalNsColors.current
    val isAr = LocalIsArabic.current
    val api = LocalApiClient.current
    var baseUrl by remember { mutableStateOf<String?>(null) }
    var failed by remember { mutableStateOf(false) }
    var openTile by rememberSaveable { mutableStateOf<String?>(null) }
    var confirmLogout by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val signedOutText = tr("خرجت من أودو", "Signed out of Odoo")

    LaunchedEffect(api) {
        val url = api?.fetchOdooPortalUrl()
        if (url == null) failed = true else baseUrl = url
    }

    var unread by remember { mutableStateOf(0) }
    LaunchedEffect(baseUrl, openTile) {
        val b = baseUrl
        if (b != null && openTile == null) unread = unreadAnnouncements(context, b)
    }

    val tile = TILES.firstOrNull { it.path == openTile }
    val base = baseUrl
    if (tile != null && base != null) {
        OdooWebPage(
            startUrl = base + (if (isAr) "/ar" else "") + tile.path,
            baseUrl = base,
            title = if (isAr) tile.ar else tile.en,
            onClose = { openTile = null }
        )
        return
    }

    BackHandler(onBack = onExit)
    if (confirmLogout && base != null) {
        AlertDialog(
            onDismissRequest = { confirmLogout = false },
            title = { Text(tr("خروج من أودو؟", "Sign out of Odoo?")) },
            text = { Text(tr("هتحتاج تدخل بيوزر أودو وكلمة السر تاني المرة الجاية.", "You'll need your Odoo user and password again next time.")) },
            confirmButton = {
                TextButton(onClick = {
                    confirmLogout = false
                    scope.launch {
                        signOutOfOdoo(base)
                        Toast.makeText(context, signedOutText, Toast.LENGTH_SHORT).show()
                    }
                }) { Text(tr("خروج", "Sign out"), color = c.destructive) }
            },
            dismissButton = { TextButton(onClick = { confirmLogout = false }) { Text(tr("إلغاء", "Cancel")) } }
        )
    }
    Column(
        modifier = Modifier.fillMaxSize().background(c.background).verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            IconButton(onClick = onExit) {
                Icon(if (isAr) Icons.AutoMirrored.Outlined.ArrowForward else Icons.AutoMirrored.Outlined.ArrowBack, contentDescription = tr("رجوع", "Back"), tint = c.foreground)
            }
            Column(modifier = Modifier.weight(1f)) {
                Text(tr("أودو", "Odoo"), fontSize = 20.sp, fontWeight = FontWeight.Bold, color = c.foreground)
                Text(tr("بيوزر أودو بتاعك", "With your Odoo user"), fontSize = 12.sp, color = c.mutedForeground)
            }
            if (base != null) {
                TextButton(onClick = { confirmLogout = true }) {
                    Icon(Icons.AutoMirrored.Outlined.Logout, contentDescription = null, tint = c.destructive, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.size(6.dp))
                    Text(tr("خروج من أودو", "Sign out of Odoo"), fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold, color = c.destructive)
                }
            }
        }
        when {
            failed -> Text(tr("مقدرناش نوصل لأودو دلوقتي. جرّب تاني بعد شوية.", "Couldn't reach Odoo right now. Try again in a moment."), fontSize = 13.sp, color = c.mutedForeground)
            base == null -> LinearProgressIndicator(modifier = Modifier.fillMaxWidth(), color = c.primary)
            else -> {
                TILES.forEach { item ->
                    OdooTileCard(item, isAr, if (item.path == ANNOUNCEMENTS) unread else 0) { openTile = item.path }
                }
                OdooTileCard(ACCOUNT_TILE, isAr, 0, onClick = onOpenAccount)
                Text(
                    tr(
                        "أول مرة هيطلب منك يوزر وباسورد أودو (زي اللي بتدخل بيه على البوابة). بعد كده هيفضل فاكرك.",
                        "The first time, sign in with your Odoo user and password (the ones you use for the portal). It stays signed in after that."
                    ),
                    fontSize = 11.5.sp, color = c.mutedForeground, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth()
                )
            }
        }
    }
}

@Composable
private fun OdooTileCard(tile: OdooTile, isAr: Boolean, badge: Int, onClick: () -> Unit) {
    val c = LocalNsColors.current
    Surface(
        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).clickable(onClick = onClick),
        shape = RoundedCornerShape(18.dp),
        color = c.card,
        border = BorderStroke(1.dp, c.border)
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Box(modifier = Modifier.size(44.dp).clip(RoundedCornerShape(14.dp)).background(tile.color.copy(alpha = 0.13f)), contentAlignment = Alignment.Center) {
                Icon(tile.icon, contentDescription = null, tint = tile.color, modifier = Modifier.size(21.dp))
            }
            Column(modifier = Modifier.weight(1f)) {
                Text(if (isAr) tile.ar else tile.en, fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold, color = c.foreground, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(if (isAr) tile.subAr else tile.subEn, fontSize = 11.5.sp, color = c.mutedForeground, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            if (badge > 0) {
                Box(
                    modifier = Modifier.clip(RoundedCornerShape(999.dp)).background(Color(0xFFDC2626)).padding(horizontal = 9.dp, vertical = 3.dp),
                    contentAlignment = Alignment.Center
                ) {
                    LtrText(if (badge > 99) "99+" else badge.toString(), fontSize = 11.5.sp, fontWeight = FontWeight.Bold, color = Color.White)
                }
            }
            Icon(
                if (isAr) Icons.AutoMirrored.Outlined.KeyboardArrowLeft else Icons.AutoMirrored.Outlined.KeyboardArrowRight,
                contentDescription = null, tint = c.mutedForeground, modifier = Modifier.size(20.dp)
            )
        }
    }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
private fun OdooWebPage(startUrl: String, baseUrl: String, title: String, onClose: () -> Unit) {
    val c = LocalNsColors.current
    val isAr = LocalIsArabic.current
    val context = LocalContext.current
    var progress by remember { mutableFloatStateOf(0f) }
    var webView by remember { mutableStateOf<WebView?>(null) }
    var fileCallback by remember { mutableStateOf<ValueCallback<Array<Uri>>?>(null) }
    val host = remember(baseUrl) { Uri.parse(baseUrl).host }

    val fileLauncher = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        fileCallback?.onReceiveValue(if (result.resultCode == Activity.RESULT_OK) WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data) else null)
        fileCallback = null
    }

    BackHandler {
        val view = webView
        if (view != null && view.canGoBack()) view.goBack() else onClose()
    }
    DisposableEffect(Unit) {
        onDispose {
            CookieManager.getInstance().flush()
            webView?.destroy()
        }
    }

    Column(modifier = Modifier.fillMaxSize().background(c.background)) {
        Surface(color = c.card, shadowElevation = 2.dp) {
            Column {
                Row(modifier = Modifier.fillMaxWidth().height(56.dp).padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                    IconButton(onClick = onClose) {
                        Icon(if (isAr) Icons.AutoMirrored.Outlined.ArrowForward else Icons.AutoMirrored.Outlined.ArrowBack, contentDescription = tr("رجوع", "Back"), tint = c.foreground)
                    }
                    Text(title, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, color = c.foreground, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                    IconButton(onClick = { webView?.reload() }) {
                        Icon(Icons.Outlined.Refresh, contentDescription = tr("تحديث", "Refresh"), tint = c.mutedForeground)
                    }
                    IconButton(onClick = { webView?.url?.let { openExternal(context, it) } }) {
                        Icon(Icons.Outlined.OpenInBrowser, contentDescription = tr("فتح في المتصفح", "Open in browser"), tint = c.mutedForeground)
                    }
                }
                if (progress in 0.01f..0.99f) {
                    LinearProgressIndicator(progress = { progress }, modifier = Modifier.fillMaxWidth().height(2.dp), color = c.primary, trackColor = c.border)
                }
            }
        }
        AndroidView(
            modifier = Modifier.fillMaxSize(),
            factory = { ctx ->
                WebView(ctx).apply {
                    layoutParams = ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
                    settings.javaScriptEnabled = true
                    settings.domStorageEnabled = true
                    settings.loadWithOverviewMode = true
                    settings.useWideViewPort = true
                    settings.textZoom = (ctx.resources.configuration.fontScale * 100).toInt().coerceIn(85, 110)
                    settings.cacheMode = WebSettings.LOAD_DEFAULT
                    settings.userAgentString = settings.userAgentString + " NSCommissionsNative"
                    CookieManager.getInstance().setAcceptCookie(true)
                    CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)
                    // Our look, applied before Odoo's page paints (no flash of the original design).
                    if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
                        WebViewCompat.addDocumentStartJavaScript(this, OdooSkin.script, setOf("https://$host"))
                    }
                    webViewClient = object : WebViewClient() {
                        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                            val url = request.url
                            if (url.scheme == "https" || url.scheme == "http") {
                                if (url.host == host) return false
                                openExternal(ctx, url.toString())
                                return true
                            }
                            openExternal(ctx, url.toString()) // tel:, mailto:, whatsapp:, intent:…
                            return true
                        }

                        override fun onPageFinished(view: WebView, url: String?) {
                            markAnnouncementSeen(ctx, url)
                            if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) view.evaluateJavascript(OdooSkin.script, null)
                            CookieManager.getInstance().flush()
                        }
                    }
                    webChromeClient = object : WebChromeClient() {
                        override fun onProgressChanged(view: WebView, newProgress: Int) {
                            progress = newProgress / 100f
                        }

                        override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                            fileCallback?.onReceiveValue(null)
                            fileCallback = callback
                            return try {
                                fileLauncher.launch(params.createIntent())
                                true
                            } catch (_: Throwable) {
                                fileCallback = null
                                false
                            }
                        }
                    }
                    setDownloadListener { url, userAgent, contentDisposition, mimeType, _ ->
                        download(ctx, url, userAgent, contentDisposition, mimeType)
                    }
                    loadUrl(startUrl)
                    webView = this
                }
            }
        )
    }
}

/** A portal page as the seller sees it (their own Odoo session), following Odoo's redirects such as /my → /ar/my. */
private fun portalPage(base: String, path: String, cookies: String): String? {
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

private const val SEEN_PREFS = "odoo_announcements"

/** The app remembers which announcements the seller opened (used when Odoo doesn't show its own unread count). */
private fun markAnnouncementSeen(context: Context, url: String?) {
    val id = url?.let { Regex("/my/announcements/(\\d+)").find(it)?.groupValues?.get(1) } ?: return
    val prefs = context.getSharedPreferences(SEEN_PREFS, Context.MODE_PRIVATE)
    prefs.edit().putStringSet("seen", (prefs.getStringSet("seen", emptySet()) ?: emptySet()) + id).apply()
}

/**
 * Unread announcements. Odoo's own count first (its banner "You have N new announcements", which we hide on
 * the pages); otherwise the announcements in the seller's list that they haven't opened in the app. 0 when
 * not signed in to Odoo yet.
 */
private suspend fun unreadAnnouncements(context: Context, base: String): Int {
    val cookies = CookieManager.getInstance().getCookie(base)
    if (cookies.isNullOrBlank()) return 0
    return withContext(Dispatchers.IO) {
        runCatching {
            val text = { html: String -> html.replace(Regex("<[^>]*>"), " ").replace(Regex("\\s+"), " ") }
            val banner = Regex("(\\d+)\\s+(?:new\\s+)?(?:إعلان|announcement)", RegexOption.IGNORE_CASE)
            for (path in listOf("/my", "/my/crm_leads")) {
                val page = portalPage(base, path, cookies) ?: continue
                banner.find(text(page))?.groupValues?.get(1)?.toIntOrNull()?.let { return@runCatching it }
            }
            val list = portalPage(base, ANNOUNCEMENTS, cookies) ?: return@runCatching 0
            val ids = Regex("/my/announcements/(\\d+)").findAll(list).map { it.groupValues[1] }.toSet()
            val seen = context.getSharedPreferences(SEEN_PREFS, Context.MODE_PRIVATE).getStringSet("seen", emptySet()) ?: emptySet()
            (ids - seen).size
        }.getOrDefault(0)
    }
}

/** Ends the seller's Odoo session (on Odoo too) and forgets it on this phone. */
private suspend fun signOutOfOdoo(base: String) {
    val cookies = CookieManager.getInstance().getCookie(base)
    withContext(Dispatchers.IO) {
        runCatching {
            val connection = (URL("$base/web/session/logout").openConnection() as HttpURLConnection).apply {
                instanceFollowRedirects = false
                connectTimeout = 10_000
                readTimeout = 10_000
                if (!cookies.isNullOrBlank()) setRequestProperty("Cookie", cookies)
            }
            connection.responseCode
            connection.disconnect()
        }
    }
    CookieManager.getInstance().removeAllCookies(null)
    CookieManager.getInstance().flush()
}

private fun openExternal(context: Context, url: String) {
    try {
        val intent = if (url.startsWith("intent:")) Intent.parseUri(url, Intent.URI_INTENT_SCHEME) else Intent(Intent.ACTION_VIEW, Uri.parse(url))
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(intent)
    } catch (_: Throwable) {
        Toast.makeText(context, url, Toast.LENGTH_SHORT).show()
    }
}

/** Files from Odoo (statements, attachments) go to Downloads, with the seller's Odoo session. */
private fun download(context: Context, url: String, userAgent: String, contentDisposition: String?, mimeType: String?) {
    try {
        val name = URLUtil.guessFileName(url, contentDisposition, mimeType)
        val request = DownloadManager.Request(Uri.parse(url)).apply {
            addRequestHeader("Cookie", CookieManager.getInstance().getCookie(url) ?: "")
            addRequestHeader("User-Agent", userAgent)
            setMimeType(mimeType)
            setTitle(name)
            setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name)
        }
        (context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager).enqueue(request)
        Toast.makeText(context, name, Toast.LENGTH_SHORT).show()
    } catch (_: Throwable) {
        openExternal(context, url)
    }
}

/** Our design on top of Odoo's portal pages: hides the website chrome, our fonts, colours and rounded cards. */
private object OdooSkin {
    private const val CSS = """
@import url('https://fonts.googleapis.com/css2?family=Cairo:wght@400;500;600;700&family=Inter:wght@400;500;600;700&display=swap');
:root{--ns-brown:#744C27;--ns-brown-dark:#4A2D16;--ns-bg:#F6F5F3;--ns-card:#FFFFFF;--ns-border:#E7E2DC;--ns-muted:#6F6A64;}
html,body{background:var(--ns-bg)!important;}
body,input,select,textarea,button,.btn,table{font-family:'Inter','Cairo',system-ui,sans-serif!important;font-variant-numeric:tabular-nums;}
header#top,footer#bottom,footer.o_footer,#o_shared_blocks,.o_portal_push_prompt,.o_header_affix,#o_main_nav,.o_livechat_button,.o_cookies_discrete,#website_cookies_bar,.o_brand_promotion{display:none!important;}
#wrapwrap{padding-top:0!important;}
main{padding-bottom:24px;}
main>.container,.o_portal_wrap>.container,.o_portal_wrap .container{max-width:100%!important;padding-left:14px!important;padding-right:14px!important;}
h1,h2,h3,h4,h5{color:#1F1A16;font-weight:700;}
a{color:var(--ns-brown);}
.text-primary{color:var(--ns-brown)!important;}
.bg-primary,.badge.bg-primary,.text-bg-primary{background-color:var(--ns-brown)!important;color:#fff!important;}
.btn{border-radius:12px!important;font-weight:600!important;padding:.55rem 1rem!important;}
.btn-primary,.btn-primary:hover,.btn-primary:focus,.btn-primary:active{background:var(--ns-brown)!important;border-color:var(--ns-brown)!important;color:#fff!important;}
.btn-secondary,.btn-light,.btn-outline-primary{background:#fff!important;border:1px solid var(--ns-border)!important;color:var(--ns-brown)!important;}
.form-control,.form-select,select,input[type=text],input[type=number],input[type=date],textarea{border-radius:12px!important;border:1px solid var(--ns-border)!important;min-height:44px;background-color:#fff!important;}
.form-control:focus,.form-select:focus{border-color:var(--ns-brown)!important;box-shadow:0 0 0 3px rgba(116,76,39,.15)!important;}
.card,.o_portal_my_doc_table,.table-responsive,.o_portal_wrap .table{background:var(--ns-card)!important;border:1px solid var(--ns-border)!important;border-radius:16px!important;overflow:hidden;}
.table thead th{background:#FAF8F5!important;color:var(--ns-muted)!important;font-weight:600;font-size:.8rem;border-bottom:1px solid var(--ns-border)!important;}
.table td,.table th{vertical-align:middle;border-color:var(--ns-border)!important;}
.o_portal_category a.alert,.o_portal_index_card a.alert{background:#fff!important;border:1px solid var(--ns-border)!important;border-radius:16px!important;color:#1F1A16!important;}
.o_portal_category a.alert img,.o_portal_index_card img{filter:sepia(1) saturate(2) hue-rotate(-10deg);}
.alert-danger{background:#FDECEC!important;border-color:#F5C2C0!important;color:#9B1C1C!important;border-radius:14px!important;}
.alert-info,.alert-primary{border-radius:14px!important;}
.breadcrumb{background:transparent!important;padding:8px 0!important;font-size:.85rem;}
.pagination .page-link{border-radius:10px!important;margin:0 2px;color:var(--ns-brown)!important;}
.pagination .active .page-link{background:var(--ns-brown)!important;border-color:var(--ns-brown)!important;color:#fff!important;}
.o_login_auth,.oe_login_form,.oe_signup_form{max-width:420px;margin:24px auto!important;background:#fff;border:1px solid var(--ns-border);border-radius:20px;padding:24px!important;}
.oe_login_form .btn-primary{width:100%;}
html,body{max-width:100%!important;overflow-x:hidden!important;font-size:15px;line-height:1.55;color:#1F1A16;}
#wrapwrap,main,.o_portal_wrap{max-width:100vw!important;overflow-x:hidden!important;}
main *{box-sizing:border-box;}
main .container,main .container-fluid{max-width:100%!important;padding-left:14px!important;padding-right:14px!important;}
main .row{margin-left:0!important;margin-right:0!important;--bs-gutter-x:12px;row-gap:10px;}
main .row>*{padding-left:6px!important;padding-right:6px!important;}
@media (max-width:767px){main .row>[class*="col"]{flex:0 0 100%!important;max-width:100%!important;width:100%!important;}}
main img,main video,main iframe{max-width:100%!important;height:auto;}
main input:not([type=checkbox]):not([type=radio]),main select,main textarea{width:100%!important;max-width:100%!important;}
main label,main .form-label,main .col-form-label{font-size:.82rem!important;font-weight:600;color:var(--ns-muted)!important;margin-bottom:4px;text-align:start!important;}
main h1,main h2,main h3,main .h3{font-size:1.25rem!important;margin:6px 0 12px!important;}
main h4,main h5,main .h4,main .h5{font-size:1.05rem!important;}
main .alert{padding:.7rem .9rem!important;font-size:.88rem!important;display:flex;align-items:center;gap:10px;flex-wrap:wrap;}
main .alert .btn{padding:.35rem .8rem!important;font-size:.8rem!important;}
main .nav-tabs,main .nav-pills,main .btn-group,main .o_portal_search_panel .dropdown-menu{display:flex!important;flex-wrap:nowrap!important;overflow-x:auto!important;gap:8px;border:0!important;padding:2px 0 6px!important;scrollbar-width:none;-webkit-overflow-scrolling:touch;}
main .nav-tabs::-webkit-scrollbar,main .nav-pills::-webkit-scrollbar,main .btn-group::-webkit-scrollbar{display:none;}
main .nav-tabs .nav-link,main .nav-pills .nav-link,main .btn-group>.btn,main .btn-group>label.btn{flex:0 0 auto;white-space:nowrap!important;border-radius:999px!important;border:1px solid var(--ns-border)!important;background:#fff!important;color:#1F1A16!important;padding:.45rem .95rem!important;font-size:.84rem!important;font-weight:600!important;margin:0!important;}
main .nav-link.active,main .btn-group>.btn.active,main .btn-check:checked+.btn{background:var(--ns-brown)!important;color:#fff!important;border-color:var(--ns-brown)!important;}
main .alert:has(.fa-bell),main .alert:has(a[href*="announcement"]){display:none!important;}
main .card-header,.ns-head{background:#fff!important;color:#1F1A16!important;border:0!important;border-bottom:1px solid var(--ns-border)!important;text-align:start!important;font-weight:700!important;font-size:1.05rem!important;padding:14px 16px!important;}
main .card-header *,.ns-head *{color:#1F1A16!important;font-size:inherit!important;text-align:start!important;margin:0!important;}
.ns-brown{background-color:var(--ns-brown)!important;border-color:var(--ns-brown)!important;color:#fff!important;}
.table-responsive:has(table.ns-cards),.o_portal_my_doc_table:has(table.ns-cards){border:0!important;background:transparent!important;overflow:visible!important;}
table.ns-cards.ns-cards{display:block!important;width:100%!important;border:0!important;background:transparent!important;margin:0!important;box-shadow:none!important;border-radius:0!important;overflow:visible!important;}
table.ns-cards thead{display:none!important;}
table.ns-cards tbody,table.ns-cards tfoot{display:block!important;width:100%!important;}
table.ns-cards tr{display:block!important;background:#fff!important;border:1px solid var(--ns-border)!important;border-radius:16px!important;margin:0 0 12px!important;padding:4px 14px!important;box-shadow:0 1px 2px rgba(31,26,22,.04);}
table.ns-cards tr.ns-group{background:transparent!important;border:0!important;box-shadow:none!important;padding:10px 2px 4px!important;}
table.ns-cards tr.ns-group td,table.ns-cards tr.ns-group th{display:block!important;border:0!important;padding:0!important;font-weight:700;font-size:1rem;background:transparent!important;}
table.ns-cards td{display:flex!important;justify-content:space-between;align-items:flex-start;gap:12px;width:auto!important;border:0!important;border-bottom:1px solid #F1ECE6!important;padding:10px 0!important;text-align:end!important;background:transparent!important;white-space:normal!important;}
table.ns-cards tr td:last-child{border-bottom:0!important;}
table.ns-cards td::before{content:attr(data-label);flex:0 0 38%;text-align:start;color:var(--ns-muted);font-size:.8rem;font-weight:600;}
table.ns-cards td.ns-nolabel{justify-content:flex-start;}
table.ns-cards td.ns-nolabel::before{display:none;}
table.ns-cards td:empty{display:none!important;}
"""

    /** Adds our stylesheet as early as possible (at document start), and again if Odoo re-renders the head. */
    val script: String = run {
        val css = CSS.replace("\\", "\\\\").replace("`", "\\`").replace("\$", "\\\$")
        """
        (function(){
          function add(){
            if (document.getElementById('ns-skin')) return;
            var s=document.createElement('style'); s.id='ns-skin'; s.textContent=`$css`;
            (document.head||document.documentElement).appendChild(s);
          }
          // Tables become cards: each row a card, each column's title next to its value (easier to read on a phone).
          function cardify(){
            var tables=document.querySelectorAll('table');
            for (var t=0;t<tables.length;t++){
              var table=tables[t];
              if (table.getAttribute('data-ns-cards')) continue;
              var heads=table.querySelectorAll('thead th');
              if (!heads.length) continue;
              var labels=[];
              for (var h=0;h<heads.length;h++){
                var span=heads[h].colSpan||1, text=(heads[h].innerText||'').trim();
                for (var k=0;k<span;k++) labels.push(k===0?text:'');
              }
              table.setAttribute('data-ns-cards','1');
              table.classList.add('ns-cards');
              var rows=table.querySelectorAll('tbody tr, tfoot tr');
              for (var r=0;r<rows.length;r++){
                var cells=rows[r].children;
                if (cells.length===1 || (cells.length<=2 && cells[0].colSpan>2)){ rows[r].classList.add('ns-group'); continue; }
                var col=0;
                for (var c=0;c<cells.length;c++){
                  var label=labels[col]||'';
                  cells[c].setAttribute('data-label',label);
                  if (!label) cells[c].classList.add('ns-nolabel');
                  col+=cells[c].colSpan||1;
                }
              }
            }
          }
          function fit(){
            var width=document.documentElement.clientWidth;
            var all=document.querySelectorAll('main *');
            for (var i=0;i<all.length;i++){
              var el=all[i];
              if (el.offsetWidth<=width+1) continue;
              var cs=getComputedStyle(el);
              if (cs.display.indexOf('flex')>=0 && !el.matches('.nav-tabs,.nav-pills,.btn-group')) el.style.flexWrap='wrap';
              if (el.tagName==='TABLE' || el.tagName==='PRE') { el.style.display='block'; el.style.overflowX='auto'; }
              el.style.maxWidth='100%';
              el.style.minWidth='0';
              el.style.width='auto';
            }
          }
          // Odoo's purple: headers become our white card titles, buttons/badges become brown.
          function recolor(){
            var all=document.querySelectorAll('main *');
            for (var i=0;i<all.length;i++){
              var el=all[i];
              if (el.classList.contains('ns-head')||el.classList.contains('ns-brown')) continue;
              var m=getComputedStyle(el).backgroundColor.match(/\d+/g);
              if (!m) continue;
              var r=+m[0], g=+m[1], b=+m[2];
              if (!(r>90&&r<140&&g>50&&g<100&&b>80&&b<130&&r>g+20&&b>g+10)) continue;
              el.classList.add(el.matches('a,button,.btn,.badge,input')?'ns-brown':'ns-head');
            }
          }
          add();
          document.addEventListener('DOMContentLoaded', function(){
            add(); cardify(); recolor(); fit();
            var pending=false;
            new MutationObserver(function(){ if (pending) return; pending=true; setTimeout(function(){ pending=false; cardify(); recolor(); fit(); }, 150); })
              .observe(document.body, {childList:true, subtree:true});
          });
          if (document.readyState!=='loading') { cardify(); recolor(); fit(); }
          window.addEventListener('load', fit);
        })();
        """.trimIndent()
    }
}
