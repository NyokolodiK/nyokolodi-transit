/**
 * Nyokolodi Transit pricing configuration - the single source of truth for
 * every fare shown on the website, chat, WhatsApp and email.
 *
 * Business positioning: premium fixed-price transfers priced slightly below
 * the South African private-transfer market without discounting below cost.
 * Guardrails (see PRICING_CONFIG) deliberately protect margin on out-of-zone
 * pickups, long one-way trips and waits.
 */

export type VehicleTierId = "suzuki_dzire" | "haval_h6_gt" | "group_shuttle";

export type BookableVehicleTierId = "suzuki_dzire" | "haval_h6_gt";

export interface VehicleTierConfig {
  id: VehicleTierId;
  label: string;
  shortLabel: string;
  seats: string;
  /** Standard per-kilometre rate in ZAR. */
  baseRatePerKm: number;
  /**
   * Reduced marginal rate for kilometres beyond the long-distance threshold.
   * When set, this replaces the empty-return fee for that tier because the
   * lower per-km rate on the excess distance covers the return recovery.
   */
  longDistanceRatePerKm?: number;
  /** Minimum fare in ZAR. */
  minFare: number;
  /** Approximate distance covered by the minimum fare. */
  minFareCoversKm: number;
  charterPerHour: number;
  charterMinimumHours: number;
  /** Whether the vehicle can currently be booked online. */
  available: boolean;
}

export const VEHICLE_TIERS: Record<VehicleTierId, VehicleTierConfig> = {
  suzuki_dzire: {
    id: "suzuki_dzire",
    label: "Suzuki Dzire (Sedan)",
    shortLabel: "Suzuki Dzire (1-4 pass)",
    seats: "1-4",
    baseRatePerKm: 12.5,
    // First 100 km at R12.50; each extra km R9.20 keeps 399 km at R4,000.
    longDistanceRatePerKm: 9.2,
    minFare: 400,
    minFareCoversKm: 32,
    charterPerHour: 400,
    charterMinimumHours: 2,
    available: true,
  },
  haval_h6_gt: {
    id: "haval_h6_gt",
    label: "Haval H6 GT (Luxury SUV)",
    shortLabel: "Haval H6 GT (Luxury)",
    seats: "1-4",
    baseRatePerKm: 15.5,
    // First 100 km at R15.50; each extra km R11.50 keeps 399 km at R4,990.
    longDistanceRatePerKm: 11.5,
    minFare: 650,
    minFareCoversKm: 42,
    charterPerHour: 400,
    charterMinimumHours: 2,
    available: true,
  },
  group_shuttle: {
    id: "group_shuttle",
    label: "Group Shuttle (Minibus)",
    shortLabel: "Group Shuttle (5-14 pass)",
    seats: "5-14",
    baseRatePerKm: 16,
    minFare: 550,
    minFareCoversKm: 34,
    charterPerHour: 500,
    charterMinimumHours: 2,
    available: false,
  },
};

export const DEFAULT_VEHICLE: VehicleTierId = "suzuki_dzire";

/** Vehicles currently offered for booking, in display order. */
export const AVAILABLE_VEHICLES = Object.values(VEHICLE_TIERS).filter(
  (vehicle) => vehicle.available
);

export function getVehicleTier(id?: string | null): VehicleTierConfig {
  if (id && id in VEHICLE_TIERS) {
    return VEHICLE_TIERS[id as VehicleTierId];
  }
  return VEHICLE_TIERS[DEFAULT_VEHICLE];
}

export function isVehicleAvailable(id: VehicleTierId): boolean {
  return Boolean(VEHICLE_TIERS[id]?.available);
}

export type CorridorId = "centurion_or_tambo" | "centurion_lanseria";

/**
 * Fixed, all-inclusive airport corridor rates from the Centurion hub.
 * Tolls are included; parking is always excluded. Group shuttle transfers
 * are quote-only and use the per-kilometre formula instead.
 */
export const FIXED_AIRPORT_CORRIDORS: Record<
  CorridorId,
  Record<BookableVehicleTierId, number>
> = {
  centurion_or_tambo: {
    suzuki_dzire: 590,
    haval_h6_gt: 790,
  },
  centurion_lanseria: {
    suzuki_dzire: 650,
    haval_h6_gt: 850,
  },
};

export function getCorridorFare(
  corridor: CorridorId | null | undefined,
  vehicle: VehicleTierId
): number | null {
  if (!corridor || !(corridor in FIXED_AIRPORT_CORRIDORS)) return null;
  if (vehicle !== "suzuki_dzire" && vehicle !== "haval_h6_gt") return null;
  return FIXED_AIRPORT_CORRIDORS[corridor][vehicle];
}

/**
 * Guardrails that keep prices below market without becoming loose:
 * - out-of-zone approach is charged at R6.50/km (above marginal cost)
 *   instead of the R5.00/km originally proposed, which lost money;
 * - waits are billed per started 30-minute block after the allowance, with
 *   NO free allowance for wait-and-return jobs;
 * - wait-and-return is priced as a round trip (return leg charged, 10% off
 *   the return leg) plus waiting, with no free waiting allowance;
 * - custom trips over 100 km use a reduced long-distance marginal rate on
 *   the extra kilometres, replacing the old empty-return cliff;
 * - time surcharges never compound - only the single highest applies.
 */
export const PRICING_CONFIG = {
  /** 10% off the return leg only when both legs are booked together. */
  returnTripDiscountRate: 0.1,
  /** Positioning within this radius of the Centurion base is free. */
  freeHubRadiusKm: 20,
  /** Out-of-zone approach fee per km beyond the free radius. */
  outOfZoneRatePerKm: 6.5,
  /**
   * Standard rates apply for the first 100 km; tiers with a
   * longDistanceRatePerKm use that reduced marginal rate beyond this point.
   * Quote-only tiers without a long-distance rate use the empty-return fee.
   */
  longDistanceThresholdKm: 100,
  /** Empty-return fee for tiers without a long-distance rate (group shuttle). */
  emptyReturnMultiplier: 0.5,
  /** Waiting is billed at R200/hour in started 30-minute blocks (R100). */
  waitingRatePerHour: 200,
  waitingBlockMinutes: 30,
  standardFreeWaitingMinutes: 30,
  airportArrivalFreeWaitingMinutes: 45,
  /** After-hours window 20:00 (inclusive) to 05:30 (exclusive) SAST. */
  afterHoursPercent: 15,
  afterHoursStartHour: 20,
  afterHoursStartMinute: 0,
  afterHoursEndHour: 5,
  afterHoursEndMinute: 30,
  /** Cap on the after-hours surcharge for fixed airport corridors. */
  corridorAfterHoursCapZar: 120,
  publicHolidayPercent: 25,
  peakFestivePercent: 35,
  /** Month-day values (SAST) that attract the peak festive surcharge. */
  peakFestiveMonthDays: ["12-25", "12-26", "01-01"],
  /** Final totals are rounded to the nearest R10 (half-up). */
  roundingStepZar: 10,
} as const;
