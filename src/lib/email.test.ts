import test from "node:test";
import assert from "node:assert/strict";
import {
  sendBookingConfirmed,
  sendBookingReply,
  sendNotification,
} from "./email";
import { SITE } from "./site";
import type { BookingNotification } from "./notification";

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
  tripDistanceKm: 45,
  fare: "R590",
  paymentMethod: "eft",
  name: "Sipho Ndlovu",
  phone: "082 123 4567",
  email: "sipho@example.co.za",
};

async function withEmailEnv<T>(
  action: (calls: Array<Record<string, unknown>>) => Promise<T>
): Promise<T> {
  const previousKey = process.env.RESEND_API_KEY;
  const previousFrom = process.env.BOOKINGS_FROM_EMAIL;
  const previousFetch = globalThis.fetch;
  const calls: Array<Record<string, unknown>> = [];

  process.env.RESEND_API_KEY = "re_test_key";
  process.env.BOOKINGS_FROM_EMAIL = "Nyokolodi Transit <bookings@nyokolodi-transit.co.za>";
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    calls.push(JSON.parse(String(init?.body ?? "{}")));
    return new Response(JSON.stringify({ id: "email_123" }), {
      status: 200,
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
    globalThis.fetch = previousFetch;
  }
}

test("sendBookingConfirmed sends a distinct confirmed email with reply-to bookings", async () => {
  await withEmailEnv(async (calls) => {
    const result = await sendBookingConfirmed(BOOKING);

    assert.equal(result.ok, true);
    assert.equal(calls.length, 1);
    const email = calls[0];
    assert.match(String(email.subject), /Booking confirmed — NYO-104200/);
    assert.equal(email.reply_to, SITE.bookingsEmail);
    assert.equal(email.to, BOOKING.email);
    assert.match(String(email.html), /Booking Confirmed/);
    assert.match(String(email.html), /You&#x27;re confirmed, Sipho!/);
    assert.match(String(email.html), /NYO-104200/);
    assert.doesNotMatch(String(email.html), /Booking Request Received/);
  });
});

test("sendBookingConfirmed skips sending when no email is provided", async () => {
  await withEmailEnv(async (calls) => {
    const result = await sendBookingConfirmed({ ...BOOKING, email: "" });

    assert.equal(result.ok, false);
    assert.match(result.error ?? "", /No customer email address provided/i);
    assert.equal(calls.length, 0);
  });
});

test("sendBookingReply sends a branded reply with reply-to bookings", async () => {
  await withEmailEnv(async (calls) => {
    const result = await sendBookingReply({
      booking: {
        ...BOOKING,
        breakdown: "Internal only — base R400 + 15 km × R12.50",
      },
      subject: "Re: Your booking NYO-104200",
      message: "Hi Sipho,\n\nYour driver will meet you at arrivals.",
    });

    assert.equal(result.ok, true);
    assert.equal(calls.length, 1);
    const email = calls[0];
    assert.equal(email.subject, "Re: Your booking NYO-104200");
    assert.equal(email.reply_to, SITE.bookingsEmail);
    assert.equal(email.to, BOOKING.email);
    assert.match(String(email.html), /A message about your booking/);
    assert.match(String(email.html), /Your driver will meet you at arrivals\./);
    assert.match(String(email.html), /NYO-104200/);
    assert.doesNotMatch(String(email.html), /Internal only/);
    assert.doesNotMatch(String(email.html), /Booking Request Received/);
  });
});

test("sendBookingReply falls back to a default subject and skips missing emails", async () => {
  await withEmailEnv(async (calls) => {
    const sent = await sendBookingReply({
      booking: BOOKING,
      subject: "   ",
      message: "Hello",
    });
    assert.equal(sent.ok, true);
    assert.match(
      String(calls[0].subject),
      /Update on your booking NYO-104200 \| Nyokolodi Transit/
    );

    const skipped = await sendBookingReply({
      booking: { ...BOOKING, email: "" },
      subject: "Re: booking",
      message: "Hello",
    });
    assert.equal(skipped.ok, false);
    assert.equal(calls.length, 1);
  });
});

test("business booking notification links to the signed reply page", async () => {
  const previousSecret = process.env.CONFIRMATION_SECRET;
  const previousSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  process.env.CONFIRMATION_SECRET = "test-secret";
  process.env.NEXT_PUBLIC_SITE_URL = "https://nyokolodi-transit.co.za";

  try {
    await withEmailEnv(async (calls) => {
      const result = await sendNotification(BOOKING);

      assert.equal(result.ok, true);
      const html = String(calls[0].html);
      assert.match(html, /Reply to customer/);
      assert.match(
        html,
        /https:\/\/nyokolodi-transit\.co\.za\/bookings\/reply\?ref=NYO-104200(?:&amp;|&)token=[a-f0-9]{64}/
      );
    });
  } finally {
    if (previousSecret === undefined) delete process.env.CONFIRMATION_SECRET;
    else process.env.CONFIRMATION_SECRET = previousSecret;
    if (previousSiteUrl === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
    else process.env.NEXT_PUBLIC_SITE_URL = previousSiteUrl;
  }
});

test("booking confirmation email shows only the all-in fare without internal breakdown", async () => {
  await withEmailEnv(async (calls) => {
    const result = await sendBookingConfirmed({
      ...BOOKING,
      pricingMode: "distance",
      tripKm: 21,
      hubToPickupKm: 40,
      dropoffToHubKm: 35,
      tripCost: 325.5,
      deadheadFee: 175,
      emptyReturnFee: 0,
      minFareApplied: true,
      subtotalBeforeSurcharges: 650,
      afterHoursFee: 97.5,
      holidayFee: 0,
      waitingFee: 0,
      returnDiscount: 0,
      total: 750,
      fare: "R 750",
      needsManualConfirmation: false,
    });

    assert.equal(result.ok, true);
    const html = String(calls[0].html);
    assert.match(html, /R 750/);
    assert.doesNotMatch(
      html,
      /Trip Distance|Trip Fare|Positioning Fee|After-Hours|Final Total|per vehicle|Centurion hub|pricingMode|Minimum Cost Recovery|Minimum Fare|Empty-Return|operating cost/i
    );
  });
});

test("staff booking notification keeps the internal itemised pricing breakdown", async () => {
  const previousSecret = process.env.CONFIRMATION_SECRET;
  process.env.CONFIRMATION_SECRET = "test-secret";

  try {
    await withEmailEnv(async (calls) => {
      const result = await sendNotification({
        ...BOOKING,
        pricingMode: "distance",
        tripKm: 21,
        hubToPickupKm: 40,
        dropoffToHubKm: 35,
        tripCost: 325.5,
        deadheadFee: 175,
        emptyReturnFee: 0,
        minFareApplied: true,
        subtotalBeforeSurcharges: 650,
        afterHoursFee: 97.5,
        holidayFee: 0,
        waitingFee: 0,
        returnDiscount: 0,
        total: 750,
        fare: "R 750",
        needsManualConfirmation: false,
      });

      assert.equal(result.ok, true);
      const html = String(calls[0].html);
      assert.match(html, /Fare breakdown/);
      assert.match(html, /Trip Distance/);
      assert.match(html, /21 km/);
      assert.match(html, /Trip Fare/);
      assert.match(html, /R 475/);
      assert.match(html, /Positioning Fee/);
      assert.match(html, /R 175/);
      assert.match(html, /After-Hours/);
      assert.match(html, /R 97\.50/);
      assert.match(html, /Final Total/);
      assert.match(html, /R 750/);
    });
  } finally {
    if (previousSecret === undefined) delete process.env.CONFIRMATION_SECRET;
    else process.env.CONFIRMATION_SECRET = previousSecret;
  }
});
