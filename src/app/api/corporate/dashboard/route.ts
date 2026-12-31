import { NextResponse } from "next/server";
import { readCorporateCookie } from "@/lib/corporate/security";
import { getCorporateDashboard } from "@/lib/corporate/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const result = await getCorporateDashboard(readCorporateCookie(request));
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.error },
      { status: result.status }
    );
  }
  return NextResponse.json({ ok: true, data: result.data });
}
