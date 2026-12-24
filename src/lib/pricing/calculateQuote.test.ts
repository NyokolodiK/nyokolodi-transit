import test from "node:test";
import assert from "node:assert/strict";
import {
  PRICING_CONFIG,
  VEHICLE_TIERS,
  calculateCharterFare,
  calculateQuote,
  formatCustomerExplanation,
  formatInternalBreakdown,
  formatZAR,
  type QuoteInput,
} from "./index";

/** Monday daytime in SAST, not a public holiday or peak festive date. */
const DAYTIME = "2025-03-03T12:00:00+02:00";

function quote(overrides: Partial<QuoteInput> = {}) {
  return calculateQuote({
    vehicle: "suzuki_dzire",
    tripDistanceKm: 40,
    pickupDateTime: DAYTIME,
    ...overrides,
  });
}

test("vehicle tiers expose the configured rates, minimums and charter rates", () => {
  assert.equal(VEHICLE_TIERS.suzuki_dzire.baseRatePerKm, 12.5);
  assert.equal(VEHICLE_TIERS.suzuki_dzire.longDistanceRatePerKm, 9.2);
  assert.equal(VEHICLE_TIERS.suzuki_dzire.minFare, 400);
  assert.equal(VEHICLE_TIERS.suzuki_dzire.minFareCoversKm, 32);
  assert.equal(VEHICLE_TIERS.haval_h6_gt.baseRatePerKm, 15.5);
  assert.equal(VEHICLE_TIERS.haval_h6_gt.longDistanceRatePerKm, 11.5);
  assert.equal(VEHICLE_TIERS.haval_h6_gt.minFare, 650);
  assert.equal(VEHICLE_TIERS.haval_h6_gt.minFareCoversKm, 42);
  assert.equal(VEHICLE_TIERS.group_shuttle.baseRatePerKm, 16);
  assert.equal(VEHICLE_TIERS.group_shuttle.minFare, 550);
  assert.equal(PRICING_CONFIG.freeHubRadiusKm, 20);
  assert.equal(PRICING_CONFIG.outOfZoneRatePerKm, 6.5);

  assert.equal(formatZAR(12.5), "R 12.50");
  assert.equal(formatZAR(3018.75), "R 3 018.75");
  assert.equal(formatZAR(3020), "R 3 020");
});

test("minimum fares apply to short trips", () => {
  const dzireShort = quote({ tripDistanceKm: 10 });
  assert.equal(dzireShort.baseFare, 400);
  assert.equal(dzireShort.minimumApplied, true);
  assert.equal(dzireShort.totalRoundedZar, 400);

  const dzireMid = quote({ tripDistanceKm: 40 });
  assert.equal(dzireMid.baseFare, 500);
  assert.equal(dzireMid.minimumApplied, false);
  assert.equal(dzireMid.totalRoundedZar, 500);

  const h6Short = quote({ vehicle: "haval_h6_gt", tripDistanceKm: 10 });
  assert.equal(h6Short.baseFare, 650);
  assert.equal(h6Short.minimumApplied, true);
  assert.equal(h6Short.totalRoundedZar, 650);

  const h6Mid = quote({ vehicle: "haval_h6_gt", tripDistanceKm: 50 });
  assert.equal(h6Mid.baseFare, 775);
  assert.equal(h6Mid.totalRoundedZar, 780);
  assert.equal(h6Mid.roundingAdjustment, 5);

  const groupShort = quote({
    vehicle: "group_shuttle",
    tripDistanceKm: 30,
  });
  assert.equal(groupShort.baseFare, 550);
  assert.equal(groupShort.minimumApplied, true);
  assert.equal(groupShort.totalRoundedZar, 550);
});

test("fixed airport corridors include tolls and ignore passed toll amounts", () => {
  const orTamboDzire = quote({
    corridor: "centurion_or_tambo",
    tripDistanceKm: 41,
    tollsZar: 150,
  });
  assert.equal(orTamboDzire.corridor, "centurion_or_tambo");
  assert.equal(orTamboDzire.baseFare, 590);
  assert.equal(orTamboDzire.tolls, 0);
  assert.equal(orTamboDzire.totalRoundedZar, 590);

  const orTamboH6 = quote({
    vehicle: "haval_h6_gt",
    corridor: "centurion_or_tambo",
    tripDistanceKm: 41,
  });
  assert.equal(orTamboH6.baseFare, 790);
  assert.equal(orTamboH6.totalRoundedZar, 790);

  const lanseriaDzire = quote({
    corridor: "centurion_lanseria",
    tripDistanceKm: 36,
  });
  assert.equal(lanseriaDzire.baseFare, 650);
  assert.equal(lanseriaDzire.totalRoundedZar, 650);

  const lanseriaH6 = quote({
    vehicle: "haval_h6_gt",
    corridor: "centurion_lanseria",
    tripDistanceKm: 36,
  });
  assert.equal(lanseriaH6.baseFare, 850);
  assert.equal(lanseriaH6.totalRoundedZar, 850);

  // Group shuttles are quote-only and fall back to the per-km formula.
  const groupOnCorridor = quote({
    vehicle: "group_shuttle",
    corridor: "centurion_or_tambo",
    tripDistanceKm: 45,
  });
  assert.equal(groupOnCorridor.corridor, null);
  assert.equal(groupOnCorridor.baseFare, 720);
  assert.equal(groupOnCorridor.totalRoundedZar, 720);
});

test("out-of-zone pickups are charged only beyond the 20 km hub radius", () => {
  const withinHub = quote({
    corridor: "centurion_or_tambo",
    tripDistanceKm: 41,
    approachDistanceKm: 20,
  });
  assert.equal(withinHub.positioningFee, 0);
  assert.equal(withinHub.totalRoundedZar, 590);

  const edgeOfZone = quote({
    corridor: "centurion_or_tambo",
    tripDistanceKm: 41,
    approachDistanceKm: 25,
  });
  assert.equal(edgeOfZone.positioningFee, 32.5);
  assert.equal(edgeOfZone.subtotal, 622.5);
  assert.equal(edgeOfZone.totalRoundedZar, 620);

  // Inbound airport pickups outside the hub still carry the approach guardrail.
  const inbound = quote({
    corridor: "centurion_or_tambo",
    tripDistanceKm: 41,
    approachDistanceKm: 41,
  });
  assert.equal(inbound.positioningFee, 136.5);
  assert.equal(inbound.subtotal, 726.5);
  assert.equal(inbound.totalRoundedZar, 730);
  assert.equal(inbound.roundingAdjustment, 3.5);
});

test("long-distance rates apply beyond 100 km and stay continuous", () => {
  const atThreshold = quote({ tripDistanceKm: 100 });
  assert.equal(atThreshold.baseFare, 1250);
  assert.equal(atThreshold.longDistanceApplied, false);
  assert.equal(atThreshold.emptyReturnFee, 0);
  assert.equal(atThreshold.totalRoundedZar, 1250);

  const justOverThreshold = quote({ tripDistanceKm: 101 });
  assert.equal(justOverThreshold.longDistanceApplied, true);
  assert.equal(justOverThreshold.baseFare, 1259.2);
  assert.equal(justOverThreshold.totalRoundedZar, 1260);

  const dzire120 = quote({ tripDistanceKm: 120 });
  assert.equal(dzire120.baseFare, 1434);
  assert.equal(dzire120.emptyReturnFee, 0);
  assert.equal(dzire120.totalRoundedZar, 1430);

  const dzire200 = quote({ tripDistanceKm: 200 });
  assert.equal(dzire200.baseFare, 2170);
  assert.equal(dzire200.emptyReturnFee, 0);
  assert.equal(dzire200.totalRoundedZar, 2170);

  const dzire200WithTolls = quote({ tripDistanceKm: 200, tollsZar: 150 });
  assert.equal(dzire200WithTolls.tolls, 150);
  assert.equal(dzire200WithTolls.subtotal, 2320);
  assert.equal(dzire200WithTolls.totalRoundedZar, 2320);

  const h6200 = quote({ vehicle: "haval_h6_gt", tripDistanceKm: 200 });
  assert.equal(h6200.baseFare, 2700);
  assert.equal(h6200.emptyReturnFee, 0);
  assert.equal(h6200.totalRoundedZar, 2700);

  const dzire399 = quote({ tripDistanceKm: 399 });
  assert.equal(dzire399.longDistanceApplied, true);
  assert.equal(dzire399.baseFare, 4000.8);
  assert.equal(dzire399.emptyReturnFee, 0);
  assert.equal(dzire399.totalRoundedZar, 4000);

  const h6399 = quote({ vehicle: "haval_h6_gt", tripDistanceKm: 399 });
  assert.equal(h6399.longDistanceApplied, true);
  assert.equal(h6399.baseFare, 4988.5);
  assert.equal(h6399.totalRoundedZar, 4990);

  const dzire399WithTolls = quote({ tripDistanceKm: 399, tollsZar: 150 });
  assert.equal(dzire399WithTolls.subtotal, 4150.8);
  assert.equal(dzire399WithTolls.totalRoundedZar, 4150);

  const dzire500 = quote({ tripDistanceKm: 500 });
  assert.equal(dzire500.baseFare, 4930);
  assert.equal(dzire500.totalRoundedZar, 4930);

  // Group shuttle is quote-only and keeps empty-return recovery beyond 100 km.
  const group200 = quote({ vehicle: "group_shuttle", tripDistanceKm: 200 });
  assert.equal(group200.baseFare, 3200);
  assert.equal(group200.longDistanceApplied, false);
  assert.equal(group200.emptyReturnFee, 1600);
  assert.equal(group200.totalRoundedZar, 4800);

  // Corridors and return loads do not carry an empty-return fee.
  assert.equal(
    quote({
      corridor: "centurion_or_tambo",
      tripDistanceKm: 200,
    }).emptyReturnFee,
    0
  );
  assert.equal(
    quote({ tripDistanceKm: 200, hasReturnLoad: true }).baseFare,
    2170
  );
});

test("return trips discount only the return leg and respect the minimum fare", () => {
  const corridorRoundTrip = quote({
    corridor: "centurion_or_tambo",
    tripDistanceKm: 41,
    isRoundTrip: true,
  });
  assert.equal(corridorRoundTrip.baseFare, 1180);
  assert.equal(corridorRoundTrip.returnDiscount, 59);
  assert.equal(corridorRoundTrip.subtotal, 1121);
  assert.equal(corridorRoundTrip.totalRoundedZar, 1120);
  assert.equal(corridorRoundTrip.roundingAdjustment, -1);

  const h6CorridorRoundTrip = quote({
    vehicle: "haval_h6_gt",
    corridor: "centurion_lanseria",
    tripDistanceKm: 36,
    isRoundTrip: true,
  });
  assert.equal(h6CorridorRoundTrip.baseFare, 1700);
  assert.equal(h6CorridorRoundTrip.returnDiscount, 85);
  assert.equal(h6CorridorRoundTrip.totalRoundedZar, 1620);

  const customRoundTrip = quote({ tripDistanceKm: 40, isRoundTrip: true });
  assert.equal(customRoundTrip.baseFare, 1000);
  assert.equal(customRoundTrip.returnDiscount, 50);
  assert.equal(customRoundTrip.totalRoundedZar, 950);

  // A leg already on the minimum fare cannot be discounted below the floor.
  const minimumRoundTrip = quote({ tripDistanceKm: 10, isRoundTrip: true });
  assert.equal(minimumRoundTrip.baseFare, 800);
  assert.equal(minimumRoundTrip.returnDiscount, 0);
  assert.equal(minimumRoundTrip.totalRoundedZar, 800);

  const h6JustOverMinimum = quote({
    vehicle: "haval_h6_gt",
    tripDistanceKm: 42,
    isRoundTrip: true,
  });
  assert.equal(h6JustOverMinimum.baseFare, 1302);
  assert.equal(h6JustOverMinimum.returnDiscount, 1);
  assert.equal(h6JustOverMinimum.totalRoundedZar, 1300);

  const longHaulRoundTrip = quote({
    tripDistanceKm: 399,
    isRoundTrip: true,
  });
  assert.equal(longHaulRoundTrip.baseFare, 8001.6);
  assert.equal(longHaulRoundTrip.returnDiscount, 400.08);
  assert.equal(longHaulRoundTrip.subtotal, 7601.52);
  assert.equal(longHaulRoundTrip.totalRoundedZar, 7600);
});

test("wait-and-return is only recognised from 2 hours and bills waiting from minute one", () => {
  const genuine = quote({ tripDistanceKm: 120, waitAndReturnHours: 2 });
  assert.equal(genuine.baseFare, 2868);
  assert.equal(genuine.returnDiscount, 143.4);
  assert.equal(genuine.emptyReturnFee, 0);
  assert.equal(genuine.waitingFee, 400); // 120 min = four 30-min blocks
  assert.equal(genuine.subtotal, 3124.6);
  assert.equal(genuine.totalRoundedZar, 3120);

  const genuineWithExtraWait = quote({
    tripDistanceKm: 120,
    waitAndReturnHours: 2,
    waitingMinutes: 30,
  });
  assert.equal(genuineWithExtraWait.waitingFee, 500);
  assert.equal(genuineWithExtraWait.totalRoundedZar, 3220);

  // Short waits are treated as one-way trips, not wait-and-return jobs.
  for (const wait of [0.5, 1.5]) {
    const shortWait = quote({
      tripDistanceKm: 120,
      waitAndReturnHours: wait,
    });
    assert.equal(shortWait.baseFare, 1434);
    assert.equal(shortWait.returnDiscount, 0);
    assert.equal(shortWait.waitingFee, 0);
    assert.equal(shortWait.totalRoundedZar, 1430);
  }

  // For quote-only group shuttles, a short wait cannot dodge the empty-return fee.
  const groupShortWait = quote({
    vehicle: "group_shuttle",
    tripDistanceKm: 120,
    waitAndReturnHours: 0.5,
  });
  assert.equal(groupShortWait.baseFare, 1920);
  assert.equal(groupShortWait.emptyReturnFee, 960);
  assert.equal(groupShortWait.totalRoundedZar, 2880);

  const groupGenuine = quote({
    vehicle: "group_shuttle",
    tripDistanceKm: 120,
    waitAndReturnHours: 2,
  });
  assert.equal(groupGenuine.baseFare, 3840);
  assert.equal(groupGenuine.returnDiscount, 192);
  assert.equal(groupGenuine.emptyReturnFee, 0);
  assert.equal(groupGenuine.waitingFee, 400);
  assert.equal(groupGenuine.totalRoundedZar, 4050);
});

test("waiting is billed per started 30-minute block after the free allowance", () => {
  assert.equal(quote({ waitingMinutes: 30 }).waitingFee, 0);
  assert.equal(quote({ waitingMinutes: 31 }).waitingFee, 100);
  assert.equal(quote({ waitingMinutes: 60 }).waitingFee, 100);
  assert.equal(quote({ waitingMinutes: 61 }).waitingFee, 200);
  assert.equal(quote({ waitingMinutes: 90 }).waitingFee, 200);

  assert.equal(
    quote({ waitingMinutes: 45, isAirportArrival: true }).waitingFee,
    0
  );
  assert.equal(
    quote({ waitingMinutes: 46, isAirportArrival: true }).waitingFee,
    100
  );
  assert.equal(
    quote({ waitingMinutes: 76, isAirportArrival: true }).waitingFee,
    200
  );

  const withWaiting = quote({ waitingMinutes: 31 });
  assert.equal(withWaiting.subtotal, 600);
  assert.equal(withWaiting.totalRoundedZar, 600);
});

test("after-hours surcharge runs 20:00-05:30 SAST and is capped on corridors", () => {
  const daytime = quote({ pickupDateTime: "2025-03-03T12:00:00+02:00" });
  assert.equal(daytime.surchargeType, "none");
  assert.equal(daytime.afterHoursSurcharge, 0);
  assert.equal(daytime.totalRoundedZar, 500);

  assert.equal(quote({ pickupDateTime: "2025-03-03T19:59:00+02:00" }).totalRoundedZar, 500);

  const atStart = quote({ pickupDateTime: "2025-03-03T20:00:00+02:00" });
  assert.equal(atStart.isAfterHours, true);
  assert.equal(atStart.surchargeType, "after-hours");
  assert.equal(atStart.afterHoursSurcharge, 75);
  assert.equal(atStart.subtotal, 575);
  assert.equal(atStart.totalRoundedZar, 580);

  assert.equal(quote({ pickupDateTime: "2025-03-03T23:00:00+02:00" }).isAfterHours, true);
  assert.equal(quote({ pickupDateTime: "2025-03-03T05:29:00+02:00" }).isAfterHours, true);
  assert.equal(quote({ pickupDateTime: "2025-03-03T05:30:00+02:00" }).isAfterHours, false);

  // Offset-less strings and UTC offsets are interpreted in SAST.
  assert.equal(quote({ pickupDateTime: "2025-03-03T20:00" }).isAfterHours, true);
  assert.equal(
    quote({ pickupDateTime: "2025-03-03T18:30:00Z" }).isAfterHours,
    true
  );
  assert.equal(
    quote({ pickupDateTime: "2025-03-03T17:30:00Z" }).isAfterHours,
    false
  );
  assert.equal(
    quote({ pickupDateTime: "2025-03-03T18:30" }).isAfterHours,
    false
  );

  // Corridor after-hours surcharge is capped at R120.
  const capped = quote({
    vehicle: "haval_h6_gt",
    corridor: "centurion_or_tambo",
    tripDistanceKm: 41,
    approachDistanceKm: 41,
    pickupDateTime: "2025-03-03T20:00:00+02:00",
  });
  assert.equal(capped.positioningFee, 136.5);
  assert.equal(capped.afterHoursSurcharge, 120);
  assert.equal(capped.surchargeRate, 0.15);
  assert.equal(capped.subtotal, 1046.5);
  assert.equal(capped.totalRoundedZar, 1050);

  // The cap applies only to after-hours, never to holiday or festive rates.
  const holidayCorridor = quote({
    vehicle: "haval_h6_gt",
    corridor: "centurion_or_tambo",
    tripDistanceKm: 41,
    approachDistanceKm: 41,
    pickupDateTime: "2025-04-27T12:00:00+02:00",
  });
  assert.equal(holidayCorridor.surchargeType, "public-holiday");
  assert.equal(holidayCorridor.holidaySurcharge, 231.63);
  assert.equal(holidayCorridor.afterHoursSurcharge, 0);
  assert.equal(holidayCorridor.totalRoundedZar, 1160);
});

test("time surcharges never compound - only the highest single surcharge applies", () => {
  const holiday = quote({ pickupDateTime: "2025-04-27T12:00:00+02:00" });
  assert.equal(holiday.surchargeType, "public-holiday");
  assert.equal(holiday.holidaySurcharge, 125);
  assert.equal(holiday.afterHoursSurcharge, 0);
  assert.equal(holiday.totalRoundedZar, 630);

  const holidayAtNight = quote({
    pickupDateTime: "2025-04-27T23:00:00+02:00",
  });
  assert.equal(holidayAtNight.isAfterHours, true);
  assert.equal(holidayAtNight.surchargeType, "public-holiday");
  assert.equal(holidayAtNight.holidaySurcharge, 125);
  assert.equal(holidayAtNight.afterHoursSurcharge, 0);

  const festive = quote({ pickupDateTime: "2025-12-25T12:00:00+02:00" });
  assert.equal(festive.surchargeType, "peak-festive");
  assert.equal(festive.surchargeRate, 0.35);
  assert.equal(festive.holidaySurcharge, 175);
  assert.equal(festive.totalRoundedZar, 680);

  const festiveAtNight = quote({
    pickupDateTime: "2025-12-25T23:00:00+02:00",
  });
  assert.equal(festiveAtNight.isAfterHours, true);
  assert.equal(festiveAtNight.surchargeType, "peak-festive");
  assert.equal(festiveAtNight.holidaySurcharge, 175);
  assert.equal(festiveAtNight.afterHoursSurcharge, 0);

  for (const date of ["2025-12-26T12:00:00+02:00", "2026-01-01T12:00:00+02:00"]) {
    assert.equal(quote({ pickupDateTime: date }).surchargeType, "peak-festive");
  }
});

test("public holiday and festive surcharges use SAST dates and respect overrides", () => {
  // Observed Monday after a Sunday holiday.
  assert.equal(
    quote({ pickupDateTime: "2025-04-28T12:00:00+02:00" }).holidaySurcharge,
    125
  );
  // Women's Day 2026 (Sunday) and observed Monday.
  assert.equal(
    quote({ pickupDateTime: "2026-08-09T12:00:00+02:00" }).isPublicHoliday,
    true
  );
  assert.equal(
    quote({ pickupDateTime: "2026-08-10T12:00:00+02:00" }).isPublicHoliday,
    true
  );
  assert.equal(
    quote({ pickupDateTime: "2026-04-03T12:00:00+02:00" }).isPublicHoliday,
    true
  );
  assert.equal(
    quote({ pickupDateTime: "2026-04-06T12:00:00+02:00" }).isPublicHoliday,
    true
  );

  const overrideHoliday = quote({
    pickupDateTime: DAYTIME,
    isPublicHoliday: true,
  });
  assert.equal(overrideHoliday.surchargeType, "public-holiday");
  assert.equal(overrideHoliday.holidaySurcharge, 125);

  const overrideNotHoliday = quote({
    pickupDateTime: "2025-04-27T12:00:00+02:00",
    isPublicHoliday: false,
  });
  assert.equal(overrideNotHoliday.isPublicHoliday, false);
  assert.equal(overrideNotHoliday.surchargeType, "none");
  assert.equal(overrideNotHoliday.totalRoundedZar, 500);

  const overrideFestive = quote({
    pickupDateTime: DAYTIME,
    isPeakFestive: true,
  });
  assert.equal(overrideFestive.surchargeType, "peak-festive");
  assert.equal(overrideFestive.holidaySurcharge, 175);

  const notFestiveOnChristmas = quote({
    pickupDateTime: "2025-12-25T12:00:00+02:00",
    isPeakFestive: false,
  });
  assert.equal(notFestiveOnChristmas.surchargeType, "public-holiday");
  assert.equal(notFestiveOnChristmas.holidaySurcharge, 125);
});

test("rounding applies only to the final total and is exposed as an adjustment", () => {
  const roundedUp = quote({ tripDistanceKm: 50 });
  assert.equal(roundedUp.subtotal, 625);
  assert.equal(roundedUp.totalRoundedZar, 630);
  assert.equal(roundedUp.roundingAdjustment, 5);

  const roundedDown = quote({ tripDistanceKm: 40, tollsZar: 2 });
  assert.equal(roundedDown.subtotal, 502);
  assert.equal(roundedDown.totalRoundedZar, 500);
  assert.equal(roundedDown.roundingAdjustment, -2);

  const afterHours = quote({
    tripDistanceKm: 50,
    pickupDateTime: "2025-03-03T20:00:00+02:00",
  });
  assert.equal(afterHours.baseFare, 625);
  assert.equal(afterHours.afterHoursSurcharge, 93.75);
  assert.equal(afterHours.subtotal, 718.75);
  assert.equal(afterHours.totalRoundedZar, 720);
  assert.equal(afterHours.roundingAdjustment, 1.25);
});

test("tolls pass through for custom routes and are excluded from the surcharge base", () => {
  const holidayWithTolls = quote({
    pickupDateTime: "2025-04-27T12:00:00+02:00",
    tollsZar: 150,
  });
  assert.equal(holidayWithTolls.baseFare, 500);
  assert.equal(holidayWithTolls.holidaySurcharge, 125);
  assert.equal(holidayWithTolls.tolls, 150);
  assert.equal(holidayWithTolls.subtotal, 775);
  assert.equal(holidayWithTolls.totalRoundedZar, 780);
});

test("formatted WhatsApp summary is customer-safe and all-inclusive", () => {
  const corridorQuote = quote({
    corridor: "centurion_or_tambo",
    tripDistanceKm: 41,
    approachDistanceKm: 41,
    trip: { origin: "OR Tambo Airport", destination: "Centurion" },
  });
  const corridorSummary = corridorQuote.formattedWhatsAppSummary;
  assert.match(corridorSummary, /OR Tambo Airport → Centurion/);
  assert.match(corridorSummary, /Suzuki Dzire \(Sedan\)/);
  assert.match(corridorSummary, /R 730/);
  assert.match(corridorSummary, /Includes tolls\. Parking excluded\./);
  assert.match(corridorSummary, /Estimate only — final fare confirmed by dispatch\./);
  assert.doesNotMatch(
    corridorSummary,
    /positioning|deadhead|discount|empty[- ]return|approach|surcharge/i
  );

  const customQuote = quote({
    tripDistanceKm: 200,
    tollsZar: 150,
    pickupDateTime: "2025-03-03T20:00:00+02:00",
  });
  const customSummary = customQuote.formattedWhatsAppSummary;
  assert.match(customSummary, /Tolls \(if any\) and parking excluded\./);
  assert.doesNotMatch(
    customSummary,
    /positioning|deadhead|discount|empty[- ]return|approach|surcharge/i
  );
});

test("customer explanation stays plain while internal breakdown shows components", () => {
  const corridor = quote({
    corridor: "centurion_or_tambo",
    tripDistanceKm: 41,
    approachDistanceKm: 41,
  });
  const corridorExplanation = formatCustomerExplanation(corridor);
  assert.equal(corridorExplanation, "Fixed airport fare · tolls included");
  assert.doesNotMatch(
    corridorExplanation,
    /positioning|deadhead|discount|empty[- ]return|approach/i
  );

  const longOneWay = quote({ tripDistanceKm: 200 });
  const longExplanation = formatCustomerExplanation(longOneWay);
  assert.match(longExplanation, /200 km trip/);
  assert.doesNotMatch(
    longExplanation,
    /positioning|deadhead|discount|empty[- ]return|approach|return/i
  );

  const shortcut = quote({ tripDistanceKm: 10 });
  assert.equal(
    formatCustomerExplanation(shortcut),
    "10 km trip · minimum R 400 applied"
  );

  const breakdown = formatInternalBreakdown(longOneWay);
  assert.match(breakdown, /Base fare:/);
  assert.match(breakdown, /Long-distance rate: applied beyond 100 km/);
  assert.doesNotMatch(breakdown, /One-way empty return:/);
  assert.match(breakdown, /Total: R 2 170/);

  const groupBreakdown = formatInternalBreakdown(
    quote({ vehicle: "group_shuttle", tripDistanceKm: 200 })
  );
  assert.match(groupBreakdown, /One-way empty return: R 1 600/);
  assert.match(groupBreakdown, /Total: R 4 800/);
});

test("charter pricing bills the greater of the minimum hours or rounded-up hours", () => {
  const minimum = calculateCharterFare({ hours: 1, vehicle: "suzuki_dzire" });
  assert.deepEqual(minimum, {
    hours: 1,
    billableHours: 2,
    hourlyRate: 400,
    minimumApplied: true,
    total: 800,
  });

  const partial = calculateCharterFare({ hours: 2.5, vehicle: "haval_h6_gt" });
  assert.equal(partial.billableHours, 3);
  assert.equal(partial.total, 1200);

  const group = calculateCharterFare({ hours: 2.5, vehicle: "group_shuttle" });
  assert.equal(group.hourlyRate, 500);
  assert.equal(group.total, 1500);
});

test("invalid pickup date/time input throws a RangeError", () => {
  for (const invalid of [
    "",
    "not-a-date",
    "2026-02-30T10:00:00+02:00",
    "2026-13-01T10:00:00+02:00",
    "2026-01-01T25:00:00+02:00",
    "2026-01-01T10:60:00+02:00",
  ]) {
    assert.throws(
      () => quote({ pickupDateTime: invalid }),
      RangeError,
      `expected "${invalid}" to be rejected`
    );
  }
});
