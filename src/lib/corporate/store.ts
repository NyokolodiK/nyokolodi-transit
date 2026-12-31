import { getSupabaseConfig, type StoreResult } from "../bookings-store";
import { periodBounds } from "./statements";
import type {
  AccountInput,
  CostCentreInput,
  MemberInput,
  RecurringInput,
  SavedRouteInput,
} from "./validation";
import type {
  CorporateAccount,
  CorporateBookingRecord,
  CorporateCostCentre,
  CorporateInvoice,
  CorporateMember,
  CorporateRecurringSchedule,
  CorporateSavedRoute,
  InvoiceStatus,
  RecurringScheduleStatus,
} from "./types";

export interface CorporateStoreOptions {
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}

function authHeaders(
  serviceRoleKey: string,
  extra: Record<string, string> = {}
): Record<string, string> {
  return {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    ...extra,
  };
}

async function restCall<T>(
  options: CorporateStoreOptions,
  path: string,
  init: RequestInit,
  parse: (response: Response) => Promise<T>
): Promise<StoreResult<T>> {
  const config = getSupabaseConfig(options.env);
  if (!config) return { ok: false, error: "Supabase is not configured." };
  const fetchFn = options.fetchImpl ?? fetch;
  try {
    const response = await fetchFn(`${config.url}/rest/v1/${path}`, {
      ...init,
      headers: authHeaders(
        config.serviceRoleKey,
        (init.headers as Record<string, string>) ?? {}
      ),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      return {
        ok: false,
        error: `Supabase request failed (${response.status}): ${detail}`.trim(),
      };
    }
    return { ok: true, data: await parse(response) };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Supabase request failed.",
    };
  }
}

async function parseRows<T>(response: Response): Promise<T[]> {
  const text = await response.text();
  if (!text) return [];
  return JSON.parse(text) as T[];
}

export async function findCorporateMembershipsByEmail(
  email: string,
  options: CorporateStoreOptions = {}
): Promise<StoreResult<CorporateMember[]>> {
  return restCall(
    options,
    `corporate_members?email=eq.${encodeURIComponent(
      email.trim().toLowerCase()
    )}&select=*&order=created_at.asc`,
    { method: "GET" },
    parseRows<CorporateMember>
  );
}

export async function getCorporateAccount(
  id: string,
  options: CorporateStoreOptions = {}
): Promise<StoreResult<CorporateAccount | null>> {
  const result = await restCall(
    options,
    `corporate_accounts?id=eq.${encodeURIComponent(id)}&select=*`,
    { method: "GET" },
    parseRows<CorporateAccount>
  );
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true, data: result.data?.[0] ?? null };
}

export async function getCorporateMember(
  id: string,
  options: CorporateStoreOptions = {}
): Promise<StoreResult<CorporateMember | null>> {
  const result = await restCall(
    options,
    `corporate_members?id=eq.${encodeURIComponent(id)}&select=*`,
    { method: "GET" },
    parseRows<CorporateMember>
  );
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true, data: result.data?.[0] ?? null };
}

export async function markCorporateMemberAccepted(
  memberId: string,
  acceptedAtIso: string,
  options: CorporateStoreOptions = {}
): Promise<StoreResult<null>> {
  return restCall(
    options,
    `corporate_members?id=eq.${encodeURIComponent(memberId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accepted_at: acceptedAtIso }),
    },
    async () => null
  );
}

export async function createCorporateAccount(
  input: AccountInput,
  options: CorporateStoreOptions = {}
): Promise<StoreResult<CorporateAccount>> {
  const result = await restCall(
    options,
    "corporate_accounts",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Prefer: "return=representation",
      },
      body: JSON.stringify({
        name: input.name,
        registration_number: input.registrationNumber ?? null,
        vat_number: input.vatNumber ?? null,
        billing_email: input.billingEmail,
        billing_phone: input.billingPhone ?? null,
        billing_address: input.billingAddress ?? null,
        payment_terms_days: input.paymentTermsDays,
        status: "active",
      }),
    },
    parseRows<CorporateAccount>
  );
  return result.ok
    ? { ok: true, data: result.data![0] }
    : { ok: false, error: result.error };
}

export async function createCorporateMember(
  input: MemberInput & { account_id: string; invited_at?: string },
  options: CorporateStoreOptions = {}
): Promise<StoreResult<CorporateMember>> {
  const result = await restCall(
    options,
    "corporate_members",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Prefer: "return=representation",
      },
      body: JSON.stringify({
        account_id: input.account_id,
        email: input.email,
        name: input.name,
        role: input.role,
        ...(input.invited_at ? { invited_at: input.invited_at } : {}),
      }),
    },
    parseRows<CorporateMember>
  );
  return result.ok
    ? { ok: true, data: result.data![0] }
    : { ok: false, error: result.error };
}

export async function listCorporateMembers(
  accountId: string,
  options: CorporateStoreOptions = {}
): Promise<StoreResult<CorporateMember[]>> {
  return restCall(
    options,
    `corporate_members?account_id=eq.${encodeURIComponent(
      accountId
    )}&select=*&order=created_at.asc`,
    { method: "GET" },
    parseRows<CorporateMember>
  );
}

export async function listCorporateCostCentres(
  accountId: string,
  options: CorporateStoreOptions = {}
): Promise<StoreResult<CorporateCostCentre[]>> {
  return restCall(
    options,
    `corporate_cost_centres?account_id=eq.${encodeURIComponent(
      accountId
    )}&select=*&order=code.asc`,
    { method: "GET" },
    parseRows<CorporateCostCentre>
  );
}

export async function createCorporateCostCentre(
  accountId: string,
  input: CostCentreInput,
  options: CorporateStoreOptions = {}
): Promise<StoreResult<CorporateCostCentre>> {
  const result = await restCall(
    options,
    "corporate_cost_centres",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Prefer: "return=representation",
      },
      body: JSON.stringify({
        account_id: accountId,
        code: input.code,
        name: input.name,
      }),
    },
    parseRows<CorporateCostCentre>
  );
  return result.ok
    ? { ok: true, data: result.data![0] }
    : { ok: false, error: result.error };
}

export async function listCorporateSavedRoutes(
  accountId: string,
  options: CorporateStoreOptions = {}
): Promise<StoreResult<CorporateSavedRoute[]>> {
  return restCall(
    options,
    `corporate_saved_routes?account_id=eq.${encodeURIComponent(
      accountId
    )}&select=*&order=created_at.desc`,
    { method: "GET" },
    parseRows<CorporateSavedRoute>
  );
}

export async function createCorporateSavedRoute(
  accountId: string,
  input: SavedRouteInput,
  options: CorporateStoreOptions = {}
): Promise<StoreResult<CorporateSavedRoute>> {
  const result = await restCall(
    options,
    "corporate_saved_routes",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Prefer: "return=representation",
      },
      body: JSON.stringify({
        account_id: accountId,
        label: input.label,
        pickup: input.pickup,
        dropoff: input.dropoff,
        service: input.service,
        vehicle: input.vehicle,
        passengers: input.passengers,
        luggage: input.luggage,
        cost_centre_id: input.costCentreId,
      }),
    },
    parseRows<CorporateSavedRoute>
  );
  return result.ok
    ? { ok: true, data: result.data![0] }
    : { ok: false, error: result.error };
}

export async function deleteCorporateSavedRoute(
  accountId: string,
  routeId: string,
  options: CorporateStoreOptions = {}
): Promise<StoreResult<boolean>> {
  const result = await restCall(
    options,
    `corporate_saved_routes?id=eq.${encodeURIComponent(
      routeId
    )}&account_id=eq.${encodeURIComponent(accountId)}`,
    {
      method: "DELETE",
      headers: { Prefer: "return=representation" },
    },
    parseRows<CorporateSavedRoute>
  );
  return result.ok
    ? { ok: true, data: (result.data?.length ?? 0) > 0 }
    : { ok: false, error: result.error };
}

export async function listCorporateRecurringSchedules(
  accountId: string,
  options: CorporateStoreOptions = {}
): Promise<StoreResult<CorporateRecurringSchedule[]>> {
  return restCall(
    options,
    `corporate_recurring_schedules?account_id=eq.${encodeURIComponent(
      accountId
    )}&select=*&order=created_at.desc`,
    { method: "GET" },
    parseRows<CorporateRecurringSchedule>
  );
}

export async function createCorporateRecurringSchedule(
  accountId: string,
  input: RecurringInput,
  createdByEmail: string,
  options: CorporateStoreOptions = {}
): Promise<StoreResult<CorporateRecurringSchedule>> {
  const result = await restCall(
    options,
    "corporate_recurring_schedules",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Prefer: "return=representation",
      },
      body: JSON.stringify({
        account_id: accountId,
        saved_route_id: input.savedRouteId,
        cost_centre_id: input.costCentreId,
        label: input.label,
        pickup: input.pickup,
        dropoff: input.dropoff,
        service: input.service,
        vehicle: input.vehicle,
        passengers: input.passengers,
        luggage: input.luggage,
        pickup_time: input.pickupTime,
        frequency: input.frequency,
        day_of_week: input.dayOfWeek,
        day_of_month: input.dayOfMonth,
        starts_on: input.startsOn,
        ends_on: input.endsOn,
        status: "active",
        created_by_email: createdByEmail,
      }),
    },
    parseRows<CorporateRecurringSchedule>
  );
  return result.ok
    ? { ok: true, data: result.data![0] }
    : { ok: false, error: result.error };
}

export async function updateCorporateRecurringStatus(
  accountId: string,
  scheduleId: string,
  status: RecurringScheduleStatus,
  options: CorporateStoreOptions = {}
): Promise<StoreResult<CorporateRecurringSchedule | null>> {
  const result = await restCall(
    options,
    `corporate_recurring_schedules?id=eq.${encodeURIComponent(
      scheduleId
    )}&account_id=eq.${encodeURIComponent(accountId)}`,
    {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Prefer: "return=representation",
      },
      body: JSON.stringify({ status }),
    },
    parseRows<CorporateRecurringSchedule>
  );
  return result.ok
    ? { ok: true, data: result.data?.[0] ?? null }
    : { ok: false, error: result.error };
}

export async function listCorporateBookings(
  accountId: string,
  options: CorporateStoreOptions & { period?: string; limit?: number } = {}
): Promise<StoreResult<CorporateBookingRecord[]>> {
  let query = `bookings?corporate_account_id=eq.${encodeURIComponent(
    accountId
  )}&select=*`;
  if (options.period) {
    const bounds = periodBounds(options.period);
    query += `&trip_date=gte.${bounds.start}&trip_date=lte.${bounds.end}`;
  }
  query += `&order=trip_date.desc&limit=${options.limit ?? 50}`;
  return restCall(options, query, { method: "GET" }, parseRows<CorporateBookingRecord>);
}

export async function getCorporateInvoice(
  accountId: string,
  period: string,
  options: CorporateStoreOptions = {}
): Promise<StoreResult<CorporateInvoice | null>> {
  const result = await restCall(
    options,
    `corporate_invoices?account_id=eq.${encodeURIComponent(
      accountId
    )}&period=eq.${encodeURIComponent(period)}&select=*&limit=1`,
    { method: "GET" },
    parseRows<CorporateInvoice>
  );
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true, data: result.data?.[0] ?? null };
}

export async function listCorporateInvoices(
  accountId: string,
  options: CorporateStoreOptions = {}
): Promise<StoreResult<CorporateInvoice[]>> {
  return restCall(
    options,
    `corporate_invoices?account_id=eq.${encodeURIComponent(
      accountId
    )}&select=*&order=period.desc&limit=24`,
    { method: "GET" },
    parseRows<CorporateInvoice>
  );
}

export async function upsertCorporateInvoice(
  input: {
    account_id: string;
    period: string;
    invoice_number: string;
    status: InvoiceStatus;
    subtotal_cents: number;
    total_cents: number;
    line_items: CorporateInvoice["line_items"];
    issued_at: string;
    due_at: string | null;
  },
  options: CorporateStoreOptions = {}
): Promise<StoreResult<CorporateInvoice>> {
  const result = await restCall(
    options,
    "corporate_invoices?on_conflict=account_id,period",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=representation",
      },
      body: JSON.stringify(input),
    },
    parseRows<CorporateInvoice>
  );
  return result.ok
    ? { ok: true, data: result.data![0] }
    : { ok: false, error: result.error };
}
