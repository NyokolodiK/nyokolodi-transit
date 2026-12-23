import { createHmac, timingSafeEqual } from "node:crypto";

export interface WhatsAppConfig {
  token: string;
  phoneNumberId: string;
  apiVersion: string;
  appSecret?: string;
  verifyToken?: string;
}

export function getWhatsAppVerifyToken(
  env: Record<string, string | undefined> = process.env
): string | undefined {
  const verifyToken = env.WHATSAPP_VERIFY_TOKEN?.trim();
  return verifyToken || undefined;
}

/**
 * Reads the WhatsApp Cloud API settings from the environment.
 * Returns null when the integration is not configured, so every caller can
 * degrade gracefully (the website keeps working without WhatsApp).
 */
export function getWhatsAppConfig(
  env: Record<string, string | undefined> = process.env
): WhatsAppConfig | null {
  const token = env.WHATSAPP_TOKEN?.trim() ?? "";
  const phoneNumberId = env.WHATSAPP_PHONE_NUMBER_ID?.trim() ?? "";
  if (!token || !phoneNumberId) return null;

  return {
    token,
    phoneNumberId,
    apiVersion: env.WHATSAPP_API_VERSION?.trim() || "v27.0",
    appSecret: env.WHATSAPP_APP_SECRET?.trim() || undefined,
    verifyToken: getWhatsAppVerifyToken(env),
  };
}

/**
 * Normalizes South African numbers to the wa_id format Meta uses
 * (country code, digits only): "082 000 0000" -> "27820000000".
 */
export function normalizeWhatsAppNumber(phone: string): string {
  let digits = (phone ?? "").replace(/[^\d]/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  // "+27 (0)64..." carries a trunk 0 after the country code - drop it.
  if (digits.startsWith("27") && digits.length === 12 && digits[2] === "0") {
    digits = `27${digits.slice(3)}`;
  }
  if (digits.startsWith("0") && digits.length >= 10) return `27${digits.slice(1)}`;
  if (digits.length === 9) return `27${digits}`;
  return digits;
}

/**
 * Validates Meta's webhook verification handshake.
 * Returns the challenge to echo back, or null when the request is invalid.
 */
export function verifyWebhookSubscription(params: {
  mode?: string | null;
  token?: string | null;
  challenge?: string | null;
  verifyToken?: string;
}): string | null {
  if (params.mode !== "subscribe") return null;
  if (!params.verifyToken || params.token !== params.verifyToken) return null;
  return params.challenge ?? "";
}

/**
 * Verifies the X-Hub-Signature-256 header Meta sends with every webhook POST.
 * Must be checked against the raw request body, before JSON parsing.
 */
export function verifySignature(
  rawBody: string,
  signature: string | null | undefined,
  appSecret: string
): boolean {
  if (!signature || !appSecret) return false;

  const expected = `sha256=${createHmac("sha256", appSecret)
    .update(rawBody, "utf8")
    .digest("hex")}`;
  const expectedBuffer = Buffer.from(expected, "utf8");
  const actualBuffer = Buffer.from(signature.trim(), "utf8");

  if (expectedBuffer.length !== actualBuffer.length) return false;
  return timingSafeEqual(expectedBuffer, actualBuffer);
}

export interface InboundWhatsAppMessage {
  id: string;
  from: string;
  timestamp?: string;
  contactName?: string;
  kind: "text" | "button" | "interactive" | "other";
  text: string;
  buttonId?: string;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : null;
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/**
 * Flattens a Meta webhook payload into the inbound customer messages we care
 * about. Delivery statuses and unsupported message types are ignored.
 */
export function parseWebhookPayload(payload: unknown): InboundWhatsAppMessage[] {
  const root = asRecord(payload);
  const entries = root && Array.isArray(root.entry) ? root.entry : [];
  const results: InboundWhatsAppMessage[] = [];

  for (const entry of entries) {
    const changeList =
      asRecord(entry) && Array.isArray(asRecord(entry)!.changes)
        ? (asRecord(entry)!.changes as unknown[])
        : [];

    for (const change of changeList) {
      const value = asRecord(asRecord(change)?.value);
      if (!value) continue;

      const contacts = Array.isArray(value.contacts) ? value.contacts : [];
      const contactName = asString(
        asRecord(asRecord(contacts[0])?.profile)?.name
      );

      const messages = Array.isArray(value.messages) ? value.messages : [];
      for (const rawMessage of messages) {
        const message = asRecord(rawMessage);
        if (!message) continue;

        const id = asString(message.id);
        const from = asString(message.from);
        if (!id || !from) continue;

        const type = asString(message.type) ?? "other";
        const base = {
          id,
          from,
          timestamp: asString(message.timestamp),
          contactName,
        };

        if (type === "text") {
          const text = asString(asRecord(message.text)?.body);
          if (text) results.push({ ...base, kind: "text", text });
          continue;
        }

        if (type === "button") {
          const button = asRecord(message.button);
          const text = asString(button?.text);
          if (text) {
            results.push({
              ...base,
              kind: "button",
              text,
              buttonId: asString(button?.payload),
            });
          }
          continue;
        }

        if (type === "interactive") {
          const interactive = asRecord(message.interactive);
          const reply =
            asRecord(interactive?.button_reply) ??
            asRecord(interactive?.list_reply);
          const title = asString(reply?.title);
          if (title) {
            results.push({
              ...base,
              kind: "interactive",
              text: title,
              buttonId: asString(reply?.id),
            });
          }
        }
      }
    }
  }

  return results;
}

export interface SendResult {
  ok: boolean;
  skipped?: boolean;
  error?: string;
}

interface SendOptions {
  config?: WhatsAppConfig;
  fetchImpl?: typeof fetch;
}

const MAX_TEXT_LENGTH = 4000;

function truncate(text: string, max = MAX_TEXT_LENGTH): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

async function postMessage(
  body: Record<string, unknown>,
  options: SendOptions = {}
): Promise<SendResult> {
  const config = options.config ?? getWhatsAppConfig();
  if (!config) {
    return { ok: false, skipped: true, error: "WhatsApp is not configured." };
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const url = `https://graph.facebook.com/${config.apiVersion}/${config.phoneNumberId}/messages`;

  try {
    const response = await fetchImpl(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.token}`,
      },
      body: JSON.stringify({ messaging_product: "whatsapp", ...body }),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      return {
        ok: false,
        error: `WhatsApp send failed (${response.status}): ${detail}`.trim(),
      };
    }

    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "WhatsApp request failed.",
    };
  }
}

export async function sendWhatsAppText(
  to: string,
  text: string,
  options: SendOptions = {}
): Promise<SendResult> {
  const recipient = normalizeWhatsAppNumber(to);
  if (!recipient) return { ok: false, error: "Missing WhatsApp recipient." };

  return postMessage(
    {
      to: recipient,
      type: "text",
      text: { preview_url: false, body: truncate(text) },
    },
    options
  );
}

export interface QuickReplyButton {
  id: string;
  title: string;
}

export async function sendWhatsAppButtons(
  to: string,
  body: string,
  buttons: QuickReplyButton[],
  options: SendOptions = {}
): Promise<SendResult> {
  const recipient = normalizeWhatsAppNumber(to);
  if (!recipient) return { ok: false, error: "Missing WhatsApp recipient." };

  return postMessage(
    {
      to: recipient,
      type: "interactive",
      interactive: {
        type: "button",
        body: { text: truncate(body, 1024) },
        action: {
          buttons: buttons.slice(0, 3).map((button) => ({
            type: "reply",
            reply: { id: button.id, title: button.title.slice(0, 20) },
          })),
        },
      },
    },
    options
  );
}

export interface TemplateMessage {
  name: string;
  language: string;
  bodyParams?: string[];
}

export async function sendWhatsAppTemplate(
  to: string,
  template: TemplateMessage,
  options: SendOptions = {}
): Promise<SendResult> {
  const recipient = normalizeWhatsAppNumber(to);
  if (!recipient) return { ok: false, error: "Missing WhatsApp recipient." };

  const components = template.bodyParams?.length
    ? [
        {
          type: "body",
          parameters: template.bodyParams.map((text) => ({
            type: "text",
            text: truncate(text, 200),
          })),
        },
      ]
    : undefined;

  return postMessage(
    {
      to: recipient,
      type: "template",
      template: {
        name: template.name,
        language: { code: template.language },
        ...(components ? { components } : {}),
      },
    },
    options
  );
}
