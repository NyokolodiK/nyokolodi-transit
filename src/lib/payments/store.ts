import { getSupabaseConfig } from "../bookings-store";
import type { PaymentKind, PaymentStatus } from "./policy";

export interface PaymentRecord {
  id?: string;
  booking_reference: string;
  provider: string;
  provider_reference: string;
  kind: PaymentKind;
  amount_cents: number;
  status: "pending" | "paid" | "failed" | "abandoned";
  authorization_url?: string | null;
  metadata?: Record<string, unknown>;
  created_at?: string;
  paid_at?: string | null;
}

export interface PaymentRecordPatch {
  status?: PaymentRecord["status"];
  authorization_url?: string | null;
  paid_at?: string | null;
}

export interface BookingPaymentPatch {
  payment_status: PaymentStatus;
  paid_cents: number;
  payment_provider: string;
  payment_reference: string;
  status?: "confirmed_paid";
  confirmed_at?: string;
}

interface StoreOptions {
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}

export interface PaymentStoreResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
}

function authHeaders(serviceRoleKey: string, extra: Record<string, string> = {}) {
  return {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    ...extra,
  };
}

export async function insertPendingPayment(
  record: PaymentRecord,
  options: StoreOptions = {}
): Promise<PaymentStoreResult<PaymentRecord>> {
  const config = getSupabaseConfig(options.env);
  if (!config) return { ok: false, error: "Supabase is not configured." };
  const fetchFn = options.fetchImpl ?? fetch;

  try {
    const response = await fetchFn(`${config.url}/rest/v1/payments`, {
      method: "POST",
      headers: authHeaders(config.serviceRoleKey, {
        "Content-Type": "application/json",
        Prefer: "return=representation",
      }),
      body: JSON.stringify(record),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      return {
        ok: false,
        error: `Supabase payment insert failed (${response.status}): ${detail}`.trim(),
      };
    }
    const rows = (await response.json()) as PaymentRecord[];
    return { ok: true, data: rows[0] ?? record };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Supabase request failed.",
    };
  }
}

export async function getPaymentByProviderReference(
  providerReference: string,
  options: StoreOptions = {}
): Promise<PaymentStoreResult<PaymentRecord | null>> {
  const config = getSupabaseConfig(options.env);
  if (!config) return { ok: false, error: "Supabase is not configured." };
  const fetchFn = options.fetchImpl ?? fetch;

  try {
    const response = await fetchFn(
      `${config.url}/rest/v1/payments?provider_reference=eq.${encodeURIComponent(
        providerReference
      )}&select=*`,
      { headers: authHeaders(config.serviceRoleKey) }
    );
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      return {
        ok: false,
        error: `Supabase payment lookup failed (${response.status}): ${detail}`.trim(),
      };
    }
    const rows = (await response.json()) as PaymentRecord[];
    return { ok: true, data: rows[0] ?? null };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Supabase request failed.",
    };
  }
}

export async function updatePaymentRecord(
  providerReference: string,
  patch: PaymentRecordPatch,
  options: StoreOptions = {}
): Promise<PaymentStoreResult<PaymentRecord | null>> {
  const config = getSupabaseConfig(options.env);
  if (!config) return { ok: false, error: "Supabase is not configured." };
  const fetchFn = options.fetchImpl ?? fetch;

  try {
    const response = await fetchFn(
      `${config.url}/rest/v1/payments?provider_reference=eq.${encodeURIComponent(
        providerReference
      )}`,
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
        error: `Supabase payment update failed (${response.status}): ${detail}`.trim(),
      };
    }
    const rows = (await response.json()) as PaymentRecord[];
    return { ok: true, data: rows[0] ?? null };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Supabase request failed.",
    };
  }
}

export async function listPaidPaymentsForBooking(
  bookingReference: string,
  options: StoreOptions = {}
): Promise<PaymentStoreResult<PaymentRecord[]>> {
  const config = getSupabaseConfig(options.env);
  if (!config) return { ok: false, error: "Supabase is not configured." };
  const fetchFn = options.fetchImpl ?? fetch;

  try {
    const response = await fetchFn(
      `${config.url}/rest/v1/payments?booking_reference=eq.${encodeURIComponent(
        bookingReference
      )}&status=eq.paid&select=*`,
      { headers: authHeaders(config.serviceRoleKey) }
    );
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      return {
        ok: false,
        error: `Supabase payment list failed (${response.status}): ${detail}`.trim(),
      };
    }
    return { ok: true, data: (await response.json()) as PaymentRecord[] };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Supabase request failed.",
    };
  }
}

export async function updateBookingPayment(
  reference: string,
  patch: BookingPaymentPatch,
  options: StoreOptions = {}
): Promise<PaymentStoreResult<Record<string, unknown> | null>> {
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
        error: `Supabase booking payment update failed (${response.status}): ${detail}`.trim(),
      };
    }
    const rows = (await response.json()) as Array<Record<string, unknown>>;
    return { ok: true, data: rows[0] ?? null };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Supabase request failed.",
    };
  }
}
