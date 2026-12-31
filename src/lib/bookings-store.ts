import { createHmac, timingSafeEqual } from "node:crypto";
import type {
  BookingNotification,
  BookingPricingSnapshot,
} from "./notification";
import { normalizePaymentMethod, type PaymentMethod } from "./payment";

export type BookingStatus =
  | "awaiting_dispatch"
  | "awaiting_eft"
  | "confirmed_cash"
  | "confirmed_paid"
  | "cancelled";

export interface BookingRecord {
  reference: string;
  status: BookingStatus;
  payment_method: PaymentMethod;
  service: string;
  pickup: string;
  dropoff: string;
  trip_date: string;
  trip_time: string;
  passengers: number;
  luggage: number;
  vehicle: string;
  distance_km?: number;
  /** Hybrid pricing breakdown stored as JSONB for later email templates. */
  pricing_breakdown?: BookingPricingSnapshot;
  hours?: number;
  fare: string;
  flight_number?: string;
  customer_name: string;
  customer_phone: string;
  customer_email: string;
  confirmed_at?: string;
  created_at?: string;
  corporate_account_id?: string;
  cost_centre_id?: string;
}

export interface SupabaseConfig {
  url: string;
  serviceRoleKey: string;
}

export function getSupabaseConfig(
  env: Record<string, string | undefined> = process.env
): SupabaseConfig | null {
  const url = env.SUPABASE_URL?.trim().replace(/\/+$/, "") ?? "";
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";
  if (!url || !serviceRoleKey) return null;
  return { url, serviceRoleKey };
}

export function initialBookingStatus(): BookingStatus {
  return "awaiting_dispatch";
}

const PRICING_SNAPSHOT_KEYS: ReadonlyArray<keyof BookingPricingSnapshot> = [
  "pricingMode",
  "tripKm",
  "hubToPickupKm",
  "dropoffToHubKm",
  "billableDeadheadKm",
  "tripCost",
  "deadheadFee",
  "emptyReturnFee",
  "minFareApplied",
  "actualVehicleKm",
  "costFloorPerKm",
  "operatingCostFloor",
  "costFloorAdjustment",
  "costFloorApplied",
  "afterHoursFee",
  "holidayFee",
  "waitingFee",
  "returnDiscount",
  "subtotalBeforeSurcharges",
  "total",
  "needsManualConfirmation",
  "lineItems",
  "breakdown",
];

function toPricingSnapshot(
  payload: BookingNotification
): BookingPricingSnapshot | undefined {
  const snapshot: BookingPricingSnapshot = {};
  for (const key of PRICING_SNAPSHOT_KEYS) {
    if (payload[key] !== undefined) {
      // Keys share the exact snapshot shape, so this assignment is safe.
      (snapshot as Record<string, unknown>)[key] = payload[key];
    }
  }
  return Object.keys(snapshot).length > 0 ? snapshot : undefined;
}

export function toBookingRecord(payload: BookingNotification): BookingRecord {
  const paymentMethod = normalizePaymentMethod(payload.paymentMethod);
  const pricingBreakdown = toPricingSnapshot(payload);
  return {
    reference: payload.reference,
    status: initialBookingStatus(),
    payment_method: paymentMethod,
    service: payload.service,
    pickup: payload.pickup,
    dropoff: payload.dropoff,
    trip_date: payload.date,
    trip_time: payload.time,
    passengers: payload.passengers,
    luggage: payload.luggage,
    vehicle: payload.vehicle,
    distance_km: payload.distanceKm,
    ...(pricingBreakdown ? { pricing_breakdown: pricingBreakdown } : {}),
    hours: payload.hours,
    fare: payload.fare,
    flight_number: payload.flightNumber,
    customer_name: payload.name,
    customer_phone: payload.phone,
    customer_email: payload.email,
    ...(payload.corporateAccountId
      ? { corporate_account_id: payload.corporateAccountId }
      : {}),
    ...(payload.costCentreId ? { cost_centre_id: payload.costCentreId } : {}),
  };
}

function toLegacyBookingRecord(record: BookingRecord): BookingRecord {
  const { pricing_breakdown: _omit, ...legacy } = record;
  return legacy;
}

function getSigningSecret(
  env: Record<string, string | undefined> = process.env
): string | null {
  const secret =
    env.CONFIRMATION_SECRET?.trim() ||
    env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    "";
  return secret || null;
}

function tokensMatch(expected: string, actual: string): boolean {
  const expectedBuf = Buffer.from(expected, "utf8");
  const actualBuf = Buffer.from(actual.trim(), "utf8");
  if (expectedBuf.length !== actualBuf.length) return false;
  return timingSafeEqual(expectedBuf, actualBuf);
}

export function createConfirmToken(
  reference: string,
  env: Record<string, string | undefined> = process.env
): string | null {
  const secret = getSigningSecret(env);
  if (!secret || !reference) return null;
  return createHmac("sha256", secret).update(reference).digest("hex");
}

export function verifyConfirmToken(
  reference: string,
  token: string,
  env: Record<string, string | undefined> = process.env
): boolean {
  const expected = createConfirmToken(reference, env);
  if (!expected || !token) return false;
  return tokensMatch(expected, token);
}

/**
 * Reply tokens are domain-separated from confirmation tokens so a reply link
 * can never be reused to confirm a payment.
 */
export function createReplyToken(
  reference: string,
  env: Record<string, string | undefined> = process.env
): string | null {
  const secret = getSigningSecret(env);
  if (!secret || !reference) return null;
  return createHmac("sha256", secret).update(`reply:${reference}`).digest("hex");
}

export function verifyReplyToken(
  reference: string,
  token: string,
  env: Record<string, string | undefined> = process.env
): boolean {
  const expected = createReplyToken(reference, env);
  if (!expected || !token) return false;
  return tokensMatch(expected, token);
}

export interface StoreResult<T> {
  ok: boolean;
  skipped?: boolean;
  data?: T;
  error?: string;
}

export async function saveBooking(
  payload: BookingNotification,
  options?: {
    env?: Record<string, string | undefined>;
    fetchImpl?: typeof fetch;
  }
): Promise<StoreResult<BookingRecord>> {
  const config = getSupabaseConfig(options?.env);
  if (!config) {
    return { ok: true, skipped: true };
  }

  const fetchFn = options?.fetchImpl ?? fetch;
  const record = toBookingRecord(payload);

  const insertRecord = (nextRecord: BookingRecord) =>
    fetchFn(`${config.url}/rest/v1/bookings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: config.serviceRoleKey,
        Authorization: `Bearer ${config.serviceRoleKey}`,
        Prefer: "return=representation",
      },
      body: JSON.stringify(nextRecord),
    });

  try {
    let response = await insertRecord(record);

    if (!response.ok) {
      const detail = await response.text().catch(() => "");

      // Older Supabase projects may not have migration 005 applied yet
      // (bookings.pricing_breakdown). Keep bookings working by retrying
      // without the optional pricing snapshot; emails then fall back to the
      // summary fare until the migration is applied.
      if (
        record.pricing_breakdown &&
        response.status === 400 &&
        detail.includes("pricing_breakdown")
      ) {
        const legacyRecord = toLegacyBookingRecord(record);
        const retry = await insertRecord(legacyRecord);
        if (retry.ok) {
          const retryRows = (await retry.json()) as BookingRecord[];
          return { ok: true, data: retryRows[0] ?? legacyRecord };
        }
        const retryDetail = await retry.text().catch(() => "");
        return {
          ok: false,
          error: `Supabase insert failed (${retry.status}): ${retryDetail}`.trim(),
        };
      }

      return {
        ok: false,
        error: `Supabase insert failed (${response.status}): ${detail}`.trim(),
      };
    }

    const rows = (await response.json()) as BookingRecord[];
    return { ok: true, data: rows[0] ?? record };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Supabase request failed.",
    };
  }
}

export async function getBookingByReference(
  reference: string,
  options?: {
    env?: Record<string, string | undefined>;
    fetchImpl?: typeof fetch;
  }
): Promise<StoreResult<BookingRecord | null>> {
  const config = getSupabaseConfig(options?.env);
  if (!config) {
    return { ok: false, error: "Supabase is not configured." };
  }

  const trimmed = reference.trim();
  if (!trimmed) {
    return { ok: true, data: null };
  }

  const fetchFn = options?.fetchImpl ?? fetch;

  try {
    const response = await fetchFn(
      `${config.url}/rest/v1/bookings?reference=eq.${encodeURIComponent(trimmed)}&select=*`,
      {
        method: "GET",
        headers: {
          apikey: config.serviceRoleKey,
          Authorization: `Bearer ${config.serviceRoleKey}`,
        },
      }
    );

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      return {
        ok: false,
        error: `Supabase lookup failed (${response.status}): ${detail}`.trim(),
      };
    }

    const rows = (await response.json()) as BookingRecord[];
    return { ok: true, data: rows[0] ?? null };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Supabase request failed.",
    };
  }
}

export async function confirmEftBooking(
  reference: string,
  options?: {
    env?: Record<string, string | undefined>;
    fetchImpl?: typeof fetch;
  }
): Promise<StoreResult<BookingRecord | null>> {
  const config = getSupabaseConfig(options?.env);
  if (!config) {
    return { ok: false, error: "Supabase is not configured." };
  }

  const fetchFn = options?.fetchImpl ?? fetch;
  const now = new Date().toISOString();

  try {
    const response = await fetchFn(
      `${config.url}/rest/v1/bookings?reference=eq.${encodeURIComponent(reference)}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          apikey: config.serviceRoleKey,
          Authorization: `Bearer ${config.serviceRoleKey}`,
          Prefer: "return=representation",
        },
        body: JSON.stringify({
          status: "confirmed_paid",
          confirmed_at: now,
        }),
      }
    );

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      return {
        ok: false,
        error: `Supabase update failed (${response.status}): ${detail}`.trim(),
      };
    }

    const rows = (await response.json()) as BookingRecord[];
    return { ok: true, data: rows[0] ?? null };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Supabase request failed.",
    };
  }
}
