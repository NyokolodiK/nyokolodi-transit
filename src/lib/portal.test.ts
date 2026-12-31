import test from "node:test";
import assert from "node:assert/strict";
import type { BookingRecord } from "./bookings-store";
import {
  contactMatchesBooking,
  isValidContactInput,
  normalizePhoneDigits,
} from "./portal/access";
import {
  buildInvoiceHtml,
  toPortalBookingView,
  type PortalChangeRequest,
} from "./portal/presenter";
import {
  createPortalToken,
  verifyPortalToken,
} from "./portal/security";
import {
  lookupPortalBooking,
  renderPortalInvoice,
  submitPortalChangeRequest,
} from "./portal/service";

const ENV = {
  SUPABASE_URL: "https://demo.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "srv-key",
  CONFIRMATION_SECRET: "portal-secret",
  EFT_BANK_NAME: "FNB",
  EFT_ACCOUNT_NAME: "Nyokolodi Transit",
  EFT_ACCOUNT_NUMBER: "62000000000",
  EFT_BRANCH_CODE: "250655",
};

const BOOKING: BookingRecord = {
  reference: "NYO-555111",
  status: "awaiting_eft",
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
  pricing_breakdown: {
    total: 590,
    breakdown: "Internal only — base R400 + positioning R190",
    lineItems: [
      { key: "total", label: "Final Total", amount: 590, display: "R 590" },
    ],
  },
  customer_name: "Sipho Ndlovu",
  customer_phone: "+27 82 123 4567",
  customer_email: "Sipho@Example.co.za",
  created_at: "2026-12-01T10:00:00.000Z",
};

function mockFetch(handlers: {
  requests?: PortalChangeRequest[];
  posted?: Array<Record<string, unknown>>;
}) {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    if (url.includes("/rest/v1/bookings?reference=") && method === "GET") {
      const reference = decodeURIComponent(url.split("reference=eq.")[1]!.split("&")[0]!);
      return new Response(
        JSON.stringify(reference === BOOKING.reference ? [BOOKING] : []),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url.includes("/rest/v1/booking_change_requests?booking_reference=") && method === "GET") {
      return new Response(JSON.stringify(handlers.requests ?? []), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.endsWith("/rest/v1/booking_change_requests") && method === "POST") {
      const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      handlers.posted?.push(body);
      return new Response(
        JSON.stringify([
          {
            id: "req-1",
            status: "pending",
            created_at: "2026-12-02T10:00:00.000Z",
            ...body,
          },
        ]),
        { status: 201, headers: { "Content-Type": "application/json" } }
      );
    }
    return new Response("unexpected", { status: 500 });
  }) as typeof fetch;
}

test("contact matching handles SA phone variants and case-insensitive email", () => {
  assert.equal(normalizePhoneDigits("082 123 4567"), "27821234567");
  assert.equal(normalizePhoneDigits("+27 82 123 4567"), "27821234567");
  assert.equal(normalizePhoneDigits("0027 82 123 4567"), "27821234567");
  assert.equal(contactMatchesBooking(BOOKING, "0821234567"), true);
  assert.equal(contactMatchesBooking(BOOKING, "+27821234567"), true);
  assert.equal(contactMatchesBooking(BOOKING, "sipho@example.co.za"), true);
  assert.equal(contactMatchesBooking(BOOKING, "other@example.co.za"), false);
  assert.equal(contactMatchesBooking(BOOKING, "082 999 9999"), false);
  assert.equal(isValidContactInput("not-an-email"), false);
  assert.equal(isValidContactInput("0821234567"), true);
  assert.equal(isValidContactInput("you@example.co.za"), true);
});

test("portal tokens are domain-separated, short-lived and tamper-evident", () => {
  const now = 1_800_000_000_000;
  const token = createPortalToken("NYO-555111", ENV, { now, ttlSeconds: 60 });
  assert.ok(token);
  assert.deepEqual(verifyPortalToken(token!, ENV, now + 1000), {
    reference: "NYO-555111",
    expiresAt: (Math.floor(now / 1000) + 60) * 1000,
  });
  assert.equal(verifyPortalToken(token!, ENV, now + 61_000), null);
  assert.equal(verifyPortalToken(`${token}x`, ENV, now + 1000), null);
  assert.equal(verifyPortalToken(token!, { ...ENV, CONFIRMATION_SECRET: "different" }, now), null);
  assert.equal(verifyPortalToken(token!, {}, now), null);
});

test("portal lookup succeeds with matching contact and hides internal pricing", async () => {
  const result = await lookupPortalBooking(
    { reference: "nyo-555111", contact: "082 123 4567" },
    { env: ENV, fetchImpl: mockFetch({}), now: Date.now() }
  );
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.ok(verifyPortalToken(result.token, ENV));
  assert.equal(result.booking.reference, BOOKING.reference);
  assert.equal(result.booking.fare, "R 590");
  assert.equal(result.booking.paymentInstructions.bankDetails?.reference, BOOKING.reference);
  const serialized = JSON.stringify(result.booking);
  assert.doesNotMatch(serialized, /Internal only|Final Total|pricing_breakdown|positioning/i);
});

test("portal lookup returns the same generic error for missing and mismatched bookings", async () => {
  const mismatch = await lookupPortalBooking(
    { reference: BOOKING.reference, contact: "082 000 0000" },
    { env: ENV, fetchImpl: mockFetch({}) }
  );
  const missing = await lookupPortalBooking(
    { reference: "NYO-000000", contact: "082 123 4567" },
    { env: ENV, fetchImpl: mockFetch({}) }
  );
  assert.equal(mismatch.ok, false);
  assert.equal(missing.ok, false);
  if (!mismatch.ok && !missing.ok) {
    assert.equal(mismatch.status, 404);
    assert.equal(missing.status, 404);
    assert.equal(mismatch.error, missing.error);
  }
});

test("reschedule requests require a future time and persist a pending request", async () => {
  const now = Date.parse("2026-12-01T08:00:00+02:00");
  const token = createPortalToken(BOOKING.reference, ENV, { now })!;
  const posted: Array<Record<string, unknown>> = [];
  const fetchImpl = mockFetch({ posted });

  const past = await submitPortalChangeRequest(
    {
      token,
      type: "reschedule",
      requestedDate: "2026-11-30",
      requestedTime: "09:00",
    },
    { env: ENV, fetchImpl, now }
  );
  assert.equal(past.ok, false);
  if (!past.ok) assert.equal(past.status, 400);
  assert.equal(posted.length, 0);

  let notified = false;
  const ok = await submitPortalChangeRequest(
    {
      token,
      type: "reschedule",
      requestedDate: "2026-12-22",
      requestedTime: "10:30",
      reason: "Flight moved",
    },
    {
      env: ENV,
      fetchImpl,
      now,
      notifyStaff: async () => {
        notified = true;
        return { ok: true };
      },
    }
  );
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.status, 201);
    assert.equal(ok.request.request_type, "reschedule");
    assert.equal(ok.request.status, "pending");
    assert.equal(ok.staffNotified, true);
  }
  assert.equal(notified, true);
  assert.equal(posted.length, 1);
  assert.equal(posted[0].requested_date, "2026-12-22");
});

test("change requests reject invalid sessions and duplicate pending cancellations", async () => {
  const token = createPortalToken(BOOKING.reference, ENV)!;
  const unauthorized = await submitPortalChangeRequest(
    { token: "bad", type: "cancel" },
    { env: ENV, fetchImpl: mockFetch({}) }
  );
  assert.equal(unauthorized.ok, false);
  if (!unauthorized.ok) assert.equal(unauthorized.status, 401);

  const existing: PortalChangeRequest[] = [
    {
      id: "req-existing",
      booking_reference: BOOKING.reference,
      request_type: "cancel",
      status: "pending",
    },
  ];
  const duplicate = await submitPortalChangeRequest(
    { token, type: "cancel", reason: "Plans changed" },
    { env: ENV, fetchImpl: mockFetch({ requests: existing }) }
  );
  assert.equal(duplicate.ok, false);
  if (!duplicate.ok) assert.equal(duplicate.status, 409);
});

test("portal invoice is customer-safe, printable and html-escaped", () => {
  const html = buildInvoiceHtml({
    ...BOOKING,
    pickup: "Centurion <script>alert(1)</script>",
  });
  assert.match(html, /Invoice/);
  assert.match(html, new RegExp(BOOKING.reference));
  assert.match(html, /R 590/);
  assert.match(html, /Paid in full|Payment due via Bank EFT/);
  assert.match(html, /window\.print\(\)/);
  assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/);
  assert.doesNotMatch(html, /Internal only|Final Total|positioning|operating cost/i);
});

test("renderPortalInvoice requires a valid portal token", async () => {
  const token = createPortalToken(BOOKING.reference, ENV)!;
  const html = await renderPortalInvoice(token, {
    env: ENV,
    fetchImpl: mockFetch({}),
  });
  assert.equal(html.ok, true);
  if (html.ok) {
    assert.match(html.filename, /invoice-NYO-555111\.html/);
    assert.match(html.html, /R 590/);
  }
  const denied = await renderPortalInvoice("bad-token", { env: ENV });
  assert.equal(denied.ok, false);
  if (!denied.ok) assert.equal(denied.status, 401);
});

test("toPortalBookingView includes EFT bank details when configured", () => {
  const view = toPortalBookingView(BOOKING, ENV);
  assert.equal(view.paymentInstructions.kind, "eft");
  assert.equal(view.paymentInstructions.bankDetails?.bankName, "FNB");
  assert.equal(view.paymentInstructions.bankDetails?.reference, BOOKING.reference);
});
