import { NextResponse } from "next/server";
import { loadPortalSession } from "@/lib/portal/service";
import { readBearerOrCookieToken } from "@/lib/portal/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const result = await loadPortalSession(readBearerOrCookieToken(request));
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({
    ok: true,
    booking: result.booking,
    requests: result.requests,
    expiresAt: result.claims.expiresAt,
  });
}
