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
  type VehicleTierId,
} from "../pricing";
import type { ChatDirective } from "./protocol";

export interface FareEstimate {
  distanceKm?: number;
  tripDistanceKm?: number;
  approachDistanceKm?: number;
  hours?: number;
  total: number;
  display: string;
  explanation: string;
  vehicleLabel: string;
  breakdown?: string;
  routeSlug?: string;
}

export function normalizeVehicleId(value?: string): VehicleTierId {
  const normalized = (value ?? "").toLowerCase();
  if (
    normalized.includes("h6") ||
    normalized.includes("haval") ||
    normalized.includes("gt")
  ) {
    return "haval_h6_gt";
  }
  if (normalized.includes("mini") || normalized.includes("group")) {
    return "group_shuttle";
  }
  return DEFAULT_VEHICLE;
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
    tripDistanceKm: route.distanceKm,
    approachDistanceKm: route.deadheadDistanceKm,
    pickupDateTime: buildPickupDateTime(directive.date, directive.time),
    trip: {
      origin: route.origin.name,
      destination: route.destination.name,
    },
  });

  return {
    distanceKm: route.chargeableDistanceKm,
    tripDistanceKm: route.distanceKm,
    approachDistanceKm: route.deadheadDistanceKm,
    total: quote.totalRoundedZar,
    display: formatZAR(quote.totalRoundedZar),
    explanation: formatCustomerExplanation(quote),
    vehicleLabel: vehicleRate.label,
    breakdown: formatInternalBreakdown(quote),
    routeSlug: route.slug,
  };
}
