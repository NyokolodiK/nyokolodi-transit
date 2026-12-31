import React, { type ReactElement } from "react";
import { render } from "@react-email/render";
import { Resend } from "resend";
import { SITE } from "./site";
import type {
  BookingNotification,
  ContactNotification,
  NotificationPayload,
  QuoteNotification,
} from "./notification";
import BookingNotificationEmail from "@/emails/BookingNotification";
import BookingConfirmationEmail from "@/emails/BookingConfirmation";
import BookingConfirmedEmail from "@/emails/BookingConfirmed";
import BookingReplyEmail from "@/emails/BookingReply";
import QuoteNotificationEmail from "@/emails/QuoteNotification";
import QuoteConfirmationEmail from "@/emails/QuoteConfirmation";
import ContactNotificationEmail from "@/emails/ContactNotification";
import ContactConfirmationEmail from "@/emails/ContactConfirmation";
import CorporateMagicLinkEmail from "@/emails/CorporateMagicLink";
import PortalChangeRequestEmail from "@/emails/PortalChangeRequest";
import type { BookingRecord } from "./bookings-store";
import type { PortalChangeRequest } from "./portal/presenter";

export interface SendResult {
  ok: boolean;
  error?: string;
}

function getResend(): Resend | null {
  const apiKey = process.env.RESEND_API_KEY;
  return apiKey ? new Resend(apiKey) : null;
}

function getFrom(): string {
  return process.env.BOOKINGS_FROM_EMAIL || `${SITE.name} <${SITE.bookingsEmail}>`;
}

function getBusinessRecipients(): string[] {
  return (process.env.NOTIFICATIONS_EMAIL || SITE.notificationsEmail)
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

function buildBusinessEmail(payload: NotificationPayload): {
  subject: string;
  element: ReactElement;
} {
  if (payload.type === "booking") {
    return {
      subject: `New Booking ${payload.reference}: ${payload.pickup} → ${payload.dropoff}`,
      element: <BookingNotificationEmail {...payload} />,
    };
  }

  if (payload.type === "quote") {
    return {
      subject: `Corporate Quote Request ${payload.quoteId}: ${payload.companyName}`,
      element: <QuoteNotificationEmail {...payload} />,
    };
  }

  return {
    subject: `Website Message (${payload.subject}) from ${payload.name}`,
    element: <ContactNotificationEmail {...payload} />,
  };
}

function buildCustomerEmail(payload: NotificationPayload): {
  subject: string;
  element: ReactElement;
} | null {
  if (!payload.email) return null;

  if (payload.type === "booking") {
    return {
      subject: `Booking received — ${payload.reference} | ${SITE.name}`,
      element: <BookingConfirmationEmail {...payload} />,
    };
  }

  if (payload.type === "quote") {
    return {
      subject: `Quote request received — ${payload.quoteId} | ${SITE.name}`,
      element: <QuoteConfirmationEmail {...payload} />,
    };
  }

  return {
    subject: `We received your message | ${SITE.name}`,
    element: <ContactConfirmationEmail {...payload} />,
  };
}

/**
 * Sends the internal notification email to the business inboxes.
 */
export async function sendNotification(
  payload: NotificationPayload
): Promise<SendResult> {
  const resend = getResend();
  if (!resend) {
    return {
      ok: false,
      error: "Email service is not configured (missing RESEND_API_KEY).",
    };
  }

  const recipients = getBusinessRecipients();
  if (recipients.length === 0) {
    return { ok: false, error: "No notification recipients configured." };
  }

  const { subject, element } = buildBusinessEmail(payload);
  const html = await render(element);

  const { error } = await resend.emails.send({
    from: getFrom(),
    to: recipients,
    subject,
    html,
    ...(payload.email ? { replyTo: payload.email } : {}),
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  return { ok: true };
}

async function sendCustomerEmail(
  to: string,
  subject: string,
  element: ReactElement
): Promise<SendResult> {
  const resend = getResend();
  if (!resend) {
    return {
      ok: false,
      error: "Email service is not configured (missing RESEND_API_KEY).",
    };
  }

  const html = await render(element);

  const { error } = await resend.emails.send({
    from: getFrom(),
    to,
    subject,
    html,
    replyTo: SITE.bookingsEmail,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  return { ok: true };
}

/**
 * Sends a branded confirmation email back to the person who submitted
 * the form. Failures here are non-fatal to the request.
 */
export async function sendCustomerConfirmation(
  payload: NotificationPayload
): Promise<SendResult> {
  const built = buildCustomerEmail(payload);
  if (!built) {
    return { ok: false, error: "No customer email address provided." };
  }

  return sendCustomerEmail(payload.email, built.subject, built.element);
}

/**
 * Sends the final "Booking Confirmed" email after dispatch confirms an EFT
 * payment via the signed 1-tap link. Replies go to the bookings inbox.
 */
export async function sendBookingConfirmed(
  payload: BookingNotification
): Promise<SendResult> {
  if (!payload.email) {
    return { ok: false, error: "No customer email address provided." };
  }

  return sendCustomerEmail(
    payload.email,
    `Booking confirmed — ${payload.reference} | ${SITE.name}`,
    <BookingConfirmedEmail {...payload} />
  );
}

export async function sendCorporateMagicLinkEmail(input: {
  to: string;
  name: string;
  accountName: string;
  magicUrl: string;
  expiresMinutes: number;
}): Promise<SendResult> {
  if (!input.to) {
    return { ok: false, error: "No member email address provided." };
  }
  return sendCustomerEmail(
    input.to,
    `Sign in to ${input.accountName} | ${SITE.name}`,
    <CorporateMagicLinkEmail
      name={input.name}
      accountName={input.accountName}
      magicUrl={input.magicUrl}
      expiresMinutes={input.expiresMinutes}
    />
  );
}

export async function sendPortalChangeRequest({
  booking,
  request,
}: {
  booking: BookingRecord;
  request: PortalChangeRequest;
}): Promise<SendResult> {
  const resend = getResend();
  if (!resend) {
    return {
      ok: false,
      error: "Email service is not configured (missing RESEND_API_KEY).",
    };
  }
  const recipients = getBusinessRecipients();
  if (recipients.length === 0) {
    return { ok: false, error: "No notification recipients configured." };
  }
  const label =
    request.request_type === "cancel" ? "Cancellation request" : "Reschedule request";
  const html = await render(
    <PortalChangeRequestEmail booking={booking} request={request} />
  );
  const { error } = await resend.emails.send({
    from: getFrom(),
    to: recipients,
    subject: `${label} — ${booking.reference} | ${SITE.name}`,
    html,
    ...(booking.customer_email ? { replyTo: booking.customer_email } : {}),
  });
  return error ? { ok: false, error: error.message } : { ok: true };
}

export interface BookingReplyEmailInput {
  booking: BookingNotification;
  subject: string;
  message: string;
}

/**
 * Sends a branded reply from dispatch to the customer using the signed reply
 * page. The customer can reply straight back to the bookings inbox.
 */
export async function sendBookingReply({
  booking,
  subject,
  message,
}: BookingReplyEmailInput): Promise<SendResult> {
  if (!booking.email) {
    return { ok: false, error: "No customer email address provided." };
  }

  const cleanSubject =
    subject.replace(/[\r\n]+/g, " ").trim() ||
    `Update on your booking ${booking.reference} | ${SITE.name}`;

  return sendCustomerEmail(
    booking.email,
    cleanSubject,
    <BookingReplyEmail booking={booking} message={message} />
  );
}
