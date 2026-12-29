import {
  createReplyToken,
  getBookingByReference,
  verifyReplyToken,
  type StoreResult,
} from "./bookings-store";
import { recordToBookingNotification } from "./confirm-booking";
import type { SendResult } from "./email";
import type { BookingNotification } from "./notification";
import {
  DEFAULT_REPLY_SUBJECT,
  MAX_REPLY_MESSAGE_LENGTH,
  MAX_REPLY_SUBJECT_LENGTH,
} from "./reply-limits";

export interface BookingReplyInput {
  reference?: string;
  token?: string;
  subject?: string;
  message?: string;
}

export interface ReplyActionResult {
  status: number;
  ok: boolean;
  message: string;
}

export type ReplySender = (input: {
  booking: BookingNotification;
  subject: string;
  message: string;
}) => Promise<SendResult>;

export function buildReplyUrl(
  reference: string,
  env: Record<string, string | undefined> = process.env
): string | null {
  const token = createReplyToken(reference, env);
  if (!token) return null;
  const baseUrl = (
    env.NEXT_PUBLIC_SITE_URL?.trim() || "https://nyokolodi-transit.co.za"
  ).replace(/\/+$/, "");
  return `${baseUrl}/bookings/reply?ref=${encodeURIComponent(
    reference
  )}&token=${encodeURIComponent(token)}`;
}

export function buildDefaultReplySubject(
  booking: Pick<BookingNotification, "reference" | "pickup" | "dropoff">
): string {
  const route =
    booking.pickup && booking.dropoff
      ? ` (${booking.pickup} → ${booking.dropoff})`
      : "";
  return `Re: Your booking ${booking.reference}${route}`;
}

export function buildDefaultReplyMessage(
  booking: Pick<
    BookingNotification,
    "name" | "reference" | "pickup" | "dropoff"
  >
): string {
  const firstName = booking.name.trim().split(/\s+/)[0];
  const greeting = firstName ? `Hi ${firstName},` : "Hello,";
  const route =
    booking.pickup && booking.dropoff
      ? ` (${booking.pickup} → ${booking.dropoff})`
      : "";

  return [
    greeting,
    "",
    `Thanks for your message about booking ${booking.reference}${route}.`,
    "",
    "",
    "",
    "Kind regards,",
    "Nyokolodi Transit",
  ].join("\n");
}

export type ReplyValidationResult =
  | { ok: true; subject: string; message: string }
  | { ok: false; error: string };

export function validateReplyInput(input: {
  subject?: string;
  message?: string;
}): ReplyValidationResult {
  const subject = (input.subject ?? "").replace(/[\r\n]+/g, " ").trim();
  const message = (input.message ?? "").replace(/\r\n/g, "\n").trim();

  if (!message) {
    return { ok: false, error: "Write a reply message before sending." };
  }
  if (message.length > MAX_REPLY_MESSAGE_LENGTH) {
    return {
      ok: false,
      error: `Reply message must be ${MAX_REPLY_MESSAGE_LENGTH} characters or fewer.`,
    };
  }
  if (subject.length > MAX_REPLY_SUBJECT_LENGTH) {
    return {
      ok: false,
      error: `Subject must be ${MAX_REPLY_SUBJECT_LENGTH} characters or fewer.`,
    };
  }

  return {
    ok: true,
    subject: subject || DEFAULT_REPLY_SUBJECT,
    message,
  };
}

/**
 * Validates a signed reply link, loads the booking from Supabase and sends a
 * branded reply email to the customer. Every failure maps to a user-facing
 * status and message for the reply page.
 */
export async function processBookingReply(
  input: BookingReplyInput,
  options: {
    sendReply: ReplySender;
    env?: Record<string, string | undefined>;
    fetchImpl?: typeof fetch;
  }
): Promise<ReplyActionResult> {
  const reference = (input.reference ?? "").trim();
  const token = (input.token ?? "").trim();

  if (!reference || !token) {
    return {
      status: 400,
      ok: false,
      message: "Missing booking reference or reply token.",
    };
  }

  if (!verifyReplyToken(reference, token, options.env)) {
    return {
      status: 403,
      ok: false,
      message: "Invalid or expired reply link.",
    };
  }

  const validated = validateReplyInput(input);
  if (!validated.ok) {
    return { status: 400, ok: false, message: validated.error };
  }

  const stored: StoreResult<BookingNotification | null> =
    await loadBookingNotification(reference, options);
  if (!stored.ok) {
    return {
      status: 502,
      ok: false,
      message: stored.error || "Could not load booking.",
    };
  }
  if (!stored.data) {
    return {
      status: 404,
      ok: false,
      message: `Booking ${reference} was not found.`,
    };
  }
  if (!stored.data.email) {
    return {
      status: 400,
      ok: false,
      message: "This booking has no customer email address.",
    };
  }

  let result: SendResult;
  try {
    result = await options.sendReply({
      booking: stored.data,
      subject: validated.subject,
      message: validated.message,
    });
  } catch (error) {
    result = {
      ok: false,
      error:
        error instanceof Error && error.message
          ? error.message
          : "Could not send the reply email.",
    };
  }

  if (!result.ok) {
    return {
      status: 502,
      ok: false,
      message: result.error || "Could not send the reply email.",
    };
  }

  return {
    status: 200,
    ok: true,
    message: `Reply sent to ${stored.data.email}.`,
  };
}

async function loadBookingNotification(
  reference: string,
  options: {
    env?: Record<string, string | undefined>;
    fetchImpl?: typeof fetch;
  }
): Promise<StoreResult<BookingNotification | null>> {
  const stored = await getBookingByReference(reference, {
    env: options.env,
    fetchImpl: options.fetchImpl,
  });
  if (!stored.ok) {
    return { ok: false, error: stored.error };
  }
  if (!stored.data) {
    return { ok: true, data: null };
  }
  return { ok: true, data: recordToBookingNotification(stored.data) };
}
