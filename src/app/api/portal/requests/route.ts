import { NextResponse } from "next/server";
import { sendPortalChangeRequest } from "@/lib/email";
import { submitPortalChangeRequest } from "@/lib/portal/service";
import { readBearerOrCookieToken } from "@/lib/portal/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const result = await submitPortalChangeRequest(
    {
      token: readBearerOrCookieToken(request),
      type: typeof body.type === "string" ? body.type : "",
      requestedDate:
        typeof body.requestedDate === "string" ? body.requestedDate : "",
      requestedTime:
        typeof body.requestedTime === "string" ? body.requestedTime : "",
      reason: typeof body.reason === "string" ? body.reason : "",
    },
    { notifyStaff: sendPortalChangeRequest }
  );

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json(
    {
      ok: true,
      request: result.request,
      staffNotified: result.staffNotified,
      ...(result.notificationError
        ? { notificationError: result.notificationError }
        : {}),
    },
    { status: result.status }
  );
}
