import test from "node:test";
import assert from "node:assert/strict";
import {
  CORPORATE_COOKIE_NAME,
  createCorporateMagicLinkToken,
  createCorporateSessionToken,
  readCorporateCookie,
  verifyCorporateMagicLinkToken,
  verifyCorporateSessionToken,
} from "./corporate/security";
import { FixedWindowRateLimiter } from "./corporate/rate-limit";
import {
  defaultBillingPeriod,
  isValidPeriod,
  normalizeCorporateEmail,
  previousPeriod,
  sastMonthOf,
  validateAccountInput,
  validateCorporateBookingInput,
  validateCostCentreInput,
  validateMemberInput,
  validateRecurringInput,
  validateSavedRouteInput,
} from "./corporate/validation";
import {
  bookingAmountCents,
  buildInvoiceNumber,
  buildStatement,
  buildStatementHtml,
  formatCents,
  periodBounds,
  periodLabel,
} from "./corporate/statements";
import {
  addCorporateMember,
  bootstrapCorporateAccount,
  createCorporateBooking,
  createCorporateCostCentreForSession,
  createCorporateRecurringForSession,
  createCorporateSavedRouteForSession,
  deleteCorporateSavedRouteForSession,
  getCorporateDashboard,
  getCorporateStatement,
  issueCorporateStatement,
  loadCorporateSession,
  renderCorporateStatementHtml,
  requestCorporateMagicLink,
  updateCorporateRecurringStatusForSession,
  verifyCorporateMagicLink,
} from "./corporate/service";
import { toCorporateBookingSummary } from "./corporate/types";
import type { BookingNotification } from "./notification";

const ENV = {
  SUPABASE_URL: "https://supabase.test",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
  CORPORATE_SESSION_SECRET: "corporate-test-secret",
  NEXT_PUBLIC_SITE_URL: "https://portal.test",
};

type Row = Record<string, unknown>;

function createFakeSupabase(seed: Record<string, Row[]>) {
  const tables: Record<string, Row[]> = {};
  for (const [name, rows] of Object.entries(seed)) {
    tables[name] = rows.map((row) => ({ ...row }));
  }
  let counter = 0;
  let lastRequest: { url: string; method: string; body?: unknown } | null = null;

  const fetchImpl: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    const table = url.pathname.split("/").filter(Boolean).pop() ?? "";
    const method = (init?.method ?? "GET").toUpperCase();
    const body =
      typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : undefined;
    lastRequest = { url: url.toString(), method, body };
    if (!tables[table]) tables[table] = [];

    const filters: Array<[string, string, string]> = [];
    for (const [key, value] of Array.from(url.searchParams.entries())) {
      if (["select", "order", "limit", "on_conflict"].includes(key)) continue;
      const match = value.match(/^(eq|gte|lte)\.([\s\S]*)$/);
      if (match) filters.push([key, match[1]!, match[2]!]);
    }
    const matches = (row: Row) =>
      filters.every(([field, op, raw]) => {
        const actual = row[field];
        if (op === "eq") return String(actual ?? "") === raw;
        if (op === "gte") return String(actual ?? "") >= raw;
        return String(actual ?? "") <= raw;
      });

    const rows = () => tables[table]!.filter(matches);
    const respond = (payload: unknown, status = 200) =>
      new Response(JSON.stringify(payload), {
        status,
        headers: { "Content-Type": "application/json" },
      });

    if (method === "GET") {
      let result = rows();
      const order = url.searchParams.get("order");
      if (order) {
        const [field, dir] = order.split(".");
        result = [...result].sort((a, b) => {
          const cmp = String(a[field!] ?? "").localeCompare(String(b[field!] ?? ""));
          return dir === "desc" ? -cmp : cmp;
        });
      }
      const limit = Number(url.searchParams.get("limit") ?? "0");
      if (limit > 0) result = result.slice(0, limit);
      return respond(result);
    }

    if (method === "POST") {
      const incoming = (Array.isArray(body) ? body : [body ?? {}]) as Row[];
      const onConflict = url.searchParams.get("on_conflict");
      const created: Row[] = [];
      for (const item of incoming) {
        const row: Row = { id: `${table}-${++counter}`, ...item };
        if (onConflict) {
          const keys = onConflict.split(",");
          const existing = tables[table]!.find((candidate) =>
            keys.every((key) => candidate[key] === row[key])
          );
          if (existing) {
            Object.assign(existing, row, { id: existing.id });
            created.push(existing);
            continue;
          }
        }
        const uniquePairs: Record<string, string[]> = {
          corporate_cost_centres: ["account_id", "code"],
          corporate_members: ["account_id", "email"],
        };
        const uniqueKey = uniquePairs[table];
        if (
          uniqueKey &&
          tables[table]!.some((candidate) =>
            uniqueKey.every((key) => candidate[key] === row[key])
          )
        ) {
          return respond(
            { message: "duplicate key value violates unique constraint" },
            409
          );
        }
        if (!row.created_at) row.created_at = new Date().toISOString();
        tables[table]!.push(row);
        created.push(row);
      }
      return respond(created, 201);
    }

    if (method === "PATCH") {
      const updated = rows();
      for (const row of updated) Object.assign(row, (body ?? {}) as Row);
      return respond(updated);
    }

    if (method === "DELETE") {
      const removed = rows();
      tables[table] = tables[table]!.filter((row) => !matches(row));
      return respond(removed);
    }

    return respond({ error: "unsupported" }, 405);
  };

  return { fetchImpl, tables, getLastRequest: () => lastRequest };
}

const ACCOUNT = {
  id: "acc-1",
  name: "Acme Holdings",
  billing_email: "billing@acme.test",
  payment_terms_days: 30,
  status: "active",
  vat_number: "4123456789",
  registration_number: "2020/123456/07",
};
const OTHER_ACCOUNT = {
  id: "acc-2",
  name: "Suspended Co",
  billing_email: "ap@suspended.test",
  payment_terms_days: 14,
  status: "suspended",
};

const MEMBERS = [
  {
    id: "mem-admin",
    account_id: "acc-1",
    email: "admin@acme.test",
    name: "Ada Admin",
    role: "admin",
    accepted_at: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "mem-booker",
    account_id: "acc-1",
    email: "booker@acme.test",
    name: "Ben Booker",
    role: "booker",
    accepted_at: null,
  },
  {
    id: "mem-viewer",
    account_id: "acc-1",
    email: "viewer@acme.test",
    name: "Vic Viewer",
    role: "viewer",
    accepted_at: null,
  },
];

function makeFake(extraSeed: Record<string, Row[]> = {}) {
  return createFakeSupabase({
    corporate_accounts: [ACCOUNT, OTHER_ACCOUNT],
    corporate_members: MEMBERS,
    corporate_cost_centres: [
      { id: "cc-1", account_id: "acc-1", code: "OPS", name: "Operations", active: true },
      { id: "cc-other", account_id: "acc-2", code: "X1", name: "Other", active: true },
    ],
    corporate_saved_routes: [],
    corporate_recurring_schedules: [],
    corporate_invoices: [],
    bookings: [],
    ...extraSeed,
  });
}

function optionsFor(fake: ReturnType<typeof createFakeSupabase>, token?: string) {
  return {
    env: ENV,
    fetchImpl: fake.fetchImpl,
    now: new Date("2026-12-05T08:00:00.000Z"),
    token,
  };
}

function sessionTokenFor(memberId: string, accountId: string, email: string) {
  const token = createCorporateSessionToken(
    { memberId, accountId, email },
    ENV,
    { now: new Date("2026-12-05T08:00:00.000Z").getTime() }
  );
  assert.ok(token);
  return token!;
}

test("corporate magic link tokens are scoped, signed and expire", () => {
  const now = Date.parse("2026-12-05T08:00:00.000Z");
  const claims = { memberId: "mem-1", accountId: "acc-1", email: "Admin@Acme.test" };
  const magic = createCorporateMagicLinkToken(claims, ENV, { now });
  assert.ok(magic);
  assert.deepEqual(verifyCorporateMagicLinkToken(magic!, ENV, now), {
    ...claims,
    email: "admin@acme.test",
    expiresAt: now + 15 * 60 * 1000,
  });
  // Magic links cannot be reused as sessions.
  assert.equal(verifyCorporateSessionToken(magic, ENV, now), null);
  // Tampering fails.
  assert.equal(verifyCorporateMagicLinkToken(`${magic}x`, ENV, now), null);
  // Expiry enforced.
  assert.equal(
    verifyCorporateMagicLinkToken(magic!, ENV, now + 16 * 60 * 1000),
    null
  );
  const session = createCorporateSessionToken(claims, ENV, { now });
  assert.ok(session);
  assert.equal(readCorporateCookie(
    new Request("https://portal.test", {
      headers: { cookie: `a=1; ${CORPORATE_COOKIE_NAME}=${session}` },
    })
  ), session);
});

test("fixed window rate limiter allows up to limit then blocks until reset", () => {
  const limiter = new FixedWindowRateLimiter(2, 1000);
  assert.equal(limiter.check("ip:1", 0).allowed, true);
  assert.equal(limiter.check("ip:1", 100).allowed, true);
  const blocked = limiter.check("ip:1", 200);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.retryAfterSeconds, 1);
  assert.equal(limiter.check("ip:2", 200).allowed, true);
  assert.equal(limiter.check("ip:1", 1000).allowed, true);
});

test("validation helpers normalise and reject invalid corporate inputs", () => {
  assert.equal(normalizeCorporateEmail("  Ops@Acme.CO.ZA "), "ops@acme.co.za");
  assert.equal(defaultBillingPeriod(new Date("2026-01-15T12:00:00Z")), "2025-12");
  assert.equal(sastMonthOf(new Date("2026-12-31T22:30:00Z")), "2027-01");
  assert.equal(previousPeriod("2026-01"), "2025-12");
  assert.equal(isValidPeriod("2026-11"), true);
  assert.equal(isValidPeriod("2026-13"), false);

  const account = validateAccountInput({
    name: "Acme Holdings",
    billingEmail: "BILLING@ACME.TEST",
    paymentTermsDays: 30,
  });
  assert.equal(account.ok, true);
  if (account.ok) {
    assert.equal(account.value.billingEmail, "billing@acme.test");
    assert.equal(account.value.paymentTermsDays, 30);
  }
  assert.equal(
    validateAccountInput({ name: "A", billingEmail: "billing@acme.test" }).ok,
    false
  );
  assert.equal(
    validateAccountInput({
      name: "Acme",
      billingEmail: "bad",
      paymentTermsDays: 30,
    }).ok,
    false
  );
  assert.equal(
    validateAccountInput({
      name: "Acme",
      billingEmail: "billing@acme.test",
      paymentTermsDays: 200,
    }).ok,
    false
  );

  const member = validateMemberInput({
    email: "NEW@ACME.TEST",
    name: "New Person",
    role: "booker",
  });
  assert.equal(member.ok, true);
  if (member.ok) {
    assert.equal(member.value.email, "new@acme.test");
    assert.equal(member.value.role, "booker");
  }
  assert.equal(
    validateMemberInput({ email: "new@acme.test", name: "X", role: "booker" }).ok,
    false
  );
  assert.equal(
    validateMemberInput({ email: "x@acme.test", name: "Valid Name", role: "root" }).ok,
    false
  );

  const costCentre = validateCostCentreInput({ code: "ops-01", name: "Operations" });
  assert.equal(costCentre.ok, true);
  if (costCentre.ok) assert.equal(costCentre.value.code, "OPS-01");
  assert.equal(validateCostCentreInput({ code: "!", name: "Operations" }).ok, false);

  const route = validateSavedRouteInput({
    label: "Office to airport",
    pickup: "Centurion",
    dropoff: "OR Tambo",
    service: "airport",
    vehicle: "haval-h6-gt",
    passengers: 3,
    luggage: 2,
    costCentreId: "cc-1",
  });
  assert.equal(route.ok, true);
  if (route.ok) {
    assert.equal(route.value.vehicle, "haval-h6-gt");
    assert.equal(route.value.service, "airport");
  }
  assert.equal(
    validateSavedRouteInput({
      label: "Bad",
      pickup: "A",
      dropoff: "B",
      passengers: 99,
    }).ok,
    false
  );

  const weekly = validateRecurringInput({
    label: "Weekly run",
    pickup: "A",
    dropoff: "B",
    pickupTime: "07:30",
    frequency: "weekly",
    dayOfWeek: 1,
    startsOn: "2026-12-01",
    endsOn: "2027-01-31",
  });
  assert.equal(weekly.ok, true);
  if (weekly.ok) assert.equal(weekly.value.dayOfWeek, 1);
  assert.equal(
    validateRecurringInput({
      label: "Monthly run",
      pickup: "A",
      dropoff: "B",
      pickupTime: "07:30",
      frequency: "monthly",
      dayOfMonth: 32,
      startsOn: "2026-12-01",
    }).ok,
    false
  );
  assert.equal(
    validateRecurringInput({
      label: "Bad dates",
      pickup: "A",
      dropoff: "B",
      pickupTime: "07:30",
      frequency: "daily",
      startsOn: "2026-12-10",
      endsOn: "2026-12-01",
    }).ok,
    false
  );

  const booking = validateCorporateBookingInput({
    service: "corporate",
    pickup: "Centurion",
    dropoff: "Sandton",
    date: "2026-12-20",
    time: "08:00",
    passengers: 2,
    luggage: 1,
    vehicle: "suzuki-dzire",
    passengerName: "Jane Doe",
    passengerPhone: "+27 82 000 0000",
    passengerEmail: "JANE@ACME.TEST",
  });
  assert.equal(booking.ok, true);
  if (booking.ok) {
    assert.equal(booking.value.passengerEmail, "jane@acme.test");
    assert.equal(booking.value.costCentreId, null);
  }
  assert.equal(
    validateCorporateBookingInput({
      pickup: "A",
      dropoff: "B",
      date: "20-12-2026",
      time: "08:00",
      passengers: 1,
      passengerName: "Jane Doe",
      passengerPhone: "+27820000000",
    }).ok,
    false
  );
});

test("statement builders filter by account/period, group cost centres and price safely", () => {
  assert.equal(bookingAmountCents({ fare: "R 590" }), 59000);
  assert.equal(bookingAmountCents({ fare: "R3,460.00" }), 346000);
  assert.equal(
    bookingAmountCents({ fare: "Manual confirmation required" }),
    0
  );
  assert.equal(
    bookingAmountCents({
      fare: "R 999",
      pricing_breakdown: { total: 750.5 },
    }),
    75050
  );
  assert.equal(formatCents(59000), "R 590.00");
  assert.equal(buildInvoiceNumber("acc-1", "2026-11"), "INV-202611-ACC1");
  assert.deepEqual(periodBounds("2026-02"), {
    start: "2026-02-01",
    end: "2026-02-28",
  });
  assert.equal(periodLabel("2026-11"), "November 2026");

  const statement = buildStatement({
    account: ACCOUNT as never,
    costCentres: [
      { id: "cc-1", account_id: "acc-1", code: "OPS", name: "Operations", active: true },
    ],
    period: "2026-11",
    generatedAt: new Date("2026-12-01T06:00:00Z"),
    bookings: [
      {
        reference: "NYO-1",
        status: "confirmed_cash",
        payment_method: "corporate",
        service: "corporate",
        pickup: "Centurion",
        dropoff: "Sandton",
        trip_date: "2026-11-03",
        trip_time: "08:00",
        passengers: 2,
        luggage: 1,
        vehicle: "Suzuki Dzire (Sedan)",
        fare: "R 750",
        customer_name: "Jane",
        customer_phone: "+27820000000",
        customer_email: "jane@acme.test",
        corporate_account_id: "acc-1",
        cost_centre_id: "cc-1",
        pricing_breakdown: { total: 750 },
      },
      {
        reference: "NYO-2",
        status: "awaiting_dispatch",
        payment_method: "corporate",
        service: "airport",
        pickup: "Centurion",
        dropoff: "OR Tambo",
        trip_date: "2026-11-03",
        trip_time: "07:00",
        passengers: 1,
        luggage: 1,
        vehicle: "Suzuki Dzire (Sedan)",
        fare: "R 590",
        customer_name: "Bob",
        customer_phone: "+27820000001",
        customer_email: "bob@acme.test",
        corporate_account_id: "acc-1",
        cost_centre_id: null,
      },
      {
        reference: "NYO-3",
        status: "cancelled",
        payment_method: "corporate",
        service: "corporate",
        pickup: "Centurion",
        dropoff: "Sandton",
        trip_date: "2026-11-04",
        trip_time: "08:00",
        passengers: 1,
        luggage: 0,
        vehicle: "Suzuki Dzire (Sedan)",
        fare: "R 500",
        customer_name: "Cancelled",
        customer_phone: "+27820000002",
        customer_email: "c@acme.test",
        corporate_account_id: "acc-1",
      },
      {
        reference: "NYO-4",
        status: "confirmed_cash",
        payment_method: "corporate",
        service: "corporate",
        pickup: "Centurion",
        dropoff: "Sandton",
        trip_date: "2026-11-05",
        trip_time: "08:00",
        passengers: 1,
        luggage: 0,
        vehicle: "Suzuki Dzire (Sedan)",
        fare: "R 500",
        customer_name: "Other",
        customer_phone: "+27820000003",
        customer_email: "o@other.test",
        corporate_account_id: "acc-2",
      },
      {
        reference: "NYO-5",
        status: "confirmed_cash",
        payment_method: "corporate",
        service: "corporate",
        pickup: "Centurion",
        dropoff: "Sandton",
        trip_date: "2026-12-01",
        trip_time: "08:00",
        passengers: 1,
        luggage: 0,
        vehicle: "Suzuki Dzire (Sedan)",
        fare: "R 500",
        customer_name: "Next month",
        customer_phone: "+27820000004",
        customer_email: "n@acme.test",
        corporate_account_id: "acc-1",
      },
    ] as never,
  });

  assert.deepEqual(statement.lines.map((line) => line.reference), ["NYO-2", "NYO-1"]);
  assert.equal(statement.subtotalCents, 59000 + 75000);
  assert.equal(statement.totalCents, 134000);
  assert.deepEqual(statement.costCentreBreakdown, [
    {
      costCentreId: null,
      code: "—",
      name: "Unassigned",
      lineCount: 1,
      totalCents: 59000,
    },
    {
      costCentreId: "cc-1",
      code: "OPS",
      name: "Operations",
      lineCount: 1,
      totalCents: 75000,
    },
  ]);

  const html = buildStatementHtml({
    account: ACCOUNT as never,
    statement,
  });
  assert.match(html, /Monthly Statement/);
  assert.match(html, /Acme Holdings/);
  assert.match(html, /NYO-1/);
  assert.match(html, /OPS — Operations/);
  assert.match(html, /R 1,340.00/);
  for (const forbidden of [
    "Positioning Fee",
    "pricingMode",
    "costFloor",
    "Trip Fare",
    "Final Total",
  ]) {
    assert.equal(html.includes(forbidden), false, `HTML leaked ${forbidden}`);
  }
});

test("magic link sign-in flow issues a session and marks the member accepted", async () => {
  const fake = makeFake();
  const sent: Array<{ to: string; magicUrl: string }> = [];
  const options = {
    ...optionsFor(fake),
    sendMagicLinkEmail: async (input: {
      to: string;
      magicUrl: string;
    }) => {
      sent.push(input);
      return { ok: true };
    },
  };

  const unknown = await requestCorporateMagicLink(
    { email: "nobody@acme.test" },
    options
  );
  assert.deepEqual(unknown, { ok: true, status: 200, sent: 0 });

  const suspended = await requestCorporateMagicLink(
    { email: "ap@suspended.test" },
    {
      ...optionsFor(fake, undefined),
      sendMagicLinkEmail: options.sendMagicLinkEmail,
    }
  );
  assert.equal(suspended.ok, true);
  if (suspended.ok) assert.equal(suspended.sent, 0);

  const requested = await requestCorporateMagicLink(
    { email: "Booker@Acme.test" },
    options
  );
  assert.equal(requested.ok, true);
  if (requested.ok) assert.equal(requested.sent, 1);
  assert.equal(sent.length, 1);
  assert.equal(sent[0]!.to, "booker@acme.test");
  assert.match(
    sent[0]!.magicUrl,
    /^https:\/\/portal\.test\/api\/corporate\/auth\/verify\?token=/
  );

  const token = new URL(sent[0]!.magicUrl).searchParams.get("token")!;
  const verified = await verifyCorporateMagicLink({ token }, optionsFor(fake));
  assert.equal(verified.ok, true);
  if (!verified.ok) return;
  assert.equal(verified.account.id, "acc-1");
  assert.equal(verified.member.role, "booker");
  assert.equal(verified.member.accepted_at, "2026-12-05T08:00:00.000Z");

  const session = await loadCorporateSession(
    verified.sessionToken,
    optionsFor(fake)
  );
  assert.equal(session.ok, true);
  if (session.ok) {
    assert.equal(session.member.id, "mem-booker");
    assert.equal(session.account.name, "Acme Holdings");
  }

  const expired = await verifyCorporateMagicLink(
    { token },
    {
      ...optionsFor(fake),
      now: new Date("2026-12-05T09:00:00.000Z"),
    }
  );
  assert.equal(expired.ok, false);
  if (!expired.ok) assert.equal(expired.status, 401);
});

test("service enforces roles and validates account-scoped resources", async () => {
  const fake = makeFake();
  const admin = sessionTokenFor("mem-admin", "acc-1", "admin@acme.test");
  const booker = sessionTokenFor("mem-booker", "acc-1", "booker@acme.test");
  const viewer = sessionTokenFor("mem-viewer", "acc-1", "viewer@acme.test");

  const viewerRoute = await createCorporateSavedRouteForSession(
    {
      token: viewer,
      label: "Office run",
      pickup: "Centurion",
      dropoff: "Sandton",
      passengers: 1,
      luggage: 1,
    },
    optionsFor(fake)
  );
  assert.equal(viewerRoute.ok, false);
  if (!viewerRoute.ok) assert.equal(viewerRoute.status, 403);

  const bookerRoute = await createCorporateSavedRouteForSession(
    {
      token: booker,
      label: "Office run",
      pickup: "Centurion",
      dropoff: "Sandton",
      passengers: 2,
      luggage: 1,
      costCentreId: "cc-1",
    },
    optionsFor(fake)
  );
  assert.equal(bookerRoute.ok, true);
  if (bookerRoute.ok) {
    assert.equal(bookerRoute.route.cost_centre_id, "cc-1");
  }

  const foreignCostCentre = await createCorporateSavedRouteForSession(
    {
      token: booker,
      label: "Wrong account cc",
      pickup: "Centurion",
      dropoff: "Sandton",
      passengers: 1,
      luggage: 1,
      costCentreId: "cc-other",
    },
    optionsFor(fake)
  );
  assert.equal(foreignCostCentre.ok, false);
  if (!foreignCostCentre.ok) assert.equal(foreignCostCentre.status, 400);

  const deleteRoute = await deleteCorporateSavedRouteForSession(
    { token: booker, routeId: "missing" },
    optionsFor(fake)
  );
  assert.equal(deleteRoute.ok, false);
  if (!deleteRoute.ok) assert.equal(deleteRoute.status, 404);

  const bookerCostCentre = await createCorporateCostCentreForSession(
    { token: booker, code: "FIN", name: "Finance" },
    optionsFor(fake)
  );
  assert.equal(bookerCostCentre.ok, false);
  if (!bookerCostCentre.ok) assert.equal(bookerCostCentre.status, 403);

  const adminCostCentre = await createCorporateCostCentreForSession(
    { token: admin, code: "fin", name: "Finance" },
    optionsFor(fake)
  );
  assert.equal(adminCostCentre.ok, true);
  if (adminCostCentre.ok) assert.equal(adminCostCentre.costCentre.code, "FIN");

  const duplicateCostCentre = await createCorporateCostCentreForSession(
    { token: admin, code: "FIN", name: "Finance duplicate" },
    optionsFor(fake)
  );
  assert.equal(duplicateCostCentre.ok, false);
  if (!duplicateCostCentre.ok) assert.equal(duplicateCostCentre.status, 409);

  const bookerAddsMember = await addCorporateMember(
    {
      token: booker,
      name: "New Person",
      email: "new@acme.test",
      role: "booker",
    },
    optionsFor(fake)
  );
  assert.equal(bookerAddsMember.ok, false);
  if (!bookerAddsMember.ok) assert.equal(bookerAddsMember.status, 403);

  const invites: string[] = [];
  const adminAddsMember = await addCorporateMember(
    {
      token: admin,
      name: "New Person",
      email: "NEW@acme.test",
      role: "booker",
    },
    {
      ...optionsFor(fake),
      sendMagicLinkEmail: async (input: { to: string }) => {
        invites.push(input.to);
        return { ok: true };
      },
    }
  );
  assert.equal(adminAddsMember.ok, true);
  if (adminAddsMember.ok) assert.equal(adminAddsMember.inviteSent, true);
  assert.deepEqual(invites, ["new@acme.test"]);

  const recurring = await createCorporateRecurringForSession(
    {
      token: booker,
      label: "Morning run",
      pickup: "Centurion",
      dropoff: "Sandton",
      pickupTime: "07:30",
      frequency: "weekly",
      dayOfWeek: 1,
      startsOn: "2026-12-01",
      passengers: 1,
      luggage: 1,
      costCentreId: "cc-1",
    },
    optionsFor(fake)
  );
  assert.equal(recurring.ok, true);
  if (!recurring.ok) return;

  const paused = await updateCorporateRecurringStatusForSession(
    { token: booker, scheduleId: recurring.schedule.id, status: "paused" },
    optionsFor(fake)
  );
  assert.equal(paused.ok, true);
  if (paused.ok) assert.equal(paused.schedule.status, "paused");

  const badStatus = await updateCorporateRecurringStatusForSession(
    { token: booker, scheduleId: recurring.schedule.id, status: "deleted" },
    optionsFor(fake)
  );
  assert.equal(badStatus.ok, false);
  if (!badStatus.ok) assert.equal(badStatus.status, 400);
});

test("corporate booking links account/cost centre and returns only the single fare", async () => {
  const fake = makeFake();
  const booker = sessionTokenFor("mem-booker", "acc-1", "booker@acme.test");
  const viewer = sessionTokenFor("mem-viewer", "acc-1", "viewer@acme.test");
  let captured: BookingNotification | null = null;
  const baseOptions = {
    ...optionsFor(fake),
    resolveDistances: async () => ({
      ok: true as const,
      tripKm: 50,
      hubToPickupKm: 10,
      dropoffToHubKm: 12,
    }),
    processBooking: async (payload: BookingNotification) => {
      captured = payload;
      return { ok: true, notificationSent: true, confirmationSent: true };
    },
    referenceGenerator: () => "NYO-CORP-1",
  };

  const bookingInput = {
    service: "corporate",
    pickup: "Centurion",
    dropoff: "Sandton",
    date: "2026-12-20",
    time: "08:00",
    passengers: 2,
    luggage: 2,
    vehicle: "suzuki-dzire",
    passengerName: "Jane Doe",
    passengerPhone: "+27820000000",
    passengerEmail: "jane@acme.test",
    costCentreId: "cc-1",
  };

  const viewerAttempt = await createCorporateBooking(
    { token: viewer, ...bookingInput },
    baseOptions
  );
  assert.equal(viewerAttempt.ok, false);
  if (!viewerAttempt.ok) assert.equal(viewerAttempt.status, 403);

  const foreignCentre = await createCorporateBooking(
    { token: booker, ...bookingInput, costCentreId: "cc-other" },
    baseOptions
  );
  assert.equal(foreignCentre.ok, false);
  if (!foreignCentre.ok) assert.equal(foreignCentre.status, 400);

  const created = await createCorporateBooking(
    { token: booker, ...bookingInput },
    baseOptions
  );
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal(created.reference, "NYO-CORP-1");
  assert.match(created.fare, /^R\s?[\d,]+/);
  assert.deepEqual(Object.keys(created).sort(), [
    "confirmationSent",
    "fare",
    "notificationSent",
    "ok",
    "reference",
    "status",
    "vehicle",
  ]);

  assert.ok(captured);
  const payload = captured as BookingNotification;
  assert.equal(payload.corporateAccountId, "acc-1");
  assert.equal(payload.costCentreId, "cc-1");
  assert.equal(payload.paymentMethod, "corporate");
  assert.equal(payload.name, "Jane Doe");
  assert.equal(payload.email, "jane@acme.test");
  assert.equal(payload.fare, created.fare);
  assert.ok(typeof payload.total === "number" && payload.total > 0);

  const dashboard = await getCorporateDashboard(booker, optionsFor(fake, booker));
  assert.equal(dashboard.ok, true);
  if (!dashboard.ok) return;
  const summaries = dashboard.data.recentBookings as unknown as Array<
    Record<string, unknown>
  >;
  assert.equal(summaries.length, 0); // processBooking was injected, so no DB write
  const summary = toCorporateBookingSummary({
    reference: "NYO-1",
    status: "confirmed_cash",
    payment_method: "corporate",
    service: "corporate",
    pickup: "A",
    dropoff: "B",
    trip_date: "2026-11-03",
    trip_time: "08:00",
    passengers: 1,
    luggage: 1,
    vehicle: "Suzuki Dzire",
    fare: "R 500",
    customer_name: "Jane",
    customer_phone: "+27820000000",
    customer_email: "jane@acme.test",
    pricing_breakdown: { total: 500, breakdown: "internal" },
    distance_km: 50,
    corporate_account_id: "acc-1",
    cost_centre_id: "cc-1",
  });
  assert.equal("pricing_breakdown" in summary, false);
  assert.equal("distance_km" in summary, false);
  assert.equal(summary.passengerName, "Jane");
  assert.equal(summary.costCentreId, "cc-1");
});

test("account admins issue monthly invoices and statements never expose internals", async () => {
  const fake = makeFake({
    bookings: [
      {
        reference: "NYO-B1",
        status: "confirmed_cash",
        payment_method: "corporate",
        service: "corporate",
        pickup: "<script>alert(1)</script>",
        dropoff: "Sandton",
        trip_date: "2026-11-10",
        trip_time: "08:00",
        passengers: 1,
        luggage: 1,
        vehicle: "Suzuki Dzire (Sedan)",
        fare: "R 750",
        customer_name: "Jane",
        customer_phone: "+27820000000",
        customer_email: "jane@acme.test",
        corporate_account_id: "acc-1",
        cost_centre_id: "cc-1",
        pricing_breakdown: { total: 750, breakdown: "internal" },
      },
      {
        reference: "NYO-B2",
        status: "confirmed_cash",
        payment_method: "corporate",
        service: "corporate",
        pickup: "Centurion",
        dropoff: "Midrand",
        trip_date: "2026-11-11",
        trip_time: "09:00",
        passengers: 1,
        luggage: 1,
        vehicle: "Suzuki Dzire (Sedan)",
        fare: "R 500",
        customer_name: "Bob",
        customer_phone: "+27820000001",
        customer_email: "bob@acme.test",
        corporate_account_id: "acc-1",
        cost_centre_id: null,
      },
    ],
  });
  const admin = sessionTokenFor("mem-admin", "acc-1", "admin@acme.test");
  const booker = sessionTokenFor("mem-booker", "acc-1", "booker@acme.test");

  const statement = await getCorporateStatement(
    { token: admin, period: "2026-11" },
    optionsFor(fake)
  );
  assert.equal(statement.ok, true);
  if (!statement.ok) return;
  assert.equal(statement.statement.lines.length, 2);
  assert.equal(statement.statement.totalCents, 125000);
  assert.equal(statement.invoice, null);

  const forbidden = await issueCorporateStatement(
    { token: booker, period: "2026-11" },
    optionsFor(fake)
  );
  assert.equal(forbidden.ok, false);
  if (!forbidden.ok) assert.equal(forbidden.status, 403);

  const issued = await issueCorporateStatement(
    { token: admin, period: "2026-11" },
    optionsFor(fake)
  );
  assert.equal(issued.ok, true);
  if (!issued.ok) return;
  assert.equal(issued.invoice.invoice_number, "INV-202611-ACC1");
  assert.equal(issued.invoice.status, "issued");
  assert.equal(issued.invoice.total_cents, 125000);
  assert.equal(
    issued.invoice.due_at,
    "2026-12-30T00:00:00.000Z"
  );

  const reissued = await issueCorporateStatement(
    { token: admin, period: "2026-11" },
    optionsFor(fake)
  );
  assert.equal(reissued.ok, true);
  if (reissued.ok) {
    assert.equal(reissued.invoice.invoice_number, "INV-202611-ACC1");
  }

  const printed = await renderCorporateStatementHtml(
    { token: admin, period: "2026-11" },
    optionsFor(fake)
  );
  assert.equal(printed.ok, true);
  if (!printed.ok) return;
  assert.equal(printed.filename, "INV-202611-ACC1.html");
  assert.match(printed.html, /Tax Invoice/);
  assert.match(printed.html, /INV-202611-ACC1/);
  assert.match(printed.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.equal(printed.html.includes("<script>alert(1)</script>"), false);
  for (const forbiddenText of [
    "Positioning Fee",
    "pricingMode",
    "costFloor",
    "Trip Fare",
    "Final Total",
    "internal",
  ]) {
    assert.equal(
      printed.html.includes(forbiddenText),
      false,
      `print leaked ${forbiddenText}`
    );
  }
});

test("bootstrap creates an account with an admin member and rejects bad input", async () => {
  const fake = makeFake();
  const invites: string[] = [];
  const created = await bootstrapCorporateAccount(
    {
      name: "New Corp",
      billingEmail: "AP@newcorp.test",
      paymentTermsDays: 14,
      adminEmail: "owner@newcorp.test",
      adminName: "Owner Person",
    },
    {
      ...optionsFor(fake),
      sendMagicLinkEmail: async (input: { to: string }) => {
        invites.push(input.to);
        return { ok: true };
      },
    }
  );
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal(created.account.name, "New Corp");
  assert.equal(created.account.billing_email, "ap@newcorp.test");
  assert.equal(created.admin?.email, "owner@newcorp.test");
  assert.equal(created.admin?.role, "admin");
  assert.equal(created.inviteSent, true);
  assert.deepEqual(invites, ["owner@newcorp.test"]);

  const invalid = await bootstrapCorporateAccount(
    { name: "X", billingEmail: "bad" },
    optionsFor(fake)
  );
  assert.equal(invalid.ok, false);
  if (!invalid.ok) assert.equal(invalid.status, 400);
});
