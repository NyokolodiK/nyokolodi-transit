import { NextResponse } from "next/server";
import { clientIp, jsonError, readJsonObject } from "@/lib/corporate/http";
import { FixedWindowRateLimiter } from "@/lib/corporate/rate-limit";
import { requestCorporateMagicLink } from "@/lib/corporate/service";
import { normalizeCorporateEmail } from "@/lib/corporate/validation";

const limiter = new FixedWindowRateLimiter(8, 15 * 60 * 1000);

export async function POST(request: Request) {
  const parsed = await readJsonObject(request);
  if (!parsed.ok) return parsed.response;

  const email = normalizeCorporateEmail(
    typeof parsed.body.email === "string" ? parsed.body.email : ""
  );
  if (!email) return jsonError("Enter your work email address.", 400);

  const ip = clientIp(request);
  const ipCheck = limiter.check(`ip:${ip}`);
  if (!ipCheck.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: "Too many sign-in requests. Please try again shortly.",
        retryAfterSeconds: ipCheck.retryAfterSeconds,
      },
      {
        status: 429,
        headers: { "Retry-After": String(ipCheck.retryAfterSeconds) },
      }
    );
  }
  const emailCheck = limiter.check(`email:${email}`);
  if (!emailCheck.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: "Too many sign-in requests. Please try again shortly.",
        retryAfterSeconds: emailCheck.retryAfterSeconds,
      },
      {
        status: 429,
        headers: { "Retry-After": String(emailCheck.retryAfterSeconds) },
      }
    );
  }

  const result = await requestCorporateMagicLink({
    email,
    origin: new URL(request.url).origin,
  });
  if (!result.ok) return jsonError(result.error, result.status);

  // Always generic to avoid leaking which emails belong to accounts.
  return NextResponse.json({
    ok: true,
    message:
      "If that email belongs to a corporate account, a secure sign-in link is on its way.",
  });
}
