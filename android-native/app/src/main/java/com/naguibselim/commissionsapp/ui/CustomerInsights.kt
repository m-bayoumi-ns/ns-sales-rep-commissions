package com.naguibselim.commissionsapp.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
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
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.WarningAmber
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

private data class Instalment(val due: String, val amount: Double, val lateDays: Int)
private data class InstalmentPlan(val ref: String, val date: String, val instalments: List<Instalment>)
private data class InstalmentCustomer(
    val partnerId: Int,
    val name: String,
    val paymentTerm: String?,
    val creditLimit: Double?,
    val owed: Double,
    val limitUsedPct: Double?,
    val plans: List<InstalmentPlan>,
    val nextDue: String?,
    val nextAmount: Double,
    val lateInstalments: Int,
    val lateAmount: Double
)

/** Everything the Customers page needs about debts, from one /api/app/insights?kind=collections call. */
private data class CollectionsData(
    val customers: List<CollectionCustomer>,
    val opening: Double?,
    val added: Double?,
    /** This month's collections (always the current month, whatever month Home shows). */
    val collected: Double?,
    /** How it was collected: payments, cheques, treasury receipts, refunds. */
    val sources: List<Double>,
    val owedNow: Double?,
    val instalments: List<InstalmentCustomer>
)

private data class ProductPick(val templateId: Int, val name: String, val code: String?, val amount: Double, val share: Double)

private data class SalesCustomer(
    val partnerId: Int,
    val name: String,
    val thisYear: Double,
    val lastYear: Double,
    val months: Double,
    val avgThisYear: Double,
    val avgLastYear: Double,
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

private fun parseCollectionsData(json: JSONObject): CollectionsData {
    val debt = json.optJSONObject("debt")
    val arr = json.optJSONArray("instalments")
    val instalments = if (arr == null) emptyList() else (0 until arr.length()).map { i ->
        val o = arr.getJSONObject(i)
        val plansArr = o.optJSONArray("plans")
        val next = o.optJSONObject("next")
        InstalmentCustomer(
            partnerId = o.optInt("partnerId"),
            name = o.optString("name"),
            paymentTerm = o.str("paymentTerm"),
            creditLimit = if (o.isNull("creditLimit")) null else o.optDouble("creditLimit"),
            owed = o.optDouble("owed", 0.0),
            limitUsedPct = if (o.isNull("limitUsedPct")) null else o.optDouble("limitUsedPct"),
            plans = if (plansArr == null) emptyList() else (0 until plansArr.length()).map { j ->
                val plan = plansArr.getJSONObject(j)
                val lines = plan.optJSONArray("instalments")
                InstalmentPlan(
                    ref = plan.optString("ref"),
                    date = plan.optString("date"),
                    instalments = if (lines == null) emptyList() else (0 until lines.length()).map { k ->
                        val line = lines.getJSONObject(k)
                        Instalment(line.optString("due"), line.optDouble("amount", 0.0), line.optInt("lateDays"))
                    }
                )
            },
            nextDue = next?.str("due"),
            nextAmount = next?.optDouble("amount", 0.0) ?: 0.0,
            lateInstalments = o.optInt("lateInstalments"),
            lateAmount = o.optDouble("lateAmount", 0.0)
        )
    }
    return CollectionsData(
        customers = parseCollections(json),
        opening = debt?.let { if (it.isNull("opening")) null else it.optDouble("opening") },
        added = debt?.let { if (it.isNull("added")) null else it.optDouble("added") },
        collected = debt?.let { if (it.isNull("collected")) null else it.optDouble("collected") },
        sources = debt?.optJSONObject("sources")?.let { src -> listOf("payment", "cheque", "manual", "refund").map { src.optDouble(it, 0.0) } }
            ?: emptyList(),
        owedNow = debt?.let { if (it.isNull("owedNow")) null else it.optDouble("owedNow") },
        instalments = instalments
    )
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
            thisYear = o.optDouble("thisYear", 0.0),
            lastYear = o.optDouble("lastYear", 0.0),
            months = o.optDouble("months", 0.0),
            avgThisYear = o.optDouble("avgThisYear", 0.0),
            avgLastYear = o.optDouble("avgLastYear", 0.0),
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

internal fun shortDate(iso: String?, isAr: Boolean): String {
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
// The app's own tones (brown primary, green / amber / red for good / warning / late), light and dark.
private val Orange: Color @Composable get() = LocalNsColors.current.warning
private val Amber: Color @Composable get() = LocalNsColors.current.warning
private val Red: Color @Composable get() = LocalNsColors.current.destructive
private val Green: Color @Composable get() = LocalNsColors.current.success
private val Teal: Color @Composable get() = LocalNsColors.current.primary
private val Blue: Color @Composable get() = LocalNsColors.current.primary
private val Purple: Color @Composable get() = LocalNsColors.current.primary

// ---------------------------------------------------------------- shared bits
@Composable
private fun Chip(text: String, fg: Color, bg: Color) {
    Box(modifier = Modifier.clip(CircleShape).background(bg).padding(horizontal = 8.dp, vertical = 2.dp)) {
        Text(text = text, fontSize = 10.sp, fontWeight = FontWeight.Bold, color = fg, maxLines = 1)
    }
}

@Composable
private fun StatBox(label: String, value: String, accent: Color, modifier: Modifier = Modifier, onBrown: Boolean = false) {
    val c = LocalNsColors.current
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(14.dp),
        color = if (onBrown) Color.White.copy(alpha = 0.12f) else c.accent.copy(alpha = 0.55f),
        border = BorderStroke(1.dp, if (onBrown) Color.White.copy(alpha = 0.18f) else c.border)
    ) {
        Column(modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp)) {
            Text(text = label, fontSize = 10.5.sp, fontWeight = FontWeight.Medium, color = if (onBrown) Color.White.copy(alpha = 0.75f) else c.mutedForeground, maxLines = 1, overflow = TextOverflow.Ellipsis)
            LtrText(text = value, fontSize = 16.sp, fontWeight = FontWeight.Bold, color = if (onBrown) Color.White else accent)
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
private fun EmptyBox(text: String) {
    val c = LocalNsColors.current
    Text(text = text, fontSize = 12.5.sp, color = c.mutedForeground, modifier = Modifier.fillMaxWidth().padding(vertical = 16.dp), textAlign = androidx.compose.ui.text.style.TextAlign.Center)
}

@Composable
internal fun SearchField(query: String, placeholder: String? = null, onChange: (String) -> Unit) {
    OutlinedTextField(
        value = query,
        onValueChange = onChange,
        singleLine = true,
        placeholder = { Text(placeholder ?: tr("ابحث عن عميل", "Search customer"), fontSize = 13.sp) },
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(50)
    )
}

// ---------------------------------------------------------------- sales: one card per month
private data class MonthFigures(val month: String, val closed: Boolean, val sales: Double, val target: Double?, val achievement: Double?, val commission: Double)

/** The Sales page's first view: each month's sales on its card; tapping a month opens its details. */
@Composable
fun SalesMonthsList(repKey: String, currentMonth: String, onOpen: (String) -> Unit) {
    val c = LocalNsColors.current
    val isAr = LocalIsArabic.current
    val api = LocalApiClient.current ?: return
    var months by remember(repKey) { mutableStateOf<List<MonthFigures>?>(null) }
    var failed by remember { mutableStateOf(false) }
    LaunchedEffect(repKey) {
        failed = false
        when (val res = api.fetchInsight("months", repKey)) {
            is ApiResult.Success -> {
                val arr = res.data.optJSONArray("months")
                months = if (arr == null) emptyList() else (0 until arr.length()).map { i ->
                    val o = arr.getJSONObject(i)
                    MonthFigures(
                        month = o.optString("month"),
                        closed = o.optBoolean("closed"),
                        sales = o.optDouble("sales", 0.0),
                        target = if (o.isNull("target")) null else o.optDouble("target"),
                        achievement = if (o.isNull("achievement")) null else o.optDouble("achievement"),
                        commission = o.optDouble("commission", 0.0)
                    )
                }
            }
            is ApiResult.Error -> failed = true
        }
    }
    val pending = months == null && !failed
    ReportPageLoading(pending)
    if (pending) {
        PageLoader()
        return
    }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(tr("مبيعاتك كل شهر", "Your sales by month"), fontSize = 17.sp, fontWeight = FontWeight.Bold, color = c.foreground)
        Text(tr("دوس على أي شهر تشوف تفاصيله", "Tap a month to see its details"), fontSize = 12.sp, color = c.mutedForeground)
        val list = months
        when {
            list == null || list.isEmpty() -> {
                EmptyBox(tr("مقدرناش نحمّل الشهور دلوقتي.", "Couldn't load the months right now."))
                MonthCard(MonthFigures(currentMonth, false, 0.0, null, null, 0.0), isAr, current = true, hideFigures = true) { onOpen(currentMonth) }
            }
            else -> list.forEach { m -> MonthCard(m, isAr, current = !m.closed) { onOpen(m.month) } }
        }
    }
}

@Composable
private fun MonthCard(m: MonthFigures, isAr: Boolean, current: Boolean = false, hideFigures: Boolean = false, onClick: () -> Unit) {
    val c = LocalNsColors.current
    // The open month is judged on its whole target (not the target to date).
    val pct = if (!m.closed && m.target != null && m.target > 0) m.sales / m.target * 100 else m.achievement
    Surface(
        shape = RoundedCornerShape(20.dp),
        color = c.collectionsMid,
        shadowElevation = 2.dp,
        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).clickable(onClick = onClick)
    ) {
        Row(
            modifier = Modifier
                .background(Brush.linearGradient(listOf(c.collectionsStart, c.collectionsMid, c.collectionsEnd)))
                .padding(horizontal = 16.dp, vertical = 16.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Box(modifier = Modifier.size(46.dp).clip(RoundedCornerShape(14.dp)).background(Color.White.copy(alpha = 0.16f)), contentAlignment = Alignment.Center) {
                Icon(LucideIcons.CalendarDays, contentDescription = null, tint = Color.White, modifier = Modifier.size(20.dp))
            }
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(Format.monthLabel(m.month, isAr), fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
                    if (current) {
                        Box(modifier = Modifier.clip(CircleShape).background(Color.White.copy(alpha = 0.18f)).padding(horizontal = 8.dp, vertical = 2.dp)) {
                            Text(tr("الشهر الحالي", "This month"), fontSize = 10.5.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
                        }
                    }
                }
                if (!hideFigures) {
                    LtrText(whole(m.sales), fontSize = 20.sp, fontWeight = FontWeight.ExtraBold, color = Color.White)
                    Text(tr("عمولة ${whole(m.commission)}", "Commission ${whole(m.commission)}"), fontSize = 11.5.sp, color = Color.White.copy(alpha = 0.78f))
                }
            }
            if (!hideFigures && pct != null) {
                Box(modifier = Modifier.clip(CircleShape).background(Color.White.copy(alpha = 0.16f)).padding(horizontal = 10.dp, vertical = 5.dp)) {
                    LtrText(Format.percent(pct), fontSize = 12.5.sp, fontWeight = FontWeight.Bold, color = if ((pct) >= 100) Color(0xFFBBF7D0) else Color.White)
                }
            }
            Icon(
                if (isAr) Icons.AutoMirrored.Outlined.KeyboardArrowLeft else Icons.AutoMirrored.Outlined.KeyboardArrowRight,
                contentDescription = null, tint = Color.White.copy(alpha = 0.8f), modifier = Modifier.size(18.dp)
            )
        }
    }
}

// ---------------------------------------------------------------- customers page
/**
 * The Customers page ("العملاء"): customers you can sell to, customer debts (opening → added → collected), and the
 * follow-up of what they owe (over a year late, late, not due yet, on instalments). Loads once when shown.
 */
@Composable
fun CustomersSection(repKey: String) {
    val api = LocalApiClient.current ?: return
    val scope = rememberCoroutineScope()
    var loading by remember { mutableStateOf(false) }
    var failed by remember { mutableStateOf(false) }
    var data by remember(repKey) { mutableStateOf<CollectionsData?>(null) }
    var reloadTick by remember { mutableIntStateOf(0) }
    var firstDone by remember(repKey) { mutableStateOf(false) }
    // Customers you can sell to (its own analysis), loaded together with the debts.
    var salesData by remember(repKey) { mutableStateOf<JSONObject?>(null) }
    var salesLoading by remember { mutableStateOf(false) }
    var salesFailed by remember { mutableStateOf(false) }
    var salesTick by remember { mutableIntStateOf(0) }
    var salesFirstDone by remember(repKey) { mutableStateOf(false) }

    LaunchedEffect(repKey, reloadTick) {
        loading = true
        failed = false
        when (val res = api.fetchInsight("collections", repKey)) {
            is ApiResult.Success -> data = parseCollectionsData(res.data)
            is ApiResult.Error -> failed = true
        }
        loading = false
        firstDone = true
    }
    LaunchedEffect(repKey, salesTick) {
        salesLoading = true
        salesFailed = false
        when (val res = api.fetchInsight("sales", repKey)) {
            is ApiResult.Success -> salesData = res.data
            is ApiResult.Error -> salesFailed = true
        }
        salesLoading = false
        salesFirstDone = true
    }

    // Nothing shows until both are in: the page shows the app's loader meanwhile.
    val pending = !firstDone || !salesFirstDone
    ReportPageLoading(pending)
    if (pending) {
        PageLoader()
        return
    }

    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        SalesOpportunitiesCard(data = salesData, loading = salesLoading, failed = salesFailed, onReload = { salesTick++ })
        CustomerDebtsCard(data = data, loading = loading)
        CollectionFollowUpCard(
            data = data,
            loading = loading,
            failed = failed,
            onReload = { reloadTick++ },
            onSaveNote = { partnerId, reason, note, promise, done ->
                scope.launch {
                    when (val res = api.saveCustomerNote(repKey, partnerId, reason, note, promise)) {
                        is ApiResult.Success -> {
                            val saved = parseNote(res.data)
                            data = data?.let { d -> d.copy(customers = d.customers.map { if (it.partnerId == partnerId) it.copy(note = saved) else it }) }
                            done(true)
                        }
                        is ApiResult.Error -> done(false)
                    }
                }
            }
        )
    }
}

/** A card in the app's look: brown icon on beige, title and subtitle, a face with the key figures; tap for details. */
@Composable
private fun SectionCard(
    title: String,
    subtitle: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    open: Boolean,
    onToggle: () -> Unit,
    face: @Composable () -> Unit,
    details: @Composable () -> Unit
) {
    val c = LocalNsColors.current
    Surface(shape = RoundedCornerShape(22.dp), color = c.card, border = BorderStroke(1.dp, c.border), shadowElevation = 2.dp, modifier = Modifier.fillMaxWidth()) {
        Column {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(Brush.linearGradient(listOf(c.collectionsStart, c.collectionsMid, c.collectionsEnd)))
                    .clickable(onClick = onToggle)
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Box(modifier = Modifier.size(42.dp).clip(RoundedCornerShape(14.dp)).background(Color.White.copy(alpha = 0.16f)), contentAlignment = Alignment.Center) {
                        Icon(icon, contentDescription = null, tint = Color.White, modifier = Modifier.size(18.dp))
                    }
                    Column(modifier = Modifier.weight(1f)) {
                        Text(title, fontSize = 15.sp, fontWeight = FontWeight.Bold, color = Color.White)
                        Text(subtitle, fontSize = 11.5.sp, color = Color.White.copy(alpha = 0.75f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    Icon(if (open) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore, contentDescription = null, tint = Color.White, modifier = Modifier.size(20.dp))
                }
                face()
            }
            if (open) {
                NsDivider()
                Column(modifier = Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) { details() }
            }
        }
    }
}

@Composable
private fun FigureLine(label: String, value: Double?, accent: Color, bold: Boolean = false, sub: String? = null) {
    val c = LocalNsColors.current
    Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Box(modifier = Modifier.size(8.dp).clip(CircleShape).background(accent))
        Spacer(Modifier.width(10.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(label, fontSize = if (bold) 13.5.sp else 13.sp, fontWeight = if (bold) FontWeight.Bold else FontWeight.Medium, color = c.foreground)
            if (sub != null) Text(sub, fontSize = 11.sp, color = c.mutedForeground)
        }
        LtrText(text = if (value == null) "—" else whole(value), fontSize = if (bold) 15.sp else 13.5.sp, fontWeight = FontWeight.Bold, color = if (bold) accent else c.foreground)
    }
}

/** "مديونيات العملاء": total owed this month on the face; opening, added during the month, collected and the rate inside. */
@Composable
private fun CustomerDebtsCard(data: CollectionsData?, loading: Boolean) {
    val c = LocalNsColors.current
    var open by rememberSaveable { mutableStateOf(false) }
    val opening = data?.opening
    val added = data?.added
    val collected = data?.collected
    val labels = listOf(
        tr("مدفوعات", "Payments"),
        tr("شيكات محصلة", "Cheques collected"),
        tr("مقبوضات خزينة", "Treasury receipts"),
        tr("مردودات", "Refunds")
    )
    val sources = labels.zip(data?.sources.orEmpty())
    val debtToday = data?.owedNow
    val total = if (opening != null && added != null) opening + added else null
    val rate = if (total != null && total > 0 && collected != null) collected / total * 100 else null
    SectionCard(
        title = tr("مديونيات العملاء", "Customer debts"),
        subtitle = tr("أول المدة · خلال الشهر · التحصيل", "Opening · this month · collected"),
        icon = LucideIcons.Wallet,
        open = open,
        onToggle = { open = !open },
        face = {
            Row(verticalAlignment = Alignment.Bottom) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(tr("المديونية الحالية", "Owed now"), fontSize = 11.sp, color = Color.White.copy(alpha = 0.75f))
                    LtrText(if (debtToday == null) "—" else whole(debtToday), fontSize = 24.sp, fontWeight = FontWeight.ExtraBold, color = Color.White)
                    Text(tr("الباقي بعد التحصيل", "Left after collections"), fontSize = 11.sp, color = Color.White.copy(alpha = 0.75f))
                }
                if (rate != null) {
                    Column(horizontalAlignment = Alignment.End) {
                        Text(tr("اتحصّل", "Collected"), fontSize = 11.sp, color = Color.White.copy(alpha = 0.75f))
                        Box(modifier = Modifier.clip(CircleShape).background(Color.White.copy(alpha = 0.16f)).padding(horizontal = 10.dp, vertical = 4.dp)) {
                            LtrText(Format.percent(rate), fontSize = 15.sp, fontWeight = FontWeight.Bold, color = Color.White)
                        }
                    }
                }
            }
        }
    ) {
        FigureLine(tr("المديونية أول المدة", "Owed at the start of the month"), opening, Blue, sub = tr("اللي كان على عملائك يوم 1", "What your customers owed on day 1"))
        FigureLine(tr("المديونية خلال الشهر", "Added during the month"), added, Purple, sub = tr("فواتير الشهر بعد المرتجعات", "This month's invoices after returns"))
        NsDivider()
        FigureLine(tr("إجمالي المديونية", "Total owed"), total, Orange, bold = true)
        FigureLine(tr("التحصيل", "Collected"), collected, Green, bold = true)
        sources.filter { it.second != 0.0 }.forEach { (label, amount) ->
            Row(modifier = Modifier.fillMaxWidth().padding(start = 18.dp)) {
                Text("• $label", fontSize = 11.5.sp, color = c.mutedForeground, modifier = Modifier.weight(1f))
                LtrText(whole(amount), fontSize = 11.5.sp, color = c.mutedForeground)
            }
        }
        if (rate != null) {
            Surface(shape = RoundedCornerShape(14.dp), color = Green.copy(alpha = 0.08f), modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(tr("نسبة التحصيل من إجمالي المديونية", "Collected of total owed"), fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold, color = c.foreground, modifier = Modifier.weight(1f))
                        LtrText(Format.percent(rate), fontSize = 15.sp, fontWeight = FontWeight.Bold, color = Green)
                    }
                    LinearProgressIndicator(
                        progress = { (rate / 100).toFloat().coerceIn(0f, 1f) },
                        modifier = Modifier.fillMaxWidth().height(8.dp).clip(CircleShape),
                        color = Green,
                        trackColor = Orange.copy(alpha = 0.15f)
                    )
                }
            }
        }
        if (debtToday != null) FigureLine(tr("المديونية الحالية (الباقي بعد التحصيل)", "Owed now (left after collections)"), debtToday, Red, bold = true)
        if (data == null && !loading) EmptyBox(tr("مقدرناش نحمّل حركة المديونية دلوقتي.", "Couldn't load the debt movement right now."))
    }
}

private enum class FollowGroup { VERY_OLD, LATE, NOT_DUE, INSTALMENTS }

/** "متابعة وتحصيل مديونية العملاء": counts on the face; inside, customers by how late they are, and instalment customers. */
@Composable
private fun CollectionFollowUpCard(
    data: CollectionsData?,
    loading: Boolean,
    failed: Boolean,
    onReload: () -> Unit,
    onSaveNote: (Int, String?, String, String?, (Boolean) -> Unit) -> Unit
) {
    val c = LocalNsColors.current
    val isAr = LocalIsArabic.current
    var open by rememberSaveable { mutableStateOf(false) }
    var group by rememberSaveable { mutableStateOf(FollowGroup.VERY_OLD) }
    var query by rememberSaveable { mutableStateOf("") }
    var openId by remember { mutableStateOf<Int?>(null) }
    val list = data?.customers.orEmpty()
    val veryOld = list.filter { it.overdue > 0 && it.oldestOverdueDays > 365 }
    val late = list.filter { it.overdue > 0 && it.oldestOverdueDays <= 365 }
    val notDue = list.filter { it.overdue <= 0 }
    val instalments = data?.instalments.orEmpty()

    SectionCard(
        title = tr("متابعة وتحصيل مديونية العملاء", "Debt follow-up & collection"),
        subtitle = tr("مين متأخر، مين لسه مااستحقش، والتقسيط", "Who's late, who's not due yet, instalments"),
        icon = LucideIcons.Users,
        open = open,
        onToggle = { open = !open },
        face = {
            if (data == null) {
                if (failed) Text(tr("مقدرناش نحمّل البيانات دلوقتي.", "Couldn't load this right now."), fontSize = 12.sp, color = Color.White.copy(alpha = 0.8f))
            } else {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    StatBox(tr("عليهم تأخير", "Late"), (veryOld.size + late.size).toString(), Red, modifier = Modifier.weight(1f), onBrown = true)
                    StatBox(tr("غير مستحقة", "Not due"), notDue.size.toString(), Green, modifier = Modifier.weight(1f), onBrown = true)
                    StatBox(tr("كل المدينين", "All debtors"), list.size.toString(), Blue, modifier = Modifier.weight(1f), onBrown = true)
                }
            }
        }
    ) {
        if (data == null) return@SectionCard
        Row(modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            listOf(
                Triple(FollowGroup.VERY_OLD, tr("عاجل (+سنة)", "Urgent (1y+)"), veryOld.size to Red),
                Triple(FollowGroup.LATE, tr("متأخرين", "Late"), late.size to Orange),
                Triple(FollowGroup.NOT_DUE, tr("غير مستحقة", "Not due"), notDue.size to Green),
                Triple(FollowGroup.INSTALMENTS, tr("تقسيط", "Instalments"), instalments.size to Purple)
            ).forEach { (key, label, meta) ->
                val (count, color) = meta
                val selected = group == key
                Row(
                    modifier = Modifier.clip(CircleShape).background(if (selected) color else color.copy(alpha = 0.10f)).clickable { group = key; openId = null }.padding(horizontal = 12.dp, vertical = 7.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Text(label, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = if (selected) Color.White else color)
                    LtrText(count.toString(), fontSize = 11.sp, fontWeight = FontWeight.Bold, color = if (selected) Color.White else color)
                }
            }
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(modifier = Modifier.weight(1f)) { SearchField(query) { query = it } }
            IconButton(onClick = onReload, enabled = !loading) {
                Icon(Icons.Outlined.Refresh, contentDescription = tr("تحديث", "Refresh"), tint = c.mutedForeground)
            }
        }
        val match = { name: String -> query.isBlank() || name.contains(query.trim(), ignoreCase = true) }
        if (group == FollowGroup.INSTALMENTS) {
            val shown = instalments.filter { match(it.name) }
            if (shown.isEmpty()) {
                EmptyBox(tr("مفيش عملاء عليهم تقسيط.", "No instalment customers."))
            } else {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    StatBox(tr("عليهم", "Owed"), whole(shown.sumOf { it.owed }), Purple, modifier = Modifier.weight(1f))
                    StatBox(tr("أقساط متأخرة", "Late instalments"), whole(shown.sumOf { it.lateAmount }), Red, modifier = Modifier.weight(1f))
                }
                Surface(shape = RoundedCornerShape(16.dp), color = c.card, border = BorderStroke(1.dp, c.border), modifier = Modifier.fillMaxWidth()) {
                    Column {
                        shown.forEachIndexed { index, row ->
                            if (index > 0) NsDivider()
                            InstalmentRow(row, open = openId == row.partnerId, onToggle = { openId = if (openId == row.partnerId) null else row.partnerId }, isAr = isAr)
                        }
                    }
                }
            }
        } else {
            val (rows, accent) = when (group) {
                FollowGroup.VERY_OLD -> veryOld to Red
                FollowGroup.LATE -> late to Orange
                else -> notDue to Green
            }
            val shown = rows.filter { match(it.name) }
            if (shown.isEmpty()) {
                EmptyBox(tr("مفيش عملاء هنا.", "No customers here."))
            } else {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    StatBox(tr("عليهم", "Owed"), whole(shown.sumOf { it.owed }), accent, modifier = Modifier.weight(1f))
                    if (group != FollowGroup.NOT_DUE) StatBox(tr("المتأخر منه", "Of it late"), whole(shown.sumOf { it.overdue }), Red, modifier = Modifier.weight(1f))
                }
                Surface(shape = RoundedCornerShape(16.dp), color = c.card, border = BorderStroke(1.dp, c.border), modifier = Modifier.fillMaxWidth()) {
                    Column {
                        shown.forEachIndexed { index, row ->
                            if (index > 0) NsDivider()
                            CollectionRow(
                                row = row,
                                rank = index + 1,
                                accent = accent,
                                open = openId == row.partnerId,
                                onToggle = { openId = if (openId == row.partnerId) null else row.partnerId },
                                onSave = { reason, note, promise, done -> onSaveNote(row.partnerId, reason, note, promise, done) },
                                isAr = isAr
                            )
                        }
                    }
                }
            }
        }
        HowItWorks(
            listOf(
                tr("من أودو: كل فاتورة مفتوحة لعملائك، مخصوم منها الدفعات والمرتجعات اللي لسه ماتربطتش بفاتورة (بتسدّد أقدم الفواتير الأول).", "From Odoo: every open invoice of your customers, minus payments and credit notes not yet matched (they settle the oldest invoices first)."),
                tr("عاجل = عنده فاتورة متأخرة أكتر من سنة. متأخرين = عليه متأخر أقل من سنة. غير مستحقة = مفيش حاجة عدّت ميعادها.", "Urgent = an invoice over a year late. Late = something late, under a year. Not due = nothing past due."),
                tr("الترتيب جوه كل مجموعة = كل مبلغ متأخر × عمره: ×1 لحد 30 يوم، ×1.5 لحد 60، ×2 لحد 90، ×3 أكتر من 90.", "Order within each group = each late amount × its age: ×1 up to 30 days, ×1.5 up to 60, ×2 up to 90, ×3 over 90."),
                tr("التقسيط = فاتورة متقسمة على أكتر من ميعاد استحقاق، أو شروط دفع اسمها تقسيط. الليمت = حد الائتمان المسجّل للعميل في أودو.", "Instalments = an invoice split over several due dates, or payment terms named as instalments. Limit = the customer's credit limit in Odoo."),
                tr("ميعاد الدفع اللي بتكتبه: لو لسه ماجاش الأولوية بتقل للنص، ولو عدى والفلوس لسه متأخرة بتزيد النص. أودو مش بيتغير خالص.", "Your promised date: ahead → priority halves; passed and still late → up by half. Odoo is never changed.")
            )
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun InstalmentRow(row: InstalmentCustomer, open: Boolean, onToggle: () -> Unit, isAr: Boolean) {
    val c = LocalNsColors.current
    Column(modifier = Modifier.fillMaxWidth().clickable(onClick = onToggle).padding(horizontal = 14.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(row.name, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold, color = c.foreground, maxLines = 1, overflow = TextOverflow.Ellipsis)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    row.paymentTerm?.let { Chip(it, Purple, Purple.copy(alpha = 0.10f)) }
                    if (row.lateInstalments > 0) Chip(tr("${row.lateInstalments} قسط متأخر", "${row.lateInstalments} late"), Red, Red.copy(alpha = 0.10f))
                    else Chip(tr("ماشي في مواعيد الأقساط", "On schedule"), Green, c.successSoft)
                }
            }
            Column(horizontalAlignment = Alignment.End) {
                Text(tr("عليه", "Owes"), fontSize = 10.sp, color = c.mutedForeground)
                LtrText(whole(row.owed), fontSize = 14.sp, fontWeight = FontWeight.Bold, color = Purple)
            }
        }
        if (row.nextDue != null) {
            Text(tr("القسط الجاي ${shortDate(row.nextDue, true)} · ${whole(row.nextAmount)}", "Next instalment ${shortDate(row.nextDue, false)} · ${whole(row.nextAmount)}"), fontSize = 11.5.sp, color = c.mutedForeground)
        }
        if (row.creditLimit != null) {
            val used = ((row.limitUsedPct ?: 0.0) / 100).toFloat()
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                LinearProgressIndicator(
                    progress = { used.coerceIn(0f, 1f) },
                    modifier = Modifier.weight(1f).height(6.dp).clip(CircleShape),
                    color = if (used > 1f) Red else if (used > 0.8f) Amber else Teal,
                    trackColor = c.muted
                )
                Text(
                    tr("الليمت ${whole(row.creditLimit)} · ${Format.percent(row.limitUsedPct ?: 0.0)}", "Limit ${whole(row.creditLimit)} · ${Format.percent(row.limitUsedPct ?: 0.0)}"),
                    fontSize = 11.sp, color = c.mutedForeground
                )
            }
        } else {
            Text(tr("مفيش ليمت مسجّل في أودو", "No credit limit set in Odoo"), fontSize = 11.sp, color = c.mutedForeground)
        }
        if (open) {
            row.plans.forEach { plan ->
                Surface(shape = RoundedCornerShape(12.dp), color = c.muted.copy(alpha = 0.5f), modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text("${plan.ref} · ${shortDate(plan.date, isAr)}", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = c.foreground)
                        plan.instalments.forEach { line ->
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Box(modifier = Modifier.size(7.dp).clip(CircleShape).background(if (line.lateDays > 0) Red else Teal))
                                Spacer(Modifier.width(8.dp))
                                Text(shortDate(line.due, isAr), fontSize = 12.sp, color = c.foreground, modifier = Modifier.weight(1f))
                                if (line.lateDays > 0) Text(tr("متأخر ${line.lateDays} يوم", "${line.lateDays} days late"), fontSize = 11.sp, color = Red, modifier = Modifier.padding(end = 8.dp))
                                LtrText(whole(line.amount), fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = c.foreground)
                            }
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun CollectionRow(
    row: CollectionCustomer,
    rank: Int,
    accent: Color,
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
            RankBadge(rank, accent)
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
private fun SalesOpportunitiesCard(data: JSONObject?, loading: Boolean, failed: Boolean, onReload: () -> Unit) {
    val c = LocalNsColors.current
    val isAr = LocalIsArabic.current
    var open by rememberSaveable { mutableStateOf(false) }
    var query by rememberSaveable { mutableStateOf("") }
    var openId by remember { mutableStateOf<Int?>(null) }

    val json = data
    SectionCard(
        title = tr("عملاء تقدر تبيعلهم", "Customers you can sell to"),
        subtitle = tr("بطّلوا يشتروا · متأخرين عن طلبهم · نازلين عن السنة اللي فاتت", "Stopped buying · late for their order · down on last year"),
        icon = LucideIcons.Target,
        open = open,
        onToggle = { open = !open },
        face = {
            when {
                json != null -> {
                    val all = json.optInt("customers")
                    val active = json.optInt("regulars")
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        StatBox(tr("كل العملاء", "All customers"), all.toString(), c.foreground, modifier = Modifier.weight(1f), onBrown = true)
                        StatBox(tr("نشطين", "Active"), active.toString(), Green, modifier = Modifier.weight(1f), onBrown = true)
                        StatBox(tr("غير نشطين", "Inactive"), (all - active).coerceAtLeast(0).toString(), Red, modifier = Modifier.weight(1f), onBrown = true)
                    }
                }
                failed -> Text(tr("مقدرناش نحمّل البيانات دلوقتي. جرّب تاني بعد شوية.", "Couldn't load this right now. Try again in a moment."), fontSize = 12.sp, color = Color.White.copy(alpha = 0.8f))
            }
        }
    ) {
        if (json == null) return@SectionCard
        val rows = remember(json) { parseSales(json) }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(tr("محتاجين زيارة: ${rows.size}", "Need a visit: ${rows.size}"), fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = c.foreground, modifier = Modifier.weight(1f))
            IconButton(onClick = onReload, enabled = !loading) {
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
                tr("النشط = اشترى في آخر 90 يوم، وفي آخر 12 شهر اشترى في 4 شهور أو أكتر، أو 3 مرات أو أكتر كل 90 يوم أو أقل. أكتر من 90 يوم من غير شراء = غير نشط. دورته = متوسط الأيام بين مرات شرائه.", "Active = bought in the last 90 days, and in the last 12 months bought in 4+ months, or 3+ times every 90 days or less. Over 90 days without buying = inactive. Their cycle = average days between purchases."),
                tr("المقارنة بين السنتين بنفس عدد الشهور: من أول السنة لحد النهارده، ونفس الفترة السنة اللي فاتت. المتوسط الشهري = الإجمالي ÷ عدد الشهور دي.", "The two years are compared over the same months: 1 January to today, and the same stretch last year. Monthly average = the total ÷ those months."),
                tr("بيظهر لو: مااشتراش أكتر من 60 يوم، أو اتأخر عن دورته (أكتر من 1.5 مرة)، أو السنة دي أقل 20% أو أكتر من نفس الشهور السنة اللي فاتت.", "Shows up when: no purchase for 60+ days, late for their cycle (over 1.5×), or this year is 20%+ below the same months last year."),
                tr("\"تقدر ترجّع\" = الأكبر من: النزول عن نفس الشهور السنة اللي فاتت، أو متوسط شهره × الشهور اللي اتأخرها بعد دورته (بحد أقصى 6).", "\"To win back\" = the bigger of the drop on the same months last year, or their monthly average × months late beyond their cycle (max 6)."),
                tr("الترتيب = المبلغ ده، ×1.5 للنشط. اللي عليه مديونية متأخرة أكتر من 60 يوم ×0.3 ويظهر عليه \"حصّل قبل ما تبيع بالآجل\".", "Order = that amount, ×1.5 for an active customer. Debt late over 60 days → ×0.3 and \"Collect before selling on credit\"."),
                tr("افتح العميل تشوف أكتر أصناف بيشتريها، والأصناف اللي اشتراها في الـ 24 شهر ومااشتراهاش آخر 3 شهور.", "Open a customer for their top products and the products bought in the 24 months but not in the last 3.")
            )
        )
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
                    if (row.regular) Chip(tr("نشط", "Active"), Green, c.successSoft)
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
                val months = if (row.months % 1.0 == 0.0) row.months.toInt().toString() else String.format(java.util.Locale.US, "%.1f", row.months)
                Text(
                    tr("السنة دي ($months شهر) ${whole(row.thisYear)} · نفس الشهور السنة اللي فاتت ${whole(row.lastYear)}", "This year ($months months) ${whole(row.thisYear)} · same months last year ${whole(row.lastYear)}"),
                    fontSize = 11.sp, color = c.mutedForeground
                )
                Text(
                    tr("متوسط شهري: السنة دي ${whole(row.avgThisYear)} · السنة اللي فاتت ${whole(row.avgLastYear)}", "Monthly average: this year ${whole(row.avgThisYear)} · last year ${whole(row.avgLastYear)}"),
                    fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = c.foreground
                )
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
