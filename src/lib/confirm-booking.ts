import {
  confirmEftBooking,
  createConfirmToken,
  verifyConfirmToken,
  type BookingRecord,
} from "./bookings-store";
import type { SendResult } from "./email";
import type { BookingNotification } from "./notification";
import { SITE } from "./site";

export function buildConfirmUrl(
  reference: string,
  env: Record<string, string | undefined> = process.env
): string | null {
  const token = createConfirmToken(reference, env);
  if (!token) return null;
  const baseUrl = (
    env.NEXT_PUBLIC_SITE_URL?.trim() || "https://nyokolodi-transit.co.za"
  ).replace(/\/+$/, "");
  return `${baseUrl}/api/bookings/confirm?ref=${encodeURIComponent(
    reference
  )}&token=${encodeURIComponent(token)}`;
}

export function recordToBookingNotification(
  record: BookingRecord
): BookingNotification {
  return {
    type: "booking",
    reference: record.reference,
    service: record.service,
    pickup: record.pickup,
    dropoff: record.dropoff,
    date: record.trip_date,
    time: record.trip_time,
    passengers: record.passengers,
    luggage: record.luggage,
    vehicle: record.vehicle,
    distanceKm: record.distance_km ?? undefined,
    tripDistanceKm:
      record.pricing_breakdown?.tripKm ?? record.distance_km ?? undefined,
    approachDistanceKm:
      record.pricing_breakdown?.hubToPickupKm ?? undefined,
    ...(record.pricing_breakdown ?? {}),
    hours: record.hours ?? undefined,
    fare: record.fare,
    paymentMethod: record.payment_method,
    flightNumber: record.flight_number ?? undefined,
    name: record.customer_name,
    phone: record.customer_phone,
    email: record.customer_email,
    ...(record.corporate_account_id
      ? { corporateAccountId: record.corporate_account_id }
      : {}),
    ...(record.cost_centre_id
      ? { costCentreId: record.cost_centre_id }
      : {}),
  };
}

export function buildClientConfirmedWhatsAppUrl(record: BookingRecord): string {
  const digits = record.customer_phone.replace(/[^\d]/g, "");
  const e164 = digits.startsWith("0") ? `27${digits.slice(1)}` : digits;
  const message = [
    `Hello ${record.customer_name}, your ${SITE.name} trip is CONFIRMED!`,
    `- Reference: ${record.reference}`,
    `- Route: ${record.pickup} to ${record.dropoff}`,
    `- Date & Time: ${record.trip_date || "Today"} at ${record.trip_time}`,
    `- Vehicle: ${record.vehicle}`,
    `- Payment: ${record.fare} (EFT Received)`,
    `We will share your driver's details before pickup.`,
  ].join("\n");

  return `https://wa.me/${e164}?text=${encodeURIComponent(message)}`;
}

export type CustomerEmailStatus = "sent" | "failed" | "skipped";

export interface ConfirmActionResult {
  status: number;
  ok: boolean;
  message: string;
  record?: BookingRecord;
  customerEmailStatus?: CustomerEmailStatus;
  customerEmailError?: string;
}

export async function processEftConfirmation(
  reference: string,
  token: string,
  options?: {
    env?: Record<string, string | undefined>;
    fetchImpl?: typeof fetch;
    notifyCustomer?: (
      payload: BookingNotification
    ) => Promise<SendResult | void>;
  }
): Promise<ConfirmActionResult> {
  if (!reference || !token) {
    return {
      status: 400,
      ok: false,
      message: "Missing booking reference or confirmation token.",
    };
  }

  if (!verifyConfirmToken(reference, token, options?.env)) {
    return {
      status: 403,
      ok: false,
      message: "Invalid or expired confirmation token.",
    };
  }

  const updated = await confirmEftBooking(reference, {
    env: options?.env,
    fetchImpl: options?.fetchImpl,
  });

  if (!updated.ok) {
    return {
      status: 502,
      ok: false,
      message: updated.error || "Could not update booking in database.",
    };
  }

  if (!updated.data) {
    return {
      status: 404,
      ok: false,
      message: `Booking ${reference} was not found.`,
    };
  }

  let customerEmailStatus: CustomerEmailStatus = "skipped";
  let customerEmailError: string | undefined;

  if (options?.notifyCustomer && updated.data.customer_email) {
    try {
      const notification = await options.notifyCustomer(
        recordToBookingNotification(updated.data)
      );
      if (notification === undefined || notification.ok) {
        customerEmailStatus = "sent";
      } else {
        customerEmailStatus = "failed";
        customerEmailError =
          notification.error || "Customer confirmation email failed.";
      }
    } catch (error) {
      customerEmailStatus = "failed";
      customerEmailError =
        error instanceof Error && error.message
          ? error.message
          : "Customer confirmation email failed.";
    }
  }

  return {
    status: 200,
    ok: true,
    message: `Booking ${reference} is now confirmed (EFT paid).`,
    record: updated.data,
    customerEmailStatus,
    ...(customerEmailError ? { customerEmailError } : {}),
  };
}
