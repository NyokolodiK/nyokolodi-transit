import { findRouteForTrip, ROUTES } from "../routes";
import {
  SURCHARGES,
  VEHICLES,
  calculateCharterFare,
  calculateTransferFare,
  formatZAR,
  POSITIONING_DISCOUNT_PERCENT,
  type VehicleId,
} from "../rates";
import type { ChatDirective } from "./protocol";

export interface FareEstimate {
  distanceKm?: number;
  hours?: number;
  total: number;
  display: string;
  explanation: string;
  routeSlug?: string;
}

export function normalizeVehicleId(value?: string): VehicleId {
  const normalized = (value ?? "").toLowerCase();
  if (
    normalized.includes("h6") ||
    normalized.includes("haval") ||
    normalized.includes("gt")
  ) {
    return "h6-gt";
  }
  if (normalized.includes("mini") || normalized.includes("group")) {
    return "minibus";
  }
  return "sedan";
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
 * invents prices: when the trip matches a known route the same rate card as
 * the booking form is applied, otherwise the caller falls back to
 * "To be confirmed".
 */
export function estimateDirectiveFare(
  directive: ChatDirective
): FareEstimate | null {
  if (directive.kind !== "booking") return null;

  const vehicle = normalizeVehicleId(directive.vehicle);

  if (isCharterService(directive.service)) {
    const fare = calculateCharterFare({ hours: 0, vehicle });
    return {
      hours: fare.billableHours,
      total: fare.total,
      display: formatZAR(fare.total),
      explanation: `${fare.billableHours} hour minimum × ${formatZAR(
        fare.hourlyRate
      )}/hr`,
    };
  }

  const route = findRouteForTrip(directive.pickup, directive.dropoff);
  if (!route) return null;

  const fare = calculateTransferFare({
    distanceKm: route.chargeableDistanceKm,
    deadheadDistanceKm: route.deadheadDistanceKm,
    vehicle,
    pickupTime: directive.time,
    intercity:
      route.origin.region !== route.destination.region ||
      (directive.service ?? "").toLowerCase().includes("intercity"),
  });
  const vehicleRate = VEHICLES[vehicle];
  const parts = [
    `${route.distanceKm} trip km × ${formatZAR(
      vehicleRate.ratePerKm
    )}/km + ${route.deadheadDistanceKm} km from Centurion to pickup at a ${POSITIONING_DISCOUNT_PERCENT}% discount`,
  ];
  if (fare.minimumApplied) {
    parts.push(`minimum ${formatZAR(vehicleRate.minimumFare)} applied`);
  }
  if (fare.intercityFee > 0) {
    parts.push(`+${formatZAR(fare.intercityFee)} intercity fee`);
  }
  if (fare.afterHours) {
    parts.push(`+${SURCHARGES.afterHoursPercent}% after-hours`);
  }

  return {
    distanceKm: route.chargeableDistanceKm,
    total: fare.total,
    display: formatZAR(fare.total),
    explanation: parts.join(" · "),
    routeSlug: route.slug,
  };
}
