import type { SendResult } from "../email";
import {
  filterDispatchBookings,
  validateDispatchPatch,
  type DispatchBookingRecord,
  type DispatchPatchInput,
  type DispatchFilters,
} from "./operations";
import {
  getDispatchBookingByReference,
  listDispatchBookings,
  persistDispatchPatch,
} from "./store";

interface ServiceOptions {
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  now?: Date;
}

export type DispatchListResult =
  | { ok: true; status: 200; bookings: DispatchBookingRecord[] }
  | { ok: false; status: number; error: string };

export async function listDispatchBookingsForAdmin(
  filters: DispatchFilters = {},
  options: ServiceOptions = {}
): Promise<DispatchListResult> {
  const stored = await listDispatchBookings({
    env: options.env,
    fetchImpl: options.fetchImpl,
  });
  if (!stored.ok) {
    return {
      ok: false,
      status: 502,
      error: stored.error || "Could not load bookings.",
    };
  }
  return {
    ok: true,
    status: 200,
    bookings: filterDispatchBookings(stored.data ?? [], filters),
  };
}

export interface DispatchUpdateResult {
  ok: true;
  status: 200;
  booking: DispatchBookingRecord;
  notificationSent?: boolean;
  notificationError?: string;
}

export async function updateDispatchBooking(
  input: { reference?: string; patch?: DispatchPatchInput },
  options: ServiceOptions & {
    notifyConfirmed?: (record: DispatchBookingRecord) => Promise<SendResult>;
  } = {}
): Promise<DispatchUpdateResult | { ok: false; status: number; error: string }> {
  const reference = (input.reference ?? "").trim().toUpperCase();
  if (!reference) {
    return { ok: false, status: 400, error: "Booking reference is required." };
  }

  const current = await getDispatchBookingByReference(reference, {
    env: options.env,
    fetchImpl: options.fetchImpl,
  });
  if (!current.ok) {
    return { ok: false, status: 502, error: current.error || "Could not load booking." };
  }
  if (!current.data) {
    return { ok: false, status: 404, error: `Booking ${reference} was not found.` };
  }

  const validated = validateDispatchPatch(current.data, input.patch ?? {});
  if (!validated.ok) {
    return { ok: false, status: 400, error: validated.error };
  }

  const now = options.now ?? new Date();
  const nowIso = now.toISOString();
  const nextPatch: Parameters<typeof persistDispatchPatch>[1] = {
    ...validated.patch,
    updated_at: nowIso,
  };

  if (validated.patch.driver_name !== undefined) {
    nextPatch.assigned_at = nowIso;
  }
  if (
    validated.patch.status === "confirmed_paid" &&
    current.data.status !== "confirmed_paid"
  ) {
    nextPatch.confirmed_at = current.data.confirmed_at ?? nowIso;
  }

  const updated = await persistDispatchPatch(reference, nextPatch, {
    env: options.env,
    fetchImpl: options.fetchImpl,
  });
  if (!updated.ok || !updated.data) {
    return {
      ok: false,
      status: 502,
      error: updated.error || "Could not update booking.",
    };
  }

  let notificationSent: boolean | undefined;
  let notificationError: string | undefined;
  const becamePaid =
    validated.patch.status === "confirmed_paid" &&
    current.data.status !== "confirmed_paid";
  if (becamePaid && options.notifyConfirmed) {
    try {
      const result = await options.notifyConfirmed(updated.data);
      notificationSent = result.ok;
      if (!result.ok) notificationError = result.error;
    } catch (error) {
      notificationSent = false;
      notificationError =
        error instanceof Error ? error.message : "Customer notification failed.";
    }
  }

  return {
    ok: true,
    status: 200,
    booking: updated.data,
    ...(notificationSent !== undefined ? { notificationSent } : {}),
    ...(notificationError ? { notificationError } : {}),
  };
}
