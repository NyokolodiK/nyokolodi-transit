import { ROUTES, type RouteInfo } from "../routes";
import {
  SURCHARGES,
  VEHICLES,
  calculateCharterFare,
  calculateTransferFare,
  formatZAR,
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
  if (normalized.includes("mini") || normalized.includes("group")) {
    return "minibus";
  }
  return "sedan";
}

function normalizePlace(value?: string): string {
  return (value ?? "")
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function placeMatches(input?: string, locationName?: string): boolean {
  const a = normalizePlace(input);
  const b = normalizePlace(locationName);
  if (!a || !b) return false;
  return a.includes(b) || b.includes(a);
}

/** Finds the served route matching a free-text pickup/drop-off pair. */
export function findRouteForTrip(
  pickup?: string,
  dropoff?: string
): RouteInfo | null {
  if (!pickup || !dropoff) return null;

  for (const route of ROUTES) {
    if (
      placeMatches(pickup, route.origin.name) &&
      placeMatches(dropoff, route.destination.name)
    ) {
      return route;
    }
  }

  return null;
}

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
    distanceKm: route.distanceKm,
    vehicle,
    pickupTime: directive.time,
  });
  const vehicleRate = VEHICLES[vehicle];
  const parts = [`${route.distanceKm} km × ${formatZAR(vehicleRate.ratePerKm)}/km`];
  if (fare.minimumApplied) {
    parts.push(`minimum ${formatZAR(vehicleRate.minimumFare)} applied`);
  }
  if (fare.afterHours) {
    parts.push(`+${SURCHARGES.afterHoursPercent}% after-hours`);
  }

  return {
    distanceKm: route.distanceKm,
    total: fare.total,
    display: formatZAR(fare.total),
    explanation: parts.join(" · "),
    routeSlug: route.slug,
  };
}
