import test from "node:test";
import assert from "node:assert/strict";
import { POST } from "../app/api/analytics/whatsapp-click/route";
import { parseWhatsAppClickEvent } from "./whatsapp-clicks";

test("parseWhatsAppClickEvent accepts known placements only", () => {
  assert.deepEqual(parseWhatsAppClickEvent({ placement: "booking_form" }), {
    placement: "booking_form",
  });
  assert.equal(parseWhatsAppClickEvent({ placement: "unknown" }), null);
});

test("parseWhatsAppClickEvent rejects extra data", () => {
  assert.equal(
    parseWhatsAppClickEvent({
      placement: "booking_form",
      phone: "0820000000",
    }),
    null
  );
});

test("WhatsApp click endpoint logs only the placement", async () => {
  const logs: unknown[][] = [];
  const originalInfo = console.info;
  console.info = (...args: Parameters<typeof console.info>) => {
    logs.push(args);
  };

  try {
    const response = await POST(
      new Request("https://nyokolodi-transit.co.za/api/analytics/whatsapp-click", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ placement: "booking_form" }),
      })
    );

    assert.equal(response.status, 204);
    assert.deepEqual(JSON.parse(String(logs[0]?.[0])), {
      event: "whatsapp_click",
      placement: "booking_form",
    });
  } finally {
    console.info = originalInfo;
  }
});

test("WhatsApp click endpoint rejects malformed or identifying payloads", async () => {
  const malformedResponse = await POST(
    new Request("https://nyokolodi-transit.co.za/api/analytics/whatsapp-click", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{",
    })
  );
  const identifyingResponse = await POST(
    new Request("https://nyokolodi-transit.co.za/api/analytics/whatsapp-click", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        placement: "booking_form",
        email: "rider@example.com",
      }),
    })
  );

  assert.equal(malformedResponse.status, 400);
  assert.equal(identifyingResponse.status, 400);
});
