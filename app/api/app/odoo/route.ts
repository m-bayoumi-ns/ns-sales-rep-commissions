import { type NextRequest, NextResponse } from "next/server";
import { readBearerUser } from "@/lib/auth/bearer";

/** The Odoo portal the sellers sign in to (their own Odoo user), shown inside the Android app's "Odoo" section. */
const PORTAL_URL = (process.env.ODOO_PORTAL_URL || "https://dev11-pcp-nagibselim-v17.odoo.com").replace(/\/+$/, "");

export async function GET(request: NextRequest) {
  const user = await readBearerUser(request);
  if (!user) return NextResponse.json({ error: "signed_out" }, { status: 401 });
  return NextResponse.json({ url: PORTAL_URL }, { headers: { "Cache-Control": "no-store" } });
}
