import test from "node:test";
import assert from "node:assert/strict";
import { GET } from "../app/api/bookings/confirm/route";
import { createConfirmToken, type BookingRecord } from "./bookings-store";
import {
  buildClientConfirmedWhatsAppUrl,
  buildConfirmUrl,
  processEftConfirmation,
  recordToBookingNotification,
} from "./confirm-booking";

const SAMPLE_RECORD: BookingRecord = {
  reference: "NYO-104200",
  status: "confirmed_paid",
  payment_method: "eft",
  service: "Airport Transfer",
  pickup: "Centurion",
  dropoff: "OR Tambo Airport",
  trip_date: "2026-12-20",
  trip_time: "08:00",
  passengers: 2,
  luggage: 2,
  vehicle: "Suzuki Dzire (Sedan)",
  distance_km: 45,
  fare: "R495",
  customer_name: "Sipho Ndlovu",
  customer_phone: "082 123 4567",
  customer_email: "sipho@example.co.za",
};

test("buildConfirmUrl generates a signed confirmation link", () => {
  const url = buildConfirmUrl("NYO-104200", {
    CONFIRMATION_SECRET: "test-secret",
    NEXT_PUBLIC_SITE_URL: "https://nyokolodi-transit.co.za/",
  });

  assert.ok(url);
  assert.match(
    url,
    /^https:\/\/nyokolodi-transit\.co\.za\/api\/bookings\/confirm\?ref=NYO-104200&token=[a-f0-9]{64}$/
  );
});

test("buildClientConfirmedWhatsAppUrl formats SA local numbers to 27", () => {
  const url = buildClientConfirmedWhatsAppUrl(SAMPLE_RECORD);
  assert.match(url, /^https:\/\/wa\.me\/27821234567\?text=/);
  assert.match(decodeURIComponent(url), /trip is CONFIRMED!/);
  assert.match(decodeURIComponent(url), /EFT Received/);
});

test("processEftConfirmation rejects invalid tokens with 403", async () => {
  const result = await processEftConfirmation("NYO-104200", "wrong-token", {
    env: {
      CONFIRMATION_SECRET: "test-secret",
      SUPABASE_URL: "https://demo.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "srv-key",
    },
  });

  assert.equal(result.status, 403);
  assert.equal(result.ok, false);
});

test("processEftConfirmation updates Supabase and triggers customer email", async () => {
  const env = {
    CONFIRMATION_SECRET: "test-secret",
    SUPABASE_URL: "https://demo.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "srv-key",
  };
  const token = createConfirmToken("NYO-104200", env)!;
  let emailedRef = "";

  const mockFetch = (async () =>
    new Response(JSON.stringify([SAMPLE_RECORD]), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    })) as typeof fetch;

  const result = await processEftConfirmation("NYO-104200", token, {
    env,
    fetchImpl: mockFetch,
    notifyCustomer: async (payload) => {
      emailedRef = payload.reference;
      return { ok: true };
    },
  });

  assert.equal(result.status, 200);
  assert.equal(result.ok, true);
  assert.equal(emailedRef, "NYO-104200");
  assert.equal(result.customerEmailStatus, "sent");
  assert.equal(result.customerEmailError, undefined);
});

test("processEftConfirmation reports customer email failure without failing the booking", async () => {
  const env = {
    CONFIRMATION_SECRET: "test-secret",
    SUPABASE_URL: "https://demo.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "srv-key",
  };
  const token = createConfirmToken("NYO-104200", env)!;
  const mockFetch = (async () =>
    new Response(JSON.stringify([SAMPLE_RECORD]), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    })) as typeof fetch;

  const result = await processEftConfirmation("NYO-104200", token, {
    env,
    fetchImpl: mockFetch,
    notifyCustomer: async () => ({ ok: false, error: "Resend is down" }),
  });

  assert.equal(result.status, 200);
  assert.equal(result.ok, true);
  assert.equal(result.customerEmailStatus, "failed");
  assert.equal(result.customerEmailError, "Resend is down");
});

test("processEftConfirmation skips email when the booking has no customer email", async () => {
  const env = {
    CONFIRMATION_SECRET: "test-secret",
    SUPABASE_URL: "https://demo.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "srv-key",
  };
  const token = createConfirmToken("NYO-104200", env)!;
  let notified = false;
  const mockFetch = (async () =>
    new Response(
      JSON.stringify([{ ...SAMPLE_RECORD, customer_email: "" }]),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }
    )) as typeof fetch;

  const result = await processEftConfirmation("NYO-104200", token, {
    env,
    fetchImpl: mockFetch,
    notifyCustomer: async () => {
      notified = true;
      return { ok: true };
    },
  });

  assert.equal(result.status, 200);
  assert.equal(result.ok, true);
  assert.equal(notified, false);
  assert.equal(result.customerEmailStatus, "skipped");
});

async function callConfirmRoute(options: {
  record: BookingRecord;
  resendStatus: number;
  resendBody: Record<string, unknown>;
}) {
  const env = {
    CONFIRMATION_SECRET: "test-secret",
    SUPABASE_URL: "https://demo.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "srv-key",
    RESEND_API_KEY: "re_test_key",
    BOOKINGS_FROM_EMAIL:
      "Nyokolodi Transit <bookings@nyokolodi-transit.co.za>",
    NOTIFICATIONS_EMAIL: "bookings@nyokolodi-transit.co.za",
  };
  const keys = [
    "CONFIRMATION_SECRET",
    "SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY",
    "RESEND_API_KEY",
    "BOOKINGS_FROM_EMAIL",
    "NOTIFICATIONS_EMAIL",
    "NEXT_PUBLIC_SITE_URL",
    "WHATSAPP_TOKEN",
    "WHATSAPP_PHONE_NUMBER_ID",
    "WHATSAPP_BOOKING_TEMPLATE",
  ];
  const previous = new Map<string, string | undefined>();
  for (const key of keys) previous.set(key, process.env[key]);
  const previousFetch = globalThis.fetch;
  const emailCalls: Array<Record<string, unknown>> = [];

  Object.assign(process.env, env);
  delete process.env.NEXT_PUBLIC_SITE_URL;
  delete process.env.WHATSAPP_TOKEN;
  delete process.env.WHATSAPP_PHONE_NUMBER_ID;
  delete process.env.WHATSAPP_BOOKING_TEMPLATE;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    if (url.includes("api.resend.com")) {
      emailCalls.push(JSON.parse(String(init?.body ?? "{}")));
      return new Response(JSON.stringify(options.resendBody), {
        status: options.resendStatus,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/bookings")) {
      return new Response(JSON.stringify([options.record]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    throw new Error(`Unexpected fetch: ${url}`);
  }) as typeof fetch;

  try {
    const token = createConfirmToken(options.record.reference, env)!;
    const response = await GET(
      new Request(
        `https://nyokolodi-transit.co.za/api/bookings/confirm?ref=${encodeURIComponent(
          options.record.reference
        )}&token=${token}`
      )
    );
    return { response, body: await response.text(), emailCalls };
  } finally {
    for (const key of keys) {
      const value = previous.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    globalThis.fetch = previousFetch;
  }
}

test("confirm route sends the confirmed-booking email and reports success accurately", async () => {
  const result = await callConfirmRoute({
    record: SAMPLE_RECORD,
    resendStatus: 200,
    resendBody: { id: "email_123" },
  });

  assert.equal(result.response.status, 200);
  assert.match(result.body, /Trip Confirmed/);
  assert.match(result.body, /booking confirmation email has been sent to sipho@example\.co\.za/i);
  assert.doesNotMatch(result.body, /has been triggered/);
  assert.equal(result.emailCalls.length, 1);
  assert.match(
    String(result.emailCalls[0].subject),
    /Booking confirmed — NYO-104200/
  );
});

test("confirm route reports a failed confirmation email instead of claiming success", async () => {
  const previousError = console.error;
  console.error = () => undefined;
  try {
    const result = await callConfirmRoute({
      record: SAMPLE_RECORD,
      resendStatus: 500,
      resendBody: {
        statusCode: 500,
        name: "internal_server_error",
        message: "Resend unavailable",
      },
    });

    assert.equal(result.response.status, 200);
    assert.match(result.body, /Trip Confirmed/);
    assert.match(result.body, /booking confirmation email could not be sent/i);
    assert.match(result.body, /Resend unavailable/);
    assert.doesNotMatch(result.body, /has been triggered/);
  } finally {
    console.error = previousError;
  }
});

test("confirm route reports when the customer has no email address", async () => {
  const result = await callConfirmRoute({
    record: { ...SAMPLE_RECORD, customer_email: "" },
    resendStatus: 200,
    resendBody: { id: "email_123" },
  });

  assert.equal(result.response.status, 200);
  assert.match(result.body, /No customer email address was provided/i);
  assert.equal(result.emailCalls.length, 0);
});

test("recordToBookingNotification restores the stored pricing snapshot", () => {
  const notification = recordToBookingNotification({
    ...SAMPLE_RECORD,
    pricing_breakdown: {
      pricingMode: "corridor",
      tripKm: 41,
      hubToPickupKm: 0,
      dropoffToHubKm: 38,
      tripCost: 590,
      deadheadFee: 0,
      afterHoursFee: 0,
      total: 590,
      needsManualConfirmation: false,
    },
  });

  assert.equal(notification.pricingMode, "corridor");
  assert.equal(notification.tripKm, 41);
  assert.equal(notification.tripDistanceKm, 41);
  assert.equal(notification.approachDistanceKm, 0);
  assert.equal(notification.tripCost, 590);
  assert.equal(notification.total, 590);
});
