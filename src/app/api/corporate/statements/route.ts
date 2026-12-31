import { NextResponse } from "next/server";
import { readJsonObject } from "@/lib/corporate/http";
import { readCorporateCookie } from "@/lib/corporate/security";
import {
  getCorporateStatement,
  issueCorporateStatement,
} from "@/lib/corporate/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const result = await getCorporateStatement({
    token: readCorporateCookie(request),
    period: searchParams.get("period"),
  });
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.error },
      { status: result.status }
    );
  }
  return NextResponse.json({
    ok: true,
    period: result.period,
    periodLabel: result.periodLabel,
    statement: result.statement,
    invoice: result.invoice,
  });
}

export async function POST(request: Request) {
  const parsed = await readJsonObject(request);
  if (!parsed.ok) return parsed.response;
  const result = await issueCorporateStatement({
    token: readCorporateCookie(request),
    period:
      typeof parsed.body.period === "string" ? parsed.body.period : undefined,
  });
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.error },
      { status: result.status }
    );
  }
  return NextResponse.json({
    ok: true,
    period: result.period,
    statement: result.statement,
    invoice: result.invoice,
  });
}
