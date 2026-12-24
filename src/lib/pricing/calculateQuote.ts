import {
  DEFAULT_VEHICLE,
  PRICING_CONFIG,
  VEHICLE_TIERS,
  getCorridorFare,
  getVehicleTier,
  type CorridorId,
  type VehicleTierId,
} from "./config";
import { parsePickupDateTime } from "./datetime";
import { formatZAR } from "./format";
import { isSouthAfricanPublicHoliday } from "./holidays";

export interface QuoteInput {
  vehicle: VehicleTierId;
  /** Fixed airport corridor, or null/undefined for a custom route. */
  corridor?: CorridorId | null;
  /** Passenger trip distance for one leg, in km. */
  tripDistanceKm: number;
  /** Distance from the Centurion base to the pickup, in km. */
  approachDistanceKm?: number;
  /** Tolls in ZAR; ignored when a fixed airport corridor applies. */
  tollsZar?: number;
  /** ISO-8601 pickup date/time (naive values are treated as SAST). */
  pickupDateTime: string;
  /** Return leg booked with the same driver. */
  isRoundTrip?: boolean;
  /** Return leg already has a paying load, so no empty-return fee. */
  hasReturnLoad?: boolean;
  /** Driver waits at the destination then returns with the customer. */
  waitAndReturnHours?: number;
  /** Additional waiting minutes at pickup (flight delays, extra stops). */
  waitingMinutes?: number;
  isAirportArrival?: boolean;
  /** Optional override for special proclaimed holidays. */
  isPublicHoliday?: boolean;
  /** Optional override for peak festive dates. */
  isPeakFestive?: boolean;
  /** Optional trip labels for the customer-safe WhatsApp summary. */
  trip?: {
    origin?: string;
    destination?: string;
  };
}

export type TimeSurchargeType =
  | "none"
  | "after-hours"
  | "public-holiday"
  | "peak-festive";

export interface QuoteBreakdown {
  vehicle: VehicleTierId;
  corridor: CorridorId | null;
  tripDistanceKm: number;
  approachDistanceKm: number;
  baseFare: number;
  positioningFee: number;
  emptyReturnFee: number;
  /** True when the reduced long-distance rate applied to extra kilometres. */
  longDistanceApplied: boolean;
  waitingFee: number;
  tolls: number;
  returnDiscount: number;
  afterHoursSurcharge: number;
  holidaySurcharge: number;
  surchargeType: TimeSurchargeType;
  surchargeRate: number;
  isRoundTrip: boolean;
  isAfterHours: boolean;
  isPublicHoliday: boolean;
  isPeakFestive: boolean;
  minimumApplied: boolean;
  subtotal: number;
  roundingAdjustment: number;
  totalRoundedZar: number;
  /** Plain-language, all-in estimate ready to send to a customer. */
  formattedWhatsAppSummary: string;
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function nonNegative(value: number | undefined): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function buildWhatsAppSummary(params: {
  vehicle: VehicleTierId;
  corridor: CorridorId | null;
  totalRoundedZar: number;
  trip?: { origin?: string; destination?: string };
}): string {
  const { vehicle, corridor, totalRoundedZar, trip } = params;
  const tier = getVehicleTier(vehicle);
  const tripLine =
    trip?.origin && trip?.destination
      ? `Trip: ${trip.origin} → ${trip.destination}`
      : null;

  const lines = [
    "Nyokolodi Transit — fare estimate",
    tripLine,
    `Vehicle: ${tier.label}`,
    `Estimated fare: ${formatZAR(totalRoundedZar)}`,
    corridor
      ? "Includes tolls. Parking excluded."
      : "Tolls (if any) and parking excluded.",
    "Estimate only — final fare confirmed by dispatch.",
  ].filter((line): line is string => Boolean(line));

  return lines.join("\n");
}

/**
 * Deterministic, pure quote calculator shared by the booking form, route
 * pages, AI chat, WhatsApp assistant and tests.
 *
 * Order of calculation:
 *   base fare (one or two legs) + positioning + empty return
 *   - return-trip discount
 *   + single highest time surcharge (after-hours / public holiday / peak festive)
 *   + waiting + tolls
 *   -> subtotal -> rounded final total.
 */
export function calculateQuote(input: QuoteInput): QuoteBreakdown {
  const requestedTier = input.vehicle ?? DEFAULT_VEHICLE;
  const tier = VEHICLE_TIERS[requestedTier] ?? VEHICLE_TIERS[DEFAULT_VEHICLE];
  const vehicle = tier.id;

  const tripDistanceKm = nonNegative(input.tripDistanceKm);
  const approachDistanceKm = nonNegative(input.approachDistanceKm);
  const waitAndReturnHours = nonNegative(input.waitAndReturnHours);
  const waitingMinutesInput = nonNegative(input.waitingMinutes);
  const isRoundTrip = Boolean(input.isRoundTrip);
  const hasReturnLoad = Boolean(input.hasReturnLoad);

  // A fixed corridor only applies to bookable corridor tiers.
  const corridorFare = getCorridorFare(input.corridor ?? null, vehicle);
  const corridor: CorridorId | null =
    corridorFare !== null ? (input.corridor as CorridorId) : null;

  // Only a genuine wait-and-return (at least 2 hours) is treated as a
  // return trip; shorter waits are not billed as wait-and-return jobs.
  const isWaitAndReturn = waitAndReturnHours >= 2;
  const returnsWithDriver = isRoundTrip || isWaitAndReturn;

  // Custom trips start at the standard per-km rate. Beyond the 100 km
  // threshold, bookable tiers continue at a reduced long-distance marginal
  // rate, so pricing stays continuous and distance-based (no 100 km cliff).
  const thresholdKm = PRICING_CONFIG.longDistanceThresholdKm;
  const longDistanceApplied =
    corridorFare === null &&
    tier.longDistanceRatePerKm !== undefined &&
    tripDistanceKm > thresholdKm;
  const customLegFare = longDistanceApplied
    ? thresholdKm * tier.baseRatePerKm +
      (tripDistanceKm - thresholdKm) * tier.longDistanceRatePerKm!
    : Math.max(tier.minFare, tripDistanceKm * tier.baseRatePerKm);
  const legFare = roundMoney(corridorFare ?? customLegFare);
  const baseFare = roundMoney(legFare * (returnsWithDriver ? 2 : 1));
  const minimumApplied =
    corridorFare === null &&
    !longDistanceApplied &&
    customLegFare > tripDistanceKm * tier.baseRatePerKm;
  // The return leg keeps the vehicle's minimum fare as a floor.
  const returnDiscount = returnsWithDriver
    ? roundMoney(
        Math.max(
          0,
          Math.min(
            legFare * PRICING_CONFIG.returnTripDiscountRate,
            legFare - tier.minFare
          )
        )
      )
    : 0;

  // Positioning: free within the hub radius, charged beyond it at a
  // cost-covering rate. Applies to airport pickups outside the hub too.
  const positioningFee = roundMoney(
    Math.max(0, approachDistanceKm - PRICING_CONFIG.freeHubRadiusKm) *
      PRICING_CONFIG.outOfZoneRatePerKm
  );

  // For bookable tiers the reduced long-distance rate already covers return
  // recovery. Quote-only tiers without that rate (group shuttle) keep the
  // one-way empty-return recovery unless a return leg or return load exists.
  const emptyReturnFee =
    corridor ||
    returnsWithDriver ||
    hasReturnLoad ||
    longDistanceApplied ||
    tripDistanceKm <= thresholdKm
      ? 0
      : roundMoney(
          tripDistanceKm *
            tier.baseRatePerKm *
            PRICING_CONFIG.emptyReturnMultiplier
        );

  // Wait-and-return gets no free waiting allowance and is billed from the
  // first started 30-minute block.
  const waitingMinutes =
    waitingMinutesInput + (isWaitAndReturn ? waitAndReturnHours * 60 : 0);
  const freeWaitingMinutes = isWaitAndReturn
    ? 0
    : input.isAirportArrival
      ? PRICING_CONFIG.airportArrivalFreeWaitingMinutes
      : PRICING_CONFIG.standardFreeWaitingMinutes;
  const billableWaitingMinutes = Math.max(0, waitingMinutes - freeWaitingMinutes);
  const waitingBlocks =
    billableWaitingMinutes > 0
      ? Math.ceil(billableWaitingMinutes / PRICING_CONFIG.waitingBlockMinutes)
      : 0;
  const feePerBlock =
    PRICING_CONFIG.waitingRatePerHour *
    (PRICING_CONFIG.waitingBlockMinutes / 60);
  const waitingFee = roundMoney(waitingBlocks * feePerBlock);

  // Time surcharges are evaluated in SAST and never compounded.
  const { parts } = parsePickupDateTime(input.pickupDateTime);
  const minutesOfDay = parts.hour * 60 + parts.minute;
  const afterHoursStart =
    PRICING_CONFIG.afterHoursStartHour * 60 +
    PRICING_CONFIG.afterHoursStartMinute;
  const afterHoursEnd =
    PRICING_CONFIG.afterHoursEndHour * 60 +
    PRICING_CONFIG.afterHoursEndMinute;
  const isAfterHours =
    minutesOfDay >= afterHoursStart || minutesOfDay < afterHoursEnd;

  const monthDay = parts.date.slice(5);
  const isPeakFestive =
    input.isPeakFestive ??
    (PRICING_CONFIG.peakFestiveMonthDays as readonly string[]).includes(
      monthDay
    );
  const isPublicHoliday =
    input.isPublicHoliday ?? isSouthAfricanPublicHoliday(parts.date);

  const drivingSubtotal = Math.max(
    0,
    roundMoney(baseFare - returnDiscount + positioningFee + emptyReturnFee)
  );

  let afterHoursSurcharge = 0;
  let holidaySurcharge = 0;
  let surchargeType: TimeSurchargeType = "none";
  let surchargeRate = 0;

  if (isPeakFestive) {
    surchargeType = "peak-festive";
    surchargeRate = PRICING_CONFIG.peakFestivePercent / 100;
    holidaySurcharge = roundMoney(drivingSubtotal * surchargeRate);
  } else if (isPublicHoliday) {
    surchargeType = "public-holiday";
    surchargeRate = PRICING_CONFIG.publicHolidayPercent / 100;
    holidaySurcharge = roundMoney(drivingSubtotal * surchargeRate);
  } else if (isAfterHours) {
    surchargeType = "after-hours";
    surchargeRate = PRICING_CONFIG.afterHoursPercent / 100;
    const rawSurcharge = roundMoney(drivingSubtotal * surchargeRate);
    afterHoursSurcharge = corridor
      ? roundMoney(
          Math.min(rawSurcharge, PRICING_CONFIG.corridorAfterHoursCapZar)
        )
      : rawSurcharge;
  }

  // Tolls are included in fixed corridor rates and passed through otherwise.
  const tolls = corridor ? 0 : roundMoney(nonNegative(input.tollsZar));

  const subtotal = roundMoney(
    drivingSubtotal +
      afterHoursSurcharge +
      holidaySurcharge +
      waitingFee +
      tolls
  );
  const step = PRICING_CONFIG.roundingStepZar;
  const totalRoundedZar = Math.max(0, Math.round(subtotal / step) * step);
  const roundingAdjustment = roundMoney(totalRoundedZar - subtotal);

  const breakdown: QuoteBreakdown = {
    vehicle,
    corridor,
    tripDistanceKm,
    approachDistanceKm,
    baseFare,
    positioningFee,
    emptyReturnFee,
    longDistanceApplied,
    waitingFee,
    tolls,
    returnDiscount,
    afterHoursSurcharge,
    holidaySurcharge,
    surchargeType,
    surchargeRate,
    isRoundTrip,
    isAfterHours,
    isPublicHoliday,
    isPeakFestive,
    minimumApplied,
    subtotal,
    roundingAdjustment,
    totalRoundedZar,
    formattedWhatsAppSummary: buildWhatsAppSummary({
      vehicle,
      corridor,
      totalRoundedZar,
      trip: input.trip,
    }),
  };

  return breakdown;
}

/**
 * Plain-language, customer-facing fare explanation. Never mentions internal
 * positioning, empty-return or discount mechanics.
 */
export function formatCustomerExplanation(quote: QuoteBreakdown): string {
  const tier = getVehicleTier(quote.vehicle);
  const parts: string[] = [];

  if (quote.corridor) {
    parts.push("Fixed airport fare", "tolls included");
  } else {
    parts.push(`${quote.tripDistanceKm} km trip`);
    if (quote.minimumApplied) {
      parts.push(`minimum ${formatZAR(tier.minFare)} applied`);
    }
  }
  if (quote.isRoundTrip) {
    parts.push("return trip");
  }
  if (quote.surchargeType === "after-hours") {
    parts.push(`incl. ${PRICING_CONFIG.afterHoursPercent}% after-hours`);
  } else if (quote.surchargeType === "public-holiday") {
    parts.push(`incl. ${PRICING_CONFIG.publicHolidayPercent}% public holiday`);
  } else if (quote.surchargeType === "peak-festive") {
    parts.push(`incl. ${PRICING_CONFIG.peakFestivePercent}% peak festive`);
  }
  if (quote.waitingFee > 0) {
    parts.push("incl. waiting");
  }
  if (quote.tolls > 0) {
    parts.push(`incl. ${formatZAR(quote.tolls)} tolls`);
  }

  return parts.join(" · ");
}

export interface CharterFare {
  hours: number;
  billableHours: number;
  hourlyRate: number;
  minimumApplied: boolean;
  total: number;
}

export function calculateCharterFare(params: {
  hours: number;
  vehicle: VehicleTierId;
}): CharterFare {
  const tier = getVehicleTier(params.vehicle);
  const hours = nonNegative(params.hours);
  const billableHours = Math.max(tier.charterMinimumHours, Math.ceil(hours));
  return {
    hours,
    billableHours,
    hourlyRate: tier.charterPerHour,
    minimumApplied: hours < tier.charterMinimumHours,
    total: billableHours * tier.charterPerHour,
  };
}

/** Itemized breakdown for internal staff notifications only. */
export function formatInternalBreakdown(quote: QuoteBreakdown): string {
  const lines = [
    `Base fare: ${formatZAR(quote.baseFare)}`,
    `Out-of-zone approach: ${formatZAR(quote.positioningFee)}`,
  ];
  if (quote.longDistanceApplied) {
    lines.push(
      `Long-distance rate: applied beyond ${PRICING_CONFIG.longDistanceThresholdKm} km`
    );
  }
  if (quote.emptyReturnFee > 0) {
    lines.push(`One-way empty return: ${formatZAR(quote.emptyReturnFee)}`);
  }
  if (quote.returnDiscount > 0) {
    lines.push(`Return-trip discount: -${formatZAR(quote.returnDiscount)}`);
  }
  if (quote.waitingFee > 0) {
    lines.push(`Waiting: ${formatZAR(quote.waitingFee)}`);
  }
  if (quote.tolls > 0) {
    lines.push(`Tolls: ${formatZAR(quote.tolls)}`);
  }
  if (quote.afterHoursSurcharge > 0) {
    lines.push(`After-hours surcharge: ${formatZAR(quote.afterHoursSurcharge)}`);
  }
  if (quote.holidaySurcharge > 0) {
    const label =
      quote.surchargeType === "peak-festive"
        ? "Peak festive surcharge"
        : "Public holiday surcharge";
    lines.push(`${label}: ${formatZAR(quote.holidaySurcharge)}`);
  }
  lines.push(`Subtotal: ${formatZAR(quote.subtotal)}`);
  if (quote.roundingAdjustment !== 0) {
    const sign = quote.roundingAdjustment > 0 ? "+" : "-";
    lines.push(`Rounding: ${sign}${formatZAR(Math.abs(quote.roundingAdjustment))}`);
  }
  lines.push(`Total: ${formatZAR(quote.totalRoundedZar)}`);
  return lines.join("\n");
}
