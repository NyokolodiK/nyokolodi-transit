import test from "node:test";
import assert from "node:assert/strict";
import { resolveFare } from "./booking";
import {
  detectCorridor,
  findLocationForAddress,
  findRouteForTrip,
  routesByHub,
} from "./routes";
import type { VehicleTierId } from "./pricing";

const OR_TAMBO_GOOGLE =
  "O.R. Tambo International Airport, O R Tambo Airport Rd, Kempton Park, Johannesburg, 1627, South Africa";
const LANSERIA_GOOGLE =
  "Lanseria International Airport, Lanseria, 1748, South Africa";
const CENTURION_GOOGLE = "Centurion, Gauteng, 0157, South Africa";

function googleAddressFare(
  pickup: string,
  dropoff: string,
  vehicle: VehicleTierId
) {
  const route = findRouteForTrip(pickup, dropoff);
  return resolveFare({
    service: "airport",
    vehicle,
    pickup,
    dropoff,
    hubToPickupKm:
      route !== null ? String(route.hubToPickupKm) : "",
    dropoffToHubKm:
      route !== null ? String(route.dropoffToHubKm) : "",
    distanceKm: String(route?.distanceKm ?? 45),
    charterHours: "4",
    pickupDate: "2025-03-03",
    pickupTime: "12:00",
  });
}

test("resolves Google Places airport addresses to fixed corridors", () => {
  const outbound = findRouteForTrip(CENTURION_GOOGLE, OR_TAMBO_GOOGLE);
  assert.equal(outbound?.slug, "centurion-to-or-tambo-airport");
  assert.equal(outbound?.corridor, "centurion_or_tambo");

  const inbound = findRouteForTrip(OR_TAMBO_GOOGLE, CENTURION_GOOGLE);
  assert.equal(inbound?.slug, "or-tambo-airport-to-centurion");
  assert.equal(inbound?.corridor, "centurion_or_tambo");
  assert.equal(inbound?.corridor, "centurion_or_tambo");
  assert.ok((inbound?.hubToPickupKm ?? 0) > 0);

  const lanseria = findRouteForTrip(CENTURION_GOOGLE, LANSERIA_GOOGLE);
  assert.equal(lanseria?.slug, "centurion-to-lanseria-airport");
  assert.equal(lanseria?.corridor, "centurion_lanseria");
});

test("matches airport punctuation variants and IATA codes", () => {
  assert.equal(findRouteForTrip("Centurion", "O R Tambo")?.slug, "centurion-to-or-tambo-airport");
  assert.equal(findRouteForTrip("Centurion", "JNB")?.slug, "centurion-to-or-tambo-airport");
  assert.equal(findRouteForTrip("HLA", "Centurion")?.slug, "lanseria-airport-to-centurion");
  assert.equal(
    findRouteForTrip("Centurion", "O.R. Tambo International Airport")?.slug,
    "centurion-to-or-tambo-airport"
  );
});

test("prefers specific locations when a Google address includes a parent city", () => {
  const sandton = findRouteForTrip(
    "Centurion, Gauteng, 0157, South Africa",
    "Sandton, Johannesburg, 2196, South Africa"
  );
  assert.equal(sandton?.slug, "centurion-to-sandton-cbd");

  assert.equal(
    findLocationForAddress(
      "Lanseria International Airport, Johannesburg, 1748, South Africa"
    )?.id,
    "lanseria-airport"
  );
  assert.equal(
    findLocationForAddress("OR Tambo Airport, Kempton Park, Johannesburg")?.id,
    "or-tambo-airport"
  );
});

test("does not treat generic or unknown words as a served location", () => {
  assert.equal(findLocationForAddress("Airport"), null);
  assert.equal(findRouteForTrip("Somewhere", "Elsewhere"), null);
  assert.equal(findLocationForAddress(""), null);
});

test("Google Places airport addresses receive the advertised corridor fares", () => {
  const orTamboDzire = googleAddressFare(
    CENTURION_GOOGLE,
    OR_TAMBO_GOOGLE,
    "suzuki-dzire"
  );
  assert.equal(orTamboDzire.total, 590);
  assert.equal(orTamboDzire.display, "R 590");
  assert.equal(orTamboDzire.tollsIncluded, true);

  const orTamboH6 = googleAddressFare(
    CENTURION_GOOGLE,
    OR_TAMBO_GOOGLE,
    "haval-h6-gt"
  );
  assert.equal(orTamboH6.total, 790);
  assert.equal(orTamboH6.tollsIncluded, true);

  const lanseriaDzire = googleAddressFare(
    CENTURION_GOOGLE,
    LANSERIA_GOOGLE,
    "suzuki-dzire"
  );
  assert.equal(lanseriaDzire.total, 650);

  const lanseriaH6 = googleAddressFare(
    CENTURION_GOOGLE,
    LANSERIA_GOOGLE,
    "haval-h6-gt"
  );
  assert.equal(lanseriaH6.total, 850);
});

test("detectCorridor recognises explicit zones and coordinates", () => {
  assert.equal(
    detectCorridor(
      { zone: "centurion" },
      { zone: "lanseria-airport" }
    ),
    "centurion_lanseria"
  );
  assert.equal(
    detectCorridor(
      { coordinates: { lat: -25.8603, lng: 28.1894 } },
      { coordinates: { lat: -26.1392, lng: 28.246 } }
    ),
    "centurion_or_tambo"
  );
  assert.equal(
    detectCorridor("Pinehaven", "Lanseria International Airport"),
    null
  );
  assert.equal(
    detectCorridor(
      { address: "Pretoria CBD, Gauteng" },
      { address: "OR Tambo International Airport" }
    ),
    null
  );
  // Pretoria CBD coordinates sit just outside the Centurion zone and must
  // not receive the flat Centurion airport corridor fare.
  assert.equal(
    detectCorridor(
      { coordinates: { lat: -25.7479, lng: 28.2293 } },
      { coordinates: { lat: -26.1392, lng: 28.246 } }
    ),
    null
  );
});

test("route hub grouping remains intact after corridor matching changes", () => {
  const hubs = routesByHub();
  assert.equal(hubs.length, 6);
  const centurion = hubs.find((group) => group.hub.id === "centurion");
  assert.ok(centurion);
  assert.ok(centurion!.routes.some((route) => route.corridor === "centurion_or_tambo"));
  assert.ok(centurion!.routes.some((route) => route.corridor === "centurion_lanseria"));
});
