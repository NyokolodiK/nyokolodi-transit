import { getSupabaseConfig, type StoreResult } from "../bookings-store";
import type { PortalChangeRequest } from "./presenter";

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

export async function insertChangeRequest(
  input: Omit<PortalChangeRequest, "id" | "status" | "created_at">,
  options: StoreOptions = {}
): Promise<StoreResult<PortalChangeRequest>> {
  const config = getSupabaseConfig(options.env);
  if (!config) return { ok: false, error: "Supabase is not configured." };
  const fetchFn = options.fetchImpl ?? fetch;
  try {
    const response = await fetchFn(
      `${config.url}/rest/v1/booking_change_requests`,
      {
        method: "POST",
        headers: authHeaders(config.serviceRoleKey, {
          "Content-Type": "application/json",
          Prefer: "return=representation",
        }),
        body: JSON.stringify(input),
      }
    );
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      return {
        ok: false,
        error: `Could not save change request (${response.status}): ${detail}`.trim(),
      };
    }
    const rows = (await response.json()) as PortalChangeRequest[];
    return { ok: true, data: rows[0] ?? { ...input, status: "pending" } };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Could not save change request.",
    };
  }
}

export async function listChangeRequests(
  reference: string,
  options: StoreOptions = {}
): Promise<StoreResult<PortalChangeRequest[]>> {
  const config = getSupabaseConfig(options.env);
  if (!config) return { ok: true, data: [] };
  const fetchFn = options.fetchImpl ?? fetch;
  try {
    const response = await fetchFn(
      `${config.url}/rest/v1/booking_change_requests?booking_reference=eq.${encodeURIComponent(
        reference
      )}&select=*&order=created_at.desc`,
      { headers: authHeaders(config.serviceRoleKey) }
    );
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      return {
        ok: false,
        error: `Could not load change requests (${response.status}): ${detail}`.trim(),
      };
    }
    return { ok: true, data: (await response.json()) as PortalChangeRequest[] };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Could not load change requests.",
    };
  }
}
