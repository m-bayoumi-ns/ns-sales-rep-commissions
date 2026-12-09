package com.naguibselim.commissionsapp.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.WarningAmber
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.naguibselim.commissionsapp.data.ApiClient
import com.naguibselim.commissionsapp.data.ApiResult
import com.naguibselim.commissionsapp.util.Format
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

/** The app's API client, for screens that load their own data (seller guidance). Provided in MainActivity. */
val LocalApiClient = staticCompositionLocalOf<ApiClient?> { null }

// ---------------------------------------------------------------- models (from /api/app/insights)
private data class InsightNote(val reason: String?, val note: String, val promiseDate: String?, val updatedBy: String?, val updatedAt: String?)

private data class CollectionCustomer(
    val partnerId: Int,
    val name: String,
    val owed: Double,
    val overdue: Double,
    val oldestOverdueDays: Int,
    val notDue: Double,
    val d30: Double,
    val d60: Double,
    val d90: Double,
    val over90: Double,
    val received90: Double,
    val lastReceiptDate: String?,
    val lastReceiptAmount: Double,
    val level: String,
    val brokenPromise: Boolean,
    val note: InsightNote?
)

private data class ProductPick(val templateId: Int, val name: String, val code: String?, val amount: Double, val share: Double)

private data class SalesCustomer(
    val partnerId: Int,
    val name: String,
    val last12: Double,
    val prev12: Double,
    val change: Double?,
    val activeMonths12: Int,
    val lastPurchase: String,
    val daysSince: Int,
    val cycleDays: Int?,
    val regular: Boolean,
    val signals: List<String>,
    val value: Double,
    val collectFirst: Boolean,
    val topProducts: List<ProductPick>,
    val stoppedProducts: List<ProductPick>
)

private fun JSONObject.str(name: String): String? = if (isNull(name)) null else optString(name).ifBlank { null }

private fun parseNote(o: JSONObject?): InsightNote? = o?.let {
    InsightNote(it.str("reason"), it.optString("note"), it.str("promiseDate"), it.str("updatedBy"), it.str("updatedAt"))
}

private fun parseCollections(json: JSONObject): List<CollectionCustomer> {
    val arr = json.optJSONArray("customers") ?: return emptyList()
    return (0 until arr.length()).map { i ->
        val o = arr.getJSONObject(i)
        val aging = o.optJSONObject("aging") ?: JSONObject()
        val last = o.optJSONObject("lastReceipt")
        CollectionCustomer(
            partnerId = o.optInt("partnerId"),
            name = o.optString("name"),
            owed = o.optDouble("owed", 0.0),
            overdue = o.optDouble("overdue", 0.0),
            oldestOverdueDays = o.optInt("oldestOverdueDays"),
            notDue = aging.optDouble("notDue", 0.0),
            d30 = aging.optDouble("d30", 0.0),
            d60 = aging.optDouble("d60", 0.0),
            d90 = aging.optDouble("d90", 0.0),
            over90 = aging.optDouble("over90", 0.0),
            received90 = o.optDouble("received90", 0.0),
            lastReceiptDate = last?.str("date"),
            lastReceiptAmount = last?.optDouble("amount", 0.0) ?: 0.0,
            level = o.optString("level"),
            brokenPromise = o.optBoolean("brokenPromise"),
            note = parseNote(o.optJSONObject("note"))
        )
    }
}

private fun parsePicks(arr: org.json.JSONArray?): List<ProductPick> =
    if (arr == null) emptyList() else (0 until arr.length()).map { i ->
        val o = arr.getJSONObject(i)
        ProductPick(o.optInt("templateId"), o.optString("name"), o.str("code"), o.optDouble("amount", 0.0), o.optDouble("share", 0.0))
    }

private fun parseSales(json: JSONObject): List<SalesCustomer> {
    val arr = json.optJSONArray("opportunities") ?: return emptyList()
    return (0 until arr.length()).map { i ->
        val o = arr.getJSONObject(i)
        val signals = o.optJSONArray("signals")
        SalesCustomer(
            partnerId = o.optInt("partnerId"),
            name = o.optString("name"),
            last12 = o.optDouble("last12", 0.0),
            prev12 = o.optDouble("prev12", 0.0),
            change = if (o.isNull("change")) null else o.optDouble("change"),
            activeMonths12 = o.optInt("activeMonths12"),
            lastPurchase = o.optString("lastPurchase"),
            daysSince = o.optInt("daysSince"),
            cycleDays = if (o.isNull("cycleDays")) null else o.optInt("cycleDays"),
            regular = o.optBoolean("regular"),
            signals = if (signals == null) emptyList() else (0 until signals.length()).map { signals.optString(it) },
            value = o.optDouble("value", 0.0),
            collectFirst = o.optBoolean("collectFirst"),
            topProducts = parsePicks(o.optJSONArray("topProducts")),
            stoppedProducts = parsePicks(o.optJSONArray("stoppedProducts"))
        )
    }
}

private val REASONS = listOf("promised", "cheque", "dispute", "cashFlow", "unreachable", "other")

@Composable
private fun reasonLabel(key: String): String = when (key) {
    "promised" -> tr("وعد بالدفع", "Promised to pay")
    "cheque" -> tr("شيك جاي", "Cheque coming")
    "dispute" -> tr("خلاف / مرتجع على فاتورة", "Dispute / return on an invoice")
    "cashFlow" -> tr("ضائقة مالية", "Short of cash")
    "unreachable" -> tr("مش بيرد", "Not answering")
    else -> tr("سبب تاني", "Other")
}

private fun shortDate(iso: String?, isAr: Boolean): String {
    if (iso.isNullOrBlank()) return "—"
    return try {
        val d = LocalDate.parse(iso.take(10))
        val ar = arrayOf("يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر")
        val en = arrayOf("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")
        "${d.dayOfMonth} ${if (isAr) ar[d.monthValue - 1] else en[d.monthValue - 1]} ${d.year}"
    } catch (_: Throwable) {
        iso
    }
}

private fun whole(value: Double) = Format.number(Math.round(value).toDouble())

// ---------------------------------------------------------------- palette
private val Orange = Color(0xFFEA580C)
private val Red = Color(0xFFDC2626)
private val Green = Color(0xFF16A34A)
private val Teal = Color(0xFF0D9488)
private val Blue = Color(0xFF2563EB)
private val Purple = Color(0xFF7C3AED)
private val Amber = Color(0xFFD97706)

// ---------------------------------------------------------------- shared bits
@Composable
private fun Chip(text: String, fg: Color, bg: Color) {
    Box(modifier = Modifier.clip(CircleShape).background(bg).padding(horizontal = 8.dp, vertical = 2.dp)) {
        Text(text = text, fontSize = 10.sp, fontWeight = FontWeight.Bold, color = fg, maxLines = 1)
    }
}

@Composable
private fun StatBox(label: String, value: String, accent: Color, modifier: Modifier = Modifier) {
    Surface(modifier = modifier, shape = RoundedCornerShape(14.dp), color = accent.copy(alpha = 0.08f), border = BorderStroke(1.dp, accent.copy(alpha = 0.25f))) {
        Column(modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp)) {
            Text(text = label, fontSize = 10.5.sp, fontWeight = FontWeight.Medium, color = accent, maxLines = 1, overflow = TextOverflow.Ellipsis)
            LtrText(text = value, fontSize = 16.sp, fontWeight = FontWeight.Bold, color = accent)
        }
    }
}

@Composable
private fun RankBadge(rank: Int, accent: Color) {
    Box(modifier = Modifier.size(26.dp).clip(RoundedCornerShape(8.dp)).background(accent.copy(alpha = 0.12f)), contentAlignment = Alignment.Center) {
        Text(rank.toString(), fontSize = 11.sp, fontWeight = FontWeight.Bold, color = accent)
    }
}

@Composable
private fun HowItWorks(points: List<String>) {
    val c = LocalNsColors.current
    var open by remember { mutableStateOf(false) }
    Surface(shape = RoundedCornerShape(16.dp), color = c.muted.copy(alpha = 0.5f), modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.clickable { open = !open }.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Icon(Icons.Outlined.Info, contentDescription = null, tint = c.primary, modifier = Modifier.size(16.dp))
                Text(text = tr("الحسابات دي جت إزاي؟", "How is this calculated?"), fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold, color = c.foreground, modifier = Modifier.weight(1f))
                Icon(if (open) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore, contentDescription = null, tint = c.mutedForeground, modifier = Modifier.size(18.dp))
            }
            if (open) points.forEach { Text(text = "• $it", fontSize = 11.5.sp, color = c.mutedForeground, lineHeight = 17.sp) }
        }
    }
}

@Composable
private fun LoadingBox(text: String) {
    val c = LocalNsColors.current
    Row(modifier = Modifier.fillMaxWidth().padding(vertical = 20.dp), horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
        CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp, color = c.primary)
        Spacer(Modifier.width(8.dp))
        Text(text = text, fontSize = 12.5.sp, color = c.mutedForeground)
    }
}

@Composable
private fun EmptyBox(text: String) {
    val c = LocalNsColors.current
    Text(text = text, fontSize = 12.5.sp, color = c.mutedForeground, modifier = Modifier.fillMaxWidth().padding(vertical = 16.dp), textAlign = androidx.compose.ui.text.style.TextAlign.Center)
}

@Composable
private fun SearchField(query: String, onChange: (String) -> Unit) {
    OutlinedTextField(
        value = query,
        onValueChange = onChange,
        singleLine = true,
        placeholder = { Text(tr("ابحث عن عميل", "Search customer"), fontSize = 13.sp) },
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(50)
    )
}

// ---------------------------------------------------------------- collections
/** "My customers' debts", customer by customer: what each owes, how late, the order to collect, and the seller's notes. */
@Composable
fun CollectionCustomersCard(repKey: String, debtToday: Double?, collected: Double) {
    val c = LocalNsColors.current
    val isAr = LocalIsArabic.current
    val api = LocalApiClient.current ?: return
    val scope = rememberCoroutineScope()
    var open by rememberSaveable { mutableStateOf(false) }
    var loading by remember { mutableStateOf(false) }
    var failed by remember { mutableStateOf(false) }
    var customers by remember { mutableStateOf<List<CollectionCustomer>?>(null) }
    var filter by rememberSaveable { mutableStateOf("overdue") }
    var query by rememberSaveable { mutableStateOf("") }
    var openId by remember { mutableStateOf<Int?>(null) }
    var reloadTick by remember { mutableIntStateOf(0) }

    LaunchedEffect(open, reloadTick) {
        if (!open || (customers != null && reloadTick == 0)) return@LaunchedEffect
        loading = true
        failed = false
        when (val res = api.fetchInsight("collections", repKey)) {
            is ApiResult.Success -> customers = parseCollections(res.data)
            is ApiResult.Error -> failed = true
        }
        loading = false
    }

    val rate = if (debtToday != null && debtToday > 0) collected / debtToday * 100 else null
    Surface(
        shape = RoundedCornerShape(20.dp),
        color = c.card,
        border = BorderStroke(1.dp, Orange.copy(alpha = 0.25f)),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(
            modifier = Modifier
                .background(Brush.linearGradient(listOf(Orange.copy(alpha = 0.10f), Red.copy(alpha = 0.04f))))
                .clickable { open = !open }
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Box(
                    modifier = Modifier.size(42.dp).clip(RoundedCornerShape(14.dp)).background(Brush.linearGradient(listOf(Orange, Red))),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(LucideIcons.Users, contentDescription = null, tint = Color.White, modifier = Modifier.size(18.dp))
                }
                Column(modifier = Modifier.weight(1f)) {
                    Text(tr("مديونيات عملائي", "My customers' debts"), fontSize = 15.sp, fontWeight = FontWeight.Bold, color = c.foreground)
                    Text(
                        if (open) tr("دوس تخفي القائمة", "Tap to hide the list") else tr("دوس تشوف كل عميل وتحصّل من مين الأول", "Tap to see each customer and who to collect from first"),
                        fontSize = 11.5.sp, color = c.mutedForeground, maxLines = 1, overflow = TextOverflow.Ellipsis
                    )
                }
                Icon(if (open) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore, contentDescription = null, tint = Orange, modifier = Modifier.size(20.dp))
            }
            Row(verticalAlignment = Alignment.Bottom) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(tr("إجمالي المديونية النهارده", "Owed today"), fontSize = 11.sp, color = c.mutedForeground)
                    LtrText(
                        text = if (debtToday == null) "—" else Format.currency(debtToday, isAr),
                        fontSize = 22.sp, fontWeight = FontWeight.ExtraBold, color = Orange
                    )
                }
                if (rate != null) {
                    Column(horizontalAlignment = Alignment.End) {
                        Text(tr("نسبة التحصيل", "Collected"), fontSize = 11.sp, color = c.mutedForeground)
                        LtrText(text = "${Format.number(Math.round(rate * 10) / 10.0)}%", fontSize = 18.sp, fontWeight = FontWeight.Bold, color = Green)
                    }
                }
            }
            if (rate != null) {
                LinearProgressIndicator(
                    progress = { (rate / 100).toFloat().coerceIn(0f, 1f) },
                    modifier = Modifier.fillMaxWidth().height(8.dp).clip(CircleShape),
                    color = Green,
                    trackColor = Orange.copy(alpha = 0.15f)
                )
                Text(
                    tr("حصّلت ${whole(collected)} الشهر ده من إجمالي مديونية ${whole(debtToday ?: 0.0)}", "Collected ${whole(collected)} this month of ${whole(debtToday ?: 0.0)} owed in total"),
                    fontSize = 11.sp, color = c.mutedForeground
                )
            }
        }
    }

    if (!open) return
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        val list = customers
        when {
            loading && list == null -> LoadingBox(tr("جاري تحميل مديونيات عملائك…", "Loading your customers' debts…"))
            failed && list == null -> EmptyBox(tr("مقدرناش نحمّل البيانات دلوقتي. جرّب تاني بعد شوية.", "Couldn't load this right now. Try again in a moment."))
        }
        if (list != null) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                StatBox(tr("إجمالي المديونية", "Owed in total"), whole(list.sumOf { it.owed }), Blue, modifier = Modifier.weight(1f))
                StatBox(tr("المتأخر", "Overdue"), whole(list.sumOf { it.overdue }), Red, modifier = Modifier.weight(1f))
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                StatBox(tr("عملاء متأخرين", "Late customers"), list.count { it.overdue > 0 }.toString(), Orange, modifier = Modifier.weight(1f))
                StatBox(tr("عاجل", "Urgent"), list.count { it.level == "urgent" }.toString(), Purple, modifier = Modifier.weight(1f))
            }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                listOf("overdue" to tr("المتأخرين", "Late"), "urgent" to tr("العاجل", "Urgent"), "all" to tr("الكل", "All")).forEach { (key, label) ->
                    val selected = filter == key
                    Box(
                        modifier = Modifier.clip(RoundedCornerShape(10.dp)).background(if (selected) c.primary else c.muted).clickable { filter = key }.padding(horizontal = 12.dp, vertical = 6.dp)
                    ) {
                        Text(label, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = if (selected) c.primaryForeground else c.mutedForeground)
                    }
                }
                Spacer(Modifier.weight(1f))
                IconButton(onClick = { reloadTick++ }, enabled = !loading) {
                    Icon(Icons.Outlined.Refresh, contentDescription = tr("تحديث", "Refresh"), tint = c.mutedForeground)
                }
            }
            SearchField(query) { query = it }
            val shown = list.filter {
                (filter == "all" || (filter == "urgent" && it.level == "urgent") || (filter == "overdue" && it.overdue > 0)) &&
                    (query.isBlank() || it.name.contains(query.trim(), ignoreCase = true))
            }
            if (shown.isEmpty()) {
                EmptyBox(tr("مفيش عملاء هنا.", "No customers here."))
            } else {
                Surface(shape = RoundedCornerShape(16.dp), color = c.card, border = BorderStroke(1.dp, c.border), modifier = Modifier.fillMaxWidth()) {
                    Column {
                        shown.forEachIndexed { index, row ->
                            if (index > 0) NsDivider()
                            CollectionRow(
                                row = row,
                                rank = index + 1,
                                open = openId == row.partnerId,
                                onToggle = { openId = if (openId == row.partnerId) null else row.partnerId },
                                onSave = { reason, note, promise, done ->
                                    scope.launch {
                                        when (val res = api.saveCustomerNote(repKey, row.partnerId, reason, note, promise)) {
                                            is ApiResult.Success -> {
                                                val saved = parseNote(res.data)
                                                customers = customers?.map { if (it.partnerId == row.partnerId) it.copy(note = saved) else it }
                                                done(true)
                                            }
                                            is ApiResult.Error -> done(false)
                                        }
                                    }
                                },
                                isAr = isAr
                            )
                        }
                    }
                }
            }
            HowItWorks(
                listOf(
                    tr("من أودو: كل فاتورة مفتوحة لعملائك، مخصوم منها الدفعات والمرتجعات اللي لسه ماتربطتش بفاتورة (بتسدّد أقدم الفواتير الأول).", "From Odoo: every open invoice of your customers, minus payments and credit notes not yet matched (they settle the oldest invoices first)."),
                    tr("الفاتورة بتبقى متأخرة من اليوم اللي بعد تاريخ استحقاقها.", "An invoice is late from the day after its due date."),
                    tr("ترتيب التحصيل = كل مبلغ متأخر × عمره: ×1 لحد 30 يوم، ×1.5 لحد 60، ×2 لحد 90، ×3 أكتر من 90.", "Order to collect = each late amount × its age: ×1 up to 30 days, ×1.5 up to 60, ×2 up to 90, ×3 over 90."),
                    tr("\"حصّل الأول\" = متأخر أكتر من 60 يوم أو من أعلى خُمس القائمة. \"متابعة\" = عليه متأخر. \"لسه مااستحقش\" = مفيش حاجة عدّت ميعادها.", "\"Collect first\" = late over 60 days or in the top fifth. \"Follow up\" = something is late. \"Not due yet\" = nothing past due."),
                    tr("ميعاد الدفع اللي بتكتبه: لو لسه ماجاش الأولوية بتقل للنص، ولو عدى والفلوس لسه متأخرة بتزيد النص (\"وعد اتأخر\"). أودو مش بيتغير خالص.", "Your promised date: ahead → priority halves; passed and still late → priority up by half (\"Promise missed\"). Odoo is never changed.")
                )
            )
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun CollectionRow(
    row: CollectionCustomer,
    rank: Int,
    open: Boolean,
    onToggle: () -> Unit,
    onSave: (String?, String, String?, (Boolean) -> Unit) -> Unit,
    isAr: Boolean
) {
    val c = LocalNsColors.current
    Column(modifier = Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier.fillMaxWidth().clickable(onClick = onToggle).padding(horizontal = 14.dp, vertical = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            RankBadge(rank, when (row.level) { "urgent" -> Red; "follow" -> Orange; else -> Green })
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(row.name, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold, color = c.foreground, maxLines = 1, overflow = TextOverflow.Ellipsis)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    when (row.level) {
                        "urgent" -> Chip(tr("حصّل الأول", "Collect first"), c.destructive, c.destructiveSoft)
                        "follow" -> Chip(tr("متابعة", "Follow up"), c.warning, c.warningSoft)
                        else -> Chip(tr("لسه مااستحقش", "Not due yet"), c.success, c.successSoft)
                    }
                    if (row.brokenPromise) Chip(tr("وعد اتأخر", "Promise missed"), c.destructive, c.destructiveSoft)
                    else if (row.note?.promiseDate != null) Chip(tr("وعد ${shortDate(row.note.promiseDate, true)}", "Promised ${shortDate(row.note.promiseDate, false)}"), c.primary, c.accent)
                }
                AgingBar(row)
                Text(
                    (if (row.overdue > 0) tr("متأخر ${row.oldestOverdueDays} يوم", "Late ${row.oldestOverdueDays} days") else tr("مفيش متأخر", "Nothing late")) + " · " +
                        (if (row.lastReceiptDate != null) tr("آخر دفعة ${shortDate(row.lastReceiptDate, true)}: ${whole(row.lastReceiptAmount)}", "Last paid ${shortDate(row.lastReceiptDate, false)}: ${whole(row.lastReceiptAmount)}") else tr("مدفعش من 12 شهر", "No payment in 12 months")),
                    fontSize = 11.sp, color = c.mutedForeground
                )
                val note = row.note
                if (note != null && (note.reason != null || note.note.isNotBlank())) {
                    Text((note.reason?.let { reasonLabel(it) + if (note.note.isNotBlank()) " — " else "" } ?: "") + note.note, fontSize = 11.sp, color = c.foreground.copy(alpha = 0.8f), maxLines = 2, overflow = TextOverflow.Ellipsis)
                }
            }
            Column(horizontalAlignment = Alignment.End) {
                LtrText(whole(row.owed), fontSize = 13.5.sp, fontWeight = FontWeight.Bold, color = c.foreground)
                if (row.overdue > 0) LtrText(whole(row.overdue), fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = c.destructive)
            }
        }
        if (open) {
            Column(modifier = Modifier.fillMaxWidth().background(c.muted.copy(alpha = 0.35f)).padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                listOf(
                    tr("لسه مااستحقش", "Not due yet") to row.notDue,
                    tr("متأخر 1–30 يوم", "Late 1–30 days") to row.d30,
                    tr("متأخر 31–60 يوم", "Late 31–60 days") to row.d60,
                    tr("متأخر 61–90 يوم", "Late 61–90 days") to row.d90,
                    tr("متأخر أكتر من 90 يوم", "Late over 90 days") to row.over90,
                    tr("اتحصّل آخر 90 يوم", "Paid in last 90 days") to row.received90
                ).forEach { (label, value) ->
                    Row(modifier = Modifier.fillMaxWidth()) {
                        Text(label, fontSize = 12.sp, color = c.mutedForeground, modifier = Modifier.weight(1f))
                        LtrText(whole(value), fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = c.foreground)
                    }
                }
                NoteEditor(row.note, onSave, isAr)
            }
        }
    }
}

@Composable
private fun AgingBar(row: CollectionCustomer) {
    val c = LocalNsColors.current
    val parts = listOf(row.notDue to c.success, row.d30 to Color(0xFFFCD34D), row.d60 to Color(0xFFF59E0B), row.d90 to Color(0xFFEA580C), row.over90 to c.destructive)
    val total = parts.sumOf { it.first }.takeIf { it > 0 } ?: 1.0
    Row(modifier = Modifier.fillMaxWidth().height(6.dp).clip(CircleShape).background(c.muted)) {
        parts.forEach { (value, color) ->
            if (value > 0) Box(modifier = Modifier.weight((value / total).toFloat()).height(6.dp).background(color))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
private fun NoteEditor(note: InsightNote?, onSave: (String?, String, String?, (Boolean) -> Unit) -> Unit, isAr: Boolean) {
    val c = LocalNsColors.current
    var reason by remember(note) { mutableStateOf(note?.reason) }
    var promise by remember(note) { mutableStateOf(note?.promiseDate) }
    var text by remember(note) { mutableStateOf(note?.note ?: "") }
    var saving by remember { mutableStateOf(false) }
    var status by remember { mutableStateOf<String?>(null) }
    var pickDate by remember { mutableStateOf(false) }
    val saved = tr("اتحفظت الملاحظة", "Note saved")
    val failed = tr("مقدرناش نحفظ. جرّب تاني.", "Couldn't save. Try again.")

    Surface(shape = RoundedCornerShape(14.dp), color = c.card, border = BorderStroke(1.dp, c.border), modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(tr("ملاحظتك على العميل", "Your note on this customer"), fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold, color = c.foreground)
            Text(tr("سبب التأخير", "Why late"), fontSize = 11.sp, color = c.mutedForeground)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                REASONS.forEach { key ->
                    val selected = reason == key
                    Box(
                        modifier = Modifier.clip(RoundedCornerShape(10.dp)).background(if (selected) c.primary else c.muted).clickable { reason = if (selected) null else key }.padding(horizontal = 10.dp, vertical = 6.dp)
                    ) {
                        Text(reasonLabel(key), fontSize = 11.5.sp, fontWeight = FontWeight.Medium, color = if (selected) c.primaryForeground else c.foreground)
                    }
                }
            }
            Text(tr("أقرب ميعاد للدفع", "Promised / expected payment date"), fontSize = 11.sp, color = c.mutedForeground)
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Box(modifier = Modifier.clip(RoundedCornerShape(10.dp)).background(c.muted).clickable { pickDate = true }.padding(horizontal = 12.dp, vertical = 8.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Icon(Icons.Outlined.CalendarMonth, contentDescription = null, tint = c.primary, modifier = Modifier.size(16.dp))
                        Text(promise?.let { shortDate(it, isAr) } ?: tr("اختار تاريخ", "Pick a date"), fontSize = 12.5.sp, color = c.foreground)
                    }
                }
                if (promise != null) TextButton(onClick = { promise = null }) { Text(tr("مسح", "Clear"), fontSize = 12.sp) }
            }
            OutlinedTextField(
                value = text,
                onValueChange = { text = it.take(500) },
                placeholder = { Text(tr("العميل قال إيه؟ الخطوة الجاية…", "What did the customer say? Next step…"), fontSize = 12.5.sp) },
                modifier = Modifier.fillMaxWidth(),
                minLines = 2,
                shape = RoundedCornerShape(10.dp)
            )
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    status ?: note?.let { tr("آخر تعديل: ${it.updatedBy ?: "—"}", "Last updated by ${it.updatedBy ?: "—"}") } ?: "",
                    fontSize = 10.5.sp, color = c.mutedForeground, modifier = Modifier.weight(1f)
                )
                Box(
                    modifier = Modifier.clip(RoundedCornerShape(10.dp)).background(if (saving) c.muted else c.primary).clickable(enabled = !saving) {
                        saving = true
                        status = null
                        onSave(reason, text.trim(), promise) { ok ->
                            saving = false
                            status = if (ok) saved else failed
                        }
                    }.padding(horizontal = 14.dp, vertical = 8.dp)
                ) {
                    Text(tr("حفظ الملاحظة", "Save note"), fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = c.primaryForeground)
                }
            }
        }
    }

    if (pickDate) {
        val initial = runCatching { LocalDate.parse(promise ?: "").atStartOfDay().toInstant(ZoneOffset.UTC).toEpochMilli() }.getOrNull()
        val state = rememberDatePickerState(initialSelectedDateMillis = initial)
        DatePickerDialog(
            onDismissRequest = { pickDate = false },
            confirmButton = {
                TextButton(onClick = {
                    state.selectedDateMillis?.let { promise = Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate().toString() }
                    pickDate = false
                }) { Text(tr("تم", "OK")) }
            },
            dismissButton = { TextButton(onClick = { pickDate = false }) { Text(tr("إلغاء", "Cancel")) } }
        ) { DatePicker(state = state) }
    }
}

// ---------------------------------------------------------------- sales
/** Customers worth a visit: silent, late for their usual cycle, or down on last year — with what to offer. */
@Composable
fun SalesOpportunitiesCard(repKey: String) {
    val c = LocalNsColors.current
    val isAr = LocalIsArabic.current
    val api = LocalApiClient.current ?: return
    var open by rememberSaveable { mutableStateOf(false) }
    var loading by remember { mutableStateOf(false) }
    var failed by remember { mutableStateOf(false) }
    var data by remember { mutableStateOf<JSONObject?>(null) }
    var query by rememberSaveable { mutableStateOf("") }
    var openId by remember { mutableStateOf<Int?>(null) }
    var reloadTick by remember { mutableIntStateOf(0) }

    LaunchedEffect(open, reloadTick) {
        if (!open || (data != null && reloadTick == 0)) return@LaunchedEffect
        loading = true
        failed = false
        when (val res = api.fetchInsight("sales", repKey)) {
            is ApiResult.Success -> data = res.data
            is ApiResult.Error -> failed = true
        }
        loading = false
    }

    Surface(shape = RoundedCornerShape(20.dp), color = Teal, modifier = Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(Brush.linearGradient(listOf(Teal, Blue)))
                .clickable { open = !open }
                .padding(16.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Box(modifier = Modifier.size(42.dp).clip(RoundedCornerShape(14.dp)).background(Color.White.copy(alpha = 0.18f)), contentAlignment = Alignment.Center) {
                Icon(LucideIcons.Target, contentDescription = null, tint = Color.White, modifier = Modifier.size(18.dp))
            }
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(tr("عملاء تقدر تبيعلهم", "Customers you can sell to"), fontSize = 15.sp, fontWeight = FontWeight.Bold, color = Color.White)
                Text(tr("بطّلوا يشتروا · متأخرين عن طلبهم · نازلين عن السنة اللي فاتت", "Stopped buying · late for their order · down on last year"), fontSize = 11.5.sp, color = Color.White.copy(alpha = 0.85f))
            }
            Icon(if (open) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore, contentDescription = null, tint = Color.White, modifier = Modifier.size(20.dp))
        }
    }
    if (!open) return
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        val json = data
        when {
            loading && json == null -> LoadingBox(tr("جاري تحليل مبيعاتك آخر 24 شهر…", "Analysing 24 months of your sales…"))
            failed && json == null -> EmptyBox(tr("مقدرناش نحمّل البيانات دلوقتي. جرّب تاني بعد شوية.", "Couldn't load this right now. Try again in a moment."))
        }
        if (json != null) {
            val rows = remember(json) { parseSales(json) }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                StatBox(tr("كل العملاء", "Customers"), json.optInt("customers").toString(), Blue, modifier = Modifier.weight(1f))
                StatBox(tr("منتظمين", "Regular"), json.optInt("regulars").toString(), Green, modifier = Modifier.weight(1f))
                StatBox(tr("محتاجين زيارة", "To visit"), rows.size.toString(), Orange, modifier = Modifier.weight(1f))
                IconButton(onClick = { reloadTick++ }, enabled = !loading) {
                    Icon(Icons.Outlined.Refresh, contentDescription = tr("تحديث", "Refresh"), tint = c.mutedForeground)
                }
            }
            SearchField(query) { query = it }
            val shown = rows.filter { query.isBlank() || it.name.contains(query.trim(), ignoreCase = true) }
            if (shown.isEmpty()) {
                EmptyBox(tr("مفيش عملاء محتاجين زيارة دلوقتي.", "No customers need a visit right now."))
            } else {
                Surface(shape = RoundedCornerShape(16.dp), color = c.card, border = BorderStroke(1.dp, c.border), modifier = Modifier.fillMaxWidth()) {
                    Column {
                        shown.forEachIndexed { index, row ->
                            if (index > 0) NsDivider()
                            SalesRow(row, index + 1, openId == row.partnerId, { openId = if (openId == row.partnerId) null else row.partnerId }, isAr)
                        }
                    }
                }
            }
            HowItWorks(
                listOf(
                    tr("من أودو: فواتيرك ومرتجعاتك آخر 24 شهر (من غير الضريبة)، عميل عميل.", "From Odoo: your invoices and credit notes of the last 24 months (net of tax), customer by customer."),
                    tr("المنتظم = في آخر 12 شهر: اشترى في 4 شهور أو أكتر، أو 3 مرات أو أكتر كل 90 يوم أو أقل. اللي مااشتراش السنة دي مش منتظم. دورته = متوسط الأيام بين مرات شرائه.", "Regular = in the last 12 months: bought in 4+ months, or 3+ times every 90 days or less. No purchase this year → not regular. Their cycle = average days between purchases."),
                    tr("بيظهر لو: مااشتراش أكتر من 60 يوم، أو اتأخر عن دورته (أكتر من 1.5 مرة)، أو آخر 12 شهر أقل 20% أو أكتر من الـ 12 اللي قبلهم.", "Shows up when: no purchase for 60+ days, late for their cycle (over 1.5×), or the last 12 months are 20%+ below the 12 before."),
                    tr("\"تقدر ترجّع\" = الأكبر من: النزول عن السنة اللي فاتت، أو متوسط شهره × الشهور اللي اتأخرها بعد دورته (بحد أقصى 6).", "\"To win back\" = the bigger of the drop on last year, or their average month × months late beyond their cycle (max 6)."),
                    tr("الترتيب = المبلغ ده، ×1.5 للمنتظم. اللي عليه مديونية متأخرة أكتر من 60 يوم ×0.3 ويظهر عليه \"حصّل قبل ما تبيع بالآجل\".", "Order = that amount, ×1.5 for a regular. Debt late over 60 days → ×0.3 and \"Collect before selling on credit\"."),
                    tr("افتح العميل تشوف أكتر أصناف بيشتريها، والأصناف اللي اشتراها في الـ 24 شهر ومااشتراهاش آخر 3 شهور.", "Open a customer for their top products and the products bought in the 24 months but not in the last 3.")
                )
            )
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SalesRow(row: SalesCustomer, rank: Int, open: Boolean, onToggle: () -> Unit, isAr: Boolean) {
    val c = LocalNsColors.current
    Column(modifier = Modifier.fillMaxWidth()) {
        Row(modifier = Modifier.fillMaxWidth().clickable(onClick = onToggle).padding(horizontal = 14.dp, vertical = 12.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            RankBadge(rank, Teal)
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(row.name, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold, color = c.foreground, maxLines = 1, overflow = TextOverflow.Ellipsis)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    if (row.regular) Chip(tr("منتظم", "Regular"), Green, Green.copy(alpha = 0.12f))
                    row.signals.forEach { signal ->
                        when (signal) {
                            "silent" -> Chip(tr("مااشتراش من ${row.daysSince} يوم", "No purchase for ${row.daysSince} days"), Red, Red.copy(alpha = 0.10f))
                            "lateForCycle" -> Chip(tr("متأخر عن طلبه المعتاد", "Late for their usual order"), Amber, Amber.copy(alpha = 0.12f))
                            else -> Chip(tr("نازل ${whole(kotlin.math.abs(row.change ?: 0.0))}% عن السنة اللي فاتت", "Down ${whole(kotlin.math.abs(row.change ?: 0.0))}% on last year"), Purple, Purple.copy(alpha = 0.10f))
                        }
                    }
                    if (row.collectFirst) {
                        Row(modifier = Modifier.clip(CircleShape).background(c.destructiveSoft).padding(horizontal = 8.dp, vertical = 2.dp), verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Outlined.WarningAmber, contentDescription = null, tint = c.destructive, modifier = Modifier.size(11.dp))
                            Spacer(Modifier.width(3.dp))
                            Text(tr("حصّل قبل ما تبيع بالآجل", "Collect before selling on credit"), fontSize = 10.sp, fontWeight = FontWeight.Bold, color = c.destructive)
                        }
                    }
                }
                Text(
                    tr("آخر شراء ${shortDate(row.lastPurchase, true)} (من ${row.daysSince} يوم)", "Last bought ${shortDate(row.lastPurchase, false)} (${row.daysSince} days ago)") +
                        (row.cycleDays?.let {
                            if (row.activeMonths12 > 0) tr(" · بيشتري عادةً كل ~$it يوم", " · usually every ~$it days")
                            else tr(" · كان بيشتري كل ~$it يوم", " · used to buy every ~$it days")
                        } ?: "") +
                        tr(" · اشترى في ${row.activeMonths12} من آخر 12 شهر", " · bought in ${row.activeMonths12} of the last 12 months"),
                    fontSize = 11.sp, color = c.mutedForeground
                )
                Text(tr("آخر 12 شهر ${whole(row.last12)} · الـ 12 اللي قبلهم ${whole(row.prev12)}", "Last 12 months ${whole(row.last12)} · the 12 before ${whole(row.prev12)}"), fontSize = 11.sp, color = c.mutedForeground)
            }
            Column(horizontalAlignment = Alignment.End) {
                Text(tr("تقدر ترجّع", "To win back"), fontSize = 10.sp, color = c.mutedForeground)
                LtrText(whole(row.value), fontSize = 14.sp, fontWeight = FontWeight.Bold, color = Green)
            }
        }
        if (open) {
            Column(modifier = Modifier.fillMaxWidth().background(c.muted.copy(alpha = 0.35f)).padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                ProductBlock(tr("أكتر أصناف بيشتريها (آخر 12 شهر)", "Buys most (last 12 months)"), tr("مفيش مشتريات آخر 12 شهر.", "No purchases in the last 12 months."), row.topProducts, isAr, false)
                ProductBlock(tr("كان بيشتريها ومااشتراهاش من 3 شهور", "Used to buy, nothing in 3 months"), tr("لسه بيشتري كل أصنافه المعتادة.", "Still buying all their usual products."), row.stoppedProducts, isAr, true)
            }
        }
    }
}

@Composable
private fun ProductBlock(title: String, empty: String, items: List<ProductPick>, isAr: Boolean, warn: Boolean) {
    val c = LocalNsColors.current
    Surface(shape = RoundedCornerShape(14.dp), color = c.card, border = BorderStroke(1.dp, c.border), modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(title, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = if (warn) c.warning else c.foreground)
            if (items.isEmpty()) Text(empty, fontSize = 11.sp, color = c.mutedForeground)
            items.forEach { item ->
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Icon(LucideIcons.Package, contentDescription = null, tint = c.mutedForeground, modifier = Modifier.size(13.dp))
                    Text(Format.plainProductName(item.name) + (item.code?.let { " · $it" } ?: ""), fontSize = 11.5.sp, color = c.foreground, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                    LtrText(Format.currency(Math.round(item.amount).toDouble(), isAr), fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold, color = c.foreground)
                    LtrText("${whole(item.share)}%", fontSize = 10.sp, color = c.mutedForeground)
                }
            }
        }
    }
}
