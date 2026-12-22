import test from "node:test";
import assert from "node:assert/strict";
import { processNotification } from "./booking-intake";
import type {
  BookingNotification,
  QuoteNotification,
} from "./notification";

const BOOKING: BookingNotification = {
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

const QUOTE: QuoteNotification = {
  type: "quote",
  quoteId: "QT-10420",
  companyName: "Example Company",
  contactName: "Sipho Ndlovu",
  phone: "+27821234567",
  email: "sipho@example.co.za",
  serviceType: "Corporate Employee Commute",
  vehicleType: "Suzuki Dzire (Sedan)",
  estimatedVehicles: "3 - 5 vehicles",
  notes: "",
};

async function withFailedSupabaseInsert<T>(action: () => Promise<T>) {
  const previousUrl = process.env.SUPABASE_URL;
  const previousKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const previousFetch = globalThis.fetch;

  process.env.SUPABASE_URL = "https://demo.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-key";
  globalThis.fetch = (async () =>
    new Response("insert failed", { status: 500 })) as typeof fetch;

  try {
    return await action();
  } finally {
    if (previousUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = previousUrl;
    if (previousKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = previousKey;
    globalThis.fetch = previousFetch;
  }
}

test("booking submission reports a persistence failure", async () => {
  const result = await withFailedSupabaseInsert(() =>
    processNotification(BOOKING)
  );

  assert.equal(result.ok, false);
  assert.match(result.error ?? "", /couldn't record your booking request/i);
});

test("quote submission reports a persistence failure", async () => {
  const result = await withFailedSupabaseInsert(() =>
    processNotification(QUOTE)
  );

  assert.equal(result.ok, false);
  assert.match(result.error ?? "", /couldn't record your quote request/i);
});
