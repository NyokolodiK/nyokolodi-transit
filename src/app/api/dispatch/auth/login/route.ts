import { NextResponse } from "next/server";
import {
  createDispatchSessionToken,
  DISPATCH_COOKIE_NAME,
  DISPATCH_SESSION_SECONDS,
  isDispatchConfigured,
  verifyDispatchPassword,
} from "@/lib/dispatch/auth";
import { isDispatchLoginRateLimited } from "@/lib/dispatch/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return request.headers.get("x-real-ip") ?? "local";
}

export async function POST(request: Request) {
  if (isDispatchLoginRateLimited(clientKey(request))) {
    return NextResponse.json(
      { error: "Too many login attempts. Please wait a few minutes." },
      { status: 429 }
    );
  }
  if (!isDispatchConfigured()) {
    return NextResponse.json(
      {
        error:
          "Dispatch login is not configured. Set DISPATCH_ADMIN_PASSWORD and a session secret.",
      },
      { status: 503 }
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

  const password = typeof body.password === "string" ? body.password : "";
  if (!verifyDispatchPassword(password)) {
    return NextResponse.json({ error: "Incorrect password." }, { status: 401 });
  }

  const token = createDispatchSessionToken();
  if (!token) {
    return NextResponse.json(
      { error: "Dispatch session secret is not configured." },
      { status: 503 }
    );
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set({
    name: DISPATCH_COOKIE_NAME,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: DISPATCH_SESSION_SECONDS,
  });
  return response;
}
