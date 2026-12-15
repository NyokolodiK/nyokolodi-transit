import { ApiError, postJson } from "@/lib/api/http";

export interface DistanceRequest {
  origin: string;
  destination: string;
  originPlaceId?: string;
  destinationPlaceId?: string;
}

interface DistanceResponse {
  distanceKm?: number;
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
