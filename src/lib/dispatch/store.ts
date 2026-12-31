import { getSupabaseConfig, type StoreResult } from "../bookings-store";
import type { BookingStatus } from "../bookings-store";
import type { DispatchBookingRecord, DispatchPatch } from "./operations";

interface StoreOptions {
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}

function authHeaders(serviceRoleKey: string, extra: Record<string, string> = {}) {
  return {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    ...extra,
  };
}

export async function listDispatchBookings(
  options: StoreOptions = {}
): Promise<StoreResult<DispatchBookingRecord[]>> {
  const config = getSupabaseConfig(options.env);
  if (!config) return { ok: false, error: "Supabase is not configured." };
  const fetchFn = options.fetchImpl ?? fetch;
  try {
    const response = await fetchFn(
      `${config.url}/rest/v1/bookings?select=*&order=trip_date.asc.nullslast,created_at.desc&limit=500`,
      { headers: authHeaders(config.serviceRoleKey), cache: "no-store" }
    );
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      return {
        ok: false,
        error: `Could not load bookings (${response.status}): ${detail}`.trim(),
      };
    }
    return { ok: true, data: (await response.json()) as DispatchBookingRecord[] };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Could not load bookings.",
    };
  }
}

export async function getDispatchBookingByReference(
  reference: string,
  options: StoreOptions = {}
): Promise<StoreResult<DispatchBookingRecord | null>> {
  const config = getSupabaseConfig(options.env);
  if (!config) return { ok: false, error: "Supabase is not configured." };
  const fetchFn = options.fetchImpl ?? fetch;
  try {
    const response = await fetchFn(
      `${config.url}/rest/v1/bookings?reference=eq.${encodeURIComponent(
        reference
      )}&select=*`,
      { headers: authHeaders(config.serviceRoleKey), cache: "no-store" }
    );
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      return {
        ok: false,
        error: `Could not load booking (${response.status}): ${detail}`.trim(),
      };
    }
    const rows = (await response.json()) as DispatchBookingRecord[];
    return { ok: true, data: rows[0] ?? null };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Could not load booking.",
    };
  }
}

export async function persistDispatchPatch(
  reference: string,
  patch: DispatchPatch & {
    status?: BookingStatus;
    confirmed_at?: string;
    assigned_at?: string;
    updated_at?: string;
  },
  options: StoreOptions = {}
): Promise<StoreResult<DispatchBookingRecord | null>> {
  const config = getSupabaseConfig(options.env);
  if (!config) return { ok: false, error: "Supabase is not configured." };
  const fetchFn = options.fetchImpl ?? fetch;
  try {
    const response = await fetchFn(
      `${config.url}/rest/v1/bookings?reference=eq.${encodeURIComponent(reference)}`,
      {
        method: "PATCH",
        headers: authHeaders(config.serviceRoleKey, {
          "Content-Type": "application/json",
          Prefer: "return=representation",
        }),
        body: JSON.stringify(patch),
      }
    );
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      return {
        ok: false,
        error: `Could not update booking (${response.status}): ${detail}`.trim(),
      };
    }
    const rows = (await response.json()) as DispatchBookingRecord[];
    return { ok: true, data: rows[0] ?? null };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Could not update booking.",
    };
  }
}
