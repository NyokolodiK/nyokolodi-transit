import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  getWhatsAppVerifyToken,
  normalizeWhatsAppNumber,
  parseWebhookPayload,
  verifySignature,
  verifyWebhookSubscription,
} from "./whatsapp";

const inboundPayload = {
  object: "whatsapp_business_account",
  entry: [
    {
      id: "business-account",
      changes: [
        {
          field: "messages",
          value: {
            messaging_product: "whatsapp",
            metadata: {
              display_phone_number: "27645554869",
              phone_number_id: "123456",
            },
            contacts: [{ profile: { name: "Thabo" }, wa_id: "27821234567" }],
            messages: [
              {
                from: "27821234567",
                id: "wamid.1",
                timestamp: "1700000000",
                type: "text",
                text: { body: "Hi, how much to OR Tambo?" },
              },
            ],
          },
        },
      ],
    },
  ],
};

test("parseWebhookPayload extracts text messages", () => {
  const messages = parseWebhookPayload(inboundPayload);

  assert.equal(messages.length, 1);
  assert.deepEqual(messages[0], {
    id: "wamid.1",
    from: "27821234567",
    timestamp: "1700000000",
    contactName: "Thabo",
    kind: "text",
    text: "Hi, how much to OR Tambo?",
  });
});

test("parseWebhookPayload reads interactive button replies", () => {
  const payload = {
    entry: [
      {
        changes: [
          {
            value: {
              messages: [
                {
                  id: "wamid.2",
                  from: "27821234567",
                  type: "interactive",
                  interactive: {
                    type: "button_reply",
                    button_reply: { id: "ai_confirm", title: "Confirm" },
                  },
                },
              ],
            },
          },
        ],
      },
    ],
  };

  const [message] = parseWebhookPayload(payload);
  assert.equal(message.kind, "interactive");
  assert.equal(message.buttonId, "ai_confirm");
  assert.equal(message.text, "Confirm");
});

test("parseWebhookPayload ignores delivery statuses", () => {
  const payload = {
    entry: [
      {
        changes: [
          { value: { statuses: [{ id: "wamid.3", status: "delivered" }] } },
        ],
      },
    ],
  };

  assert.deepEqual(parseWebhookPayload(payload), []);
});

test("verifySignature accepts Meta's HMAC and rejects tampering", () => {
  const secret = "app-secret";
  const body = JSON.stringify(inboundPayload);
  const signature = `sha256=${createHmac("sha256", secret)
    .update(body)
    .digest("hex")}`;

  assert.equal(verifySignature(body, signature, secret), true);
  assert.equal(verifySignature(`${body} `, signature, secret), false);
  assert.equal(verifySignature(body, null, secret), false);
});

test("verifyWebhookSubscription echoes the challenge only for the right token", () => {
  assert.equal(
    verifyWebhookSubscription({
      mode: "subscribe",
      token: "token",
      challenge: "42",
      verifyToken: "token",
    }),
    "42"
  );
  assert.equal(
    verifyWebhookSubscription({
      mode: "subscribe",
      token: "wrong",
      challenge: "42",
      verifyToken: "token",
    }),
    null
  );
  assert.equal(
    verifyWebhookSubscription({
      mode: "unsubscribe",
      token: "token",
      challenge: "42",
      verifyToken: "token",
    }),
    null
  );
});

test("getWhatsAppVerifyToken works before API credentials are configured", () => {
  assert.equal(
    getWhatsAppVerifyToken({ WHATSAPP_VERIFY_TOKEN: " verify-me " }),
    "verify-me"
  );
  assert.equal(
    getWhatsAppVerifyToken({
      WHATSAPP_TOKEN: "api-token",
      WHATSAPP_PHONE_NUMBER_ID: "123",
    }),
    undefined
  );
});

test("normalizeWhatsAppNumber converts SA formats to wa_id digits", () => {
  assert.equal(normalizeWhatsAppNumber("082 000 0000"), "27820000000");
  assert.equal(normalizeWhatsAppNumber("+27 (0)64 555 4869"), "27645554869");
  assert.equal(normalizeWhatsAppNumber("0645554869"), "27645554869");
  assert.equal(normalizeWhatsAppNumber("0027821234567"), "27821234567");
  assert.equal(normalizeWhatsAppNumber("27821234567"), "27821234567");
});
