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

test("estimateDirectiveFare prices a known transfer route", () => {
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
  assert.ok((estimate?.total ?? 0) >= 350);
  assert.match(estimate?.display ?? "", /^R /);
});

test("estimateDirectiveFare includes Centurion-to-pickup distance without exposing it in the quote breakdown", () => {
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
  assert.equal(estimate?.explanation, `${route?.distanceKm} km trip`);
  assert.doesNotMatch(
    estimate?.explanation ?? "",
    /positioning|Centurion to pickup|discount/i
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

test("normalizeVehicleId maps fleet names to their vehicle IDs", () => {
  assert.equal(normalizeVehicleId("Group Shuttle (Minibus)"), "minibus");
  assert.equal(normalizeVehicleId("Haval H6 GT"), "h6-gt");
  assert.equal(normalizeVehicleId("Suzuki Dzire"), "sedan");
  assert.equal(normalizeVehicleId(undefined), "sedan");
});

test("estimateDirectiveFare includes the intercity fee and H6 GT rate", () => {
  const estimate = estimateDirectiveFare({
    kind: "booking",
    service: "Intercity Transfer",
    pickup: "Centurion",
    dropoff: "Sun City",
    vehicle: "Haval H6 GT",
    time: "10:00",
  });

  assert.ok(estimate);
  assert.match(estimate?.explanation ?? "", /intercity fee/);
  assert.ok((estimate?.total ?? 0) > (estimate?.distanceKm ?? 0) * 14);
});
