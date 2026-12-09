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
import androidx.compose.foundation.layout.aspectRatio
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
import androidx.compose.material.icons.outlined.Dashboard
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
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

/**
 * "Odoo" section: our own screen (tiles, top bar, colours) around the seller's own Odoo portal.
 * The seller signs in to Odoo with their Odoo user inside the app — like a browser; everything they create
 * (tickets, leads…) is done by them in Odoo. The portal pages are re-skinned with our look (OdooSkin).
 */
private data class OdooTile(val path: String, val icon: ImageVector, val ar: String, val en: String, val subAr: String, val subEn: String)

private val TILES = listOf(
    OdooTile("/my/tickets/new", Icons.Outlined.AddCircleOutline, "تذكرة جديدة", "New ticket", "اطلب أو اسأل أي قسم", "Ask or request from any team"),
    OdooTile("/my/tickets", Icons.Outlined.ConfirmationNumber, "تذاكري", "My tickets", "تابع تذاكرك وردودها", "Follow your tickets and replies"),
    OdooTile("/my/crm_leads", Icons.Outlined.Assignment, "الليدز والأوردرات", "Leads & orders", "مرحلة كل أوردر", "Where each order stands"),
    OdooTile("/my/product_search", Icons.Outlined.Inventory2, "توفر الأصناف", "Product availability", "الكمية في المخازن والسعر", "Stock by warehouse and price"),
    OdooTile("/my/product_search_template", Icons.Outlined.Palette, "ألوان الصنف", "Product colours", "كل ألوان الصنف في مخزن", "All colours in one warehouse"),
    OdooTile("/my/partner_ledger", Icons.Outlined.ReceiptLong, "كشف حساب عميل", "Customer statement", "رصيد وحركة العميل", "Customer balance and entries"),
    OdooTile("/my/announcements", Icons.Outlined.Campaign, "التعاميم", "Announcements", "رسائل الإدارة والعروض", "Management messages and offers"),
    OdooTile("/my/activities", Icons.Outlined.TaskAlt, "المهام", "Activities", "المطلوب منك", "What's assigned to you"),
    OdooTile("/my", Icons.Outlined.Dashboard, "البوابة كاملة", "Full portal", "كل صفحات أودو بتاعتك", "All your Odoo pages")
)

@Composable
fun OdooScreen(onExit: () -> Unit) {
    val c = LocalNsColors.current
    val isAr = LocalIsArabic.current
    val api = LocalApiClient.current
    var baseUrl by remember { mutableStateOf<String?>(null) }
    var failed by remember { mutableStateOf(false) }
    var openTile by rememberSaveable { mutableStateOf<String?>(null) }

    LaunchedEffect(api) {
        val url = api?.fetchOdooPortalUrl()
        if (url == null) failed = true else baseUrl = url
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
                Text(tr("بيوزر أودو بتاعك — زي المتصفح بالظبط", "With your own Odoo user — just like the browser"), fontSize = 12.sp, color = c.mutedForeground)
            }
        }
        when {
            failed -> Text(tr("مقدرناش نوصل لأودو دلوقتي. جرّب تاني بعد شوية.", "Couldn't reach Odoo right now. Try again in a moment."), fontSize = 13.sp, color = c.mutedForeground)
            base == null -> LinearProgressIndicator(modifier = Modifier.fillMaxWidth(), color = c.primary)
            else -> {
                TILES.chunked(2).forEach { pair ->
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        pair.forEach { item ->
                            OdooTileCard(item, isAr, Modifier.weight(1f)) { openTile = item.path }
                        }
                        if (pair.size == 1) Spacer(Modifier.weight(1f))
                    }
                }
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
private fun OdooTileCard(tile: OdooTile, isAr: Boolean, modifier: Modifier, onClick: () -> Unit) {
    val c = LocalNsColors.current
    Surface(
        modifier = modifier.aspectRatio(1.25f).clip(RoundedCornerShape(18.dp)).clickable(onClick = onClick),
        shape = RoundedCornerShape(18.dp),
        color = c.card,
        border = BorderStroke(1.dp, c.border)
    ) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.SpaceBetween) {
            Box(modifier = Modifier.size(40.dp).clip(RoundedCornerShape(12.dp)).background(c.accent), contentAlignment = Alignment.Center) {
                Icon(tile.icon, contentDescription = null, tint = c.primary, modifier = Modifier.size(20.dp))
            }
            Column {
                Text(if (isAr) tile.ar else tile.en, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = c.foreground, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(if (isAr) tile.subAr else tile.subEn, fontSize = 11.sp, color = c.mutedForeground, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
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
          add();
          document.addEventListener('DOMContentLoaded', add);
        })();
        """.trimIndent()
    }
}
