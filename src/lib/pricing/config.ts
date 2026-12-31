/**
 * Nyokolodi Transit pricing configuration — the single source of truth for
 * every fare shown on the website, chat, WhatsApp and email.
 *
 * Pricing model:
 * - Fixed daytime one-way airport corridor rates override distance/deadhead.
 * - Non-corridor trips price per vehicle using trip kilometres plus hub
 *   positioning beyond a free radius on each leg.
 * - Long-distance trips beyond the threshold skip hub positioning, use a
 *   reduced marginal rate beyond the threshold where configured, and carry a
 *   configurable empty-return recovery.
 */

export type VehicleTierId =
  | "suzuki-dzire"
  | "haval-h6-gt"
  | "group-shuttle";

export type BookableVehicleTierId = "suzuki-dzire" | "haval-h6-gt";

export interface VehicleTierConfig {
  id: VehicleTierId;
  label: string;
  shortLabel: string;
  seats: string;
  /** Standard per-kilometre rate in ZAR (per vehicle, never per passenger). */
  ratePerKm: number;
  /** Backwards-compatible alias of ratePerKm used across the UI. */
  baseRatePerKm: number;
  /**
   * Reduced marginal rate for kilometres beyond the long-distance threshold,
   * in ZAR per vehicle-km. Omitted for quote-only tiers that keep the standard
   * rate and only apply the empty-return recovery.
   */
  longDistanceRatePerKm?: number;
  /** Minimum order fare in ZAR. */
  minFare: number;
  /**
   * Conservative all-in operating cost floor per vehicle-km in ZAR (fuel,
   * maintenance, tyres, insurance, licensing, depreciation and driver
   * allowance). Used as a final no-loss guardrail on distance quotes;
   * normal per-km rates sit well above it. The Dzire/Haval values are
   * calibrated to the highest levels that keep the fixed benchmark fares
   * unchanged.
   */
  operatingCostFloorPerKm: number;
  charterPerHour: number;
  charterMinimumHours: number;
  /** Whether the vehicle can currently be booked online. */
  available: boolean;
}

export const VEHICLE_TIERS: Record<VehicleTierId, VehicleTierConfig> = {
  "suzuki-dzire": {
    id: "suzuki-dzire",
    label: "Suzuki Dzire (Sedan)",
    shortLabel: "Suzuki Dzire (1-4 pass)",
    seats: "1-4",
    ratePerKm: 12.5,
    baseRatePerKm: 12.5,
    longDistanceRatePerKm: 9.2,
    minFare: 400,
    operatingCostFloorPerKm: 5.2,
    charterPerHour: 400,
    charterMinimumHours: 2,
    available: true,
  },
  "haval-h6-gt": {
    id: "haval-h6-gt",
    label: "Haval H6 GT (Luxury SUV)",
    shortLabel: "Haval H6 GT (Luxury)",
    seats: "1-4",
    ratePerKm: 15.5,
    baseRatePerKm: 15.5,
    longDistanceRatePerKm: 11.5,
    minFare: 650,
    operatingCostFloorPerKm: 7.7,
    charterPerHour: 400,
    charterMinimumHours: 2,
    available: true,
  },
  "group-shuttle": {
    id: "group-shuttle",
    label: "Group Shuttle (Minibus)",
    shortLabel: "Group Shuttle (5-14 pass)",
    seats: "5-14",
    ratePerKm: 18,
    baseRatePerKm: 18,
    minFare: 800,
    operatingCostFloorPerKm: 10,
    charterPerHour: 600,
    charterMinimumHours: 2,
    available: false,
  },
};

export const DEFAULT_VEHICLE: VehicleTierId = "suzuki-dzire";

/** Vehicles currently offered for booking, in display order. */
export const AVAILABLE_VEHICLES = Object.values(VEHICLE_TIERS).filter(
  (vehicle) => vehicle.available
);

/**
 * Accepts the canonical hyphenated IDs as well as legacy underscore IDs and
 * common aliases so old clients and AI output keep resolving safely.
 */
export function normalizeVehicleTierId(
  id?: string | null
): VehicleTierId | null {
  if (!id) return null;
  const normalized = id.trim().toLowerCase();
  if (normalized in VEHICLE_TIERS) {
    return normalized as VehicleTierId;
  }
  const alias = normalized
    .replace(/\([^)]*\)/g, " ")
    .trim()
    .replace(/[_\s]+/g, "-")
    .replace(/-+/g, "-");
  if (alias in VEHICLE_TIERS) {
    return alias as VehicleTierId;
  }
  if (
    alias === "suzuki" ||
    alias === "dzire" ||
    alias === "sedan" ||
    alias === "suzuki-dzire-sedan"
  ) {
    return "suzuki-dzire";
  }
  if (
    alias === "haval" ||
    alias === "h6" ||
    alias === "h6-gt" ||
    alias === "haval-h6" ||
    alias === "haval-h6-gt-luxury-suv"
  ) {
    return "haval-h6-gt";
  }
  if (
    alias === "group" ||
    alias === "shuttle" ||
    alias === "minibus" ||
    alias === "group-shuttle-minibus"
  ) {
    return "group-shuttle";
  }
  return null;
}

export function getVehicleTier(id?: string | null): VehicleTierConfig {
  const normalized = normalizeVehicleTierId(id);
  return VEHICLE_TIERS[normalized ?? DEFAULT_VEHICLE];
}

export function isVehicleAvailable(id: VehicleTierId): boolean {
  return Boolean(VEHICLE_TIERS[id]?.available);
}

export type CorridorId = "centurion_or_tambo" | "centurion_lanseria";

/** Accepts the canonical corridor IDs and common aliases. */
export function normalizeCorridorId(
  corridor?: string | null
): CorridorId | null {
  if (!corridor) return null;
  const normalized = corridor.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (normalized in FIXED_AIRPORT_CORRIDORS) {
    return normalized as CorridorId;
  }
  if (
    normalized.includes("or_tambo") ||
    normalized === "jnb" ||
    normalized === "centurion_jnb"
  ) {
    return "centurion_or_tambo";
  }
  if (
    normalized.includes("lanseria") ||
    normalized === "hla" ||
    normalized === "centurion_hla"
  ) {
    return "centurion_lanseria";
  }
  return null;
}

/**
 * Fixed, all-inclusive daytime one-way airport corridor rates from the
 * Centurion hub. Tolls are included; parking is always excluded. These rates
 * override distance and positioning on the qualifying corridor.
 */
export const FIXED_AIRPORT_CORRIDORS: Record<
  CorridorId,
  Record<BookableVehicleTierId, number>
> = {
  centurion_or_tambo: {
    "suzuki-dzire": 590,
    "haval-h6-gt": 790,
  },
  centurion_lanseria: {
    "suzuki-dzire": 650,
    "haval-h6-gt": 850,
  },
};

export function getCorridorFare(
  corridor: CorridorId | string | null | undefined,
  vehicle: VehicleTierId | string
): number | null {
  const normalizedCorridor = normalizeCorridorId(corridor);
  if (!normalizedCorridor) return null;
  const normalizedVehicle = normalizeVehicleTierId(vehicle);
  if (
    normalizedVehicle !== "suzuki-dzire" &&
    normalizedVehicle !== "haval-h6-gt"
  ) {
    return null;
  }
  return FIXED_AIRPORT_CORRIDORS[normalizedCorridor][normalizedVehicle];
}

export const DEFAULT_DISPATCH_HUB_ADDRESS =
  "Centurion, Gauteng, South Africa";

export interface DispatchHubConfig {
  address: string;
  lat?: number;
  lng?: number;
}

function parseOptionalCoordinate(value: string | undefined): number | undefined {
  if (!value?.trim()) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/**
 * Dispatch hub configuration. Read at call time so server environments and
 * tests can override DISPATCH_HUB_ADDRESS / DISPATCH_HUB_LAT / DISPATCH_HUB_LNG.
 */
export function getDispatchHub(
  env: Record<string, string | undefined> =
    typeof process !== "undefined" ? process.env : {}
): DispatchHubConfig {
  const address =
    env.DISPATCH_HUB_ADDRESS?.trim() || DEFAULT_DISPATCH_HUB_ADDRESS;
  const lat = parseOptionalCoordinate(env.DISPATCH_HUB_LAT);
  const lng = parseOptionalCoordinate(env.DISPATCH_HUB_LNG);
  return {
    address,
    ...(lat !== undefined ? { lat } : {}),
    ...(lng !== undefined ? { lng } : {}),
  };
}

/**
 * Every rate, guardrail and rounding rule lives here. UI components and
 * integration layers read these values rather than hard-coding numbers.
 */
export const PRICING_CONFIG = {
  dispatchHubAddress: DEFAULT_DISPATCH_HUB_ADDRESS,
  /** Free hub positioning allowance per leg, in km. */
  freeHubRadiusKm: 20,
  /** Excess positioning rate per km, in ZAR. */
  deadheadRatePerKm: 5,
  /** Backwards-compatible alias for deadheadRatePerKm. */
  outOfZoneRatePerKm: 5,
  /** Maximum total hub positioning fee for a short-distance quote, in ZAR. */
  deadheadCapZar: 250,
  /** Trips longer than this skip hub positioning and use empty return. */
  longDistanceThresholdKm: 100,
  /** Configurable flag for the long-distance empty-return recovery. */
  emptyReturnEnabled: true,
  /** Empty-return recovery as a fraction of the one-leg trip cost (18%). */
  emptyReturnMultiplier: 0.18,
  /** Waiting is R200/hour, default 0. */
  waitingRatePerHour: 200,
  /** 10% off the return leg only when both legs are booked together. */
  returnTripDiscountRate: 0.1,
  /** After-hours window 21:00–06:00 SAST inclusive. */
  afterHoursPercent: 15,
  afterHoursStartHour: 21,
  afterHoursStartMinute: 0,
  afterHoursEndHour: 6,
  afterHoursEndMinute: 0,
  /** Cap on the after-hours surcharge. */
  afterHoursCapZar: 120,
  /** Backwards-compatible alias for the cap. */
  corridorAfterHoursCapZar: 120,
  /** Public holiday / festive surcharge is configurable and off by default. */
  holidaySurchargeEnabled: true,
  publicHolidayPercent: 25,
  peakFestivePercent: 25,
  /** Configured holiday dates (YYYY-MM-DD or MM-DD). Empty = off by default. */
  holidayDates: [] as readonly string[],
  /** Configured festive month-days (MM-DD). Empty = off by default. */
  peakFestiveMonthDays: [] as readonly string[],
  /** Final totals are rounded to the nearest R10. */
  roundingStepZar: 10,
  /** Alternate-vehicle suggestion guardrails (Haval -> Dzire). */
  alternateDzireMaxPassengers: 3,
  alternateDzireMaxBags: 3,
  /** Corridor detection radii around the Centurion hub and airports. */
  centurionZoneRadiusKm: 12,
  airportMatchRadiusKm: 5,
} as const;

export const MANUAL_CONFIRMATION_MESSAGE =
  "Manual route confirmation required (outside instant quote radius)";
