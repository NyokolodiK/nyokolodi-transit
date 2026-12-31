import { NextResponse } from "next/server";
import { renderPortalInvoice } from "@/lib/portal/service";
import { readBearerOrCookieToken } from "@/lib/portal/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const result = await renderPortalInvoice(readBearerOrCookieToken(request));
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return new NextResponse(result.html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Disposition": `inline; filename="${result.filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
