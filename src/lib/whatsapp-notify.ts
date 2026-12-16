import type { NotificationPayload } from "./notification";
import {
  getWhatsAppConfig,
  sendWhatsAppTemplate,
  sendWhatsAppText,
  type SendResult,
} from "./whatsapp";

interface NotifyOptions {
  mode?: "session" | "template";
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}

function summaryLines(payload: NotificationPayload): string[] {
  if (payload.type === "booking") {
    return [
      `Hi ${payload.name}, thanks for your booking request with Nyokolodi Transit!`,
      `Reference: ${payload.reference}`,
      `Route: ${payload.pickup} to ${payload.dropoff}`,
      `When: ${payload.date || "As soon as possible"} ${payload.time}`.trim(),
      `Estimated fare: ${payload.fare}`,
      `Payment: ${payload.paymentMethod === "cash" ? "Cash on pickup" : "Bank EFT"}`,
      "Our team will confirm your driver details shortly.",
    ];
  }

  if (payload.type === "quote") {
    return [
      `Hi ${payload.contactName}, we received your quote request for ${payload.companyName}.`,
      `Quote reference: ${payload.quoteId}`,
      "Our team will get back to you with a tailored proposal.",
    ];
  }

  return [
    `Hi ${payload.name}, thanks for contacting Nyokolodi Transit.`,
    "Our team will reply to your message shortly.",
  ];
}

/**
 * Body parameters for the approved utility template, in order:
 * {{1}} name, {{2}} reference, {{3}} route, {{4}} date & time, {{5}} fare.
 */
function templateParams(payload: NotificationPayload): string[] {
  if (payload.type === "booking") {
    return [
      payload.name,
      payload.reference,
      `${payload.pickup} to ${payload.dropoff}`,
      `${payload.date} ${payload.time}`.trim(),
      payload.fare,
    ];
  }
  if (payload.type === "quote") {
    return [payload.contactName, payload.quoteId, payload.companyName];
  }
  return [payload.name];
}

/**
 * Notifies the customer over WhatsApp.
 * - "session": free-form reply, valid while the 24h customer service window
 *   is open (WhatsApp-originated chats). Costs nothing.
 * - "template": approved utility template, required for business-initiated
 *   messages (e.g. after a website booking). Billed per message by Meta.
 *
 * Returns null when WhatsApp or the template is not configured.
 */
export async function notifyCustomerOnWhatsApp(
  payload: NotificationPayload,
  options: NotifyOptions = {}
): Promise<SendResult | null> {
  const env = options.env ?? process.env;
  const config = getWhatsAppConfig(env);
  if (!config || !payload.phone) return null;

  if ((options.mode ?? "template") === "session") {
    return sendWhatsAppText(payload.phone, summaryLines(payload).join("\n"), {
      config,
      fetchImpl: options.fetchImpl,
    });
  }

  const template = env.WHATSAPP_BOOKING_TEMPLATE?.trim();
  if (!template) return null;

  return sendWhatsAppTemplate(
    payload.phone,
    {
      name: template,
      language: env.WHATSAPP_BOOKING_TEMPLATE_LANG?.trim() || "en",
      bodyParams: templateParams(payload),
    },
    { config, fetchImpl: options.fetchImpl }
  );
}
