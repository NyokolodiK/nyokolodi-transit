import test from "node:test";
import assert from "node:assert/strict";
import { computeDrivingDistanceKm } from "./distance";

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
