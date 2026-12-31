import { NextResponse } from "next/server";
import { lookupPortalBooking } from "@/lib/portal/service";
import {
  isPortalLookupRateLimited,
} from "@/lib/portal/rate-limit";
import {
  PORTAL_COOKIE_NAME,
  PORTAL_SESSION_SECONDS,
} from "@/lib/portal/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return request.headers.get("x-real-ip") ?? "local";
}

export async function POST(request: Request) {
  if (isPortalLookupRateLimited(clientKey(request))) {
    return NextResponse.json(
      { error: "Too many lookup attempts. Please wait a minute and try again." },
      { status: 429 }
    );
  }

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

  const result = await lookupPortalBooking({
    reference: typeof body.reference === "string" ? body.reference : "",
    contact: typeof body.contact === "string" ? body.contact : "",
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  const response = NextResponse.json({ ok: true, booking: result.booking });
  response.cookies.set({
    name: PORTAL_COOKIE_NAME,
    value: result.token,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: PORTAL_SESSION_SECONDS,
  });
  return response;
}
