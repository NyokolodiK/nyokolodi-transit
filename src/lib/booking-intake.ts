import { saveBooking } from "./bookings-store";
import { saveQuote } from "./quotes-store";
import { sendCustomerConfirmation, sendNotification } from "./email";
import type { NotificationPayload } from "./notification";

export interface IntakeResult {
  ok: boolean;
  error?: string;
  notificationSent?: boolean;
  notificationError?: string;
  confirmationSent?: boolean;
  confirmationError?: string;
}

/**
 * Single entry point for every booking/quote notification, whether it comes
 * from the website forms, the AI widget or the WhatsApp assistant:
 * persist, notify the business, then confirm to the customer. A failure to
 * reach the business inbox must not prevent the customer confirmation from
 * being attempted.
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

  const notification = await sendNotification(payload);
  if (!notification.ok) {
    console.error(
      "[email] Business notification failed:",
      notification.error
    );
  }

  const confirmation = await sendCustomerConfirmation(payload);
  const notificationSent = notification.ok;
  const confirmationSent = confirmation.ok;

  if (!notificationSent && !confirmationSent) {
    return {
      ok: false,
      error:
        "We saved your request, but couldn't send confirmation emails. Please continue on WhatsApp so we can confirm right away.",
      notificationSent,
      notificationError: notification.error,
      confirmationSent,
      confirmationError: confirmation.error,
    };
  }

  return {
    ok: true,
    notificationSent,
    ...(notificationSent
      ? {}
      : { notificationError: notification.error }),
    confirmationSent,
    ...(confirmationSent ? {} : { confirmationError: confirmation.error }),
  };
}
