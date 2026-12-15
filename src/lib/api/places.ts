import { ApiError, postJson } from "@/lib/api/http";

export interface PlaceSuggestion {
  placeId: string;
  primary: string;
  secondary: string;
  description: string;
}

interface AutocompleteResponse {
  suggestions?: PlaceSuggestion[];
}

/**
 * Address autocomplete lookup. Returns an empty list when the Places service
 * is not configured (503) so callers can fall back to a plain text input.
 */
export async function fetchPlaceSuggestions(
  input: string,
  sessionToken: string,
  signal?: AbortSignal
): Promise<PlaceSuggestion[]> {
  try {
    const data = await postJson<AutocompleteResponse>(
      "/api/places/autocomplete",
      { input, sessionToken },
      { signal }
    );
    return Array.isArray(data.suggestions) ? data.suggestions : [];
  } catch (error) {
    if (error instanceof ApiError && error.status === 503) return [];
    throw error;
  }
}
