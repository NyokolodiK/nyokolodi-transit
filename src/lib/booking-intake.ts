import { saveBooking } from "./bookings-store";
import { saveQuote } from "./quotes-store";
import { sendCustomerConfirmation, sendNotification } from "./email";
import type { NotificationPayload } from "./notification";

export interface IntakeResult {
  ok: boolean;
  error?: string;
  confirmationSent?: boolean;
  confirmationError?: string;
}

/**
 * Single entry point for every booking/quote notification, whether it comes
 * from the website forms, the AI widget or the WhatsApp assistant:
 * persist, notify the business, then confirm to the customer.
 */
export async function processNotification(
  payload: NotificationPayload
): Promise<IntakeResult> {
  if (payload.type === "booking") {
    const stored = await saveBooking(payload);
    if (!stored.ok) {
      console.error("[booking] Supabase save failed:", stored.error);
      return {
        ok: false,
        error: "We couldn't record your booking request. Please try again or contact us directly.",
      };
    }
  } else if (payload.type === "quote") {
    const stored = await saveQuote(payload);
    if (!stored.ok) {
      console.error("[quote] Supabase save failed:", stored.error);
      return {
        ok: false,
        error: "We couldn't record your quote request. Please try again or contact us directly.",
      };
    }
  }

  const result = await sendNotification(payload);
  if (!result.ok) {
    return { ok: false, error: result.error };
  }

  const confirmation = await sendCustomerConfirmation(payload);
  return {
    ok: true,
    confirmationSent: confirmation.ok,
    ...(confirmation.ok ? {} : { confirmationError: confirmation.error }),
  };
}
