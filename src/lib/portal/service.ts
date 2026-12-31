import {
  getBookingByReference,
  type BookingRecord,
} from "../bookings-store";
import type { SendResult } from "../email";
import {
  contactMatchesBooking,
  isValidContactInput,
} from "./access";
import {
  buildInvoiceHtml,
  toPortalBookingView,
  type PortalBookingView,
  type PortalChangeRequest,
} from "./presenter";
import {
  createPortalToken,
  verifyPortalToken,
  type PortalTokenClaims,
} from "./security";
import { insertChangeRequest, listChangeRequests } from "./store";

export interface PortalOptions {
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  now?: number;
}

function envOf(options?: PortalOptions): Record<string, string | undefined> {
  return options?.env ?? process.env;
}

export type PortalLookupResult =
  | {
      ok: true;
      status: 200;
      token: string;
      booking: PortalBookingView;
    }
  | { ok: false; status: number; error: string };

export async function lookupPortalBooking(
  input: { reference?: string; contact?: string },
  options: PortalOptions = {}
): Promise<PortalLookupResult> {
  const reference = (input.reference ?? "").trim().toUpperCase();
  const contact = (input.contact ?? "").trim();
  if (!reference || !isValidContactInput(contact)) {
    return {
      ok: false,
      status: 400,
      error: "Enter your booking reference and the phone number or email used to book.",
    };
  }

  const stored = await getBookingByReference(reference, {
    env: envOf(options),
    fetchImpl: options.fetchImpl,
  });
  if (!stored.ok) {
    return {
      ok: false,
      status: 502,
      error: stored.error || "Could not look up your booking right now.",
    };
  }

  const notFound = {
    ok: false as const,
    status: 404 as const,
    error:
      "We couldn't find a booking with those details. Check your reference and use the phone number or email on the booking.",
  };
  if (!stored.data || !contactMatchesBooking(stored.data, contact)) {
    return notFound;
  }

  const token = createPortalToken(stored.data.reference, envOf(options), {
    now: options.now,
  });
  if (!token) {
    return {
      ok: false,
      status: 503,
      error: "The booking portal is not configured yet. Please contact us on WhatsApp.",
    };
  }

  return {
    ok: true,
    status: 200,
    token,
    booking: toPortalBookingView(stored.data, envOf(options)),
  };
}

export interface PortalSessionResult {
  ok: true;
  status: 200;
  claims: PortalTokenClaims;
  record: BookingRecord;
  booking: PortalBookingView;
  requests: PortalChangeRequest[];
}

export async function loadPortalSession(
  token: string | null,
  options: PortalOptions = {}
): Promise<
  | PortalSessionResult
  | { ok: false; status: number; error: string }
> {
  const claims = verifyPortalToken(token ?? "", envOf(options), options.now);
  if (!claims) {
    return {
      ok: false,
      status: 401,
      error: "Your booking session has expired. Please look up your booking again.",
    };
  }
  const stored = await getBookingByReference(claims.reference, {
    env: envOf(options),
    fetchImpl: options.fetchImpl,
  });
  if (!stored.ok) {
    return {
      ok: false,
      status: 502,
      error: stored.error || "Could not load your booking right now.",
    };
  }
  if (!stored.data) {
    return { ok: false, status: 404, error: "Booking not found." };
  }

  const requests = await listChangeRequests(claims.reference, {
    env: envOf(options),
    fetchImpl: options.fetchImpl,
  });
  return {
    ok: true,
    status: 200,
    claims,
    record: stored.data,
    booking: toPortalBookingView(stored.data, envOf(options)),
    requests: requests.ok ? requests.data ?? [] : [],
  };
}

export interface ChangeRequestInput {
  token?: string | null;
  type?: string;
  requestedDate?: string;
  requestedTime?: string;
  reason?: string;
}

export type ChangeRequestResult =
  | {
      ok: true;
      status: 200 | 201;
      request: PortalChangeRequest;
      staffNotified: boolean;
      notificationError?: string;
    }
  | { ok: false; status: number; error: string };

function isValidTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = Date.parse(`${value}T00:00:00+02:00`);
  return Number.isFinite(parsed);
}

export async function submitPortalChangeRequest(
  input: ChangeRequestInput,
  options: PortalOptions & {
    notifyStaff?: (payload: {
      booking: BookingRecord;
      request: PortalChangeRequest;
    }) => Promise<SendResult>;
  } = {}
): Promise<ChangeRequestResult> {
  const session = await loadPortalSession(input.token ?? null, options);
  if (!session.ok) return session;

  if (session.record.status === "cancelled") {
    return {
      ok: false,
      status: 409,
      error: "This booking is already cancelled.",
    };
  }

  const type = input.type === "reschedule" || input.type === "cancel" ? input.type : null;
  if (!type) {
    return { ok: false, status: 400, error: "Choose reschedule or cancel." };
  }

  const reason = (input.reason ?? "").replace(/\r\n/g, "\n").trim();
  if (reason.length > 500) {
    return {
      ok: false,
      status: 400,
      error: "Please keep your reason under 500 characters.",
    };
  }

  let requestedDate: string | null = null;
  let requestedTime: string | null = null;
  if (type === "reschedule") {
    requestedDate = (input.requestedDate ?? "").trim();
    requestedTime = (input.requestedTime ?? "").trim();
    if (!isValidDate(requestedDate) || !isValidTime(requestedTime)) {
      return {
        ok: false,
        status: 400,
        error: "Choose a valid new pickup date and time.",
      };
    }
    const proposed = Date.parse(`${requestedDate}T${requestedTime}:00+02:00`);
    if (!Number.isFinite(proposed) || proposed <= (options.now ?? Date.now())) {
      return {
        ok: false,
        status: 400,
        error: "Choose a future date and time for the reschedule.",
      };
    }
  }

  const duplicate = session.requests.find(
    (request) =>
      request.status === "pending" &&
      request.request_type === type &&
      (type === "cancel" ||
        (request.requested_date === requestedDate &&
          request.requested_time === requestedTime))
  );
  if (duplicate) {
    return {
      ok: false,
      status: 409,
      error:
        type === "cancel"
          ? "A cancellation request is already awaiting review."
          : "A reschedule request for that date and time is already awaiting review.",
    };
  }

  const inserted = await insertChangeRequest(
    {
      booking_reference: session.record.reference,
      request_type: type,
      requested_date: requestedDate,
      requested_time: requestedTime,
      reason: reason || null,
    },
    { env: envOf(options), fetchImpl: options.fetchImpl }
  );
  if (!inserted.ok || !inserted.data) {
    return {
      ok: false,
      status: 502,
      error: inserted.error || "Could not save your request. Please try again.",
    };
  }

  const request = inserted.data;
  let staffNotified = false;
  let notificationError: string | undefined;
  if (options.notifyStaff) {
    try {
      const result = await options.notifyStaff({
        booking: session.record,
        request,
      });
      staffNotified = result.ok;
      if (!result.ok) notificationError = result.error;
    } catch (error) {
      notificationError =
        error instanceof Error ? error.message : "Notification failed.";
    }
  }

  return {
    ok: true,
    status: 201,
    request,
    staffNotified,
    ...(notificationError ? { notificationError } : {}),
  };
}

export async function renderPortalInvoice(
  token: string | null,
  options: PortalOptions = {}
): Promise<
  | { ok: true; status: 200; html: string; filename: string }
  | { ok: false; status: number; error: string }
> {
  const session = await loadPortalSession(token, options);
  if (!session.ok) return session;
  return {
    ok: true,
    status: 200,
    html: buildInvoiceHtml(session.record, {
      now: options.now ? new Date(options.now) : undefined,
    }),
    filename: `invoice-${session.record.reference}.html`,
  };
}
