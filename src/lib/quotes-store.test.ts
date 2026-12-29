import test from "node:test";
import assert from "node:assert/strict";
import type { QuoteNotification } from "./notification";
import { saveQuote, toQuoteRecord } from "./quotes-store";

const SAMPLE_QUOTE: QuoteNotification = {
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

const ENV = {
  SUPABASE_URL: "https://demo.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "srv-key",
};

test("saveQuote posts the full record including vehicle type", async () => {
  let sentBody = "";
  const mockFetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    sentBody = String(init?.body ?? "");
    return new Response(JSON.stringify([toQuoteRecord(SAMPLE_QUOTE)]), {
      status: 201,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;

  const result = await saveQuote(SAMPLE_QUOTE, { env: ENV, fetchImpl: mockFetch });

  assert.equal(result.ok, true);
  assert.match(sentBody, /"vehicle_type":"Suzuki Dzire \(Sedan\)"/);
});

test("saveQuote retries without vehicle_type when schema migration 003 is missing", async () => {
  const bodies: string[] = [];
  const mockFetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    bodies.push(String(init?.body ?? ""));
    if (bodies.length === 1) {
      return new Response(
        JSON.stringify({
          code: "PGRST204",
          message:
            "Could not find the 'vehicle_type' column of 'quotes' in the schema cache",
        }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }
    return new Response(JSON.stringify([toQuoteRecord(SAMPLE_QUOTE)]), {
      status: 201,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;

  const result = await saveQuote(SAMPLE_QUOTE, { env: ENV, fetchImpl: mockFetch });

  assert.equal(result.ok, true);
  assert.equal(bodies.length, 2);
  assert.match(bodies[0], /"vehicle_type"/);
  assert.doesNotMatch(bodies[1], /"vehicle_type"/);
  assert.match(bodies[1], /"quote_id":"QT-10420"/);
});

test("saveQuote does not retry unrelated persistence failures", async () => {
  let attempts = 0;
  const mockFetch = (async () => {
    attempts += 1;
    return new Response("insert failed", { status: 500 });
  }) as typeof fetch;

  const result = await saveQuote(SAMPLE_QUOTE, { env: ENV, fetchImpl: mockFetch });

  assert.equal(result.ok, false);
  assert.equal(attempts, 1);
  assert.match(result.error ?? "", /Supabase insert failed \(500\)/);
});
