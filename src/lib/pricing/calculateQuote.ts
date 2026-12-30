import {
  DEFAULT_VEHICLE,
  MANUAL_CONFIRMATION_MESSAGE,
  PER_VEHICLE_POSITIONING_NOTE,
  PRICING_CONFIG,
  VEHICLE_TIERS,
  getCorridorFare,
  getVehicleTier,
  normalizeCorridorId,
  normalizeVehicleTierId,
  type CorridorId,
  type VehicleTierId,
} from "./config";
import { parsePickupDateTime } from "./datetime";
import { formatZAR } from "./format";

export type PricingMode = "corridor" | "distance";

export interface QuoteInput {
  vehicle: VehicleTierId | string;
  /** Fixed airport corridor, or null/undefined for a custom route. */
  corridor?: CorridorId | string | null;
  /** Passenger trip distance for one leg, in km. */
  tripKm?: number;
  /** Backwards-compatible alias for tripKm. */
  tripDistanceKm?: number;
  /** Driving distance from the dispatch hub to the pickup, in km. */
  hubToPickupKm?: number | null;
  /** Driving distance from the drop-off back to the dispatch hub, in km. */
  dropoffToHubKm?: number | null;
  /** Backwards-compatible alias for hubToPickupKm. */
  approachDistanceKm?: number | null;
  /** ISO-8601 pickup date/time (naive values are treated as SAST). */
  pickupDateTime: string;
  /** Return leg booked with the same driver. */
  isRoundTrip?: boolean;
  /** Return leg already has a paying load, so no empty-return fee. */
  hasReturnLoad?: boolean;
  /** Optional waiting at pickup, billed at R200/hour. Defaults to 0. */
  waitingHours?: number;
  /** Backwards-compatible alias for waitingHours (converted to hours). */
  waitingMinutes?: number;
  /** Optional override for a configured public holiday / festive date. */
  isPublicHoliday?: boolean;
  /** Optional override for a configured festive date. */
  isHoliday?: boolean;
  /** Tolls in ZAR; ignored when a fixed airport corridor applies. */
  tollsZar?: number;
  /** Explicit flag from route resolution when hub legs could not resolve. */
  needsManualConfirmation?: boolean;
  /** Optional trip labels for customer-facing summaries. */
  trip?: {
    origin?: string;
    destination?: string;
  };
}

export interface QuoteLineItem {
  key:
    | "base"
    | "positioning"
    | "minimum"
    | "cost-floor"
    | "empty-return"
    | "return-discount"
    | "after-hours"
    | "holiday"
    | "waiting"
    | "tolls"
    | "total";
  label: string;
  /** Signed amount in ZAR (discounts are negative). */
  amount: number;
  display: string;
}

export interface QuoteBreakdown {
  vehicle: VehicleTierId;
  vehicleLabel: string;
  pricingMode: PricingMode;
  longDistanceApplied: boolean;
  corridor: CorridorId | null;
  tripKm: number;
  /** Backwards-compatible alias for tripKm. */
  tripDistanceKm: number;
  hubToPickupKm: number;
  dropoffToHubKm: number;
  deadheadPickupKm: number;
  deadheadReturnKm: number;
  billableDeadheadKm: number;
  /** Passenger-leg charge (corridor rate or tripKm × ratePerKm). */
  tripCost: number;
  /** Backwards-compatible alias for tripCost. */
  baseFare: number;
  deadheadFee: number;
  /** Backwards-compatible alias for deadheadFee. */
  positioningFee: number;
  emptyReturnFee: number;
  minFareApplied: boolean;
  /** Backwards-compatible alias for minFareApplied. */
  minimumApplied: boolean;
  /** Actual vehicle kilometres driven, including free hub legs and empty return. */
  actualVehicleKm: number;
  /** Configured no-loss cost floor per vehicle-km in ZAR. */
  costFloorPerKm: number;
  /** Minimum revenue floor (rounded up to R10) for actual vehicle movement. */
  operatingCostFloor: number;
  /** Additional amount added to keep the fare above the operating cost floor. */
  costFloorAdjustment: number;
  costFloorApplied: boolean;
  subtotalBeforeSurcharges: number;
  /** Same as subtotalBeforeSurcharges, after return discount. */
  subtotal: number;
  afterHoursFee: number;
  /** Backwards-compatible alias for afterHoursFee. */
  afterHoursSurcharge: number;
  holidayFee: number;
  /** Backwards-compatible alias for holidayFee. */
  holidaySurcharge: number;
  waitingFee: number;
  tolls: number;
  returnDiscount: number;
  isRoundTrip: boolean;
  isAfterHours: boolean;
  isPublicHoliday: boolean;
  rawTotal: number;
  /** Client-facing total rounded to the nearest R10. */
  total: number;
  totalRoundedZar: number;
  roundingAdjustment: number;
  needsManualConfirmation: boolean;
  manualConfirmationMessage: string | null;
  lineItems: QuoteLineItem[];
  /** Plain-language, all-in estimate ready to send to a customer. */
  formattedWhatsAppSummary: string;
  /** Itemised WhatsApp confirmation text including pricingMode. */
  formattedWhatsAppConfirmation: string;
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function nonNegative(value: number | undefined): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function parseOptionalDistance(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return parsed;
}

function formatSignedDiscount(amount: number): string {
  return `-${formatZAR(amount)}`;
}

function buildLineItems(params: {
  pricingMode: PricingMode;
  tripCost: number;
  deadheadFee: number;
  minimumFareAdjustment: number;
  costFloorAdjustment: number;
  emptyReturnFee: number;
  returnDiscount: number;
  afterHoursFee: number;
  holidayFee: number;
  waitingFee: number;
  tolls: number;
  total: number;
}): QuoteLineItem[] {
  const {
    pricingMode,
    tripCost,
    deadheadFee,
    minimumFareAdjustment,
    costFloorAdjustment,
    emptyReturnFee,
    returnDiscount,
    afterHoursFee,
    holidayFee,
    waitingFee,
    tolls,
    total,
  } = params;

  const items: QuoteLineItem[] = [
    {
      key: "base",
      label: pricingMode === "corridor" ? "Corridor Rate" : "Base Trip",
      amount: tripCost,
      display: formatZAR(tripCost),
    },
    {
      key: "positioning",
      label: "Hub Positioning Fee",
      amount: deadheadFee,
      display: formatZAR(deadheadFee),
    },
  ];

  if (minimumFareAdjustment > 0) {
    items.push({
      key: "minimum",
      label: "Minimum Fare Adjustment",
      amount: minimumFareAdjustment,
      display: formatZAR(minimumFareAdjustment),
    });
  }
  if (emptyReturnFee > 0) {
    items.push({
      key: "empty-return",
      label: "Empty-Return Fee",
      amount: emptyReturnFee,
      display: formatZAR(emptyReturnFee),
    });
  }
  items.push({
    key: "return-discount",
    label: "Return Discount",
    amount: -returnDiscount,
    display: returnDiscount > 0 ? formatSignedDiscount(returnDiscount) : formatZAR(0),
  });
  items.push({
    key: "after-hours",
    label: "After-Hours Surcharge",
    amount: afterHoursFee,
    display: formatZAR(afterHoursFee),
  });
  if (holidayFee > 0) {
    items.push({
      key: "holiday",
      label: "Holiday Surcharge",
      amount: holidayFee,
      display: formatZAR(holidayFee),
    });
  }
  if (waitingFee > 0) {
    items.push({
      key: "waiting",
      label: "Waiting",
      amount: waitingFee,
      display: formatZAR(waitingFee),
    });
  }
  if (tolls > 0) {
    items.push({
      key: "tolls",
      label: "Tolls",
      amount: tolls,
      display: formatZAR(tolls),
    });
  }
  if (costFloorAdjustment > 0) {
    items.push({
      key: "cost-floor",
      label: "Minimum Cost Recovery",
      amount: costFloorAdjustment,
      display: formatZAR(costFloorAdjustment),
    });
  }

  items.push({
    key: "total",
    label: "Final Total",
    amount: total,
    display: formatZAR(total),
  });

  return items;
}

function formatBreakdownMessage(params: {
  quote: Omit<
    QuoteBreakdown,
    "formattedWhatsAppSummary" | "formattedWhatsAppConfirmation"
  >;
  trip?: { origin?: string; destination?: string };
  title: string;
}): string {
  const { quote, trip, title } = params;
  const tripLine =
    trip?.origin && trip?.destination
      ? `Trip: ${trip.origin} → ${trip.destination}`
      : null;

  const lines = [
    title,
    tripLine,
    `Vehicle: ${quote.vehicleLabel}`,
    `pricingMode: ${quote.pricingMode}`,
    `Trip Distance: ${quote.tripKm} km`,
    `Base Trip / Corridor Rate: ${formatZAR(quote.tripCost)}`,
    `Positioning Fee: ${formatZAR(quote.deadheadFee)}`,
  ];

  if (quote.minFareApplied) {
    const minimumAdjustment = Math.max(
      0,
      quote.subtotalBeforeSurcharges -
        (quote.tripCost + quote.deadheadFee + quote.emptyReturnFee)
    );
    if (minimumAdjustment > 0) {
      lines.push(
        `Minimum Fare Adjustment: ${formatZAR(minimumAdjustment)}`
      );
    }
  }
  if (quote.emptyReturnFee > 0) {
    lines.push(`Empty-Return Fee: ${formatZAR(quote.emptyReturnFee)}`);
  }
  if (quote.returnDiscount > 0) {
    lines.push(`Return Discount: ${formatSignedDiscount(quote.returnDiscount)}`);
  }
  lines.push(`After-Hours: ${formatZAR(quote.afterHoursFee)}`);
  if (quote.holidayFee > 0) {
    lines.push(`Holiday Surcharge: ${formatZAR(quote.holidayFee)}`);
  }
  if (quote.waitingFee > 0) {
    lines.push(`Waiting: ${formatZAR(quote.waitingFee)}`);
  }
  if (quote.tolls > 0) {
    lines.push(`Tolls: ${formatZAR(quote.tolls)}`);
  }
  if (quote.costFloorAdjustment > 0) {
    lines.push(
      `Minimum Cost Recovery: ${formatZAR(quote.costFloorAdjustment)}`
    );
  }

  lines.push(
    quote.needsManualConfirmation
      ? `Final Total: ${MANUAL_CONFIRMATION_MESSAGE}`
      : `Final Total: ${formatZAR(quote.total)}`
  );

  lines.push(PER_VEHICLE_POSITIONING_NOTE);
  lines.push(
    quote.pricingMode === "corridor"
      ? "Includes tolls. Parking excluded."
      : "Tolls (if any) and parking excluded."
  );
  lines.push("Estimate only — final fare confirmed by dispatch.");

  return lines
    .filter((line): line is string => Boolean(line))
    .join("\n");
}

/**
 * Deterministic, pure quote calculator shared by the booking form, route
 * pages, AI chat, WhatsApp assistant and tests.
 *
 * Order of calculation:
 * - Corridor: fixed daytime one-way rate overrides distance and positioning.
 * - Distance <= threshold: tripKm × ratePerKm + excess hub positioning legs.
 * - Distance > threshold: tripKm × ratePerKm + empty-return recovery (no
 *   hub positioning), with a configurable flag.
 * - Apply the vehicle minimum fare to the pre-surcharge subtotal, then apply
 *   return-trip discount, after-hours/holiday surcharges and waiting.
 * - Round only the client-facing final total to the nearest R10.
 */
export function calculateQuote(input: QuoteInput): QuoteBreakdown {
  const requestedVehicle =
    normalizeVehicleTierId(input.vehicle) ?? DEFAULT_VEHICLE;
  const tier = VEHICLE_TIERS[requestedVehicle] ?? VEHICLE_TIERS[DEFAULT_VEHICLE];
  const vehicle = tier.id;

  const tripKm = nonNegative(input.tripKm ?? input.tripDistanceKm);
  const isRoundTrip = Boolean(input.isRoundTrip);
  const hasReturnLoad = Boolean(input.hasReturnLoad);

  const corridorId = normalizeCorridorId(input.corridor ?? null);
  const corridorFareRaw = getCorridorFare(corridorId, vehicle);
  const pricingMode: PricingMode =
    corridorFareRaw !== null ? "corridor" : "distance";
  const corridor: CorridorId | null =
    pricingMode === "corridor" ? corridorId : null;

  const hubToPickupInput =
    input.hubToPickupKm !== undefined
      ? input.hubToPickupKm
      : input.approachDistanceKm;
  const hubToPickupResolved = parseOptionalDistance(hubToPickupInput);
  const dropoffToHubResolved = parseOptionalDistance(input.dropoffToHubKm);

  const hubToPickupKm = hubToPickupResolved ?? 0;
  const dropoffToHubKm = dropoffToHubResolved ?? 0;
  const isLongDistance =
    pricingMode === "distance" &&
    tripKm > PRICING_CONFIG.longDistanceThresholdKm;

  const hubLegsUnavailable =
    hubToPickupResolved === null || dropoffToHubResolved === null;
  const needsManualConfirmation =
    Boolean(input.needsManualConfirmation) ||
    (pricingMode === "distance" && hubLegsUnavailable);

  let tripCost = 0;
  let deadheadPickupKm = 0;
  let deadheadReturnKm = 0;
  let billableDeadheadKm = 0;
  let deadheadFee = 0;
  let emptyReturnFee = 0;
  let minFareApplied = false;
  let subtotalBeforeSurcharges = 0;
  let returnDiscount = 0;

  if (pricingMode === "corridor") {
    const corridorFare = corridorFareRaw as number;
    tripCost = roundMoney(corridorFare * (isRoundTrip ? 2 : 1));
    subtotalBeforeSurcharges = tripCost;
    returnDiscount = isRoundTrip
      ? roundMoney(corridorFare * PRICING_CONFIG.returnTripDiscountRate)
      : 0;
  } else {
    const oneLegTripCost = roundMoney(tripKm * tier.ratePerKm);
    tripCost = roundMoney(oneLegTripCost * (isRoundTrip ? 2 : 1));

    if (!isLongDistance) {
      deadheadPickupKm = Math.max(
        0,
        hubToPickupKm - PRICING_CONFIG.freeHubRadiusKm
      );
      deadheadReturnKm = Math.max(
        0,
        dropoffToHubKm - PRICING_CONFIG.freeHubRadiusKm
      );
      billableDeadheadKm = deadheadPickupKm + deadheadReturnKm;
      deadheadFee = roundMoney(
        billableDeadheadKm * PRICING_CONFIG.deadheadRatePerKm
      );
    } else {
      // Long-distance trips do not stack R5/km hub positioning; the
      // empty-return fee covers vehicle recovery instead.
      billableDeadheadKm = 0;
      deadheadFee = 0;
      if (
        !isRoundTrip &&
        !hasReturnLoad &&
        PRICING_CONFIG.emptyReturnEnabled
      ) {
        emptyReturnFee = roundMoney(
          oneLegTripCost * PRICING_CONFIG.emptyReturnMultiplier
        );
      }
    }

    const preMinimum = tripCost + deadheadFee + emptyReturnFee;
    minFareApplied = preMinimum < tier.minFare;
    subtotalBeforeSurcharges = Math.max(tier.minFare, preMinimum);

    if (isRoundTrip) {
      returnDiscount = roundMoney(
        oneLegTripCost * PRICING_CONFIG.returnTripDiscountRate
      );
    }
  }

  const discountedSubtotal = Math.max(
    0,
    subtotalBeforeSurcharges - returnDiscount
  );

  // Time surcharges are evaluated in SAST.
  const { parts } = parsePickupDateTime(input.pickupDateTime);
  const minutesOfDay = parts.hour * 60 + parts.minute;
  const afterHoursStart =
    PRICING_CONFIG.afterHoursStartHour * 60 +
    PRICING_CONFIG.afterHoursStartMinute;
  const afterHoursEnd =
    PRICING_CONFIG.afterHoursEndHour * 60 +
    PRICING_CONFIG.afterHoursEndMinute;
  // The window is inclusive at both ends: 21:00 through 06:00 SAST.
  const isAfterHours =
    minutesOfDay >= afterHoursStart || minutesOfDay <= afterHoursEnd;

  const monthDay = parts.date.slice(5);
  const isConfiguredHoliday =
    PRICING_CONFIG.holidaySurchargeEnabled &&
    ((PRICING_CONFIG.holidayDates as readonly string[]).includes(parts.date) ||
      (PRICING_CONFIG.holidayDates as readonly string[]).includes(monthDay));
  const isConfiguredFestive =
    PRICING_CONFIG.holidaySurchargeEnabled &&
    (PRICING_CONFIG.peakFestiveMonthDays as readonly string[]).includes(
      monthDay
    );
  const isPublicHoliday =
    input.isPublicHoliday ?? input.isHoliday ?? isConfiguredHoliday;
  const isPeakFestive = isConfiguredFestive;

  let afterHoursFee = 0;
  if (isAfterHours) {
    const rawAfterHours =
      discountedSubtotal * (PRICING_CONFIG.afterHoursPercent / 100);
    afterHoursFee = Math.min(rawAfterHours, PRICING_CONFIG.afterHoursCapZar);
  }

  let holidayFee = 0;
  if (PRICING_CONFIG.holidaySurchargeEnabled) {
    if (isPeakFestive) {
      holidayFee =
        discountedSubtotal * (PRICING_CONFIG.peakFestivePercent / 100);
    } else if (isPublicHoliday) {
      holidayFee =
        discountedSubtotal * (PRICING_CONFIG.publicHolidayPercent / 100);
    }
  }

  const waitingHours =
    nonNegative(input.waitingHours) + nonNegative(input.waitingMinutes) / 60;
  const waitingFee = roundMoney(
    waitingHours * PRICING_CONFIG.waitingRatePerHour
  );

  // Tolls are included in fixed corridor rates and passed through otherwise.
  const tolls = corridor ? 0 : roundMoney(nonNegative(input.tollsZar));
  const step = PRICING_CONFIG.roundingStepZar;

  // No-loss guardrail: never quote a distance trip below the configured
  // operating cost floor for the actual vehicle kilometres driven.
  //
  // One-way route: hub -> pickup -> drop-off -> hub. The final leg is the
  // drop-off-to-hub distance (already the empty return on long-distance
  // trips, so it must not be added a second time). Round trip: hub -> pickup
  // -> drop-off -> pickup -> hub. Both legs include the free hub allowance
  // because fuel, tyres, maintenance and driver time are still incurred.
  //
  // Fixed corridor rates are a commercial flat rate and deliberately ignore
  // arbitrary hub legs, so the floor only applies to distance pricing.
  const actualVehicleKm =
    isRoundTrip
      ? hubToPickupKm * 2 + tripKm * 2
      : hubToPickupKm + tripKm + dropoffToHubKm;
  const rawOperatingCostFloor =
    pricingMode === "distance"
      ? roundMoney(actualVehicleKm * tier.operatingCostFloorPerKm)
      : 0;
  const operatingCostFloor =
    rawOperatingCostFloor > 0
      ? Math.ceil(rawOperatingCostFloor / step) * step
      : 0;
  const preFloorTotal =
    discountedSubtotal + afterHoursFee + holidayFee + waitingFee + tolls;
  const costFloorAdjustment = Math.max(
    0,
    roundMoney(operatingCostFloor - preFloorTotal)
  );
  const rawTotal = preFloorTotal + costFloorAdjustment;
  const total = Math.max(0, Math.round(rawTotal / step) * step);
  const roundingAdjustment = roundMoney(total - rawTotal);

  const minimumFareAdjustment =
    pricingMode === "distance" && minFareApplied
      ? Math.max(
          0,
          subtotalBeforeSurcharges -
            (tripCost + deadheadFee + emptyReturnFee)
        )
      : 0;

  const lineItems = buildLineItems({
    pricingMode,
    tripCost,
    deadheadFee,
    minimumFareAdjustment,
    costFloorAdjustment,
    emptyReturnFee,
    returnDiscount,
    afterHoursFee,
    holidayFee,
    waitingFee,
    tolls,
    total,
  });

  const baseBreakdown: Omit<
    QuoteBreakdown,
    "formattedWhatsAppSummary" | "formattedWhatsAppConfirmation"
  > = {
    vehicle,
    vehicleLabel: tier.label,
    pricingMode,
    longDistanceApplied: isLongDistance,
    corridor,
    tripKm,
    tripDistanceKm: tripKm,
    hubToPickupKm,
    dropoffToHubKm,
    deadheadPickupKm,
    deadheadReturnKm,
    billableDeadheadKm,
    tripCost,
    baseFare: tripCost,
    deadheadFee,
    positioningFee: deadheadFee,
    emptyReturnFee,
    minFareApplied,
    minimumApplied: minFareApplied,
    actualVehicleKm,
    costFloorPerKm: tier.operatingCostFloorPerKm,
    operatingCostFloor,
    costFloorAdjustment,
    costFloorApplied: costFloorAdjustment > 0,
    subtotalBeforeSurcharges,
    subtotal: discountedSubtotal,
    afterHoursFee,
    afterHoursSurcharge: afterHoursFee,
    holidayFee,
    holidaySurcharge: holidayFee,
    waitingFee,
    tolls,
    returnDiscount,
    isRoundTrip,
    isAfterHours,
    isPublicHoliday: Boolean(isPublicHoliday),
    rawTotal,
    total,
    totalRoundedZar: total,
    roundingAdjustment,
    needsManualConfirmation,
    manualConfirmationMessage: needsManualConfirmation
      ? MANUAL_CONFIRMATION_MESSAGE
      : null,
    lineItems: lineItems.map((item) =>
      item.key === "total" && needsManualConfirmation
        ? {
            ...item,
            display: MANUAL_CONFIRMATION_MESSAGE,
          }
        : item
    ),
  };

  const formattedWhatsAppConfirmation = formatBreakdownMessage({
    quote: baseBreakdown,
    trip: input.trip,
    title: "Nyokolodi Transit — fare estimate",
  });

  return {
    ...baseBreakdown,
    formattedWhatsAppSummary: formattedWhatsAppConfirmation,
    formattedWhatsAppConfirmation,
  };
}

/**
 * Plain-language, customer-facing fare explanation. Never mentions internal
 * positioning, empty-return or discount mechanics.
 */
export function formatCustomerExplanation(quote: QuoteBreakdown): string {
  const tier = getVehicleTier(quote.vehicle);
  const parts: string[] = [];

  if (quote.pricingMode === "corridor") {
    parts.push("Fixed airport fare", "tolls included");
  } else {
    parts.push(`${quote.tripKm} km trip`);
    if (quote.minFareApplied) {
      parts.push(`minimum ${formatZAR(tier.minFare)} applied`);
    }
  }
  if (quote.isRoundTrip) {
    parts.push("return trip");
  }
  if (quote.isAfterHours) {
    parts.push(`incl. ${PRICING_CONFIG.afterHoursPercent}% after-hours`);
  }
  if (quote.holidayFee > 0) {
    parts.push(
      `incl. ${PRICING_CONFIG.publicHolidayPercent}% holiday surcharge`
    );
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
  vehicle: VehicleTierId | string;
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
  const baseLabel =
    quote.pricingMode === "corridor" ? "Corridor rate" : "Base trip";
  const lines = [
    `Pricing mode: ${quote.pricingMode}`,
    `Trip distance: ${quote.tripKm} km`,
    `Hub to pickup: ${quote.hubToPickupKm} km`,
    `Drop-off to hub: ${quote.dropoffToHubKm} km`,
    `Billable deadhead: ${quote.billableDeadheadKm} km`,
    `${baseLabel}: ${formatZAR(quote.tripCost)}`,
    `Positioning fee: ${formatZAR(quote.deadheadFee)}`,
  ];
  if (quote.emptyReturnFee > 0) {
    lines.push(`Empty-return fee: ${formatZAR(quote.emptyReturnFee)}`);
  }
  if (quote.minFareApplied) {
    lines.push(
      `Minimum fare applied: ${formatZAR(VEHICLE_TIERS[quote.vehicle].minFare)}`
    );
  }
  lines.push(`Actual vehicle distance: ${quote.actualVehicleKm} km`);
  if (quote.costFloorApplied) {
    lines.push(
      `Operating cost floor: ${formatZAR(quote.operatingCostFloor)} (${formatZAR(
        quote.costFloorPerKm
      )}/km); adjustment: ${formatZAR(quote.costFloorAdjustment)}`
    );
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
  if (quote.afterHoursFee > 0) {
    lines.push(`After-hours fee: ${formatZAR(quote.afterHoursFee)}`);
  }
  if (quote.holidayFee > 0) {
    lines.push(`Holiday fee: ${formatZAR(quote.holidayFee)}`);
  }
  if (quote.needsManualConfirmation) {
    lines.push(`Manual confirmation: ${MANUAL_CONFIRMATION_MESSAGE}`);
  }
  lines.push(`Subtotal before surcharges: ${formatZAR(quote.subtotalBeforeSurcharges)}`);
  lines.push(`Raw total: ${formatZAR(quote.rawTotal)}`);
  if (quote.roundingAdjustment !== 0) {
    const sign = quote.roundingAdjustment > 0 ? "+" : "-";
    lines.push(`Rounding: ${sign}${formatZAR(Math.abs(quote.roundingAdjustment))}`);
  }
  lines.push(`Total: ${formatZAR(quote.total)}`);
  return lines.join("\n");
}
