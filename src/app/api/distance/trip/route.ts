import { NextResponse } from "next/server";
import {
  computeTripDistances,
  isDistanceServiceConfigured,
} from "@/lib/distance";

interface TripDistancePayload {
  origin?: unknown;
  destination?: unknown;
  originPlaceId?: unknown;
  destinationPlaceId?: unknown;
  originLat?: unknown;
  originLng?: unknown;
  destinationLat?: unknown;
  destinationLng?: unknown;
}

function asString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function asOptionalNumber(value: unknown): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export async function POST(request: Request) {
  if (!isDistanceServiceConfigured()) {
    return NextResponse.json(
      { error: "Distance service is not configured." },
      { status: 503 }
    );
  }

  let payload: TripDistancePayload;
  try {
    payload = (await request.json()) as TripDistancePayload;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const origin = asString(payload.origin);
  const destination = asString(payload.destination);
  const originPlaceId = asString(payload.originPlaceId) || undefined;
  const destinationPlaceId = asString(payload.destinationPlaceId) || undefined;
  const originLat = asOptionalNumber(payload.originLat);
  const originLng = asOptionalNumber(payload.originLng);
  const destinationLat = asOptionalNumber(payload.destinationLat);
  const destinationLng = asOptionalNumber(payload.destinationLng);

  if (!origin || !destination) {
    return NextResponse.json(
      { error: "Both origin and destination are required." },
      { status: 400 }
    );
  }

  const result = await computeTripDistances({
    pickup: {
      address: origin,
      placeId: originPlaceId,
      lat: originLat,
      lng: originLng,
    },
    dropoff: {
      address: destination,
      placeId: destinationPlaceId,
      lat: destinationLat,
      lng: destinationLng,
    },
  });

  if (!result.ok) {
    const status = result.configured ? 422 : 503;
    return NextResponse.json(
      {
        error: result.error,
        needsManualConfirmation: true,
        tripKm: result.tripKm,
        hubToPickupKm: result.hubToPickupKm,
        dropoffToHubKm: result.dropoffToHubKm,
      },
      { status }
    );
  }

  return NextResponse.json({
    tripKm: result.tripKm,
    hubToPickupKm: result.hubToPickupKm,
    dropoffToHubKm: result.dropoffToHubKm,
    needsManualConfirmation: result.needsManualConfirmation,
  });
}
