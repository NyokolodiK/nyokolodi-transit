import { createHmac, timingSafeEqual } from "node:crypto";
import type { CorporateMember } from "./types";

export const CORPORATE_COOKIE_NAME = "nyo_corp";
export const CORPORATE_MAGIC_LINK_SECONDS = 15 * 60;
export const CORPORATE_SESSION_SECONDS = 7 * 24 * 60 * 60;

export interface CorporateTokenClaims {
  memberId: string;
  accountId: string;
  email: string;
  expiresAt: number;
}

function envOf(env?: Record<string, string | undefined>) {
  return env ?? process.env;
}

function signingSecret(env: Record<string, string | undefined>): string | null {
  const secret =
    env.CORPORATE_SESSION_SECRET?.trim() ||
    env.CONFIRMATION_SECRET?.trim() ||
    env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    "";
  return secret || null;
}

function sign(scope: "magic" | "session", payload: string, secret: string) {
  return createHmac("sha256", secret)
    .update(`corporate:${scope}:${payload}`)
    .digest("base64url");
}

function tokensMatch(expected: string, actual: string): boolean {
  const left = Buffer.from(expected, "utf8");
  const right = Buffer.from(actual, "utf8");
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

function issueToken(
  scope: "magic" | "session",
  claims: Omit<CorporateTokenClaims, "expiresAt">,
  ttlSeconds: number,
  env: Record<string, string | undefined>,
  now: number
): string | null {
  const secret = signingSecret(env);
  if (!secret) return null;
  if (!claims.memberId || !claims.accountId || !claims.email) return null;
  const payload = Buffer.from(
    JSON.stringify({
      mid: claims.memberId,
      aid: claims.accountId,
      sub: claims.email.trim().toLowerCase(),
      exp: Math.floor(now / 1000) + ttlSeconds,
    }),
    "utf8"
  ).toString("base64url");
  return `${payload}.${sign(scope, payload, secret)}`;
}

function verifyToken(
  scope: "magic" | "session",
  token: string,
  env: Record<string, string | undefined>,
  now: number
): CorporateTokenClaims | null {
  const secret = signingSecret(env);
  if (!secret || !token) return null;
  const [payload, signature, ...rest] = token.split(".");
  if (!payload || !signature || rest.length > 0) return null;
  if (!tokensMatch(sign(scope, payload, secret), signature)) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    ) as { mid?: unknown; aid?: unknown; sub?: unknown; exp?: unknown };
    if (
      typeof parsed.mid !== "string" ||
      typeof parsed.aid !== "string" ||
      typeof parsed.sub !== "string" ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }
    if (parsed.exp * 1000 <= now) return null;
    return {
      memberId: parsed.mid,
      accountId: parsed.aid,
      email: parsed.sub,
      expiresAt: parsed.exp * 1000,
    };
  } catch {
    return null;
  }
}

export function createCorporateMagicLinkToken(
  claims: Omit<CorporateTokenClaims, "expiresAt">,
  env: Record<string, string | undefined> = process.env,
  options: { now?: number; ttlSeconds?: number } = {}
): string | null {
  return issueToken(
    "magic",
    claims,
    options.ttlSeconds ?? CORPORATE_MAGIC_LINK_SECONDS,
    envOf(env),
    options.now ?? Date.now()
  );
}

export function verifyCorporateMagicLinkToken(
  token: string,
  env: Record<string, string | undefined> = process.env,
  now: number = Date.now()
): CorporateTokenClaims | null {
  return verifyToken("magic", token, envOf(env), now);
}

export function createCorporateSessionToken(
  claims: Omit<CorporateTokenClaims, "expiresAt">,
  env: Record<string, string | undefined> = process.env,
  options: { now?: number; ttlSeconds?: number } = {}
): string | null {
  return issueToken(
    "session",
    claims,
    options.ttlSeconds ?? CORPORATE_SESSION_SECONDS,
    envOf(env),
    options.now ?? Date.now()
  );
}

export function verifyCorporateSessionToken(
  token: string | null | undefined,
  env: Record<string, string | undefined> = process.env,
  now: number = Date.now()
): CorporateTokenClaims | null {
  if (!token) return null;
  return verifyToken("session", token, envOf(env), now);
}

/** Issues a magic-link token for a member record using its canonical fields. */
export function tokenClaimsForMember(
  member: Pick<CorporateMember, "id" | "account_id" | "email">
): Omit<CorporateTokenClaims, "expiresAt"> {
  return {
    memberId: member.id,
    accountId: member.account_id,
    email: member.email.trim().toLowerCase(),
  };
}

export function readCorporateCookie(request: Request): string | null {
  const cookieHeader = request.headers.get("cookie") ?? "";
  for (const part of cookieHeader.split(";")) {
    const [name, ...value] = part.trim().split("=");
    if (name === CORPORATE_COOKIE_NAME && value.length > 0) {
      return decodeURIComponent(value.join("="));
    }
  }
  return null;
}

export function isCorporateAdminRequest(
  request: Request,
  env: Record<string, string | undefined> = process.env
): boolean {
  const expected =
    env.CORPORATE_ADMIN_TOKEN?.trim() ||
    env.CRON_SECRET?.trim() ||
    env.CONFIRMATION_SECRET?.trim() ||
    "";
  if (!expected) return false;
  const match = (request.headers.get("authorization") ?? "").match(
    /^Bearer\s+(.+)$/i
  );
  if (!match) return false;
  return tokensMatch(expected, match[1]!.trim());
}
