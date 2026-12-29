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

async function withResendResponses<T>(
  responses: Array<{ status: number; body: Record<string, unknown> }>,
  action: (calls: Array<Record<string, unknown>>) => Promise<T>
): Promise<T> {
  const previousKey = process.env.RESEND_API_KEY;
  const previousFrom = process.env.BOOKINGS_FROM_EMAIL;
  const previousNotifications = process.env.NOTIFICATIONS_EMAIL;
  const previousUrl = process.env.SUPABASE_URL;
  const previousServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const previousFetch = globalThis.fetch;
  const previousError = console.error;
  const calls: Array<Record<string, unknown>> = [];

  console.error = () => undefined;

  process.env.RESEND_API_KEY = "re_test_key";
  process.env.BOOKINGS_FROM_EMAIL =
    "Nyokolodi Transit <bookings@nyokolodi-transit.co.za>";
  process.env.NOTIFICATIONS_EMAIL = "bookings@nyokolodi-transit.co.za";
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    calls.push(JSON.parse(String(init?.body ?? "{}")));
    const next = responses[calls.length - 1] ?? responses[responses.length - 1];
    return new Response(JSON.stringify(next.body), {
      status: next.status,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;

  try {
    return await action(calls);
  } finally {
    if (previousKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = previousKey;
    if (previousFrom === undefined) delete process.env.BOOKINGS_FROM_EMAIL;
    else process.env.BOOKINGS_FROM_EMAIL = previousFrom;
    if (previousNotifications === undefined)
      delete process.env.NOTIFICATIONS_EMAIL;
    else process.env.NOTIFICATIONS_EMAIL = previousNotifications;
    if (previousUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = previousUrl;
    if (previousServiceKey === undefined)
      delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = previousServiceKey;
    globalThis.fetch = previousFetch;
    console.error = previousError;
  }
}

test("customer confirmation is sent even when the business notification fails", async () => {
  const result = await withResendResponses(
    [
      {
        status: 500,
        body: {
          statusCode: 500,
          name: "internal_server_error",
          message: "Resend unavailable",
        },
      },
      { status: 200, body: { id: "email_123" } },
    ],
    async (calls) => {
      const outcome = await processNotification(BOOKING);
      return { outcome, calls };
    }
  ).then(({ outcome, calls }) => ({ ...outcome, calls }));

  assert.equal(result.calls.length, 2);
  assert.equal(result.ok, true);
  assert.equal(result.notificationSent, false);
  assert.match(result.notificationError ?? "", /Resend unavailable/);
  assert.equal(result.confirmationSent, true);
  assert.equal(result.confirmationError, undefined);

  const confirmationCall = result.calls[1];
  assert.equal(confirmationCall.to, BOOKING.email);
  assert.match(String(confirmationCall.subject), /Booking received — NYO-104200/);
  assert.equal(confirmationCall.reply_to, "bookings@nyokolodi-transit.co.za");
});

test("booking still reports failure when neither notification nor confirmation can be sent", async () => {
  const result = await withResendResponses(
    [
      {
        status: 500,
        body: {
          statusCode: 500,
          name: "internal_server_error",
          message: "Resend unavailable",
        },
      },
    ],
    (calls) => processNotification(BOOKING).then((outcome) => ({ outcome, calls }))
  );

  assert.equal(result.outcome.ok, false);
  assert.match(result.outcome.error ?? "", /WhatsApp/i);
  assert.equal(result.outcome.notificationSent, false);
  assert.equal(result.outcome.confirmationSent, false);
  assert.equal(result.calls.length, 2);
});
