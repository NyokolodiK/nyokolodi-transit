import type { BookingRecord, BookingStatus } from "../bookings-store";

export interface DispatchBookingRecord extends BookingRecord {
  driver_name?: string | null;
  driver_phone?: string | null;
  vehicle_registration?: string | null;
  assigned_at?: string | null;
  dispatch_notes?: string | null;
  updated_at?: string | null;
  created_at?: string;
}

export const DISPATCH_STATUSES: BookingStatus[] = [
  "awaiting_dispatch",
  "awaiting_eft",
  "confirmed_cash",
  "confirmed_paid",
  "cancelled",
];

export const DISPATCH_STATUS_LABELS: Record<BookingStatus, string> = {
  awaiting_dispatch: "Awaiting dispatch",
  awaiting_eft: "Awaiting EFT",
  confirmed_cash: "Confirmed · Cash",
  confirmed_paid: "Confirmed · Paid",
  cancelled: "Cancelled",
};

const ALLOWED_TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  awaiting_dispatch: [
    "awaiting_dispatch",
    "awaiting_eft",
    "confirmed_cash",
    "confirmed_paid",
    "cancelled",
  ],
  awaiting_eft: ["awaiting_eft", "confirmed_paid", "cancelled"],
  confirmed_cash: ["confirmed_cash", "confirmed_paid", "cancelled"],
  confirmed_paid: ["confirmed_paid", "cancelled"],
  cancelled: ["cancelled"],
};

export function canTransitionBookingStatus(
  from: BookingStatus,
  to: BookingStatus
): boolean {
  return ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
}

export interface DispatchPatchInput {
  status?: unknown;
  driverName?: unknown;
  driverPhone?: unknown;
  vehicleRegistration?: unknown;
  dispatchNotes?: unknown;
}

export interface DispatchPatch {
  status?: BookingStatus;
  driver_name?: string | null;
  driver_phone?: string | null;
  vehicle_registration?: string | null;
  dispatch_notes?: string | null;
}

export type DispatchValidation =
  | { ok: true; patch: DispatchPatch; statusChanged: boolean }
  | { ok: false; error: string };

function asOptionalText(value: unknown, max: number): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, max);
}

/**
 * Validates and normalises a dispatch update against the current status.
 * Pure function so transition rules are identical in API and tests.
 */
export function validateDispatchPatch(
  current: Pick<DispatchBookingRecord, "status">,
  raw: DispatchPatchInput
): DispatchValidation {
  const patch: DispatchPatch = {};
  let statusChanged = false;

  if (raw.status !== undefined) {
    if (
      typeof raw.status !== "string" ||
      !DISPATCH_STATUSES.includes(raw.status as BookingStatus)
    ) {
      return { ok: false, error: "Unknown booking status." };
    }
    const nextStatus = raw.status as BookingStatus;
    if (!canTransitionBookingStatus(current.status, nextStatus)) {
      return {
        ok: false,
        error: `Cannot move a booking from ${current.status} to ${nextStatus}.`,
      };
    }
    if (nextStatus !== current.status) {
      patch.status = nextStatus;
      statusChanged = true;
    }
  }

  if (raw.driverName !== undefined) {
    if (typeof raw.driverName !== "string") {
      return { ok: false, error: "Driver name must be text." };
    }
    const name = raw.driverName.trim();
    if (name.length > 120) {
      return { ok: false, error: "Driver name must be 120 characters or fewer." };
    }
    patch.driver_name = name || null;
  }

  if (raw.driverPhone !== undefined) {
    if (typeof raw.driverPhone !== "string") {
      return { ok: false, error: "Driver phone must be text." };
    }
    const phone = raw.driverPhone.trim();
    if (phone && phone.replace(/\D/g, "").length < 9) {
      return { ok: false, error: "Enter a valid driver phone number." };
    }
    patch.driver_phone = phone || null;
  }

  if (raw.vehicleRegistration !== undefined) {
    if (typeof raw.vehicleRegistration !== "string") {
      return { ok: false, error: "Vehicle registration must be text." };
    }
    const registration = raw.vehicleRegistration.trim().toUpperCase();
    if (registration.length > 20) {
      return { ok: false, error: "Vehicle registration is too long." };
    }
    patch.vehicle_registration = registration || null;
  }

  if (raw.dispatchNotes !== undefined) {
    if (typeof raw.dispatchNotes !== "string") {
      return { ok: false, error: "Dispatch notes must be text." };
    }
    if (raw.dispatchNotes.length > 1000) {
      return { ok: false, error: "Dispatch notes must be 1000 characters or fewer." };
    }
    patch.dispatch_notes = raw.dispatchNotes.trim() || null;
  }

  if (Object.keys(patch).length === 0 && !statusChanged) {
    return { ok: false, error: "No changes were provided." };
  }

  return { ok: true, patch, statusChanged };
}

export function parseFareAmount(fare: string): number {
  const cleaned = fare.replace(/[Rr]/g, "").replace(/[\s\u00a0]/g, "").replace(/,/g, "");
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return 0;
  const amount = Number(cleaned);
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

export function bookingFareValue(record: DispatchBookingRecord): number {
  const total = record.pricing_breakdown?.total;
  if (typeof total === "number" && Number.isFinite(total) && total > 0) {
    return total;
  }
  return parseFareAmount(record.fare);
}

export interface DispatchMetrics {
  totalBookings: number;
  counts: Record<BookingStatus, number>;
  confirmedRevenue: number;
  outstandingValue: number;
  upcomingTrips: number;
}

/**
 * Computes operational metrics from the booking list. `now` is injectable for
 * deterministic tests; dates are interpreted as SAST (UTC+2, no DST).
 */
export function computeDispatchMetrics(
  bookings: DispatchBookingRecord[],
  now: Date = new Date()
): DispatchMetrics {
  const counts: Record<BookingStatus, number> = {
    awaiting_dispatch: 0,
    awaiting_eft: 0,
    confirmed_cash: 0,
    confirmed_paid: 0,
    cancelled: 0,
  };
  let confirmedRevenue = 0;
  let outstandingValue = 0;
  let upcomingTrips = 0;
  const nowMs = now.getTime();
  const horizonMs = nowMs + 7 * 24 * 60 * 60 * 1000;

  for (const booking of bookings) {
    counts[booking.status] = (counts[booking.status] ?? 0) + 1;
    const fare = bookingFareValue(booking);
    if (booking.status === "confirmed_paid") confirmedRevenue += fare;
    if (booking.status === "awaiting_eft" || booking.status === "confirmed_cash") {
      outstandingValue += fare;
    }
    if (booking.status !== "cancelled" && booking.trip_date) {
      const tripMs = Date.parse(`${booking.trip_date}T${booking.trip_time || "00:00"}:00+02:00`);
      if (Number.isFinite(tripMs) && tripMs >= nowMs && tripMs <= horizonMs) {
        upcomingTrips += 1;
      }
    }
  }

  return {
    totalBookings: bookings.length,
    counts,
    confirmedRevenue,
    outstandingValue,
    upcomingTrips,
  };
}

export interface DispatchFilters {
  status?: string | null;
  query?: string | null;
}

export function filterDispatchBookings(
  bookings: DispatchBookingRecord[],
  filters: DispatchFilters = {}
): DispatchBookingRecord[] {
  const status = filters.status && filters.status !== "all" ? filters.status : null;
  const query = (filters.query ?? "").trim().toLowerCase();

  return bookings.filter((booking) => {
    if (status && booking.status !== status) return false;
    if (!query) return true;
    const haystack = [
      booking.reference,
      booking.customer_name,
      booking.customer_phone,
      booking.customer_email,
      booking.pickup,
      booking.dropoff,
      booking.driver_name ?? "",
      booking.vehicle,
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(query);
  });
}

export function formatCurrency(amount: number): string {
  return `R${Math.round(amount).toLocaleString("en-US")}`;
}
