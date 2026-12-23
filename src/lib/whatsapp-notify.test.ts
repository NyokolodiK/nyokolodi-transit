import test from "node:test";
import assert from "node:assert/strict";
import type {
  BookingNotification,
  QuoteNotification,
} from "./notification";
import { notifyCustomerOnWhatsApp } from "./whatsapp-notify";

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
  phone: "082 123 4567",
  email: "sipho@example.co.za",
};

const QUOTE: QuoteNotification = {
  type: "quote",
  quoteId: "QT-10420",
  companyName: "Example Company",
  contactName: "Sipho Ndlovu",
  phone: "082 123 4567",
  email: "sipho@example.co.za",
  serviceType: "Corporate Employee Commute",
  estimatedVehicles: "3 - 5 vehicles",
  notes: "",
};

test("booking template uses its configured name and five booking parameters", async () => {
  let sentBody = "";
  const result = await notifyCustomerOnWhatsApp(BOOKING, {
    env: {
      WHATSAPP_TOKEN: "test-token",
      WHATSAPP_PHONE_NUMBER_ID: "123456",
      WHATSAPP_BOOKING_TEMPLATE: "booking_confirmation",
      WHATSAPP_BOOKING_TEMPLATE_LANG: "en_US",
    },
    fetchImpl: (async (_input: RequestInfo | URL, init?: RequestInit) => {
      sentBody = String(init?.body ?? "");
      return new Response("{}", { status: 200 });
    }) as typeof fetch,
  });

  assert.equal(result?.ok, true);
  const body = JSON.parse(sentBody);
  assert.equal(body.template.name, "booking_confirmation");
  assert.equal(body.template.language.code, "en_US");
  assert.deepEqual(
    body.template.components[0].parameters.map(
      (parameter: { text: string }) => parameter.text
    ),
    [
      "Sipho Ndlovu",
      "NYO-104200",
      "Centurion to OR Tambo Airport",
      "2026-12-20 08:00",
      "R495",
    ]
  );
});

test("booking template is not sent for quotes", async () => {
  let called = false;
  const result = await notifyCustomerOnWhatsApp(QUOTE, {
    env: {
      WHATSAPP_TOKEN: "test-token",
      WHATSAPP_PHONE_NUMBER_ID: "123456",
      WHATSAPP_BOOKING_TEMPLATE: "booking_confirmation",
    },
    fetchImpl: (async () => {
      called = true;
      return new Response("{}", { status: 200 });
    }) as typeof fetch,
  });

  assert.equal(result, null);
  assert.equal(called, false);
});

test("quote template uses its own name and parameters", async () => {
  let sentBody = "";
  const result = await notifyCustomerOnWhatsApp(QUOTE, {
    env: {
      WHATSAPP_TOKEN: "test-token",
      WHATSAPP_PHONE_NUMBER_ID: "123456",
      WHATSAPP_QUOTE_TEMPLATE: "quote_received",
      WHATSAPP_QUOTE_TEMPLATE_LANG: "en_US",
    },
    fetchImpl: (async (_input: RequestInfo | URL, init?: RequestInit) => {
      sentBody = String(init?.body ?? "");
      return new Response("{}", { status: 200 });
    }) as typeof fetch,
  });

  assert.equal(result?.ok, true);
  const body = JSON.parse(sentBody);
  assert.equal(body.template.name, "quote_received");
  assert.deepEqual(
    body.template.components[0].parameters.map(
      (parameter: { text: string }) => parameter.text
    ),
    ["Sipho Ndlovu", "QT-10420", "Example Company"]
  );
});
