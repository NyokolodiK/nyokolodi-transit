import { NextResponse } from "next/server";
import { readCorporateCookie } from "@/lib/corporate/security";
import { renderCorporateStatementHtml } from "@/lib/corporate/service";

export const dynamic = "force-dynamic";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const result = await renderCorporateStatementHtml({
    token: readCorporateCookie(request),
    period: searchParams.get("period"),
  });

  if (!result.ok) {
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"/><title>Statement unavailable</title><style>body{font-family:system-ui,sans-serif;padding:40px;color:#111827}div{max-width:480px;margin:0 auto;border:1px solid #d1fae5;border-radius:16px;padding:28px}</style></head><body><div><h1>Statement unavailable</h1><p>${escapeHtml(result.error)}</p></div></body></html>`;
    return new NextResponse(html, {
      status: result.status,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }

  return new NextResponse(result.html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Disposition": `inline; filename="${result.filename.replace(/[^a-zA-Z0-9._-]/g, "")}"`,
      "Cache-Control": "no-store",
    },
  });
}
