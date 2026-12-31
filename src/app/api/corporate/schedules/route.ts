import { NextResponse } from "next/server";
import { readJsonObject } from "@/lib/corporate/http";
import { readCorporateCookie } from "@/lib/corporate/security";
import {
  createCorporateRecurringForSession,
  updateCorporateRecurringStatusForSession,
} from "@/lib/corporate/service";

export async function POST(request: Request) {
  const parsed = await readJsonObject(request);
  if (!parsed.ok) return parsed.response;
  const result = await createCorporateRecurringForSession({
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
    { ok: true, schedule: result.schedule },
    { status: result.status }
  );
}

export async function PATCH(request: Request) {
  const parsed = await readJsonObject(request);
  if (!parsed.ok) return parsed.response;
  const scheduleId =
    typeof parsed.body.scheduleId === "string"
      ? parsed.body.scheduleId.trim()
      : "";
  const result = await updateCorporateRecurringStatusForSession({
    token: readCorporateCookie(request),
    scheduleId,
    status:
      typeof parsed.body.status === "string" ? parsed.body.status : undefined,
  });
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.error },
      { status: result.status }
    );
  }
  return NextResponse.json({ ok: true, schedule: result.schedule });
}
