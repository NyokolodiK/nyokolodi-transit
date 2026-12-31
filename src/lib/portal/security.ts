import { createHmac, timingSafeEqual } from "node:crypto";

export const PORTAL_COOKIE_NAME = "nyo_portal";
export const PORTAL_SESSION_SECONDS = 30 * 60;

export interface PortalTokenClaims {
  reference: string;
  expiresAt: number;
}

function signingSecret(
  env: Record<string, string | undefined>
): string | null {
  const secret =
    env.CONFIRMATION_SECRET?.trim() ||
    env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    "";
  return secret || null;
}

function signPayload(payload: string, secret: string): string {
  return createHmac("sha256", secret)
    .update(`portal:${payload}`)
    .digest("base64url");
}

function tokensMatch(expected: string, actual: string): boolean {
  const left = Buffer.from(expected, "utf8");
  const right = Buffer.from(actual, "utf8");
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

/**
 * Issues a short-lived, domain-separated portal session token bound to one
 * booking reference. It never contains customer PII or internal pricing.
 */
export function createPortalToken(
  reference: string,
  env: Record<string, string | undefined> = process.env,
  options: { now?: number; ttlSeconds?: number } = {}
): string | null {
  const secret = signingSecret(env);
  const trimmed = reference.trim();
  if (!secret || !trimmed) return null;
  const now = options.now ?? Date.now();
  const ttlSeconds = options.ttlSeconds ?? PORTAL_SESSION_SECONDS;
  const payload = Buffer.from(
    JSON.stringify({
      ref: trimmed,
      exp: Math.floor(now / 1000) + ttlSeconds,
    }),
    "utf8"
  ).toString("base64url");
  return `${payload}.${signPayload(payload, secret)}`;
}

export function verifyPortalToken(
  token: string,
  env: Record<string, string | undefined> = process.env,
  now: number = Date.now()
): PortalTokenClaims | null {
  const secret = signingSecret(env);
  if (!secret || !token) return null;
  const [payload, signature, ...rest] = token.split(".");
  if (!payload || !signature || rest.length > 0) return null;
  if (!tokensMatch(signPayload(payload, secret), signature)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    ) as { ref?: unknown; exp?: unknown };
    if (typeof parsed.ref !== "string" || typeof parsed.exp !== "number") {
      return null;
    }
    if (parsed.exp * 1000 <= now) return null;
    return { reference: parsed.ref, expiresAt: parsed.exp * 1000 };
  } catch {
    return null;
  }
}

export function readBearerOrCookieToken(
  request: Request
): string | null {
  const cookieHeader = request.headers.get("cookie") ?? "";
  for (const part of cookieHeader.split(";")) {
    const [name, ...value] = part.trim().split("=");
    if (name === PORTAL_COOKIE_NAME && value.length > 0) {
      return decodeURIComponent(value.join("="));
    }
  }
  return null;
}
