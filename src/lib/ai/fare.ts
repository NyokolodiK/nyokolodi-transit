import { findRouteForTrip, ROUTES } from "../routes";
import {
  DEFAULT_VEHICLE,
  VEHICLE_TIERS,
  buildPickupDateTime,
  calculateCharterFare,
  calculateQuote,
  formatCustomerExplanation,
  formatInternalBreakdown,
  formatZAR,
  normalizeVehicleTierId,
  type PricingMode,
  type QuoteLineItem,
  type VehicleTierId,
} from "../pricing";
import type { ChatDirective } from "./protocol";

export interface FareEstimate {
  distanceKm?: number;
  tripDistanceKm?: number;
  tripKm?: number;
  approachDistanceKm?: number;
  hubToPickupKm?: number;
  dropoffToHubKm?: number;
  billableDeadheadKm?: number;
  tripCost?: number;
  deadheadFee?: number;
  emptyReturnFee?: number;
  minFareApplied?: boolean;
  actualVehicleKm?: number;
  costFloorPerKm?: number;
  operatingCostFloor?: number;
  costFloorAdjustment?: number;
  costFloorApplied?: boolean;
  subtotalBeforeSurcharges?: number;
  afterHoursFee?: number;
  holidayFee?: number;
  waitingFee?: number;
  returnDiscount?: number;
  total?: number;
  pricingMode?: PricingMode;
  needsManualConfirmation?: boolean;
  lineItems?: QuoteLineItem[];
  hours?: number;
  display: string;
  explanation: string;
  vehicleLabel: string;
  breakdown?: string;
  routeSlug?: string;
}

export function normalizeVehicleId(value?: string): VehicleTierId {
  return normalizeVehicleTierId(value) ?? DEFAULT_VEHICLE;
}

export { findRouteForTrip };

function isCharterService(service?: string): boolean {
  const normalized = (service ?? "").toLowerCase();
  return (
    normalized.includes("charter") ||
    normalized.includes("hourly") ||
    normalized.includes("day hire")
  );
}

/**
 * Server-side fare estimate for an AI booking directive. The model never
 * invents prices: when the trip matches a known route the same pricing engine
 * as the booking form is applied, otherwise the caller falls back to
 * "To be confirmed".
 */
export function estimateDirectiveFare(
  directive: ChatDirective
): FareEstimate | null {
  if (directive.kind !== "booking") return null;

  const vehicle = normalizeVehicleId(directive.vehicle);
  const vehicleRate = VEHICLE_TIERS[vehicle];

  if (isCharterService(directive.service)) {
    const fare = calculateCharterFare({ hours: 0, vehicle });
    return {
      hours: fare.billableHours,
      total: fare.total,
      display: formatZAR(fare.total),
      explanation: `${fare.billableHours} hour minimum × ${formatZAR(
        fare.hourlyRate
      )}/hr`,
      vehicleLabel: vehicleRate.label,
      breakdown: `Charter: ${fare.billableHours} hrs × ${formatZAR(
        fare.hourlyRate
      )}/hr = ${formatZAR(fare.total)}`,
    };
  }

  const route = findRouteForTrip(directive.pickup, directive.dropoff);
  if (!route) return null;

  const quote = calculateQuote({
    vehicle,
    corridor: route.corridor,
    tripKm: route.distanceKm,
    hubToPickupKm: route.hubToPickupKm,
    dropoffToHubKm: route.dropoffToHubKm,
    pickupDateTime: buildPickupDateTime(directive.date, directive.time),
    trip: {
      origin: route.origin.name,
      destination: route.destination.name,
    },
  });

  return {
    distanceKm: route.chargeableDistanceKm,
    tripDistanceKm: route.distanceKm,
    tripKm: quote.tripKm,
    approachDistanceKm: route.hubToPickupKm,
    hubToPickupKm: quote.hubToPickupKm,
    dropoffToHubKm: quote.dropoffToHubKm,
    billableDeadheadKm: quote.billableDeadheadKm,
    tripCost: quote.tripCost,
    deadheadFee: quote.deadheadFee,
    emptyReturnFee: quote.emptyReturnFee,
    minFareApplied: quote.minFareApplied,
    actualVehicleKm: quote.actualVehicleKm,
    costFloorPerKm: quote.costFloorPerKm,
    operatingCostFloor: quote.operatingCostFloor,
    costFloorAdjustment: quote.costFloorAdjustment,
    costFloorApplied: quote.costFloorApplied,
    subtotalBeforeSurcharges: quote.subtotalBeforeSurcharges,
    afterHoursFee: quote.afterHoursFee,
    holidayFee: quote.holidayFee,
    waitingFee: quote.waitingFee,
    returnDiscount: quote.returnDiscount,
    total: quote.total,
    pricingMode: quote.pricingMode,
    needsManualConfirmation: quote.needsManualConfirmation,
    lineItems: quote.lineItems,
    display: formatZAR(quote.total),
    explanation: formatCustomerExplanation(quote),
    vehicleLabel: vehicleRate.label,
    breakdown: formatInternalBreakdown(quote),
    routeSlug: route.slug,
  };
}
