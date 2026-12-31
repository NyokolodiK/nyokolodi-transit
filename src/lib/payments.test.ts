import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import type { BookingRecord } from "./bookings-store";
import {
  calculateDepositCents,
  parseZarToCents,
  quotePayment,
  resolveBookingTotalCents,
} from "./payments/policy";
import { PaystackProvider, verifyPaystackSignature } from "./payments/paystack";
import type { PaymentProvider } from "./payments/provider";
import {
  initiateOnlinePayment,
  processPaymentWebhook,
} from "./payments/service";

const ENV = {
  SUPABASE_URL: "https://demo.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "srv-key",
  PAYSTACK_SECRET_KEY: "sk_test_123",
  PAYSTACK_WEBHOOK_SECRET: "whsec_test",
  NEXT_PUBLIC_SITE_URL: "https://nyokolodi-transit.co.za",
  PAYMENT_DEPOSIT_PERCENT: "30",
};

const BOOKING: BookingRecord = {
  reference: "NYO-555111",
  status: "awaiting_dispatch",
  payment_method: "online",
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
  customer_phone: "+27821234567",
  customer_email: "sipho@example.co.za",
};

const FAKE_PROVIDER: PaymentProvider = {
  id: "paystack",
  async initialize(input) {
    return {
      ok: true,
      authorizationUrl: `https://checkout.paystack.com/${input.reference}`,
    };
  },
  verifyWebhook() {
    return true;
  },
  parseWebhook(raw) {
    return JSON.parse(raw);
  },
};

test("parseZarToCents parses formatted ZAR fares and rejects non-amounts", () => {
  assert.equal(parseZarToCents("R 3,460"), 346000);
  assert.equal(parseZarToCents("R1 690"), 169000);
  assert.equal(parseZarToCents("R590.50"), 59050);
  assert.equal(parseZarToCents("To be confirmed"), null);
  assert.equal(parseZarToCents("R 500 - R 750"), null);
  assert.equal(parseZarToCents("R0"), null);
});

test("resolveBookingTotalCents prefers the stored numeric total", () => {
  assert.equal(resolveBookingTotalCents({ fare: "R 620", total: 590 }), 59000);
  assert.equal(resolveBookingTotalCents({ fare: "R 620" }), 62000);
  assert.equal(resolveBookingTotalCents({ fare: "Pending" }), null);
});

test("deposit policy rounds up to whole rands and never exceeds total", () => {
  assert.equal(calculateDepositCents(59000, 30), 17700);
  assert.equal(calculateDepositCents(63333, 30), 19000);
  assert.equal(calculateDepositCents(100, 30), 100);
  assert.equal(calculateDepositCents(59000, 100), 59000);
});

test("quotePayment charges only the remaining balance after a deposit", () => {
  const deposit = quotePayment(59000, "unpaid", 0, "deposit", 30);
  assert.equal(deposit.kind, "deposit");
  assert.equal(deposit.amountCents, 17700);
  assert.equal(deposit.amounts.balanceCents, 59000);

  const balance = quotePayment(59000, "deposit_paid", 17700, "full", 30);
  assert.equal(balance.kind, "balance");
  assert.equal(balance.amountCents, 41300);

  const paid = quotePayment(59000, "paid", 59000, "full", 30);
  assert.equal(paid.amountCents, 0);
});

test("Paystack webhook signatures are timing-safe HMAC-SHA512 checks", () => {
  const body = JSON.stringify({ event: "charge.success" });
  const signature = createHmac("sha512", ENV.PAYSTACK_WEBHOOK_SECRET)
    .update(body)
    .digest("hex");
  assert.equal(verifyPaystackSignature(body, signature, ENV.PAYSTACK_WEBHOOK_SECRET), true);
  assert.equal(verifyPaystackSignature(body, "bad", ENV.PAYSTACK_WEBHOOK_SECRET), false);
  assert.equal(verifyPaystackSignature(`${body} `, signature, ENV.PAYSTACK_WEBHOOK_SECRET), false);
});

test("PaystackProvider initializes hosted checkout in cents", async () => {
  const previousFetch = globalThis.fetch;
  let sent: Record<string, unknown> = {};
  globalThis.fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
    sent = JSON.parse(String(init?.body ?? "{}"));
    return new Response(
      JSON.stringify({
        status: true,
        data: { authorization_url: "https://checkout.paystack.com/abc" },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }) as typeof fetch;

  try {
    const result = await new PaystackProvider().initialize(
      {
        email: "sipho@example.co.za",
        amountCents: 17700,
        currency: "ZAR",
        reference: "NYO-555111-DEPOSIT-ABC",
        callbackUrl: "https://nyokolodi-transit.co.za/payments/complete?reference=NYO-555111",
        metadata: { bookingReference: "NYO-555111", kind: "deposit" },
      },
      {
        provider: "paystack",
        secretKey: "sk_test_123",
        webhookSecret: "whsec_test",
        currency: "ZAR",
        depositPercent: 30,
        siteUrl: "https://nyokolodi-transit.co.za",
      }
    );
    assert.equal(result.ok, true);
    assert.equal(result.authorizationUrl, "https://checkout.paystack.com/abc");
    assert.equal(sent.amount, 17700);
    assert.equal(sent.currency, "ZAR");
    assert.equal(sent.reference, "NYO-555111-DEPOSIT-ABC");
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("initiateOnlinePayment refuses cancelled bookings and missing config", async () => {
  const unconfigured = await initiateOnlinePayment(
    { reference: BOOKING.reference, kind: "deposit" },
    { env: {} }
  );
  assert.equal(unconfigured.ok, false);
  if (!unconfigured.ok) assert.equal(unconfigured.status, 503);

  const mockFetch = (async () =>
    new Response(JSON.stringify([{ ...BOOKING, status: "cancelled" }]), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    })) as typeof fetch;
  const cancelled = await initiateOnlinePayment(
    { reference: BOOKING.reference, kind: "deposit" },
    { env: ENV, fetchImpl: mockFetch, provider: FAKE_PROVIDER }
  );
  assert.equal(cancelled.ok, false);
  if (!cancelled.ok) assert.equal(cancelled.status, 409);
});

test("initiateOnlinePayment creates a pending deposit and returns checkout URL", async () => {
  let inserted: Record<string, unknown> = {};
  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    if (url.includes("/rest/v1/bookings?") && method === "GET") {
      return new Response(JSON.stringify([BOOKING]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.endsWith("/rest/v1/payments") && method === "POST") {
      inserted = JSON.parse(String(init?.body ?? "{}"));
      return new Response(JSON.stringify([inserted]), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/payments?") && method === "PATCH") {
      return new Response(JSON.stringify([{ ...inserted, ...JSON.parse(String(init?.body ?? "{}")) }]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response("unexpected", { status: 500 });
  }) as typeof fetch;

  const result = await initiateOnlinePayment(
    { reference: BOOKING.reference, kind: "deposit" },
    { env: ENV, fetchImpl: mockFetch, provider: FAKE_PROVIDER }
  );

  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.kind, "deposit");
    assert.equal(result.amountCents, 17700);
    assert.match(result.authorizationUrl, /checkout\.paystack\.com/);
  }
  assert.equal(inserted.booking_reference, BOOKING.reference);
  assert.equal(inserted.kind, "deposit");
  assert.equal(inserted.amount_cents, 17700);
  assert.equal(inserted.status, "pending");
});

test("payment webhook rejects invalid signatures", async () => {
  const result = await processPaymentWebhook("{}", "bad", {
    env: ENV,
    provider: { ...FAKE_PROVIDER, verifyWebhook: () => false },
  });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.status, 401);
});

test("payment webhook settles a deposit without double-crediting on retry", async () => {
  let payment = {
    booking_reference: BOOKING.reference,
    provider: "paystack",
    provider_reference: "PAY-REF-1",
    kind: "deposit",
    amount_cents: 17700,
    status: "pending",
  };
  let booking: BookingRecord = { ...BOOKING };
  const events: string[] = [];

  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    if (url.includes("/rest/v1/payments?provider_reference=eq.") && method === "GET") {
      return new Response(JSON.stringify([payment]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/payments?provider_reference=eq.") && method === "PATCH") {
      payment = { ...payment, ...JSON.parse(String(init?.body ?? "{}")) };
      events.push("payment_paid");
      return new Response(JSON.stringify([payment]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/payments?booking_reference=eq.") && method === "GET") {
      return new Response(
        JSON.stringify(payment.status === "paid" ? [payment] : []),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url.includes("/rest/v1/bookings?reference=eq.") && method === "GET") {
      return new Response(JSON.stringify([booking]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/bookings?reference=eq.") && method === "PATCH") {
      const patch = JSON.parse(String(init?.body ?? "{}"));
      booking = { ...booking, ...patch };
      events.push(`booking:${patch.payment_status}:${patch.paid_cents}`);
      return new Response(JSON.stringify([booking]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response("unexpected", { status: 500 });
  }) as typeof fetch;

  const event = JSON.stringify({
    type: "payment_succeeded",
    providerReference: "PAY-REF-1",
    amountCents: 17700,
    status: "success",
  });
  const options = { env: ENV, fetchImpl: mockFetch, provider: FAKE_PROVIDER };

  const first = await processPaymentWebhook(event, "ok", options);
  assert.equal(first.ok, true);
  if (first.ok) {
    assert.equal(first.handled, true);
    assert.equal(first.alreadyProcessed, false);
    assert.equal(first.fullyPaid, false);
  }
  assert.equal(booking.payment_status, "deposit_paid");
  assert.equal(booking.paid_cents, 17700);
  assert.equal(booking.status, "awaiting_dispatch");

  const retry = await processPaymentWebhook(event, "ok", options);
  assert.equal(retry.ok, true);
  if (retry.ok) assert.equal(retry.alreadyProcessed, true);
  assert.equal(booking.paid_cents, 17700);
  assert.equal(events.filter((entry) => entry === "payment_paid").length, 1);
});

test("payment webhook rejects amount mismatches", async () => {
  const mockFetch = (async (input: RequestInfo | URL) => {
    if (String(input).includes("provider_reference=eq.")) {
      return new Response(
        JSON.stringify([
          {
            booking_reference: BOOKING.reference,
            provider: "paystack",
            provider_reference: "PAY-REF-2",
            kind: "full",
            amount_cents: 59000,
            status: "pending",
          },
        ]),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    return new Response("unexpected", { status: 500 });
  }) as typeof fetch;
  const event = JSON.stringify({
    type: "payment_succeeded",
    providerReference: "PAY-REF-2",
    amountCents: 100,
  });
  const result = await processPaymentWebhook(event, "ok", {
    env: ENV,
    fetchImpl: mockFetch,
    provider: FAKE_PROVIDER,
  });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.status, 422);
});

test("payment webhook confirms booking once full payment settles", async () => {
  const payment = {
    booking_reference: BOOKING.reference,
    provider: "paystack",
    provider_reference: "PAY-REF-FULL",
    kind: "full",
    amount_cents: 59000,
    status: "pending",
  };
  let booking: BookingRecord = { ...BOOKING };
  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    if (url.includes("/rest/v1/payments?provider_reference=eq.") && method === "GET") {
      return new Response(JSON.stringify([payment]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/payments?provider_reference=eq.") && method === "PATCH") {
      payment.status = "paid";
      return new Response(JSON.stringify([payment]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/payments?booking_reference=eq.")) {
      return new Response(JSON.stringify([{ ...payment, status: "paid" }]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/bookings?reference=eq.") && method === "GET") {
      return new Response(JSON.stringify([booking]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/bookings?reference=eq.") && method === "PATCH") {
      booking = { ...booking, ...JSON.parse(String(init?.body ?? "{}")) };
      return new Response(JSON.stringify([booking]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response("unexpected", { status: 500 });
  }) as typeof fetch;

  const result = await processPaymentWebhook(
    JSON.stringify({
      type: "payment_succeeded",
      providerReference: "PAY-REF-FULL",
      amountCents: 59000,
    }),
    "ok",
    { env: ENV, fetchImpl: mockFetch, provider: FAKE_PROVIDER }
  );
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.fullyPaid, true);
  assert.equal(booking.payment_status, "paid");
  assert.equal(booking.paid_cents, 59000);
  assert.equal(booking.status, "confirmed_paid");
  assert.ok(booking.confirmed_at);
});
