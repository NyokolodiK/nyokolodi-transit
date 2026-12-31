import { normalizeService, SERVICE_CATEGORIES } from "../booking";
import { VEHICLE_TIERS, type VehicleTierId } from "../pricing/config";
import type { CorporateRole } from "./types";

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

export function normalizeCorporateEmail(value?: string | null): string {
  return (value ?? "").trim().toLowerCase();
}

export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function optionalText(value: unknown, max: number): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, max);
}

function numberValue(
  value: unknown,
  fallback?: number
): number | undefined {
  if (value === undefined || value === null || value === "") return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export interface AccountInput {
  name: string;
  registrationNumber?: string | null;
  vatNumber?: string | null;
  billingEmail: string;
  billingPhone?: string | null;
  billingAddress?: string | null;
  paymentTermsDays: number;
}

export function validateAccountInput(
  raw: Record<string, unknown>
): ValidationResult<AccountInput> {
  const name = text(raw.name);
  if (name.length < 2 || name.length > 120) {
    return { ok: false, error: "Account name must be 2–120 characters." };
  }
  const billingEmail = normalizeCorporateEmail(
    typeof raw.billingEmail === "string" ? raw.billingEmail : ""
  );
  if (!isValidEmail(billingEmail)) {
    return { ok: false, error: "Enter a valid billing email address." };
  }
  const terms = numberValue(raw.paymentTermsDays, 30);
  if (terms === undefined || terms < 0 || terms > 120 || !Number.isInteger(terms)) {
    return {
      ok: false,
      error: "Payment terms must be a whole number of days between 0 and 120.",
    };
  }
  return {
    ok: true,
    value: {
      name,
      billingEmail,
      paymentTermsDays: terms,
      registrationNumber:
        optionalText(raw.registrationNumber, 60) ?? null,
      vatNumber: optionalText(raw.vatNumber, 40) ?? null,
      billingPhone: optionalText(raw.billingPhone, 30) ?? null,
      billingAddress: optionalText(raw.billingAddress, 300) ?? null,
    },
  };
}

export interface MemberInput {
  email: string;
  name: string;
  role: CorporateRole;
}

export function validateMemberInput(
  raw: Record<string, unknown>
): ValidationResult<MemberInput> {
  const email = normalizeCorporateEmail(
    typeof raw.email === "string" ? raw.email : ""
  );
  if (!isValidEmail(email)) {
    return { ok: false, error: "Enter a valid member email address." };
  }
  const name = text(raw.name);
  if (name.length < 2 || name.length > 100) {
    return { ok: false, error: "Member name must be 2–100 characters." };
  }
  const role = text(raw.role) || "booker";
  if (role !== "admin" && role !== "booker" && role !== "viewer") {
    return { ok: false, error: "Role must be admin, booker or viewer." };
  }
  return { ok: true, value: { email, name, role } };
}

export interface CostCentreInput {
  code: string;
  name: string;
}

export function validateCostCentreInput(
  raw: Record<string, unknown>
): ValidationResult<CostCentreInput> {
  const code = text(raw.code).toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9_-]{1,19}$/.test(code)) {
    return {
      ok: false,
      error: "Cost centre code must be 2–20 letters, numbers, dashes or underscores.",
    };
  }
  const name = text(raw.name);
  if (name.length < 2 || name.length > 80) {
    return { ok: false, error: "Cost centre name must be 2–80 characters." };
  }
  return { ok: true, value: { code, name } };
}

function serviceId(value: unknown): string {
  const raw = text(value) || "corporate";
  const normalized = normalizeService(raw);
  return SERVICE_CATEGORIES.some((category) => category.id === normalized)
    ? normalized
    : "corporate";
}

function vehicleId(value: unknown): VehicleTierId {
  const raw = text(value) || "suzuki-dzire";
  return raw in VEHICLE_TIERS ? (raw as VehicleTierId) : "suzuki-dzire";
}

export interface SavedRouteInput {
  label: string;
  pickup: string;
  dropoff: string;
  service: string;
  vehicle: VehicleTierId;
  passengers: number;
  luggage: number;
  costCentreId: string | null;
}

export function validateSavedRouteInput(
  raw: Record<string, unknown>
): ValidationResult<SavedRouteInput> {
  const label = text(raw.label);
  const pickup = text(raw.pickup);
  const dropoff = text(raw.dropoff);
  if (!label || label.length > 80) {
    return { ok: false, error: "Route label is required (max 80 characters)." };
  }
  if (!pickup || !dropoff) {
    return { ok: false, error: "Pickup and drop-off are required." };
  }
  if (pickup.length > 180 || dropoff.length > 180) {
    return { ok: false, error: "Pickup and drop-off must be 180 characters or fewer." };
  }
  const passengers = numberValue(raw.passengers, 1);
  const luggage = numberValue(raw.luggage, 1);
  if (
    passengers === undefined ||
    !Number.isInteger(passengers) ||
    passengers < 1 ||
    passengers > 14
  ) {
    return { ok: false, error: "Passengers must be between 1 and 14." };
  }
  if (
    luggage === undefined ||
    !Number.isInteger(luggage) ||
    luggage < 0 ||
    luggage > 20
  ) {
    return { ok: false, error: "Luggage must be between 0 and 20." };
  }
  return {
    ok: true,
    value: {
      label,
      pickup,
      dropoff,
      service: serviceId(raw.service),
      vehicle: vehicleId(raw.vehicle),
      passengers,
      luggage,
      costCentreId: text(raw.costCentreId) || null,
    },
  };
}

export interface RecurringInput extends SavedRouteInput {
  pickupTime: string;
  frequency: "daily" | "weekly" | "monthly";
  dayOfWeek: number | null;
  dayOfMonth: number | null;
  startsOn: string;
  endsOn: string | null;
  savedRouteId: string | null;
}

function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = Date.parse(`${value}T00:00:00+02:00`);
  return Number.isFinite(parsed);
}

export function validateRecurringInput(
  raw: Record<string, unknown>
): ValidationResult<RecurringInput> {
  const base = validateSavedRouteInput(raw);
  if (!base.ok) return base;
  const pickupTime = text(raw.pickupTime);
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(pickupTime)) {
    return { ok: false, error: "Pickup time must be HH:MM (24-hour)." };
  }
  const frequency = text(raw.frequency);
  if (frequency !== "daily" && frequency !== "weekly" && frequency !== "monthly") {
    return { ok: false, error: "Frequency must be daily, weekly or monthly." };
  }
  let dayOfWeek: number | null = null;
  let dayOfMonth: number | null = null;
  if (frequency === "weekly") {
    const parsedDayOfWeek = numberValue(raw.dayOfWeek);
    if (
      parsedDayOfWeek === undefined ||
      !Number.isInteger(parsedDayOfWeek) ||
      parsedDayOfWeek < 0 ||
      parsedDayOfWeek > 6
    ) {
      return { ok: false, error: "Weekly schedules need a day of week (0–6)." };
    }
    dayOfWeek = parsedDayOfWeek;
  } else if (frequency === "monthly") {
    const parsedDayOfMonth = numberValue(raw.dayOfMonth);
    if (
      parsedDayOfMonth === undefined ||
      !Number.isInteger(parsedDayOfMonth) ||
      parsedDayOfMonth < 1 ||
      parsedDayOfMonth > 31
    ) {
      return { ok: false, error: "Monthly schedules need a day of month (1–31)." };
    }
    dayOfMonth = parsedDayOfMonth;
  }
  const startsOn = text(raw.startsOn);
  if (!isIsoDate(startsOn)) {
    return { ok: false, error: "Start date must be YYYY-MM-DD." };
  }
  const endsOnRaw = text(raw.endsOn);
  let endsOn: string | null = null;
  if (endsOnRaw) {
    if (!isIsoDate(endsOnRaw) || endsOnRaw < startsOn) {
      return { ok: false, error: "End date must be on or after the start date." };
    }
    endsOn = endsOnRaw;
  }
  return {
    ok: true,
    value: {
      ...base.value,
      pickupTime,
      frequency,
      dayOfWeek,
      dayOfMonth,
      startsOn,
      endsOn,
      savedRouteId: text(raw.savedRouteId) || null,
    },
  };
}

export interface CorporateBookingInput {
  service: string;
  pickup: string;
  dropoff: string;
  date: string;
  time: string;
  passengers: number;
  luggage: number;
  vehicle: VehicleTierId;
  flightNumber?: string;
  costCentreId: string | null;
  passengerName: string;
  passengerPhone: string;
  passengerEmail: string;
  distanceKm?: number;
  hubToPickupKm?: number;
  dropoffToHubKm?: number;
}

export function validateCorporateBookingInput(
  raw: Record<string, unknown>
): ValidationResult<CorporateBookingInput> {
  const pickup = text(raw.pickup);
  const dropoff = text(raw.dropoff);
  if (!pickup || !dropoff) {
    return { ok: false, error: "Pickup and drop-off are required." };
  }
  if (pickup.length > 180 || dropoff.length > 180) {
    return { ok: false, error: "Pickup and drop-off must be 180 characters or fewer." };
  }
  const date = text(raw.date);
  if (!isIsoDate(date)) {
    return { ok: false, error: "Pickup date must be YYYY-MM-DD." };
  }
  const time = text(raw.time);
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    return { ok: false, error: "Pickup time must be HH:MM." };
  }
  const passengers = numberValue(raw.passengers);
  const luggage = numberValue(raw.luggage, 1);
  if (
    passengers === undefined ||
    !Number.isInteger(passengers) ||
    passengers < 1 ||
    passengers > 14
  ) {
    return { ok: false, error: "Passengers must be between 1 and 14." };
  }
  if (
    luggage === undefined ||
    !Number.isInteger(luggage) ||
    luggage < 0 ||
    luggage > 20
  ) {
    return { ok: false, error: "Luggage must be between 0 and 20." };
  }
  const passengerName = text(raw.passengerName);
  if (passengerName.length < 2 || passengerName.length > 100) {
    return { ok: false, error: "Passenger name must be 2–100 characters." };
  }
  const passengerPhone = text(raw.passengerPhone);
  if (passengerPhone.replace(/\D/g, "").length < 9) {
    return { ok: false, error: "Enter a valid passenger phone number." };
  }
  const passengerEmail = normalizeCorporateEmail(
    typeof raw.passengerEmail === "string" ? raw.passengerEmail : ""
  );
  if (passengerEmail && !isValidEmail(passengerEmail)) {
    return { ok: false, error: "Enter a valid passenger email address." };
  }
  const flightNumber = text(raw.flightNumber);
  if (flightNumber.length > 20) {
    return { ok: false, error: "Flight number is too long." };
  }
  const distanceKm = numberValue(raw.distanceKm);
  if (distanceKm !== undefined && (distanceKm < 1 || distanceKm > 5000)) {
    return { ok: false, error: "Trip distance must be between 1 and 5000 km." };
  }
  const hubToPickupKm = numberValue(raw.hubToPickupKm);
  const dropoffToHubKm = numberValue(raw.dropoffToHubKm);
  return {
    ok: true,
    value: {
      service: serviceId(raw.service),
      pickup,
      dropoff,
      date,
      time,
      passengers,
      luggage,
      vehicle: vehicleId(raw.vehicle),
      flightNumber: flightNumber || undefined,
      costCentreId: text(raw.costCentreId) || null,
      passengerName,
      passengerPhone,
      passengerEmail,
      distanceKm,
      hubToPickupKm,
      dropoffToHubKm,
    },
  };
}

export function isValidPeriod(period: string): boolean {
  const match = period.match(/^(\d{4})-(\d{2})$/);
  if (!match) return false;
  const month = Number(match[2]);
  return month >= 1 && month <= 12;
}

export function sastMonthOf(date: Date): string {
  const shifted = new Date(date.getTime() + 2 * 60 * 60 * 1000);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

export function previousPeriod(period: string): string {
  const [yearText, monthText] = period.split("-");
  const date = new Date(Date.UTC(Number(yearText), Number(monthText) - 2, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function defaultBillingPeriod(now: Date = new Date()): string {
  return previousPeriod(sastMonthOf(now));
}
