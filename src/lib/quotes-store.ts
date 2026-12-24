import {
  getSupabaseConfig,
  type StoreResult,
  type SupabaseConfig,
} from "./bookings-store";
import type { QuoteNotification } from "./notification";

export interface QuoteRecord {
  quote_id: string;
  company_name: string;
  contact_name: string;
  phone: string;
  email: string;
  service_type: string;
  vehicle_type?: string;
  estimated_vehicles: string;
  notes: string;
}

export function toQuoteRecord(payload: QuoteNotification): QuoteRecord {
  return {
    quote_id: payload.quoteId,
    company_name: payload.companyName,
    contact_name: payload.contactName,
    phone: payload.phone,
    email: payload.email,
    service_type: payload.serviceType,
    vehicle_type: payload.vehicleType,
    estimated_vehicles: payload.estimatedVehicles,
    notes: payload.notes,
  };
}

function toLegacyQuoteRecord(record: QuoteRecord): QuoteRecord {
  return {
    quote_id: record.quote_id,
    company_name: record.company_name,
    contact_name: record.contact_name,
    phone: record.phone,
    email: record.email,
    service_type: record.service_type,
    estimated_vehicles: record.estimated_vehicles,
    notes: record.notes,
  };
}

function insertQuote(
  fetchFn: typeof fetch,
  config: SupabaseConfig,
  record: QuoteRecord
): Promise<Response> {
  return fetchFn(`${config.url}/rest/v1/quotes`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: config.serviceRoleKey,
      Authorization: `Bearer ${config.serviceRoleKey}`,
      Prefer: "return=representation",
    },
    body: JSON.stringify(record),
  });
}

/**
 * Persists a corporate quote request in Supabase. Like bookings, this is
 * skipped when Supabase is not configured so the email flow still works.
 */
export async function saveQuote(
  payload: QuoteNotification,
  options?: {
    env?: Record<string, string | undefined>;
    fetchImpl?: typeof fetch;
  }
): Promise<StoreResult<QuoteRecord>> {
  const config = getSupabaseConfig(options?.env);
  if (!config) {
    return { ok: true, skipped: true };
  }

  const fetchFn = options?.fetchImpl ?? fetch;
  const record = toQuoteRecord(payload);

  try {
    const response = await insertQuote(fetchFn, config, record);

    if (!response.ok) {
      const detail = await response.text().catch(() => "");

      // Older Supabase projects may not have migration 003 applied yet
      // (quotes.vehicle_type). Keep quote requests working by retrying
      // without the optional column; the notification email still includes
      // the vehicle type.
      if (
        record.vehicle_type &&
        response.status === 400 &&
        detail.includes("vehicle_type")
      ) {
        const legacyRecord = toLegacyQuoteRecord(record);
        const retry = await insertQuote(fetchFn, config, legacyRecord);
        if (retry.ok) {
          const retryRows = (await retry.json()) as QuoteRecord[];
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

    const rows = (await response.json()) as QuoteRecord[];
    return { ok: true, data: rows[0] ?? record };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Supabase request failed.",
    };
  }
}
