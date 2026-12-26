import { PaymentMethod } from "./payment";
import {
  DEFAULT_VEHICLE,
  VEHICLE_TIERS,
  buildPickupDateTime,
  calculateCharterFare,
  calculateQuote,
  formatCustomerExplanation,
  formatInternalBreakdown,
  formatZAR,
  type VehicleTierConfig,
  type VehicleTierId,
} from "./pricing";
import { findRouteForTrip } from "./routes";

export const SERVICE_CATEGORIES = [
  { id: "airport", label: "Airport Transfer" },
  { id: "corporate", label: "Corporate" },
  { id: "intercity", label: "Intercity" },
  { id: "hourly", label: "Day Charter" },
] as const;

export type ServiceId = (typeof SERVICE_CATEGORIES)[number]["id"];

export const SERVICE_LABELS: Record<string, string> = {
  airport: "Airport Transfer",
  corporate: "Corporate Shuttle",
  intercity: "Intercity Transfer",
  hourly: "Day Charter",
};

export function normalizeService(service: string): ServiceId {
  const aliases: Record<string, ServiceId> = {
    events: "hourly",
    "day charter": "hourly",
    hourly: "hourly",
    "airport transfer": "airport",
    airport: "airport",
    "corporate shuttle": "corporate",
    corporate: "corporate",
    "intercity transfer": "intercity",
    intercity: "intercity",
    "shuttle transfer": "corporate",
  };
  const key = (service ?? "").trim().toLowerCase();
  const normalized = (aliases[key] ?? key) as ServiceId;
  return SERVICE_CATEGORIES.some((category) => category.id === normalized)
    ? normalized
    : "airport";
}

export interface FareValues {
  service: string;
  vehicle: VehicleTierId;
  pickup?: string;
  dropoff?: string;
  deadheadDistanceKm?: string;
  distanceKm: string;
  charterHours: string;
  pickupDate?: string;
  pickupTime: string;
  isRoundTrip?: boolean;
  waitingMinutes?: number;
  tollsZar?: number;
}

export interface FareResult {
  isCharter: boolean;
  vehicleRate: VehicleTierConfig;
  /** Total chargeable distance (trip + approach) for internal storage. */
  distanceKm: number;
  tripDistanceKm: number;
  approachDistanceKm: number;
  billableHours: number;
  total: number;
  display: string;
  explanation: string;
  /** Detailed internal breakdown for staff notifications only. */
  breakdown: string;
  tollsIncluded: boolean;
}

/**
 * Pure fare resolver shared by the booking form and its live preview.
 * Transfers use the deterministic quote engine; charters use billable hours.
 */
export function resolveFare(values: FareValues): FareResult {
  const vehicle = values.vehicle ?? DEFAULT_VEHICLE;
  const vehicleRate = VEHICLE_TIERS[vehicle] ?? VEHICLE_TIERS[DEFAULT_VEHICLE];
  const isCharter = values.service === "hourly";
  const tripDistanceKm = Math.max(0, Number(values.distanceKm) || 0);
  const approachDistanceKm = Math.max(
    0,
    Number(values.deadheadDistanceKm) || 0
  );
  const hours = Math.max(0, Number(values.charterHours) || 0);

  if (isCharter) {
    const charterFare = calculateCharterFare({ hours, vehicle });
    const explanation = `${charterFare.billableHours} hr${
      charterFare.billableHours === 1 ? "" : "s"
    } × ${formatZAR(charterFare.hourlyRate)}/hr`;
    return {
      isCharter,
      vehicleRate,
      distanceKm: tripDistanceKm + approachDistanceKm,
      tripDistanceKm,
      approachDistanceKm,
      billableHours: charterFare.billableHours,
      total: charterFare.total,
      display: formatZAR(charterFare.total),
      explanation,
      breakdown: `Charter: ${charterFare.billableHours} hrs × ${formatZAR(
        charterFare.hourlyRate
      )}/hr = ${formatZAR(charterFare.total)}`,
      tollsIncluded: false,
    };
  }

  const route = findRouteForTrip(values.pickup, values.dropoff);
  const quote = calculateQuote({
    vehicle,
    corridor: route?.corridor ?? null,
    tripDistanceKm,
    approachDistanceKm,
    pickupDateTime: buildPickupDateTime(values.pickupDate, values.pickupTime),
    isRoundTrip: values.isRoundTrip,
    waitingMinutes: values.waitingMinutes,
    tollsZar: values.tollsZar,
  });

  return {
    isCharter,
    vehicleRate,
    distanceKm: tripDistanceKm + approachDistanceKm,
    tripDistanceKm,
    approachDistanceKm,
    billableHours: 0,
    total: quote.totalRoundedZar,
    display: formatZAR(quote.totalRoundedZar),
    explanation: formatCustomerExplanation(quote),
    breakdown: formatInternalBreakdown(quote),
    tollsIncluded: Boolean(quote.corridor),
  };
}

export interface BookingSummary {
  reference: string;
  name: string;
  pickup: string;
  dropoff: string;
  date: string;
  time: string;
  vehicleLabel: string;
  fareDisplay: string;
  paymentMethod: PaymentMethod;
  whatsAppLink: string;
}
