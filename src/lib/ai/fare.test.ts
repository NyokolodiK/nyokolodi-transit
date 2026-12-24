import test from "node:test";
import assert from "node:assert/strict";
import {
  estimateDirectiveFare,
  findRouteForTrip,
  normalizeVehicleId,
} from "./fare";

test("findRouteForTrip matches known locations by partial name", () => {
  const route = findRouteForTrip("Centurion", "OR Tambo");
  assert.ok(route);
  assert.equal(route?.slug, "centurion-to-or-tambo-airport");
});

test("findRouteForTrip returns null for unknown places", () => {
  assert.equal(findRouteForTrip("Somewhere", "Elsewhere"), null);
  assert.equal(findRouteForTrip("", "OR Tambo"), null);
});

test("estimateDirectiveFare prices a known airport corridor route", () => {
  const estimate = estimateDirectiveFare({
    kind: "booking",
    service: "Airport Transfer",
    pickup: "Centurion",
    dropoff: "OR Tambo Airport (JNB)",
    time: "10:00",
    vehicle: "sedan",
  });

  assert.ok(estimate);
  assert.ok((estimate?.distanceKm ?? 0) > 0);
  assert.equal(estimate?.total, 590);
  assert.equal(estimate?.display, "R 590");
  assert.match(estimate?.explanation ?? "", /Fixed airport fare/);
  assert.match(estimate?.explanation ?? "", /tolls included/);
});

test("estimateDirectiveFare includes inbound out-of-zone pickup cost without exposing it in the explanation", () => {
  const route = findRouteForTrip("OR Tambo", "Centurion");
  const estimate = estimateDirectiveFare({
    kind: "booking",
    pickup: "OR Tambo",
    dropoff: "Centurion",
    time: "10:00",
    vehicle: "sedan",
  });

  assert.ok(route && estimate);
  assert.equal(estimate?.distanceKm, route?.chargeableDistanceKm);
  assert.equal(estimate?.total, 730);
  assert.equal(estimate?.explanation, "Fixed airport fare · tolls included");
  assert.doesNotMatch(
    estimate?.explanation ?? "",
    /positioning|Centurion to pickup|discount|approach/i
  );
});

test("estimateDirectiveFare applies the after-hours surcharge", () => {
  const day = estimateDirectiveFare({
    kind: "booking",
    pickup: "Centurion",
    dropoff: "OR Tambo",
    time: "10:00",
  });
  const night = estimateDirectiveFare({
    kind: "booking",
    pickup: "Centurion",
    dropoff: "OR Tambo",
    time: "23:00",
  });

  assert.ok(day && night);
  assert.equal(day?.total, 590);
  assert.equal(night?.total, 680);
  assert.ok((night?.total ?? 0) > (day?.total ?? 0));
});

test("estimateDirectiveFare bills charter services by the hour", () => {
  const estimate = estimateDirectiveFare({
    kind: "booking",
    service: "Day Charter",
    pickup: "Centurion",
    dropoff: "Centurion",
  });

  assert.equal(estimate?.hours, 2);
  assert.equal(estimate?.total, 800);
});

test("estimateDirectiveFare returns null when the route is unknown", () => {
  assert.equal(
    estimateDirectiveFare({
      kind: "booking",
      pickup: "Nowhere",
      dropoff: "Anywhere",
    }),
    null
  );
});

test("estimateDirectiveFare ignores quote directives", () => {
  assert.equal(
    estimateDirectiveFare({ kind: "quote", companyName: "Acme" }),
    null
  );
});

test("normalizeVehicleId maps fleet names to their vehicle tier IDs", () => {
  assert.equal(normalizeVehicleId("Group Shuttle (Minibus)"), "group_shuttle");
  assert.equal(normalizeVehicleId("Haval H6 GT"), "haval_h6_gt");
  assert.equal(normalizeVehicleId("Suzuki Dzire"), "suzuki_dzire");
  assert.equal(normalizeVehicleId("sedan"), "suzuki_dzire");
  assert.equal(normalizeVehicleId(undefined), "suzuki_dzire");
});

test("estimateDirectiveFare prices long one-way custom trips with the H6 GT rate and empty return", () => {
  const estimate = estimateDirectiveFare({
    kind: "booking",
    service: "Intercity Transfer",
    pickup: "Centurion",
    dropoff: "Sun City",
    vehicle: "Haval H6 GT",
    time: "10:00",
  });

  assert.ok(estimate);
  assert.equal(estimate?.total, 3740);
  assert.equal(estimate?.explanation, "161 km trip");
  assert.doesNotMatch(estimate?.explanation ?? "", /intercity fee|empty return/i);
});
