import type { NotificationPayload } from "./notification";
import {
  PER_VEHICLE_POSITIONING_NOTE,
  formatBookingPricingLines,
} from "./pricing";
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

const TEMPLATE_ENV_KEYS = {
  booking: {
    name: "WHATSAPP_BOOKING_TEMPLATE",
    language: "WHATSAPP_BOOKING_TEMPLATE_LANG",
  },
  quote: {
    name: "WHATSAPP_QUOTE_TEMPLATE",
    language: "WHATSAPP_QUOTE_TEMPLATE_LANG",
  },
  contact: {
    name: "WHATSAPP_CONTACT_TEMPLATE",
    language: "WHATSAPP_CONTACT_TEMPLATE_LANG",
  },
} as const;

export function buildWhatsAppConfirmationText(
  payload: NotificationPayload
): string {
  return summaryLines(payload).join("\n");
}

function summaryLines(payload: NotificationPayload): string[] {
  if (payload.type === "booking") {
    const pricingLines = formatBookingPricingLines({
      pricingMode: payload.pricingMode,
      tripKm: payload.tripKm,
      tripDistanceKm: payload.tripDistanceKm,
      distanceKm: payload.distanceKm,
      tripCost: payload.tripCost,
      deadheadFee: payload.deadheadFee,
      emptyReturnFee: payload.emptyReturnFee,
      costFloorAdjustment: payload.costFloorAdjustment,
      subtotalBeforeSurcharges: payload.subtotalBeforeSurcharges,
      returnDiscount: payload.returnDiscount,
      afterHoursFee: payload.afterHoursFee,
      holidayFee: payload.holidayFee,
      waitingFee: payload.waitingFee,
      total: payload.total,
      fare: payload.fare,
      needsManualConfirmation: payload.needsManualConfirmation,
    });
    return [
      `Hi ${payload.name}, thanks for your booking request with Nyokolodi Transit!`,
      `Reference: ${payload.reference}`,
      `Route: ${payload.pickup} to ${payload.dropoff}`,
      `When: ${payload.date || "As soon as possible"} ${payload.time}`.trim(),
      `Vehicle: ${payload.vehicle}`,
      ...pricingLines,
      PER_VEHICLE_POSITIONING_NOTE,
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

/** Returns the body parameters expected by the matching notification template. */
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
 *   is open (WhatsApp-originated chats).
 * - "template": approved utility template, required for business-initiated
 *   messages (e.g. after a website booking).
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
    return sendWhatsAppText(payload.phone, buildWhatsAppConfirmationText(payload), {
      config,
      fetchImpl: options.fetchImpl,
    });
  }

  const templateKeys = TEMPLATE_ENV_KEYS[payload.type];
  const template = env[templateKeys.name]?.trim();
  if (!template) return null;

  return sendWhatsAppTemplate(
    payload.phone,
    {
      name: template,
      language: env[templateKeys.language]?.trim() || "en",
      bodyParams: templateParams(payload),
    },
    { config, fetchImpl: options.fetchImpl }
  );
}
