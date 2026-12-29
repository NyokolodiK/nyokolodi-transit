import test from "node:test";
import assert from "node:assert/strict";
import { POST } from "../app/api/bookings/reply/route";
import { createReplyToken, type BookingRecord } from "./bookings-store";
import {
  buildDefaultReplyMessage,
  buildDefaultReplySubject,
  buildReplyUrl,
  processBookingReply,
  validateReplyInput,
} from "./reply-booking";
import { SITE } from "./site";
import type { BookingNotification } from "./notification";

const SAMPLE_RECORD: BookingRecord = {
  reference: "NYO-104200",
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
  distance_km: 45,
  fare: "R590",
  customer_name: "Sipho Ndlovu",
  customer_phone: "082 123 4567",
  customer_email: "sipho@example.co.za",
};

const ENV = {
  CONFIRMATION_SECRET: "test-secret",
  SUPABASE_URL: "https://demo.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "srv-key",
};

function mockBookingFetch(rows: BookingRecord[]): typeof fetch {
  return (async () =>
    new Response(JSON.stringify(rows), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    })) as typeof fetch;
}

test("buildReplyUrl generates a signed reply page link", () => {
  const url = buildReplyUrl("NYO-104200", {
    CONFIRMATION_SECRET: "test-secret",
    NEXT_PUBLIC_SITE_URL: "https://nyokolodi-transit.co.za/",
  });

  assert.ok(url);
  assert.match(
    url,
    /^https:\/\/nyokolodi-transit\.co\.za\/bookings\/reply\?ref=NYO-104200&token=[a-f0-9]{64}$/
  );
  assert.equal(buildReplyUrl("NYO-104200", {}), null);
});

test("default reply subject and message include the trip details", () => {
  assert.equal(
    buildDefaultReplySubject({
      reference: "NYO-104200",
      pickup: "Centurion",
      dropoff: "OR Tambo Airport",
    }),
    "Re: Your booking NYO-104200 (Centurion → OR Tambo Airport)"
  );

  const message = buildDefaultReplyMessage({
    name: "Sipho Ndlovu",
    reference: "NYO-104200",
    pickup: "Centurion",
    dropoff: "OR Tambo Airport",
  });

  assert.match(message, /^Hi Sipho,/);
  assert.match(message, /booking NYO-104200 \(Centurion → OR Tambo Airport\)/);
  assert.match(message, /Kind regards,\nNyokolodi Transit$/);
});

test("validateReplyInput trims input, normalises lines and applies fallbacks", () => {
  const valid = validateReplyInput({
    subject: "  Re: booking\r\nupdate  ",
    message: "  Hi Sipho,\r\n\r\nSee you soon.  ",
  });

  assert.deepEqual(valid, {
    ok: true,
    subject: "Re: booking update",
    message: "Hi Sipho,\n\nSee you soon.",
  });

  const fallback = validateReplyInput({ subject: "   ", message: "Hello" });
  assert.equal(fallback.ok, true);
  if (fallback.ok) {
    assert.equal(fallback.subject, "Message from Nyokolodi Transit");
  }
});

test("validateReplyInput rejects empty or oversized replies", () => {
  const empty = validateReplyInput({ subject: "Hi", message: "   " });
  assert.equal(empty.ok, false);
  if (!empty.ok) assert.match(empty.error, /write a reply message/i);

  const tooLong = validateReplyInput({ message: "x".repeat(5001) });
  assert.equal(tooLong.ok, false);
  if (!tooLong.ok) assert.match(tooLong.error, /5000 characters/i);

  const longSubject = validateReplyInput({
    subject: "s".repeat(201),
    message: "Hello",
  });
  assert.equal(longSubject.ok, false);
  if (!longSubject.ok) assert.match(longSubject.error, /200 characters/i);
});

test("processBookingReply rejects missing or invalid tokens", async () => {
  const missing = await processBookingReply(
    { reference: "NYO-104200", message: "Hello" },
    { env: ENV, sendReply: async () => ({ ok: true }) }
  );
  assert.equal(missing.status, 400);
  assert.equal(missing.ok, false);

  const invalid = await processBookingReply(
    {
      reference: "NYO-104200",
      token: "bad-token",
      message: "Hello",
    },
    { env: ENV, sendReply: async () => ({ ok: true }) }
  );
  assert.equal(invalid.status, 403);
  assert.equal(invalid.ok, false);
});

test("processBookingReply validates the message before loading the booking", async () => {
  let fetched = false;
  const result = await processBookingReply(
    {
      reference: "NYO-104200",
      token: createReplyToken("NYO-104200", ENV)!,
      subject: "Re: booking",
      message: "   ",
    },
    {
      env: ENV,
      fetchImpl: (async () => {
        fetched = true;
        return new Response("[]", { status: 200 });
      }) as typeof fetch,
      sendReply: async () => ({ ok: true }),
    }
  );

  assert.equal(result.status, 400);
  assert.equal(fetched, false);
});

test("processBookingReply loads the booking and sends the branded reply", async () => {
  let sent:
    | { booking: BookingNotification; subject: string; message: string }
    | undefined;

  const result = await processBookingReply(
    {
      reference: "NYO-104200",
      token: createReplyToken("NYO-104200", ENV)!,
      subject: "Re: Your booking NYO-104200",
      message: "Hi Sipho,\n\nWe have moved your pickup to 09:00.",
    },
    {
      env: ENV,
      fetchImpl: mockBookingFetch([SAMPLE_RECORD]),
      sendReply: async (input) => {
        sent = input;
        return { ok: true };
      },
    }
  );

  assert.equal(result.status, 200);
  assert.equal(result.ok, true);
  assert.match(result.message, /sipho@example\.co\.za/);
  assert.equal(sent?.booking.reference, "NYO-104200");
  assert.equal(sent?.booking.email, "sipho@example.co.za");
  assert.equal(sent?.subject, "Re: Your booking NYO-104200");
  assert.match(sent?.message ?? "", /moved your pickup to 09:00/);
});

test("processBookingReply returns 404 when the booking does not exist", async () => {
  const result = await processBookingReply(
    {
      reference: "NYO-999999",
      token: createReplyToken("NYO-999999", ENV)!,
      message: "Hello",
    },
    {
      env: ENV,
      fetchImpl: mockBookingFetch([]),
      sendReply: async () => ({ ok: true }),
    }
  );

  assert.equal(result.status, 404);
  assert.equal(result.ok, false);
});

test("processBookingReply rejects bookings without a customer email", async () => {
  const result = await processBookingReply(
    {
      reference: "NYO-104200",
      token: createReplyToken("NYO-104200", ENV)!,
      message: "Hello",
    },
    {
      env: ENV,
      fetchImpl: mockBookingFetch([{ ...SAMPLE_RECORD, customer_email: "" }]),
      sendReply: async () => ({ ok: true }),
    }
  );

  assert.equal(result.status, 400);
  assert.match(result.message, /no customer email address/i);
});

test("processBookingReply reports send failures", async () => {
  const result = await processBookingReply(
    {
      reference: "NYO-104200",
      token: createReplyToken("NYO-104200", ENV)!,
      message: "Hello",
    },
    {
      env: ENV,
      fetchImpl: mockBookingFetch([SAMPLE_RECORD]),
      sendReply: async () => ({ ok: false, error: "Resend is down" }),
    }
  );

  assert.equal(result.status, 502);
  assert.equal(result.ok, false);
  assert.match(result.message, /Resend is down/);
});

async function withRouteEnv<T>(
  action: (calls: Array<Record<string, unknown>>) => Promise<T>
): Promise<T> {
  const keys = [
    "CONFIRMATION_SECRET",
    "SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY",
    "RESEND_API_KEY",
    "BOOKINGS_FROM_EMAIL",
    "NEXT_PUBLIC_SITE_URL",
  ];
  const previous = new Map<string, string | undefined>();
  for (const key of keys) previous.set(key, process.env[key]);
  const previousFetch = globalThis.fetch;
  const calls: Array<Record<string, unknown>> = [];

  Object.assign(process.env, {
    CONFIRMATION_SECRET: "test-secret",
    SUPABASE_URL: "https://demo.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "srv-key",
    RESEND_API_KEY: "re_test_key",
    BOOKINGS_FROM_EMAIL:
      "Nyokolodi Transit <bookings@nyokolodi-transit.co.za>",
    NEXT_PUBLIC_SITE_URL: "https://nyokolodi-transit.co.za",
  });

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    if (url.includes("api.resend.com")) {
      calls.push(JSON.parse(String(init?.body ?? "{}")));
      return new Response(JSON.stringify({ id: "email_123" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/bookings")) {
      return new Response(JSON.stringify([SAMPLE_RECORD]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    throw new Error(`Unexpected fetch: ${url}`);
  }) as typeof fetch;

  try {
    return await action(calls);
  } finally {
    for (const key of keys) {
      const value = previous.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    globalThis.fetch = previousFetch;
  }
}

test("reply endpoint sends a branded email and returns success", async () => {
  const result = await withRouteEnv(async (calls) => {
    const token = createReplyToken("NYO-104200", {
      CONFIRMATION_SECRET: "test-secret",
    })!;
    const response = await POST(
      new Request("https://nyokolodi-transit.co.za/api/bookings/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reference: "NYO-104200",
          token,
          subject: "Re: Your booking NYO-104200",
          message: "Hi Sipho,\n\nYour driver will meet you at arrivals.",
        }),
      })
    );
    return { response, body: await response.json(), calls };
  });

  assert.equal(result.response.status, 200);
  assert.equal(result.body.ok, true);
  assert.match(result.body.message, /Reply sent to sipho@example\.co\.za/);
  assert.equal(result.calls.length, 1);

  const email = result.calls[0];
  assert.equal(email.to, SAMPLE_RECORD.customer_email);
  assert.equal(email.reply_to, SITE.bookingsEmail);
  assert.equal(email.subject, "Re: Your booking NYO-104200");
  assert.match(
    String(email.html),
    /Your driver will meet you at arrivals\./
  );
  assert.match(String(email.html), /A message about your booking/);
});

test("reply endpoint rejects invalid reply tokens", async () => {
  const result = await withRouteEnv(async (calls) => {
    const response = await POST(
      new Request("https://nyokolodi-transit.co.za/api/bookings/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reference: "NYO-104200",
          token: "bad-token",
          subject: "Re: booking",
          message: "Hello",
        }),
      })
    );
    return { response, body: await response.json(), calls };
  });

  assert.equal(result.response.status, 403);
  assert.equal(result.body.ok, false);
  assert.equal(result.calls.length, 0);
});
