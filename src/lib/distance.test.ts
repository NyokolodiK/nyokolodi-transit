import test from "node:test";
import assert from "node:assert/strict";
import {
  clearDistanceCache,
  computeDrivingDistanceKm,
  computeTripDistances,
} from "./distance";

test("the same pickup and base address has zero positioning distance", async () => {
  const previousApiKey = process.env.GOOGLE_MAPS_API_KEY;
  process.env.GOOGLE_MAPS_API_KEY = "test-key";

  try {
    const result = await computeDrivingDistanceKm(
      { address: "Centurion Base" },
      { address: " centurion base " }
    );

    assert.deepEqual(result, {
      ok: true,
      configured: true,
      distanceKm: 0,
    });
  } finally {
    if (previousApiKey === undefined) {
      delete process.env.GOOGLE_MAPS_API_KEY;
    } else {
      process.env.GOOGLE_MAPS_API_KEY = previousApiKey;
    }
  }
});

test("computeTripDistances resolves three legs in parallel and memoizes repeated pairs", async () => {
  const previousApiKey = process.env.GOOGLE_MAPS_API_KEY;
  const previousFetch = globalThis.fetch;
  process.env.GOOGLE_MAPS_API_KEY = "test-key";
  clearDistanceCache();

  let calls = 0;
  let inFlight = 0;
  let maxInFlight = 0;

  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    calls += 1;
    inFlight += 1;
    maxInFlight = Math.max(maxInFlight, inFlight);
    const body = JSON.parse(String(init?.body ?? "{}")) as {
      origin?: { address?: string };
      destination?: { address?: string };
    };
    const origin = body.origin?.address ?? "";
    const destination = body.destination?.address ?? "";

    await Promise.resolve();
    inFlight -= 1;

    let meters = 10000;
    if (origin.includes("Pinehaven") && destination.includes("Lanseria")) {
      meters = 21000;
    } else if (destination.includes("Pinehaven")) {
      meters = 40000;
    } else if (origin.includes("Lanseria")) {
      meters = 35000;
    }

    return new Response(JSON.stringify({ routes: [{ distanceMeters: meters }] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;

  try {
    const input = {
      pickup: { address: "Pinehaven, Gauteng" },
      dropoff: { address: "Lanseria Airport" },
    };
    const result = await computeTripDistances(input);

    assert.equal(calls, 3);
    assert.equal(maxInFlight, 3);
    assert.equal(result.ok, true);
    assert.equal(result.configured, true);
    assert.equal(result.tripKm, 21);
    assert.equal(result.hubToPickupKm, 40);
    assert.equal(result.dropoffToHubKm, 35);
    assert.equal(result.needsManualConfirmation, false);

    const repeated = await computeTripDistances(input);
    assert.equal(repeated.tripKm, 21);
    assert.equal(calls, 3);
  } finally {
    clearDistanceCache();
    globalThis.fetch = previousFetch;
    if (previousApiKey === undefined) delete process.env.GOOGLE_MAPS_API_KEY;
    else process.env.GOOGLE_MAPS_API_KEY = previousApiKey;
  }
});

test("computeTripDistances flags missing hub legs for manual confirmation", async () => {
  const previousApiKey = process.env.GOOGLE_MAPS_API_KEY;
  const previousFetch = globalThis.fetch;
  process.env.GOOGLE_MAPS_API_KEY = "test-key";
  clearDistanceCache();

  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as {
      origin?: { address?: string };
      destination?: { address?: string };
    };
    const origin = body.origin?.address ?? "";
    const destination = body.destination?.address ?? "";

    if (origin.includes("Centurion") && destination.includes("Pinehaven")) {
      return new Response(
        JSON.stringify({ error: { message: "Hub route unavailable" } }),
        { status: 500, headers: { "Content-Type": "application/json" } }
      );
    }

    const meters = origin.includes("Pinehaven") ? 21000 : 35000;
    return new Response(JSON.stringify({ routes: [{ distanceMeters: meters }] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;

  try {
    const result = await computeTripDistances({
      pickup: { address: "Pinehaven, Gauteng" },
      dropoff: { address: "Lanseria Airport" },
    });

    assert.equal(result.ok, true);
    assert.equal(result.tripKm, 21);
    assert.equal(result.hubToPickupKm, undefined);
    assert.equal(result.dropoffToHubKm, 35);
    assert.equal(result.needsManualConfirmation, true);
    assert.match(result.error ?? "", /manual route confirmation/i);
  } finally {
    clearDistanceCache();
    globalThis.fetch = previousFetch;
    if (previousApiKey === undefined) delete process.env.GOOGLE_MAPS_API_KEY;
    else process.env.GOOGLE_MAPS_API_KEY = previousApiKey;
  }
});
