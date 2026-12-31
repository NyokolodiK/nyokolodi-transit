import { NextResponse } from "next/server";
import { readJsonObject } from "@/lib/corporate/http";
import { readCorporateCookie } from "@/lib/corporate/security";
import { createCorporateCostCentreForSession } from "@/lib/corporate/service";

export async function POST(request: Request) {
  const parsed = await readJsonObject(request);
  if (!parsed.ok) return parsed.response;
  const result = await createCorporateCostCentreForSession({
    token: readCorporateCookie(request),
    ...parsed.body,
  });
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.error },
      { status: result.status }
    );
  }
  return NextResponse.json(
    { ok: true, costCentre: result.costCentre },
    { status: result.status }
  );
}
