package com.naguibselim.commissionsapp.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.ArrowForward
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.naguibselim.commissionsapp.data.ApiResult
import com.naguibselim.commissionsapp.util.Format
import kotlinx.coroutines.delay

private data class SoldProduct(val templateId: Int, val name: String, val code: String?, val customers: Int, val amount: Double, val qty: Double)
private data class ProductBuyer(val partnerId: Int, val name: String, val amount: Double, val qty: Double, val lastDate: String?, val daysSince: Int?)

private fun money(value: Double) = Format.number(Math.round(value).toDouble())
private fun qty(value: Double) = if (value % 1.0 == 0.0) Format.number(value) else String.format(java.util.Locale.US, "%,.2f", value)

/**
 * "عملاء الصنف": the seller types a product name or code, picks one of the products they sold, and sees which of
 * their customers bought it most (last 24 months) and when each last bought it.
 */
@Composable
fun ProductBuyersScreen(repKey: String, onClose: () -> Unit) {
    val c = LocalNsColors.current
    val isAr = LocalIsArabic.current
    val api = LocalApiClient.current ?: return
    var query by rememberSaveable { mutableStateOf("") }
    var products by remember { mutableStateOf<List<SoldProduct>?>(null) }
    var searching by remember { mutableStateOf(false) }
    var failed by remember { mutableStateOf(false) }
    var picked by remember { mutableStateOf<SoldProduct?>(null) }
    var buyers by remember { mutableStateOf<List<ProductBuyer>?>(null) }

    // Search as they type (after a short pause), from 2 letters.
    LaunchedEffect(query) {
        val q = query.trim()
        if (q.length < 2) {
            products = null
            searching = false
            return@LaunchedEffect
        }
        delay(400)
        searching = true
        failed = false
        when (val res = api.fetchInsight("productSearch", repKey, mapOf("q" to q))) {
            is ApiResult.Success -> {
                val arr = res.data.optJSONArray("products")
                products = if (arr == null) emptyList() else (0 until arr.length()).map { i ->
                    val o = arr.getJSONObject(i)
                    SoldProduct(o.optInt("templateId"), o.optString("name"), o.optString("code").takeIf { it.isNotBlank() && it != "null" }, o.optInt("customers"), o.optDouble("amount", 0.0), o.optDouble("qty", 0.0))
                }
            }
            is ApiResult.Error -> failed = true
        }
        searching = false
    }
    LaunchedEffect(picked) {
        val product = picked ?: return@LaunchedEffect
        buyers = null
        failed = false
        when (val res = api.fetchInsight("productBuyers", repKey, mapOf("product" to product.templateId.toString()))) {
            is ApiResult.Success -> {
                val arr = res.data.optJSONArray("buyers")
                buyers = if (arr == null) emptyList() else (0 until arr.length()).map { i ->
                    val o = arr.getJSONObject(i)
                    ProductBuyer(
                        o.optInt("partnerId"), o.optString("name"), o.optDouble("amount", 0.0), o.optDouble("qty", 0.0),
                        o.optString("lastDate").takeIf { it.isNotBlank() && it != "null" },
                        if (o.isNull("daysSince")) null else o.optInt("daysSince")
                    )
                }
            }
            is ApiResult.Error -> failed = true
        }
    }

    BackHandler { if (picked != null) picked = null else onClose() }

    Column(modifier = Modifier.fillMaxSize().background(c.background).verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            IconButton(onClick = { if (picked != null) picked = null else onClose() }) {
                Icon(if (isAr) Icons.AutoMirrored.Outlined.ArrowForward else Icons.AutoMirrored.Outlined.ArrowBack, contentDescription = tr("رجوع", "Back"), tint = c.foreground)
            }
            Column(modifier = Modifier.weight(1f)) {
                Text(tr("عملاء الصنف", "Product buyers"), fontSize = 20.sp, fontWeight = FontWeight.Bold, color = c.foreground)
                Text(tr("مين من عملائك اشترى الصنف ده أكتر، وآخر مرة إمتى", "Which of your customers bought it most, and when last"), fontSize = 12.sp, color = c.mutedForeground)
            }
        }

        val product = picked
        if (product == null) {
            SearchField(query, placeholder = tr("اكتب اسم الصنف أو الكود", "Type a product name or code")) { query = it }
            when {
                query.trim().length < 2 -> Hint(tr("اكتب حرفين على الأقل من اسم الصنف أو الكود. البحث في الأصناف اللي بعتها آخر 24 شهر.", "Type at least 2 letters of the name or code. Searches the products you sold in the last 24 months."))
                searching || products == null -> if (!failed) NsLoadingCard(modifier = Modifier.fillMaxWidth().height(160.dp))
                products!!.isEmpty() -> Hint(tr("مفيش صنف بالاسم ده في مبيعاتك آخر 24 شهر.", "No product by that name in your sales of the last 24 months."))
                else -> products!!.forEach { item -> ProductRow(item, isAr) { picked = item } }
            }
            if (failed) Hint(tr("مقدرناش نحمّل دلوقتي. جرّب تاني بعد شوية.", "Couldn't load right now. Try again in a moment."))
        } else {
            // The product: brown gradient card
            Surface(shape = RoundedCornerShape(20.dp), color = c.collectionsMid, modifier = Modifier.fillMaxWidth()) {
                Column(
                    modifier = Modifier.background(Brush.linearGradient(listOf(c.collectionsStart, c.collectionsMid, c.collectionsEnd))).padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Text(product.name, fontSize = 16.sp, fontWeight = FontWeight.Bold, color = Color.White)
                    product.code?.let { LtrText(it, fontSize = 12.sp, color = Color.White.copy(alpha = 0.75f)) }
                    val list = buyers
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        BrownFigure(tr("عملاء اشتروه", "Customers"), (list?.size ?: product.customers).toString(), Modifier.weight(1f))
                        BrownFigure(tr("المبيعات", "Sales"), money(list?.sumOf { it.amount } ?: product.amount), Modifier.weight(1f))
                        BrownFigure(tr("الكمية", "Quantity"), qty(list?.sumOf { it.qty } ?: product.qty), Modifier.weight(1f))
                    }
                }
            }
            val list = buyers
            when {
                list == null && !failed -> NsLoadingCard(modifier = Modifier.fillMaxWidth().height(160.dp))
                list == null -> Hint(tr("مقدرناش نحمّل دلوقتي. جرّب تاني بعد شوية.", "Couldn't load right now. Try again in a moment."))
                list.isEmpty() -> Hint(tr("مفيش عملاء اشتروا الصنف ده آخر 24 شهر.", "No customer bought it in the last 24 months."))
                else -> Surface(shape = RoundedCornerShape(18.dp), color = c.card, border = BorderStroke(1.dp, c.border), modifier = Modifier.fillMaxWidth()) {
                    Column {
                        list.forEachIndexed { index, row ->
                            if (index > 0) NsDivider()
                            BuyerRow(index + 1, row, isAr)
                        }
                    }
                }
            }
            Hint(tr("من أودو: فواتيرك ومرتجعاتك آخر 24 شهر (من غير الضريبة). الترتيب حسب قيمة المشتريات.", "From Odoo: your invoices and credit notes of the last 24 months (net of tax), biggest buyers first."))
        }
    }
}

@Composable
private fun Hint(text: String) {
    val c = LocalNsColors.current
    Text(text, fontSize = 12.5.sp, color = c.mutedForeground, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth().padding(vertical = 12.dp))
}

@Composable
private fun BrownFigure(label: String, value: String, modifier: Modifier) {
    Column(modifier = modifier.clip(RoundedCornerShape(12.dp)).background(Color.White.copy(alpha = 0.12f)).padding(horizontal = 10.dp, vertical = 8.dp)) {
        Text(label, fontSize = 10.5.sp, color = Color.White.copy(alpha = 0.75f), maxLines = 1, overflow = TextOverflow.Ellipsis)
        LtrText(value, fontSize = 14.sp, fontWeight = FontWeight.Bold, color = Color.White)
    }
}

@Composable
private fun ProductRow(item: SoldProduct, isAr: Boolean, onClick: () -> Unit) {
    val c = LocalNsColors.current
    Surface(
        shape = RoundedCornerShape(16.dp),
        color = c.card,
        border = BorderStroke(1.dp, c.border),
        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).clickable(onClick = onClick)
    ) {
        Row(modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(modifier = Modifier.size(40.dp).clip(RoundedCornerShape(12.dp)).background(c.accent), contentAlignment = Alignment.Center) {
                Icon(LucideIcons.Package, contentDescription = null, tint = c.primary, modifier = Modifier.size(18.dp))
            }
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(item.name, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold, color = c.foreground, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Text(
                    listOfNotNull(item.code, tr("${item.customers} عميل", "${item.customers} customers")).joinToString(" · "),
                    fontSize = 11.5.sp, color = c.mutedForeground, maxLines = 1, overflow = TextOverflow.Ellipsis
                )
            }
            LtrText(money(item.amount), fontSize = 13.sp, fontWeight = FontWeight.Bold, color = c.primary)
            Icon(
                if (isAr) Icons.AutoMirrored.Outlined.KeyboardArrowLeft else Icons.AutoMirrored.Outlined.KeyboardArrowRight,
                contentDescription = null, tint = c.mutedForeground, modifier = Modifier.size(18.dp)
            )
        }
    }
}

@Composable
private fun BuyerRow(rank: Int, row: ProductBuyer, isAr: Boolean) {
    val c = LocalNsColors.current
    val days = row.daysSince
    val recency = when {
        days == null -> c.mutedForeground
        days <= 60 -> c.success
        days <= 180 -> c.warning
        else -> c.destructive
    }
    Row(modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Box(modifier = Modifier.size(26.dp).clip(RoundedCornerShape(8.dp)).background(c.accent), contentAlignment = Alignment.Center) {
            Text(rank.toString(), fontSize = 11.sp, fontWeight = FontWeight.Bold, color = c.primary)
        }
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(row.name, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold, color = c.foreground, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Box(modifier = Modifier.size(7.dp).clip(CircleShape).background(recency))
                Text(
                    tr(
                        "آخر مرة ${shortDate(row.lastDate, true)}" + (days?.let { " (من $it يوم)" } ?: ""),
                        "Last ${shortDate(row.lastDate, false)}" + (days?.let { " ($it days ago)" } ?: "")
                    ),
                    fontSize = 11.5.sp, color = c.mutedForeground
                )
            }
            Text(tr("الكمية ${qty(row.qty)}", "Quantity ${qty(row.qty)}"), fontSize = 11.sp, color = c.mutedForeground)
        }
        LtrText(money(row.amount), fontSize = 14.sp, fontWeight = FontWeight.Bold, color = c.foreground)
    }
}
