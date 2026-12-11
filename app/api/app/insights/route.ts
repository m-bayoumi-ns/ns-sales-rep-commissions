import { type NextRequest, NextResponse } from "next/server";
import { readBearerUser } from "@/lib/auth/bearer";
import { canAccessPage } from "@/lib/auth/permissions";
import { collectionsInsightFor, monthsSummaryFor, productBuyersFor, productSearchFor, salesInsightFor, saveCustomerNoteFor } from "@/lib/commissions/customer-service";

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Seller guidance for the native Android app (same as the website's Collections / Sales panels).
 *   GET  ?kind=collections|sales|months&rep=<key>   who to collect from first / who to sell to / each month's figures
 *   GET  ?kind=productSearch&rep=<key>&q=<text>     products the seller sold matching a name / code
 *   GET  ?kind=productBuyers&rep=<key>&product=<id> the seller's customers who bought it, with their last purchase
 *   POST { rep, partnerId, reason, note, promiseDate }   save the seller's note on a customer
 * Authenticated with `Authorization: Bearer <Supabase access token>`.
 */
export async function GET(request: NextRequest) {
  const user = await readBearerUser(request);
  if (!user) return json({ error: "signed_out" }, 401);
  if (!canAccessPage(user, "sales-commissions")) return json({ error: "no_access" }, 403);
  const rep = request.nextUrl.searchParams.get("rep") ?? "";
  const kind = request.nextUrl.searchParams.get("kind");
  const result =
    kind === "sales"
      ? await salesInsightFor(user, rep)
      : kind === "months"
        ? await monthsSummaryFor(user, rep)
        : kind === "productSearch"
          ? await productSearchFor(user, rep, request.nextUrl.searchParams.get("q") ?? "")
          : kind === "productBuyers"
            ? await productBuyersFor(user, rep, Number(request.nextUrl.searchParams.get("product")))
            : await collectionsInsightFor(user, rep);
  return result.ok ? json(result) : json({ error: "load_failed" }, 502);
}

export async function POST(request: NextRequest) {
  const user = await readBearerUser(request);
  if (!user) return json({ error: "signed_out" }, 401);
  if (!canAccessPage(user, "sales-commissions")) return json({ error: "no_access" }, 403);
  const body = (await request.json().catch(() => null)) as { rep?: unknown; partnerId?: unknown; reason?: unknown; note?: unknown; promiseDate?: unknown } | null;
  const result = await saveCustomerNoteFor(user, String(body?.rep ?? ""), Number(body?.partnerId), {
    reason: typeof body?.reason === "string" && body.reason ? body.reason : null,
    note: typeof body?.note === "string" ? body.note : "",
    promiseDate: typeof body?.promiseDate === "string" && body.promiseDate ? body.promiseDate : null,
  });
  return result.ok ? json(result) : json({ error: "save_failed" }, 400);
}
