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

test("positioning kilometres receive the 45% discount while trip kilometres stay full rate", () => {
  const sedanFare = calculateTransferFare({
    distanceKm: 120,
    deadheadDistanceKm: 20,
    vehicle: "sedan",
  });
  const h6Fare = calculateTransferFare({
    distanceKm: 120,
    deadheadDistanceKm: 20,
    vehicle: "h6-gt",
  });

  assert.equal(sedanFare.distanceCharge, 1276.5);
  assert.equal(sedanFare.deadheadDistanceKm, 20);
  assert.equal(h6Fare.distanceCharge, 1554);
});

test("booking fare preview applies the positioning discount without exposing it in the quote breakdown", () => {
  const fare = resolveFare({
    service: "airport",
    vehicle: "sedan",
    pickup: "Hammanskraal",
    dropoff: "OR Tambo",
    distanceKm: "100",
    deadheadDistanceKm: "20",
    charterHours: "4",
    pickupTime: "10:00",
  });

  assert.equal(fare.distanceKm, 120);
  assert.equal(fare.total, 1276.5);
  assert.equal(fare.explanation, "100 km trip");
  assert.doesNotMatch(fare.explanation, /positioning|discount/i);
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

test("route fares include Centurion-to-pickup distance", () => {
  const fromBase = getRoute("centurion-to-or-tambo-airport");
  const fromAirport = getRoute("or-tambo-airport-to-centurion");

  assert.ok(fromBase && fromAirport);
  assert.equal(fromBase.deadheadDistanceKm, 0);
  assert.equal(fromBase.chargeableDistanceKm, fromBase.distanceKm);
  assert.ok(fromAirport.deadheadDistanceKm > 0);
  assert.equal(
    fromAirport.chargeableDistanceKm,
    fromAirport.distanceKm + fromAirport.deadheadDistanceKm
  );
  assert.equal(
    fromAirport.sedan.total,
    calculateTransferFare({
      distanceKm: fromAirport.chargeableDistanceKm,
      deadheadDistanceKm: fromAirport.deadheadDistanceKm,
      vehicle: "sedan",
    }).total
  );
});
