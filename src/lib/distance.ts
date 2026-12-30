/**
 * Driving-distance lookup via the Google Routes API.
 *
 * Server-side only: the API key must never be exposed to the browser, so this
 * is called from the `/api/distance` route handlers. Requests use only basic
 * features (TRAFFIC_UNAWARE) so they bill against the cheap "Compute Routes
 * Essentials" SKU, which includes 10,000 free calls per month.
 */

import { getDispatchHub } from "./pricing";

const ROUTES_ENDPOINT =
  "https://routes.googleapis.com/directions/v2:computeRoutes";
const FIELD_MASK = "routes.distanceMeters";
const REQUEST_TIMEOUT_MS = 8000;
const CACHE_TTL_MS = 5 * 60_000;

interface ComputeRoutesResponse {
  routes?: Array<{ distanceMeters?: number }>;
  error?: { message?: string };
}

export interface DistanceResult {
  ok: boolean;
  distanceKm?: number;
  error?: string;
  /** false when no API key is configured (caller should fall back silently). */
  configured: boolean;
}

export interface RouteEndpoint {
  address: string;
  placeId?: string;
  lat?: number;
  lng?: number;
}

export interface TripDistanceInput {
  pickup: RouteEndpoint;
  dropoff: RouteEndpoint;
  /** Defaults to the configured dispatch hub. */
  hub?: RouteEndpoint;
}

export interface TripDistanceResult {
  ok: boolean;
  configured: boolean;
  tripKm?: number;
  hubToPickupKm?: number;
  dropoffToHubKm?: number;
  needsManualConfirmation: boolean;
  error?: string;
}

export function isDistanceServiceConfigured(): boolean {
  return Boolean(process.env.GOOGLE_MAPS_API_KEY);
}

/** A Routes API waypoint is a place ID, coordinates, or a free-text address. */
function toWaypoint(endpoint: RouteEndpoint) {
  if (
    typeof endpoint.lat === "number" &&
    typeof endpoint.lng === "number" &&
    Number.isFinite(endpoint.lat) &&
    Number.isFinite(endpoint.lng)
  ) {
    return {
      location: {
        latLng: { latitude: endpoint.lat, longitude: endpoint.lng },
      },
    };
  }
  if (endpoint.placeId) {
    const placeId = endpoint.placeId.replace(/^places\//, "");
    return { placeId };
  }
  return { address: endpoint.address };
}

function endpointKey(endpoint: RouteEndpoint): string {
  if (endpoint.placeId) return `place:${endpoint.placeId.replace(/^places\//, "")}`;
  if (
    typeof endpoint.lat === "number" &&
    typeof endpoint.lng === "number"
  ) {
    return `coord:${endpoint.lat.toFixed(5)},${endpoint.lng.toFixed(5)}`;
  }
  return `addr:${endpoint.address.trim().toLowerCase().replace(/\s+/g, " ")}`;
}

function distanceCacheKey(origin: RouteEndpoint, destination: RouteEndpoint): string {
  return `${endpointKey(origin)}=>${endpointKey(destination)}`;
}

interface CachedDistance {
  result: DistanceResult;
  expiresAt: number;
}

const distanceCache = new Map<string, CachedDistance>();
const inFlightDistances = new Map<string, Promise<DistanceResult>>();

/** Clears memoized distance lookups (used by tests). */
export function clearDistanceCache(): void {
  distanceCache.clear();
  inFlightDistances.clear();
}

async function fetchDrivingDistanceKm(
  origin: RouteEndpoint,
  destination: RouteEndpoint
): Promise<DistanceResult> {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  if (!apiKey) {
    return {
      ok: false,
      configured: false,
      error: "Distance service is not configured.",
    };
  }

  const samePlace =
    (origin.placeId && origin.placeId === destination.placeId) ||
    origin.address.trim().toLowerCase() ===
      destination.address.trim().toLowerCase();
  if (samePlace) {
    return { ok: true, configured: true, distanceKm: 0 };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(ROUTES_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": FIELD_MASK,
      },
      body: JSON.stringify({
        origin: toWaypoint(origin),
        destination: toWaypoint(destination),
        travelMode: "DRIVE",
        routingPreference: "TRAFFIC_UNAWARE",
        regionCode: "ZA",
        units: "METRIC",
      }),
      signal: controller.signal,
    });

    const data = (await response.json().catch(() => ({}))) as ComputeRoutesResponse;

    if (!response.ok) {
      return {
        ok: false,
        configured: true,
        error:
          data?.error?.message || `Distance lookup failed (${response.status}).`,
      };
    }

    const meters = data.routes?.[0]?.distanceMeters;
    if (typeof meters !== "number" || meters <= 0) {
      return {
        ok: false,
        configured: true,
        error: "No driving route found between those locations.",
      };
    }

    return { ok: true, configured: true, distanceKm: Math.round(meters / 1000) };
  } catch (error) {
    const aborted = error instanceof Error && error.name === "AbortError";
    return {
      ok: false,
      configured: true,
      error: aborted
        ? "Distance lookup timed out."
        : "Could not reach the distance service.",
    };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Memoized driving-distance lookup. Identical origin/destination pairs reuse
 * the cached result and concurrent duplicate requests share one promise.
 */
export async function computeDrivingDistanceKm(
  origin: RouteEndpoint,
  destination: RouteEndpoint
): Promise<DistanceResult> {
  const samePlace =
    (origin.placeId && origin.placeId === destination.placeId) ||
    origin.address.trim().toLowerCase() ===
      destination.address.trim().toLowerCase();
  if (samePlace) {
    return {
      ok: process.env.GOOGLE_MAPS_API_KEY ? true : false,
      configured: Boolean(process.env.GOOGLE_MAPS_API_KEY),
      ...(process.env.GOOGLE_MAPS_API_KEY
        ? { distanceKm: 0 }
        : { error: "Distance service is not configured." }),
    };
  }

  const key = distanceCacheKey(origin, destination);
  const now = Date.now();
  const cached = distanceCache.get(key);
  if (cached && cached.expiresAt > now) {
    return cached.result;
  }

  const pending = inFlightDistances.get(key);
  if (pending) return pending;

  const request = fetchDrivingDistanceKm(origin, destination)
    .then((result) => {
      if (result.ok) {
        distanceCache.set(key, {
          result,
          expiresAt: Date.now() + CACHE_TTL_MS,
        });
      }
      return result;
    })
    .finally(() => {
      inFlightDistances.delete(key);
    });

  inFlightDistances.set(key, request);
  return request;
}

function hubEndpointFromConfig(): RouteEndpoint {
  const hub = getDispatchHub();
  return {
    address: hub.address,
    ...(hub.lat !== undefined && hub.lng !== undefined
      ? { lat: hub.lat, lng: hub.lng }
      : {}),
  };
}

/**
 * Resolves the three legs needed by the hybrid pricing engine in parallel:
 * hub → pickup, pickup → drop-off, and drop-off → hub.
 *
 * If either hub positioning leg fails, the result still reports the trip
 * distance when available but flags `needsManualConfirmation` so callers
 * never silently fall back to point-to-point-only pricing.
 */
export async function computeTripDistances(
  input: TripDistanceInput
): Promise<TripDistanceResult> {
  const hub = input.hub ?? hubEndpointFromConfig();
  const [hubToPickup, trip, dropoffToHub] = await Promise.all([
    computeDrivingDistanceKm(hub, input.pickup),
    computeDrivingDistanceKm(input.pickup, input.dropoff),
    computeDrivingDistanceKm(input.dropoff, hub),
  ]);

  const configured =
    hubToPickup.configured || trip.configured || dropoffToHub.configured;

  if (!trip.ok || typeof trip.distanceKm !== "number") {
    return {
      ok: false,
      configured,
      hubToPickupKm: hubToPickup.ok ? hubToPickup.distanceKm : undefined,
      dropoffToHubKm: dropoffToHub.ok ? dropoffToHub.distanceKm : undefined,
      needsManualConfirmation: true,
      error: trip.error || "Could not resolve the trip distance.",
    };
  }

  const hubLegsOk =
    hubToPickup.ok &&
    typeof hubToPickup.distanceKm === "number" &&
    dropoffToHub.ok &&
    typeof dropoffToHub.distanceKm === "number";

  return {
    ok: true,
    configured,
    tripKm: trip.distanceKm,
    hubToPickupKm: hubToPickup.ok ? hubToPickup.distanceKm : undefined,
    dropoffToHubKm: dropoffToHub.ok ? dropoffToHub.distanceKm : undefined,
    needsManualConfirmation: !hubLegsOk,
    ...(hubLegsOk
      ? {}
      : {
          error:
            "One or more hub positioning legs could not be resolved. Manual route confirmation required.",
        }),
  };
}

/** Alias for callers that describe the result as distance legs. */
export const computeTripDistanceLegs = computeTripDistances;
