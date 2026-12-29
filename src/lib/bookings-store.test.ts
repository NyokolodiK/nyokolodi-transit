import test from "node:test";
import assert from "node:assert/strict";
import type { BookingNotification } from "./notification";
import {
  confirmEftBooking,
  createConfirmToken,
  createReplyToken,
  getBookingByReference,
  getSupabaseConfig,
  initialBookingStatus,
  saveBooking,
  toBookingRecord,
  verifyConfirmToken,
  verifyReplyToken,
} from "./bookings-store";

const SAMPLE_BOOKING: BookingNotification = {
  type: "booking",
  reference: "NYO-104200",
  service: "Airport Transfer",
  pickup: "Centurion",
  dropoff: "OR Tambo Airport",
  date: "2026-12-20",
  time: "08:00",
  passengers: 2,
  luggage: 2,
  vehicle: "Suzuki Dzire (Sedan)",
  distanceKm: 45,
  fare: "R495",
  paymentMethod: "eft",
  name: "Sipho Ndlovu",
  phone: "+27821234567",
  email: "sipho@example.co.za",
};

test("getSupabaseConfig requires both URL and service role key", () => {
  assert.equal(getSupabaseConfig({}), null);
  assert.equal(getSupabaseConfig({ SUPABASE_URL: "https://abc.supabase.co" }), null);
  assert.deepEqual(
    getSupabaseConfig({
      SUPABASE_URL: "https://abc.supabase.co/",
      SUPABASE_SERVICE_ROLE_KEY: "secret-key",
    }),
    { url: "https://abc.supabase.co", serviceRoleKey: "secret-key" }
  );
});

test("new booking records wait for dispatch confirmation regardless of payment method", () => {
  assert.equal(initialBookingStatus(), "awaiting_dispatch");
  assert.equal(toBookingRecord(SAMPLE_BOOKING).status, "awaiting_dispatch");
  assert.equal(
    toBookingRecord({ ...SAMPLE_BOOKING, paymentMethod: "cash" }).status,
    "awaiting_dispatch"
  );
});

test("createConfirmToken and verifyConfirmToken validate HMAC signatures", () => {
  const env = { CONFIRMATION_SECRET: "super-secret" };
  const token = createConfirmToken("NYO-104200", env);
  assert.ok(token);
  assert.equal(verifyConfirmToken("NYO-104200", token, env), true);
  assert.equal(verifyConfirmToken("NYO-999999", token, env), false);
  assert.equal(verifyConfirmToken("NYO-104200", "bad-token", env), false);
});

test("reply tokens are domain-separated from confirmation tokens", () => {
  const env = { CONFIRMATION_SECRET: "super-secret" };
  const replyToken = createReplyToken("NYO-104200", env);
  const confirmToken = createConfirmToken("NYO-104200", env);

  assert.ok(replyToken);
  assert.ok(confirmToken);
  assert.notEqual(replyToken, confirmToken);
  assert.equal(verifyReplyToken("NYO-104200", replyToken, env), true);
  assert.equal(verifyReplyToken("NYO-999999", replyToken, env), false);
  assert.equal(verifyReplyToken("NYO-104200", "bad-token", env), false);
  assert.equal(verifyConfirmToken("NYO-104200", replyToken, env), false);
  assert.equal(verifyReplyToken("NYO-104200", confirmToken, env), false);
});

test("saveBooking skips gracefully when Supabase is not configured", async () => {
  const result = await saveBooking(SAMPLE_BOOKING, { env: {} });
  assert.deepEqual(result, { ok: true, skipped: true });
});

test("saveBooking posts record to Supabase REST API", async () => {
  let calledUrl = "";
  let calledMethod = "";
  let sentBody = "";

  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calledUrl = String(input);
    calledMethod = init?.method ?? "";
    sentBody = String(init?.body ?? "");
    return new Response(JSON.stringify([toBookingRecord(SAMPLE_BOOKING)]), {
      status: 201,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;

  const result = await saveBooking(SAMPLE_BOOKING, {
    env: {
      SUPABASE_URL: "https://demo.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "srv-key",
    },
    fetchImpl: mockFetch,
  });

  assert.equal(result.ok, true);
  assert.equal(calledUrl, "https://demo.supabase.co/rest/v1/bookings");
  assert.equal(calledMethod, "POST");
  assert.match(sentBody, /"reference":"NYO-104200"/);
  assert.match(sentBody, /"status":"awaiting_dispatch"/);
});

test("getBookingByReference fetches a booking by reference", async () => {
  let calledUrl = "";
  let calledMethod = "";

  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calledUrl = String(input);
    calledMethod = init?.method ?? "";
    return new Response(JSON.stringify([toBookingRecord(SAMPLE_BOOKING)]), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;

  const result = await getBookingByReference("NYO-104200", {
    env: {
      SUPABASE_URL: "https://demo.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "srv-key",
    },
    fetchImpl: mockFetch,
  });

  assert.equal(result.ok, true);
  assert.equal(result.data?.reference, "NYO-104200");
  assert.equal(
    calledUrl,
    "https://demo.supabase.co/rest/v1/bookings?reference=eq.NYO-104200&select=*"
  );
  assert.equal(calledMethod, "GET");
});

test("getBookingByReference returns null when no booking matches", async () => {
  const mockFetch = (async () =>
    new Response(JSON.stringify([]), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    })) as typeof fetch;

  const result = await getBookingByReference("NYO-000000", {
    env: {
      SUPABASE_URL: "https://demo.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "srv-key",
    },
    fetchImpl: mockFetch,
  });

  assert.equal(result.ok, true);
  assert.equal(result.data, null);
});

test("getBookingByReference fails when Supabase is not configured", async () => {
  const result = await getBookingByReference("NYO-104200", { env: {} });
  assert.equal(result.ok, false);
  assert.match(result.error ?? "", /Supabase is not configured/i);
});

test("confirmEftBooking patches booking status to confirmed_paid", async () => {
  let calledUrl = "";
  let calledMethod = "";

  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calledUrl = String(input);
    calledMethod = init?.method ?? "";
    return new Response(
      JSON.stringify([
        { ...toBookingRecord(SAMPLE_BOOKING), status: "confirmed_paid" },
      ]),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }) as typeof fetch;

  const result = await confirmEftBooking("NYO-104200", {
    env: {
      SUPABASE_URL: "https://demo.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "srv-key",
    },
    fetchImpl: mockFetch,
  });

  assert.equal(result.ok, true);
  assert.equal(result.data?.status, "confirmed_paid");
  assert.equal(
    calledUrl,
    "https://demo.supabase.co/rest/v1/bookings?reference=eq.NYO-104200"
  );
  assert.equal(calledMethod, "PATCH");
});
