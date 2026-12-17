import test from "node:test";
import assert from "node:assert/strict";
import { resolveFare } from "./booking";
import { getRoute } from "./routes";
import {
  calculateTransferFare,
  formatZAR,
  INTERCITY_SURCHARGE,
  VEHICLES,
} from "./rates";

test("fleet rates preserve the advertised per-kilometre prices", () => {
  assert.equal(VEHICLES.sedan.ratePerKm, 11.5);
  assert.equal(VEHICLES["h6-gt"].ratePerKm, 14);
  assert.equal(formatZAR(VEHICLES.sedan.ratePerKm), "R 11.50");
  assert.equal(calculateTransferFare({ distanceKm: 40, vehicle: "sedan" }).total, 460);
  assert.equal(calculateTransferFare({ distanceKm: 40, vehicle: "h6-gt" }).total, 560);
});

test("intercity booking applies the fixed and per-kilometre fee", () => {
  const selectedIntercityFare = resolveFare({
    service: "intercity",
    vehicle: "sedan",
    pickup: "Unlisted town",
    dropoff: "Another town",
    distanceKm: "100",
    charterHours: "4",
    pickupTime: "10:00",
  });
  const crossRegionFare = resolveFare({
    service: "airport",
    vehicle: "sedan",
    pickup: "Centurion",
    dropoff: "Sun City",
    distanceKm: "100",
    charterHours: "4",
    pickupTime: "10:00",
  });

  assert.equal(INTERCITY_SURCHARGE.fixedFee, 50);
  assert.equal(INTERCITY_SURCHARGE.perKm, 0.5);
  assert.equal(selectedIntercityFare.total, 1250);
  assert.match(selectedIntercityFare.explanation, /intercity fee/);
  assert.equal(crossRegionFare.total, 1250);
});

test("known cross-region routes include the intercity fee in route estimates", () => {
  const route = getRoute("centurion-to-sun-city");
  assert.ok(route);
  assert.ok(route && route.sedan.total > route.distanceKm * VEHICLES.sedan.ratePerKm);
  assert.ok(route && route.h6gt.total > route.distanceKm * VEHICLES["h6-gt"].ratePerKm);
});
