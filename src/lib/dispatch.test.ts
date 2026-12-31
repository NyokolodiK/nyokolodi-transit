import test from "node:test";
import assert from "node:assert/strict";
import {
  createDispatchSessionToken,
  isDispatchConfigured,
  verifyDispatchPassword,
  verifyDispatchSessionToken,
} from "./dispatch/auth";
import {
  bookingFareValue,
  canTransitionBookingStatus,
  computeDispatchMetrics,
  filterDispatchBookings,
  formatCurrency,
  parseFareAmount,
  validateDispatchPatch,
  type DispatchBookingRecord,
} from "./dispatch/operations";
import {
  listDispatchBookingsForAdmin,
  updateDispatchBooking,
} from "./dispatch/service";

const ENV = {
  SUPABASE_URL: "https://demo.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "srv-key",
  CONFIRMATION_SECRET: "dispatch-secret",
  DISPATCH_ADMIN_PASSWORD: "correct horse battery staple",
};

function makeBooking(
  overrides: Partial<DispatchBookingRecord> = {}
): DispatchBookingRecord {
  return {
    reference: "NYO-700001",
    status: "awaiting_dispatch",
    payment_method: "eft",
    service: "Airport Transfer",
    pickup: "Centurion",
    dropoff: "OR Tambo Airport",
    trip_date: "2026-12-20",
    trip_time: "08:00",
    passengers: 2,
    luggage: 2,
    vehicle: "Suzuki Dzire (Sedan)",
    fare: "R 590",
    pricing_breakdown: { total: 590 },
    customer_name: "Sipho Ndlovu",
    customer_phone: "0821234567",
    customer_email: "sipho@example.co.za",
    created_at: "2026-12-01T10:00:00.000Z",
    ...overrides,
  };
}

function mockFetch(
  store: { bookings: DispatchBookingRecord[] },
  calls: Array<{ method: string; url: string; body?: unknown }> = []
) {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    let body: unknown;
    if (typeof init?.body === "string") {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = init.body;
      }
    }
    calls.push({ method, url, body });

    if (url.includes("/rest/v1/bookings?select=*")) {
      return new Response(JSON.stringify(store.bookings), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/bookings?reference=eq.") && method === "GET") {
      const reference = decodeURIComponent(
        url.split("reference=eq.")[1]!.split("&")[0]!
      );
      const found = store.bookings.find((b) => b.reference === reference);
      return new Response(JSON.stringify(found ? [found] : []), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/bookings?reference=eq.") && method === "PATCH") {
      const reference = decodeURIComponent(
        url.split("reference=eq.")[1]!
      );
      const index = store.bookings.findIndex((b) => b.reference === reference);
      if (index === -1) {
        return new Response("[]", { status: 200 });
      }
      const updated = {
        ...store.bookings[index],
        ...(body as Record<string, unknown>),
      };
      store.bookings[index] = updated;
      return new Response(JSON.stringify([updated]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response("unexpected", { status: 500 });
  }) as typeof fetch;
}

test("dispatch auth verifies password in constant-time fashion and is configurable", () => {
  assert.equal(isDispatchConfigured(ENV), true);
  assert.equal(isDispatchConfigured({}), false);
  assert.equal(verifyDispatchPassword(ENV.DISPATCH_ADMIN_PASSWORD, ENV), true);
  assert.equal(verifyDispatchPassword("wrong", ENV), false);
  assert.equal(verifyDispatchPassword("", ENV), false);
  assert.equal(verifyDispatchPassword(ENV.DISPATCH_ADMIN_PASSWORD, {}), false);
});

test("dispatch session tokens are signed, scoped, expiring and tamper-evident", () => {
  const now = 1_800_000_000_000;
  const token = createDispatchSessionToken(ENV, { now, ttlSeconds: 3600 });
  assert.ok(token);
  const claims = verifyDispatchSessionToken(token!, ENV, now + 1000);
  assert.deepEqual(claims, {
    role: "dispatch",
    expiresAt: (Math.floor(now / 1000) + 3600) * 1000,
  });
  assert.equal(verifyDispatchSessionToken(token!, ENV, now + 3_601_000), null);
  assert.equal(verifyDispatchSessionToken(`${token}x`, ENV, now + 1000), null);
  assert.equal(
    verifyDispatchSessionToken(token!, { ...ENV, CONFIRMATION_SECRET: "other" }, now),
    null
  );
  assert.equal(verifyDispatchSessionToken(token!, {}, now), null);
  assert.equal(verifyDispatchSessionToken(null, ENV, now), null);
});

test("booking status transitions follow the dispatch state machine", () => {
  assert.equal(canTransitionBookingStatus("awaiting_dispatch", "confirmed_paid"), true);
  assert.equal(canTransitionBookingStatus("awaiting_eft", "confirmed_paid"), true);
  assert.equal(canTransitionBookingStatus("awaiting_eft", "confirmed_cash"), false);
  assert.equal(canTransitionBookingStatus("confirmed_paid", "awaiting_eft"), false);
  assert.equal(canTransitionBookingStatus("cancelled", "confirmed_cash"), false);
});

test("validateDispatchPatch normalises fields and rejects invalid updates", () => {
  const current = { status: "awaiting_dispatch" as const };
  assert.equal(validateDispatchPatch(current, {}).ok, false);
  assert.equal(validateDispatchPatch(current, { status: "bogus" }).ok, false);

  const ok = validateDispatchPatch(current, {
    status: "confirmed_cash",
    driverName: "  Thabo Mokoena ",
    driverPhone: "082 555 1212",
    vehicleRegistration: " abc 123 gp ",
    dispatchNotes: "Meet at arrivals",
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.statusChanged, true);
    assert.deepEqual(ok.patch, {
      status: "confirmed_cash",
      driver_name: "Thabo Mokoena",
      driver_phone: "082 555 1212",
      vehicle_registration: "ABC 123 GP",
      dispatch_notes: "Meet at arrivals",
    });
  }

  const badPhone = validateDispatchPatch(current, { driverPhone: "12" });
  assert.equal(badPhone.ok, false);
  const badStatus = validateDispatchPatch(
    { status: "cancelled" as const },
    { status: "confirmed_paid" }
  );
  assert.equal(badStatus.ok, false);
});

test("fare parsing and metrics are deterministic with injected time", () => {
  assert.equal(parseFareAmount("R 1,250"), 1250);
  assert.equal(parseFareAmount("R590.50"), 590.5);
  assert.equal(parseFareAmount(""), 0);
  assert.equal(
    bookingFareValue(makeBooking({ fare: "R 590", pricing_breakdown: { total: 633 } })),
    633
  );

  const now = new Date("2026-12-18T08:00:00+02:00");
  const bookings: DispatchBookingRecord[] = [
    makeBooking({ reference: "A", status: "confirmed_paid" }),
    makeBooking({
      reference: "B",
      status: "awaiting_eft",
      trip_date: "2026-12-21",
      trip_time: "10:00",
    }),
    makeBooking({
      reference: "C",
      status: "cancelled",
      trip_date: "2026-12-19",
    }),
    makeBooking({
      reference: "D",
      status: "confirmed_cash",
      trip_date: "2026-12-30",
      fare: "R 900",
      pricing_breakdown: undefined,
    }),
  ];
  const metrics = computeDispatchMetrics(bookings, now);
  assert.equal(metrics.totalBookings, 4);
  assert.equal(metrics.counts.confirmed_paid, 1);
  assert.equal(metrics.confirmedRevenue, 590);
  assert.equal(metrics.outstandingValue, 1490);
  assert.equal(metrics.upcomingTrips, 2);
  assert.equal(formatCurrency(2450), "R2,450");
});

test("dispatch filtering matches reference, customer, route and driver", () => {
  const bookings = [
    makeBooking({ reference: "NYO-1", driver_name: "Thabo", pickup: "Midrand" }),
    makeBooking({
      reference: "NYO-2",
      status: "confirmed_paid",
      customer_name: "Lerato",
      dropoff: "Lanseria",
    }),
  ];
  assert.equal(filterDispatchBookings(bookings).length, 2);
  assert.equal(filterDispatchBookings(bookings, { status: "confirmed_paid" }).length, 1);
  assert.equal(filterDispatchBookings(bookings, { query: "thabo" }).length, 1);
  assert.equal(filterDispatchBookings(bookings, { query: "lanseria" }).length, 1);
});

test("admin booking list applies filters and reports backend errors", async () => {
  const store = {
    bookings: [
      makeBooking({ reference: "NYO-1" }),
      makeBooking({ reference: "NYO-2", status: "confirmed_paid" }),
    ],
  };
  const all = await listDispatchBookingsForAdmin(
    {},
    { env: ENV, fetchImpl: mockFetch(store) }
  );
  assert.equal(all.ok, true);
  if (all.ok) assert.equal(all.bookings.length, 2);

  const filtered = await listDispatchBookingsForAdmin(
    { query: "nyo-2" },
    { env: ENV, fetchImpl: mockFetch(store) }
  );
  assert.equal(filtered.ok, true);
  if (filtered.ok) {
    assert.equal(filtered.bookings.length, 1);
    assert.equal(filtered.bookings[0]!.reference, "NYO-2");
  }

  const unconfigured = await listDispatchBookingsForAdmin({}, { env: {} });
  assert.equal(unconfigured.ok, false);
  if (!unconfigured.ok) assert.equal(unconfigured.status, 502);
});

test("updating dispatch assignment persists driver fields and timestamps", async () => {
  const store = { bookings: [makeBooking()] };
  const calls: Array<{ method: string; url: string; body?: unknown }> = [];
  const now = new Date("2026-12-01T12:00:00.000Z");
  const result = await updateDispatchBooking(
    {
      reference: "nyo-700001",
      patch: {
        driverName: "Thabo Mokoena",
        driverPhone: "0825551212",
        vehicleRegistration: "ABC123GP",
        dispatchNotes: "Flight BA123",
      },
    },
    { env: ENV, fetchImpl: mockFetch(store, calls), now }
  );
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.booking.driver_name, "Thabo Mokoena");
    assert.equal(result.booking.assigned_at, now.toISOString());
    assert.equal(result.booking.updated_at, now.toISOString());
  }
  const patchCall = calls.find((call) => call.method === "PATCH");
  assert.ok(patchCall);
  assert.equal(
    (patchCall!.body as Record<string, unknown>).vehicle_registration,
    "ABC123GP"
  );
});

test("marking a booking paid notifies the customer exactly once on transition", async () => {
  const store = { bookings: [makeBooking()] };
  let notified = 0;
  const confirm = async () => {
    notified += 1;
    return { ok: true };
  };
  const result = await updateDispatchBooking(
    { reference: "NYO-700001", patch: { status: "confirmed_paid" } },
    { env: ENV, fetchImpl: mockFetch(store), notifyConfirmed: confirm }
  );
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.booking.status, "confirmed_paid");
    assert.equal(result.notificationSent, true);
  }
  assert.equal(notified, 1);

  const repeat = await updateDispatchBooking(
    {
      reference: "NYO-700001",
      patch: { status: "confirmed_paid", dispatchNotes: "Still paid" },
    },
    { env: ENV, fetchImpl: mockFetch(store), notifyConfirmed: confirm }
  );
  assert.equal(repeat.ok, true);
  assert.equal(notified, 1);
});

test("dispatch updates surface validation, missing booking and notification failures", async () => {
  const store = { bookings: [makeBooking()] };
  const fetchImpl = mockFetch(store);

  const missing = await updateDispatchBooking(
    { reference: "NYO-000000", patch: { status: "confirmed_cash" } },
    { env: ENV, fetchImpl }
  );
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.status, 404);

  const invalid = await updateDispatchBooking(
    { reference: "NYO-700001", patch: { driverPhone: "123" } },
    { env: ENV, fetchImpl }
  );
  assert.equal(invalid.ok, false);
  if (!invalid.ok) assert.equal(invalid.status, 400);

  const noReference = await updateDispatchBooking(
    { reference: " ", patch: { status: "cancelled" } },
    { env: ENV, fetchImpl }
  );
  assert.equal(noReference.ok, false);
  if (!noReference.ok) assert.equal(noReference.status, 400);

  const failedNotify = await updateDispatchBooking(
    { reference: "NYO-700001", patch: { status: "confirmed_paid" } },
    {
      env: ENV,
      fetchImpl,
      notifyConfirmed: async () => ({ ok: false, error: "Email down" }),
    }
  );
  assert.equal(failedNotify.ok, true);
  if (failedNotify.ok) {
    assert.equal(failedNotify.notificationSent, false);
    assert.equal(failedNotify.notificationError, "Email down");
  }
});
