import { ApiError, postJson } from "@/lib/api/http";

export interface DistanceRequest {
  origin: string;
  destination: string;
  originPlaceId?: string;
  destinationPlaceId?: string;
  originLat?: number;
  originLng?: number;
  destinationLat?: number;
  destinationLng?: number;
}

interface DistanceResponse {
  distanceKm?: number;
}

export interface TripDistanceResponse {
  tripKm: number;
  hubToPickupKm?: number;
  dropoffToHubKm?: number;
  needsManualConfirmation: boolean;
}

interface TripDistanceApiResponse {
  tripKm?: number;
  hubToPickupKm?: number;
  dropoffToHubKm?: number;
  needsManualConfirmation?: boolean;
  error?: string;
}

/**
 * Driving distance lookup. Returns null when the Distance service is not
 * configured (503) so callers can keep manual distance entry.
 */
export async function fetchDrivingDistance(
  request: DistanceRequest,
  signal?: AbortSignal
): Promise<number | null> {
  try {
    const data = await postJson<DistanceResponse>(
      "/api/distance",
      request,
      { signal }
    );
    if (typeof data.distanceKm !== "number") {
      throw new ApiError("Couldn't calculate the distance automatically.");
    }
    return data.distanceKm;
  } catch (error) {
    if (error instanceof ApiError && error.status === 503) return null;
    throw error;
  }
}

/**
 * Resolves the full trip plus both hub positioning legs in one server-side
 * request. Returns null when the Distance service is not configured (503).
 * A successful response may still flag needsManualConfirmation when a hub leg
 * could not be resolved.
 */
export async function fetchTripDistances(
  request: DistanceRequest,
  signal?: AbortSignal
): Promise<TripDistanceResponse | null> {
  try {
    const data = await postJson<TripDistanceApiResponse>(
      "/api/distance/trip",
      request,
      { signal }
    );
    if (typeof data.tripKm !== "number") {
      throw new ApiError("Couldn't calculate the trip distances automatically.");
    }
    return {
      tripKm: data.tripKm,
      hubToPickupKm: data.hubToPickupKm,
      dropoffToHubKm: data.dropoffToHubKm,
      needsManualConfirmation: Boolean(data.needsManualConfirmation),
    };
  } catch (error) {
    if (error instanceof ApiError && error.status === 503) return null;
    throw error;
  }
}
