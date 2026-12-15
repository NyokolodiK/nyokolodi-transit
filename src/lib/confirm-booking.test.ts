import test from "node:test";
import assert from "node:assert/strict";
import { createConfirmToken, type BookingRecord } from "./bookings-store";
import {
  buildClientConfirmedWhatsAppUrl,
  buildConfirmUrl,
  processEftConfirmation,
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
    },
  });

  assert.equal(result.status, 200);
  assert.equal(result.ok, true);
  assert.equal(emailedRef, "NYO-104200");
});
