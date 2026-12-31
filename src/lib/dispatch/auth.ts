import { createHmac, timingSafeEqual } from "node:crypto";

export const DISPATCH_COOKIE_NAME = "nyo_dispatch";
export const DISPATCH_SESSION_SECONDS = 12 * 60 * 60;

export interface DispatchSessionClaims {
  role: "dispatch";
  expiresAt: number;
}

function envOf(env?: Record<string, string | undefined>) {
  return env ?? process.env;
}

function signingSecret(env: Record<string, string | undefined>): string | null {
  const secret =
    env.DISPATCH_SESSION_SECRET?.trim() ||
    env.CONFIRMATION_SECRET?.trim() ||
    env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    "";
  return secret || null;
}

export function isDispatchConfigured(
  env: Record<string, string | undefined> = process.env
): boolean {
  return Boolean(env.DISPATCH_ADMIN_PASSWORD?.trim() && signingSecret(env));
}

export function verifyDispatchPassword(
  input: string,
  env: Record<string, string | undefined> = process.env
): boolean {
  const expected = env.DISPATCH_ADMIN_PASSWORD?.trim() ?? "";
  if (!expected || !input) return false;
  const left = Buffer.from(expected, "utf8");
  const right = Buffer.from(input, "utf8");
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret)
    .update(`dispatch:${payload}`)
    .digest("base64url");
}

export function createDispatchSessionToken(
  env: Record<string, string | undefined> = process.env,
  options: { now?: number; ttlSeconds?: number } = {}
): string | null {
  const secret = signingSecret(env);
  if (!secret) return null;
  const now = options.now ?? Date.now();
  const ttlSeconds = options.ttlSeconds ?? DISPATCH_SESSION_SECONDS;
  const payload = Buffer.from(
    JSON.stringify({
      role: "dispatch",
      exp: Math.floor(now / 1000) + ttlSeconds,
    }),
    "utf8"
  ).toString("base64url");
  return `${payload}.${sign(payload, secret)}`;
}

export function verifyDispatchSessionToken(
  token: string | null | undefined,
  env: Record<string, string | undefined> = process.env,
  now: number = Date.now()
): DispatchSessionClaims | null {
  const secret = signingSecret(env);
  if (!secret || !token) return null;
  const [payload, signature, ...rest] = token.split(".");
  if (!payload || !signature || rest.length > 0) return null;
  const expected = Buffer.from(sign(payload, secret), "utf8");
  const actual = Buffer.from(signature, "utf8");
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    ) as { role?: unknown; exp?: unknown };
    if (parsed.role !== "dispatch" || typeof parsed.exp !== "number") return null;
    if (parsed.exp * 1000 <= now) return null;
    return { role: "dispatch", expiresAt: parsed.exp * 1000 };
  } catch {
    return null;
  }
}

export function readDispatchCookie(request: Request): string | null {
  const cookieHeader = request.headers.get("cookie") ?? "";
  for (const part of cookieHeader.split(";")) {
    const [name, ...value] = part.trim().split("=");
    if (name === DISPATCH_COOKIE_NAME && value.length > 0) {
      return decodeURIComponent(value.join("="));
    }
  }
  return null;
}

export function isDispatchRequestAuthorized(
  request: Request,
  env: Record<string, string | undefined> = process.env
): boolean {
  return Boolean(
    verifyDispatchSessionToken(readDispatchCookie(request), env, Date.now())
  );
}
