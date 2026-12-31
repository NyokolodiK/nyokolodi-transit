import { processNotification } from "../booking-intake";
import {
  normalizeService,
  resolveFare,
  SERVICE_LABELS,
} from "../booking";
import { computeTripDistances, isDistanceServiceConfigured } from "../distance";
import { sendCorporateMagicLinkEmail, type SendResult } from "../email";
import type { BookingNotification } from "../notification";
import { findRouteForTrip } from "../routes";
import { buildStatementHtml, buildInvoiceNumber, buildStatement, periodBounds, periodLabel, type CorporateStatement } from "./statements";
import {
  CORPORATE_MAGIC_LINK_SECONDS,
  createCorporateMagicLinkToken,
  createCorporateSessionToken,
  readCorporateCookie,
  tokenClaimsForMember,
  verifyCorporateMagicLinkToken,
  verifyCorporateSessionToken,
} from "./security";
import {
  createCorporateAccount,
  createCorporateCostCentre,
  createCorporateMember,
  createCorporateRecurringSchedule,
  createCorporateSavedRoute,
  deleteCorporateSavedRoute,
  findCorporateMembershipsByEmail,
  getCorporateAccount,
  getCorporateInvoice,
  getCorporateMember,
  listCorporateBookings,
  listCorporateCostCentres,
  listCorporateInvoices,
  listCorporateMembers,
  listCorporateRecurringSchedules,
  listCorporateSavedRoutes,
  markCorporateMemberAccepted,
  updateCorporateRecurringStatus,
  upsertCorporateInvoice,
  type CorporateStoreOptions,
} from "./store";
import {
  canBook,
  canManageAccount,
  toCorporateBookingSummary,
  type CorporateAccount,
  type CorporateBookingSummary,
  type CorporateCostCentre,
  type CorporateInvoice,
  type CorporateMember,
  type CorporateRecurringSchedule,
  type CorporateSavedRoute,
  type RecurringScheduleStatus,
} from "./types";
import {
  defaultBillingPeriod,
  isValidPeriod,
  isValidEmail,
  normalizeCorporateEmail,
  validateAccountInput,
  validateCorporateBookingInput,
  validateCostCentreInput,
  validateMemberInput,
  validateRecurringInput,
  validateSavedRouteInput,
} from "./validation";

type DistanceResolution =
  | {
      ok: true;
      tripKm: number;
      hubToPickupKm?: number;
      dropoffToHubKm?: number;
      needsManualConfirmation?: boolean;
    }
  | { ok: false; error?: string; configured?: boolean };

export interface CorporateServiceOptions extends CorporateStoreOptions {
  now?: Date;
  sendMagicLinkEmail?: (input: {
    to: string;
    name: string;
    accountName: string;
    magicUrl: string;
    expiresMinutes: number;
  }) => Promise<SendResult>;
  processBooking?: (payload: BookingNotification) => Promise<{
    ok: boolean;
    error?: string;
    notificationSent?: boolean;
    confirmationSent?: boolean;
  }>;
  resolveDistances?: (input: {
    pickup: string;
    dropoff: string;
  }) => Promise<DistanceResolution>;
  referenceGenerator?: () => string;
}

function envOf(options?: CorporateServiceOptions) {
  return options?.env ?? process.env;
}

function nowOf(options?: CorporateServiceOptions): Date {
  return options?.now ?? new Date();
}

function siteBaseUrl(
  options?: CorporateServiceOptions,
  origin?: string
): string {
  const envValue = envOf(options).NEXT_PUBLIC_SITE_URL?.trim();
  const candidate =
    envValue ||
    (origin && /^https?:\/\//i.test(origin) ? origin : "") ||
    "https://nyokolodi-transit.co.za";
  return candidate.replace(/\/+$/, "");
}

export interface AuthenticatedCorporateSession {
  claims: {
    memberId: string;
    accountId: string;
    email: string;
    expiresAt: number;
  };
  account: CorporateAccount;
  member: CorporateMember;
}

export type CorporateAuthResult =
  | ({ ok: true; status: 200 } & AuthenticatedCorporateSession)
  | { ok: false; status: number; error: string };

async function authenticate(
  token: string | null | undefined,
  options: CorporateServiceOptions
): Promise<CorporateAuthResult> {
  const claims = verifyCorporateSessionToken(
    token,
    envOf(options),
    nowOf(options).getTime()
  );
  if (!claims) {
    return {
      ok: false,
      status: 401,
      error: "Your corporate session has expired. Please sign in again.",
    };
  }
  const [memberResult, accountResult] = await Promise.all([
    getCorporateMember(claims.memberId, options),
    getCorporateAccount(claims.accountId, options),
  ]);
  if (!memberResult.ok) {
    return { ok: false, status: 502, error: memberResult.error || "Could not load member." };
  }
  if (!accountResult.ok) {
    return { ok: false, status: 502, error: accountResult.error || "Could not load account." };
  }
  const member = memberResult.data;
  const account = accountResult.data;
  if (
    !member ||
    !account ||
    member.account_id !== account.id ||
    normalizeCorporateEmail(member.email) !== normalizeCorporateEmail(claims.email)
  ) {
    return { ok: false, status: 401, error: "Corporate session is no longer valid." };
  }
  if (account.status !== "active") {
    return { ok: false, status: 403, error: "This corporate account is suspended." };
  }
  return { ok: true, status: 200, claims, account, member };
}

export async function requestCorporateMagicLink(
  input: { email?: string; origin?: string },
  options: CorporateServiceOptions = {}
): Promise<
  | { ok: true; status: 200; sent: number }
  | { ok: false; status: number; error: string }
> {
  const email = normalizeCorporateEmail(input.email);
  if (!isValidEmail(email)) {
    return { ok: false, status: 400, error: "Enter a valid email address." };
  }
  const memberships = await findCorporateMembershipsByEmail(email, options);
  if (!memberships.ok) {
    return {
      ok: false,
      status: 502,
      error: memberships.error || "Could not look up your account.",
    };
  }
  if (!memberships.data || memberships.data.length === 0) {
    // Generic success prevents account/email enumeration.
    return { ok: true, status: 200, sent: 0 };
  }

  const baseUrl = siteBaseUrl(options, input.origin);
  const now = nowOf(options);
  const sender =
    options.sendMagicLinkEmail ??
    ((payload: {
      to: string;
      name: string;
      accountName: string;
      magicUrl: string;
      expiresMinutes: number;
    }) => sendCorporateMagicLinkEmail(payload));
  let sent = 0;
  for (const member of memberships.data) {
    const accountResult = await getCorporateAccount(member.account_id, options);
    if (!accountResult.ok || !accountResult.data) continue;
    if (accountResult.data.status !== "active") continue;
    const token = createCorporateMagicLinkToken(
      tokenClaimsForMember(member),
      envOf(options),
      { now: now.getTime() }
    );
    if (!token) continue;
    const magicUrl = `${baseUrl}/api/corporate/auth/verify?token=${encodeURIComponent(
      token
    )}`;
    try {
      const result = await sender({
        to: member.email,
        name: member.name,
        accountName: accountResult.data.name,
        magicUrl,
        expiresMinutes: Math.round(CORPORATE_MAGIC_LINK_SECONDS / 60),
      });
      if (result.ok) sent += 1;
    } catch {
      // Swallow provider errors so callers keep the generic response.
    }
  }
  return { ok: true, status: 200, sent };
}

export async function verifyCorporateMagicLink(
  input: { token?: string | null },
  options: CorporateServiceOptions = {}
): Promise<
  | {
      ok: true;
      status: 200;
      sessionToken: string;
      account: CorporateAccount;
      member: CorporateMember;
    }
  | { ok: false; status: number; error: string }
> {
  const claims = verifyCorporateMagicLinkToken(
    input.token ?? "",
    envOf(options),
    nowOf(options).getTime()
  );
  if (!claims) {
    return {
      ok: false,
      status: 401,
      error: "This sign-in link is invalid or has expired. Request a new one.",
    };
  }
  const [memberResult, accountResult] = await Promise.all([
    getCorporateMember(claims.memberId, options),
    getCorporateAccount(claims.accountId, options),
  ]);
  if (!memberResult.ok || !accountResult.ok) {
    return {
      ok: false,
      status: 502,
      error: memberResult.error || accountResult.error || "Could not load account.",
    };
  }
  let member = memberResult.data;
  const account = accountResult.data;
  if (
    !member ||
    !account ||
    member.account_id !== account.id ||
    normalizeCorporateEmail(member.email) !== normalizeCorporateEmail(claims.email)
  ) {
    return { ok: false, status: 401, error: "This sign-in link is no longer valid." };
  }
  if (account.status !== "active") {
    return { ok: false, status: 403, error: "This corporate account is suspended." };
  }

  const sessionToken = createCorporateSessionToken(
    tokenClaimsForMember(member),
    envOf(options),
    { now: nowOf(options).getTime() }
  );
  if (!sessionToken) {
    return {
      ok: false,
      status: 503,
      error: "Corporate login is not configured (missing signing secret).",
    };
  }
  if (!member.accepted_at) {
    const acceptedAt = nowOf(options).toISOString();
    const accepted = await markCorporateMemberAccepted(member.id, acceptedAt, options);
    if (accepted.ok) member = { ...member, accepted_at: acceptedAt };
  }
  return { ok: true, status: 200, sessionToken, account, member };
}

export async function loadCorporateSession(
  token: string | null | undefined,
  options: CorporateServiceOptions = {}
): Promise<CorporateAuthResult> {
  return authenticate(token, options);
}

export function readCorporateRequestToken(request: Request): string | null {
  return readCorporateCookie(request);
}

export interface CorporateDashboardData {
  account: CorporateAccount;
  member: CorporateMember;
  members: CorporateMember[];
  savedRoutes: CorporateSavedRoute[];
  costCentres: CorporateCostCentre[];
  recurringSchedules: CorporateRecurringSchedule[];
  recentBookings: CorporateBookingSummary[];
  invoices: CorporateInvoice[];
}

export async function getCorporateDashboard(
  token: string | null | undefined,
  options: CorporateServiceOptions = {}
): Promise<
  | { ok: true; status: 200; data: CorporateDashboardData }
  | { ok: false; status: number; error: string }
> {
  const session = await authenticate(token, options);
  if (!session.ok) return session;
  const accountId = session.account.id;
  const [members, routes, costCentres, recurring, bookings, invoices] =
    await Promise.all([
      listCorporateMembers(accountId, options),
      listCorporateSavedRoutes(accountId, options),
      listCorporateCostCentres(accountId, options),
      listCorporateRecurringSchedules(accountId, options),
      listCorporateBookings(accountId, { ...options, limit: 25 }),
      listCorporateInvoices(accountId, options),
    ]);
  const failure = [members, routes, costCentres, recurring, bookings, invoices].find(
    (result) => !result.ok
  );
  if (failure && !failure.ok) {
    return {
      ok: false,
      status: 502,
      error: failure.error || "Could not load corporate dashboard.",
    };
  }
  return {
    ok: true,
    status: 200,
    data: {
      account: session.account,
      member: session.member,
      members: members.ok ? members.data ?? [] : [],
      savedRoutes: routes.ok ? routes.data ?? [] : [],
      costCentres: costCentres.ok ? costCentres.data ?? [] : [],
      recurringSchedules: recurring.ok ? recurring.data ?? [] : [],
      recentBookings: bookings.ok
        ? (bookings.data ?? []).map(toCorporateBookingSummary)
        : [],
      invoices: invoices.ok ? invoices.data ?? [] : [],
    },
  };
}

export async function bootstrapCorporateAccount(
  raw: Record<string, unknown>,
  options: CorporateServiceOptions = {}
): Promise<
  | {
      ok: true;
      status: 201;
      account: CorporateAccount;
      admin?: CorporateMember;
      inviteSent?: boolean;
    }
  | { ok: false; status: number; error: string }
> {
  const validated = validateAccountInput(raw);
  if (!validated.ok) return { ok: false, status: 400, error: validated.error };

  let adminInput:
    | { email: string; name: string; role: "admin" }
    | undefined;
  const adminEmail = normalizeCorporateEmail(
    typeof raw.adminEmail === "string" ? raw.adminEmail : ""
  );
  if (adminEmail) {
    const validatedMember = validateMemberInput({
      email: adminEmail,
      name: raw.adminName ?? raw.name,
      role: "admin",
    });
    if (!validatedMember.ok) {
      return { ok: false, status: 400, error: validatedMember.error };
    }
    adminInput = {
      email: validatedMember.value.email,
      name: validatedMember.value.name,
      role: "admin",
    };
  }

  const accountResult = await createCorporateAccount(validated.value, options);
  if (!accountResult.ok || !accountResult.data) {
    return {
      ok: false,
      status: 502,
      error: accountResult.error || "Could not create corporate account.",
    };
  }
  let admin: CorporateMember | undefined;
  let inviteSent = false;
  if (adminInput) {
    const memberResult = await createCorporateMember(
      {
        ...adminInput,
        account_id: accountResult.data.id,
        invited_at: nowOf(options).toISOString(),
      },
      options
    );
    if (!memberResult.ok || !memberResult.data) {
      return {
        ok: false,
        status: 502,
        error: memberResult.error || "Account created, but admin member failed.",
      };
    }
    admin = memberResult.data;
    const invite = await requestCorporateMagicLink(
      { email: admin.email },
      options
    );
    inviteSent = invite.ok && invite.sent > 0;
  }
  return {
    ok: true,
    status: 201,
    account: accountResult.data,
    ...(admin ? { admin } : {}),
    ...(admin ? { inviteSent } : {}),
  };
}

export async function addCorporateMember(
  input: { token?: string | null } & Record<string, unknown>,
  options: CorporateServiceOptions = {}
): Promise<
  | { ok: true; status: 201; member: CorporateMember; inviteSent: boolean }
  | { ok: false; status: number; error: string }
> {
  const session = await authenticate(input.token, options);
  if (!session.ok) return session;
  if (!canManageAccount(session.member.role)) {
    return { ok: false, status: 403, error: "Only account admins can add members." };
  }
  const validated = validateMemberInput(input);
  if (!validated.ok) return { ok: false, status: 400, error: validated.error };
  const created = await createCorporateMember(
    {
      ...validated.value,
      account_id: session.account.id,
      invited_at: nowOf(options).toISOString(),
    },
    options
  );
  if (!created.ok || !created.data) {
    return {
      ok: false,
      status: 409,
      error:
        created.error?.includes("duplicate") || created.error?.includes("409")
          ? "A member with that email already exists on this account."
          : created.error || "Could not add member.",
    };
  }
  const invite = await requestCorporateMagicLink(
    { email: validated.value.email },
    options
  );
  return {
    ok: true,
    status: 201,
    member: created.data,
    inviteSent: invite.ok && invite.sent > 0,
  };
}

async function assertCostCentreBelongsToAccount(
  accountId: string,
  costCentreId: string | null | undefined,
  options: CorporateServiceOptions
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  if (!costCentreId) return { ok: true };
  const result = await listCorporateCostCentres(accountId, options);
  if (!result.ok) {
    return { ok: false, status: 502, error: result.error || "Could not load cost centres." };
  }
  const found = result.data?.find(
    (centre) => centre.id === costCentreId && centre.active
  );
  if (!found) {
    return { ok: false, status: 400, error: "Choose an active cost centre on this account." };
  }
  return { ok: true };
}

export async function createCorporateSavedRouteForSession(
  input: { token?: string | null } & Record<string, unknown>,
  options: CorporateServiceOptions = {}
): Promise<
  | { ok: true; status: 201; route: CorporateSavedRoute }
  | { ok: false; status: number; error: string }
> {
  const session = await authenticate(input.token, options);
  if (!session.ok) return session;
  if (!canBook(session.member.role)) {
    return { ok: false, status: 403, error: "You do not have permission to manage routes." };
  }
  const validated = validateSavedRouteInput(input);
  if (!validated.ok) return { ok: false, status: 400, error: validated.error };
  const costCentre = await assertCostCentreBelongsToAccount(
    session.account.id,
    validated.value.costCentreId,
    options
  );
  if (!costCentre.ok) return costCentre;
  const created = await createCorporateSavedRoute(
    session.account.id,
    validated.value,
    options
  );
  if (!created.ok || !created.data) {
    return {
      ok: false,
      status: 502,
      error: created.error || "Could not save route.",
    };
  }
  return { ok: true, status: 201, route: created.data };
}

export async function deleteCorporateSavedRouteForSession(
  input: { token?: string | null; routeId: string },
  options: CorporateServiceOptions = {}
): Promise<{ ok: true; status: 200 } | { ok: false; status: number; error: string }> {
  const session = await authenticate(input.token, options);
  if (!session.ok) return session;
  if (!canBook(session.member.role)) {
    return { ok: false, status: 403, error: "You do not have permission to manage routes." };
  }
  if (!input.routeId) {
    return { ok: false, status: 400, error: "Route id is required." };
  }
  const removed = await deleteCorporateSavedRoute(
    session.account.id,
    input.routeId,
    options
  );
  if (!removed.ok) {
    return { ok: false, status: 502, error: removed.error || "Could not delete route." };
  }
  if (!removed.data) {
    return { ok: false, status: 404, error: "Saved route not found." };
  }
  return { ok: true, status: 200 };
}

export async function createCorporateCostCentreForSession(
  input: { token?: string | null } & Record<string, unknown>,
  options: CorporateServiceOptions = {}
): Promise<
  | { ok: true; status: 201; costCentre: CorporateCostCentre }
  | { ok: false; status: number; error: string }
> {
  const session = await authenticate(input.token, options);
  if (!session.ok) return session;
  if (!canManageAccount(session.member.role)) {
    return { ok: false, status: 403, error: "Only account admins can add cost centres." };
  }
  const validated = validateCostCentreInput(input);
  if (!validated.ok) return { ok: false, status: 400, error: validated.error };
  const created = await createCorporateCostCentre(
    session.account.id,
    validated.value,
    options
  );
  if (!created.ok || !created.data) {
    const duplicate =
      created.error?.includes("duplicate") || created.error?.includes("409");
    return {
      ok: false,
      status: duplicate ? 409 : 502,
      error: duplicate
        ? "A cost centre with that code already exists."
        : created.error || "Could not add cost centre.",
    };
  }
  return { ok: true, status: 201, costCentre: created.data };
}

export async function createCorporateRecurringForSession(
  input: { token?: string | null } & Record<string, unknown>,
  options: CorporateServiceOptions = {}
): Promise<
  | { ok: true; status: 201; schedule: CorporateRecurringSchedule }
  | { ok: false; status: number; error: string }
> {
  const session = await authenticate(input.token, options);
  if (!session.ok) return session;
  if (!canBook(session.member.role)) {
    return { ok: false, status: 403, error: "You do not have permission to manage schedules." };
  }
  const validated = validateRecurringInput(input);
  if (!validated.ok) return { ok: false, status: 400, error: validated.error };
  const costCentre = await assertCostCentreBelongsToAccount(
    session.account.id,
    validated.value.costCentreId,
    options
  );
  if (!costCentre.ok) return costCentre;
  if (validated.value.savedRouteId) {
    const routes = await listCorporateSavedRoutes(session.account.id, options);
    if (!routes.ok) {
      return { ok: false, status: 502, error: routes.error || "Could not load saved routes." };
    }
    if (!routes.data?.some((route) => route.id === validated.value.savedRouteId)) {
      return { ok: false, status: 400, error: "Saved route not found on this account." };
    }
  }
  const created = await createCorporateRecurringSchedule(
    session.account.id,
    validated.value,
    session.member.email,
    options
  );
  if (!created.ok || !created.data) {
    return {
      ok: false,
      status: 502,
      error: created.error || "Could not create recurring schedule.",
    };
  }
  return { ok: true, status: 201, schedule: created.data };
}

export async function updateCorporateRecurringStatusForSession(
  input: {
    token?: string | null;
    scheduleId: string;
    status?: string;
  },
  options: CorporateServiceOptions = {}
): Promise<
  | { ok: true; status: 200; schedule: CorporateRecurringSchedule }
  | { ok: false; status: number; error: string }
> {
  const session = await authenticate(input.token, options);
  if (!session.ok) return session;
  if (!canBook(session.member.role)) {
    return { ok: false, status: 403, error: "You do not have permission to manage schedules." };
  }
  if (input.status !== "active" && input.status !== "paused") {
    return { ok: false, status: 400, error: "Status must be active or paused." };
  }
  if (!input.scheduleId) {
    return { ok: false, status: 400, error: "Schedule id is required." };
  }
  const updated = await updateCorporateRecurringStatus(
    session.account.id,
    input.scheduleId,
    input.status as RecurringScheduleStatus,
    options
  );
  if (!updated.ok) {
    return { ok: false, status: 502, error: updated.error || "Could not update schedule." };
  }
  if (!updated.data) {
    return { ok: false, status: 404, error: "Recurring schedule not found." };
  }
  return { ok: true, status: 200, schedule: updated.data };
}

async function loadStatementData(
  input: { token?: string | null; period?: string | null },
  options: CorporateServiceOptions
): Promise<
  | {
      ok: true;
      session: AuthenticatedCorporateSession;
      period: string;
      statement: CorporateStatement;
      invoice: CorporateInvoice | null;
      costCentres: CorporateCostCentre[];
    }
  | { ok: false; status: number; error: string }
> {
  const session = await authenticate(input.token, options);
  if (!session.ok) return session;
  const period = (input.period ?? "").trim() || defaultBillingPeriod(nowOf(options));
  if (!isValidPeriod(period)) {
    return { ok: false, status: 400, error: "Period must be YYYY-MM." };
  }
  const [bookings, costCentres, invoice] = await Promise.all([
    listCorporateBookings(session.account.id, { ...options, period, limit: 500 }),
    listCorporateCostCentres(session.account.id, options),
    getCorporateInvoice(session.account.id, period, options),
  ]);
  if (!bookings.ok) {
    return { ok: false, status: 502, error: bookings.error || "Could not load bookings." };
  }
  if (!costCentres.ok) {
    return { ok: false, status: 502, error: costCentres.error || "Could not load cost centres." };
  }
  if (!invoice.ok) {
    return { ok: false, status: 502, error: invoice.error || "Could not load invoice." };
  }
  const statement = buildStatement({
    account: session.account,
    bookings: bookings.data ?? [],
    costCentres: costCentres.data ?? [],
    period,
    generatedAt: nowOf(options),
  });
  return {
    ok: true,
    session,
    period,
    statement,
    invoice: invoice.data ?? null,
    costCentres: costCentres.data ?? [],
  };
}

export async function getCorporateStatement(
  input: { token?: string | null; period?: string | null },
  options: CorporateServiceOptions = {}
): Promise<
  | {
      ok: true;
      status: 200;
      period: string;
      periodLabel: string;
      statement: CorporateStatement;
      invoice: CorporateInvoice | null;
    }
  | { ok: false; status: number; error: string }
> {
  const loaded = await loadStatementData(input, options);
  if (!loaded.ok) return loaded;
  return {
    ok: true,
    status: 200,
    period: loaded.period,
    periodLabel: periodLabel(loaded.period),
    statement: loaded.statement,
    invoice: loaded.invoice,
  };
}

export async function issueCorporateStatement(
  input: { token?: string | null; period?: string | null },
  options: CorporateServiceOptions = {}
): Promise<
  | {
      ok: true;
      status: 200;
      period: string;
      statement: CorporateStatement;
      invoice: CorporateInvoice;
    }
  | { ok: false; status: number; error: string }
> {
  const loaded = await loadStatementData(input, options);
  if (!loaded.ok) return loaded;
  if (!canManageAccount(loaded.session.member.role)) {
    return { ok: false, status: 403, error: "Only account admins can issue invoices." };
  }
  if (loaded.invoice?.status === "paid") {
    return { ok: false, status: 409, error: "This invoice is already marked paid." };
  }
  const now = nowOf(options);
  const bounds = periodBounds(loaded.period);
  const dueAt = new Date(
    Date.UTC(
      Number(bounds.end.slice(0, 4)),
      Number(bounds.end.slice(5, 7)) - 1,
      Number(bounds.end.slice(8, 10))
    ) +
      loaded.session.account.payment_terms_days * 24 * 60 * 60 * 1000
  ).toISOString();
  const upserted = await upsertCorporateInvoice(
    {
      account_id: loaded.session.account.id,
      period: loaded.period,
      invoice_number:
        loaded.invoice?.invoice_number ??
        buildInvoiceNumber(loaded.session.account.id, loaded.period),
      status: "issued",
      subtotal_cents: loaded.statement.subtotalCents,
      total_cents: loaded.statement.totalCents,
      line_items: loaded.statement.lines,
      issued_at: now.toISOString(),
      due_at: dueAt,
    },
    options
  );
  if (!upserted.ok || !upserted.data) {
    return {
      ok: false,
      status: 502,
      error: upserted.error || "Could not issue invoice.",
    };
  }
  return {
    ok: true,
    status: 200,
    period: loaded.period,
    statement: loaded.statement,
    invoice: upserted.data,
  };
}

export async function renderCorporateStatementHtml(
  input: { token?: string | null; period?: string | null },
  options: CorporateServiceOptions = {}
): Promise<
  | { ok: true; status: 200; html: string; filename: string }
  | { ok: false; status: number; error: string }
> {
  const loaded = await loadStatementData(input, options);
  if (!loaded.ok) return loaded;
  return {
    ok: true,
    status: 200,
    html: buildStatementHtml({
      account: loaded.session.account,
      statement: loaded.statement,
      invoice: loaded.invoice,
    }),
    filename: loaded.invoice
      ? `${loaded.invoice.invoice_number}.html`
      : `statement-${loaded.period}.html`,
  };
}

function defaultReference(): string {
  return `NYO-${Math.floor(100000 + Math.random() * 900000)}`;
}

export async function createCorporateBooking(
  input: { token?: string | null } & Record<string, unknown>,
  options: CorporateServiceOptions = {}
): Promise<
  | {
      ok: true;
      status: 201;
      reference: string;
      fare: string;
      vehicle: string;
      notificationSent?: boolean;
      confirmationSent?: boolean;
    }
  | { ok: false; status: number; error: string }
> {
  const session = await authenticate(input.token, options);
  if (!session.ok) return session;
  if (!canBook(session.member.role)) {
    return { ok: false, status: 403, error: "You do not have permission to book trips." };
  }
  const validated = validateCorporateBookingInput(input);
  if (!validated.ok) return { ok: false, status: 400, error: validated.error };
  const booking = validated.value;

  const costCentre = await assertCostCentreBelongsToAccount(
    session.account.id,
    booking.costCentreId,
    options
  );
  if (!costCentre.ok) return costCentre;

  let distance: DistanceResolution;
  if (options.resolveDistances) {
    distance = await options.resolveDistances({
      pickup: booking.pickup,
      dropoff: booking.dropoff,
    });
  } else if (isDistanceServiceConfigured()) {
    try {
      const result = await computeTripDistances({
        pickup: { address: booking.pickup },
        dropoff: { address: booking.dropoff },
      });
      if (result.ok && typeof result.tripKm === "number") {
        distance = {
          ok: true,
          tripKm: result.tripKm,
          hubToPickupKm: result.hubToPickupKm,
          dropoffToHubKm: result.dropoffToHubKm,
          needsManualConfirmation: result.needsManualConfirmation,
        };
      } else {
        distance = {
          ok: false,
          configured: result.configured,
          error: result.error ?? "Distance lookup returned no distance.",
        };
      }
    } catch (error) {
      distance = {
        ok: false,
        error: error instanceof Error ? error.message : "Distance lookup failed.",
      };
    }
  } else {
    distance = {
      ok: false,
      configured: false,
      error: "Distance service is not configured.",
    };
  }

  let tripKm: number;
  let hubToPickupKm: number | undefined;
  let dropoffToHubKm: number | undefined;
  if (distance.ok) {
    tripKm = distance.tripKm;
    hubToPickupKm = distance.hubToPickupKm;
    dropoffToHubKm = distance.dropoffToHubKm;
  } else if (booking.distanceKm !== undefined) {
    const preset = findRouteForTrip(booking.pickup, booking.dropoff);
    tripKm = booking.distanceKm;
    hubToPickupKm =
      booking.hubToPickupKm ?? preset?.hubToPickupKm ?? undefined;
    dropoffToHubKm =
      booking.dropoffToHubKm ?? preset?.dropoffToHubKm ?? undefined;
  } else {
    return {
      ok: false,
      status: distance.configured === false ? 503 : 422,
      error:
        distance.error ||
        "We couldn't calculate the trip distance. Enter the distance manually or contact dispatch.",
    };
  }

  if (hubToPickupKm === undefined || dropoffToHubKm === undefined) {
    const preset = findRouteForTrip(booking.pickup, booking.dropoff);
    hubToPickupKm = hubToPickupKm ?? preset?.hubToPickupKm;
    dropoffToHubKm = dropoffToHubKm ?? preset?.dropoffToHubKm;
  }
  if (hubToPickupKm === undefined || dropoffToHubKm === undefined) {
    return {
      ok: false,
      status: 422,
      error:
        "We couldn't confirm the full route distance. Enter the hub positioning distances or contact dispatch.",
    };
  }

  const serviceId = normalizeService(booking.service);
  const fare = resolveFare({
    service: serviceId,
    vehicle: booking.vehicle,
    pickup: booking.pickup,
    dropoff: booking.dropoff,
    hubToPickupKm: String(hubToPickupKm),
    dropoffToHubKm: String(dropoffToHubKm),
    distanceKm: String(tripKm),
    charterHours: "4",
    pickupDate: booking.date,
    pickupTime: booking.time,
    needsManualConfirmation: false,
  });
  if (fare.needsManualConfirmation) {
    return {
      ok: false,
      status: 422,
      error:
        fare.manualConfirmationMessage ||
        "This route needs manual confirmation from dispatch.",
    };
  }

  const reference = (options.referenceGenerator ?? defaultReference)();
  const payload: BookingNotification = {
    type: "booking",
    reference,
    service: SERVICE_LABELS[serviceId] ?? serviceId,
    pickup: booking.pickup,
    dropoff: booking.dropoff,
    date: booking.date,
    time: booking.time,
    passengers: booking.passengers,
    luggage: booking.luggage,
    vehicle: fare.vehicleRate.label,
    distanceKm: fare.isCharter ? undefined : fare.distanceKm,
    tripDistanceKm: fare.isCharter ? undefined : fare.tripDistanceKm,
    approachDistanceKm: fare.isCharter ? undefined : fare.approachDistanceKm,
    pricingMode: fare.isCharter ? undefined : fare.pricingMode,
    tripKm: fare.isCharter ? undefined : fare.tripKm,
    hubToPickupKm: fare.isCharter ? undefined : fare.hubToPickupKm,
    dropoffToHubKm: fare.isCharter ? undefined : fare.dropoffToHubKm,
    billableDeadheadKm: fare.isCharter ? undefined : fare.billableDeadheadKm,
    tripCost: fare.isCharter ? undefined : fare.tripCost,
    deadheadFee: fare.isCharter ? undefined : fare.deadheadFee,
    emptyReturnFee: fare.isCharter ? undefined : fare.emptyReturnFee,
    minFareApplied: fare.isCharter ? undefined : fare.minFareApplied,
    actualVehicleKm: fare.isCharter ? undefined : fare.actualVehicleKm,
    costFloorPerKm: fare.isCharter ? undefined : fare.costFloorPerKm,
    operatingCostFloor: fare.isCharter ? undefined : fare.operatingCostFloor,
    costFloorAdjustment: fare.isCharter ? undefined : fare.costFloorAdjustment,
    costFloorApplied: fare.isCharter ? undefined : fare.costFloorApplied,
    subtotalBeforeSurcharges: fare.isCharter
      ? undefined
      : fare.subtotalBeforeSurcharges,
    afterHoursFee: fare.isCharter ? undefined : fare.afterHoursFee,
    holidayFee: fare.isCharter ? undefined : fare.holidayFee,
    waitingFee: fare.isCharter ? undefined : fare.waitingFee,
    returnDiscount: fare.isCharter ? undefined : fare.returnDiscount,
    total: fare.total,
    needsManualConfirmation: fare.needsManualConfirmation,
    lineItems: fare.lineItems,
    breakdown: fare.breakdown,
    hours: fare.isCharter ? fare.billableHours : undefined,
    fare: fare.display,
    paymentMethod: "corporate",
    flightNumber:
      serviceId === "airport" ? booking.flightNumber : undefined,
    name: booking.passengerName,
    phone: booking.passengerPhone,
    email: booking.passengerEmail || session.member.email,
    corporateAccountId: session.account.id,
    costCentreId: booking.costCentreId ?? undefined,
  };

  const process = options.processBooking ?? processNotification;
  const result = await process(payload);
  if (!result.ok) {
    return {
      ok: false,
      status: 502,
      error: result.error || "Could not record the corporate booking.",
    };
  }
  return {
    ok: true,
    status: 201,
    reference,
    fare: fare.display,
    vehicle: fare.vehicleRate.label,
    ...(result.notificationSent !== undefined
      ? { notificationSent: result.notificationSent }
      : {}),
    ...(result.confirmationSent !== undefined
      ? { confirmationSent: result.confirmationSent }
      : {}),
  };
}
