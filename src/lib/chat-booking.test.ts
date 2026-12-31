import test from "node:test";
import assert from "node:assert/strict";
import { normalizeService } from "./booking";
import {
  buildChatBookingPayload,
  createChatBookingDraft,
  draftFromDirective,
  draftFromPrefill,
  resolveChatBookingFare,
  resolveKnownRouteDistance,
  validateChatBookingDraft,
} from "./chat-booking";
import { findRouteForTrip } from "./routes";
import type { BookingDirective } from "./ai/protocol";

const BOOKING_DIRECTIVE: BookingDirective = {
  kind: "booking",
  service: "Intercity Transfer",
  pickup: "Centurion",
  dropoff: "Durban",
  date: "2025-03-03",
  time: "12:00",
  passengers: 2,
  luggage: 2,
  vehicle: "sedan",
  paymentMethod: "cash",
  flightNumber: "FA 102",
  name: "Sipho Ndlovu",
  phone: "082 123 4567",
  email: "sipho@example.co.za",
};

test("normalizeService recognises booking service labels as well as ids", () => {
  assert.equal(normalizeService("Airport Transfer"), "airport");
  assert.equal(normalizeService("Corporate Shuttle"), "corporate");
  assert.equal(normalizeService("Intercity Transfer"), "intercity");
  assert.equal(normalizeService("Day Charter"), "hourly");
  assert.equal(normalizeService("intercity"), "intercity");
  assert.equal(normalizeService("something else"), "airport");
});

test("draftFromDirective maps AI directive fields to an editable draft", () => {
  const draft = draftFromDirective(BOOKING_DIRECTIVE);

  assert.equal(draft.service, "intercity");
  assert.equal(draft.pickup, "Centurion");
  assert.equal(draft.dropoff, "Durban");
  assert.equal(draft.passengers, "2");
  assert.equal(draft.luggage, "2");
  assert.equal(draft.vehicle, "suzuki-dzire");
  assert.equal(draft.paymentMethod, "cash");
  assert.equal(draft.name, "Sipho Ndlovu");
  assert.equal(draft.flightNumber, "FA 102");
});

test("draftFromPrefill seeds route and fleet deep links safely", () => {
  const draft = draftFromPrefill({
    service: "intercity",
    pickup: "Centurion",
    dropoff: "OR Tambo Airport (JNB)",
    vehicle: "haval-h6-gt",
  });

  assert.equal(draft.service, "intercity");
  assert.equal(draft.pickup, "Centurion");
  assert.equal(draft.dropoff, "OR Tambo Airport (JNB)");
  assert.equal(draft.vehicle, "haval-h6-gt");
  assert.equal(draft.pickupTime, "09:00");
  assert.equal(draft.paymentMethod, "eft");

  const unavailable = draftFromPrefill({ vehicle: "group-shuttle" });
  assert.equal(unavailable.vehicle, "suzuki-dzire");
});

test("resolveKnownRouteDistance falls back to published route distances only", () => {
  const expected = findRouteForTrip("Centurion", "OR Tambo Airport (JNB)");
  assert.ok(expected);

  const resolved = resolveKnownRouteDistance(
    "Centurion",
    "OR Tambo Airport (JNB)"
  );
  assert.deepEqual(resolved, {
    distanceKm: String(expected?.distanceKm),
    hubToPickupKm: String(expected?.hubToPickupKm),
    dropoffToHubKm: String(expected?.dropoffToHubKm),
  });

  assert.equal(
    resolveKnownRouteDistance(
      "12 Custom Street, Nowhere",
      "99 Unknown Avenue, Somewhere"
    ),
    null
  );
});

test("validateChatBookingDraft flags missing trip, contact and distance details", () => {
  const errors = validateChatBookingDraft(createChatBookingDraft());

  assert.ok(errors.pickup);
  assert.ok(errors.dropoff);
  assert.ok(errors.pickupDate);
  assert.ok(errors.distanceKm);
  assert.ok(errors.name);
  assert.ok(errors.phone);
  assert.equal(errors.email, undefined);

  const badEmail = validateChatBookingDraft(
    createChatBookingDraft({
      pickup: "Centurion",
      dropoff: "Sandton",
      pickupDate: "2025-03-03",
      distanceKm: "45",
      name: "Sipho",
      phone: "0821234567",
      email: "not-an-email",
    })
  );
  assert.ok(badEmail.email);
  assert.equal(badEmail.distanceKm, undefined);
});

test("resolveChatBookingFare applies long-distance, after-hours and round-trip pricing", () => {
  const base = createChatBookingDraft({
    service: "intercity",
    pickup: "Centurion",
    dropoff: "Durban",
    pickupDate: "2025-03-03",
    pickupTime: "12:00",
    distanceKm: "399",
    hubToPickupKm: "0",
    dropoffToHubKm: "0",
  });

  const baseFare = resolveChatBookingFare(base);
  assert.equal(baseFare?.total, 4720);
  assert.equal(baseFare?.pricingMode, "distance");
  assert.equal(baseFare?.tripCost, 4000.8);
  assert.equal(baseFare?.emptyReturnFee, 720.14);
  assert.equal(baseFare?.deadheadFee, 0);

  const h6 = resolveChatBookingFare({ ...base, vehicle: "haval-h6-gt" });
  assert.equal(h6?.total, 5890);

  const afterHours = resolveChatBookingFare({ ...base, pickupTime: "23:00" });
  assert.ok((afterHours?.total ?? 0) > 4720);
  assert.equal(afterHours?.afterHoursFee, 120);
  assert.match(afterHours?.explanation ?? "", /after-hours/);

  const roundTrip = resolveChatBookingFare(
    createChatBookingDraft({
      service: "intercity",
      pickup: "Centurion",
      dropoff: "Sandton",
      pickupDate: "2025-03-03",
      pickupTime: "12:00",
      distanceKm: "45",
      hubToPickupKm: "20",
      dropoffToHubKm: "20",
      isRoundTrip: true,
    })
  );
  const oneWay = resolveChatBookingFare(
    createChatBookingDraft({
      service: "intercity",
      pickup: "Centurion",
      dropoff: "Sandton",
      pickupDate: "2025-03-03",
      pickupTime: "12:00",
      distanceKm: "45",
      hubToPickupKm: "20",
      dropoffToHubKm: "20",
    })
  );
  assert.ok((roundTrip?.total ?? 0) > (oneWay?.total ?? 0));
  assert.match(roundTrip?.explanation ?? "", /return trip/);
});

test("resolveChatBookingFare returns null until distance or charter hours are set", () => {
  assert.equal(resolveChatBookingFare(createChatBookingDraft()), null);
  const charter = resolveChatBookingFare(
    createChatBookingDraft({ service: "hourly", charterHours: "4" })
  );
  assert.equal(charter?.isCharter, true);
  assert.equal(charter?.total, 1600);
});

test("buildChatBookingPayload mirrors the booking form payload", () => {
  const draft = draftFromDirective(BOOKING_DIRECTIVE);
  draft.distanceKm = "399";
  draft.hubToPickupKm = "0";
  draft.dropoffToHubKm = "0";
  const fare = resolveChatBookingFare(draft);
  assert.ok(fare);

  const payload = buildChatBookingPayload(draft, fare!, "NYO-123456");

  assert.equal(payload.type, "booking");
  assert.equal(payload.reference, "NYO-123456");
  assert.equal(payload.service, "Intercity Transfer");
  assert.equal(payload.fare, "R 4 720");
  assert.equal(payload.flightNumber, undefined);
  assert.equal(payload.tripDistanceKm, 399);
  assert.equal(payload.pricingMode, "distance");
  assert.equal(payload.tripKm, 399);
  assert.equal(payload.deadheadFee, 0);
  assert.equal(payload.emptyReturnFee, 720.14);
  assert.equal(payload.total, 4720);
  assert.ok(payload.lineItems && payload.lineItems.length > 0);
  assert.equal(payload.paymentMethod, "cash");
});
