import { NextResponse } from "next/server";
import { readJsonObject } from "@/lib/corporate/http";
import { readCorporateCookie } from "@/lib/corporate/security";
import {
  createCorporateSavedRouteForSession,
  deleteCorporateSavedRouteForSession,
} from "@/lib/corporate/service";

export async function POST(request: Request) {
  const parsed = await readJsonObject(request);
  if (!parsed.ok) return parsed.response;
  const result = await createCorporateSavedRouteForSession({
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
    { ok: true, route: result.route },
    { status: result.status }
  );
}

export async function DELETE(request: Request) {
  const parsed = await readJsonObject(request);
  if (!parsed.ok) return parsed.response;
  const routeId =
    typeof parsed.body.routeId === "string" ? parsed.body.routeId.trim() : "";
  const result = await deleteCorporateSavedRouteForSession({
    token: readCorporateCookie(request),
    routeId,
  });
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.error },
      { status: result.status }
    );
  }
  return NextResponse.json({ ok: true });
}
