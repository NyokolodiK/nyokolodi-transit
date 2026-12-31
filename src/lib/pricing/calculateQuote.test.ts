import test from "node:test";
import assert from "node:assert/strict";
import {
  MANUAL_CONFIRMATION_MESSAGE,
  PRICING_CONFIG,
  VEHICLE_TIERS,
  calculateCharterFare,
  calculateQuote,
  formatCustomerExplanation,
  formatInternalBreakdown,
  formatZAR,
  getDispatchHub,
  type QuoteInput,
} from "./index";

/** Monday daytime in SAST, not a configured public holiday. */
const DAYTIME = "2025-03-03T12:00:00+02:00";

function quote(overrides: Partial<QuoteInput> = {}) {
  return calculateQuote({
    vehicle: "suzuki-dzire",
    tripKm: 40,
    hubToPickupKm: 20,
    dropoffToHubKm: 20,
    pickupDateTime: DAYTIME,
    ...overrides,
  });
}

test("pricing config centralises vehicle rates, hub settings and rules", () => {
  assert.equal(VEHICLE_TIERS["suzuki-dzire"].ratePerKm, 12.5);
  assert.equal(VEHICLE_TIERS["suzuki-dzire"].baseRatePerKm, 12.5);
  assert.equal(VEHICLE_TIERS["suzuki-dzire"].longDistanceRatePerKm, 9.2);
  assert.equal(VEHICLE_TIERS["suzuki-dzire"].minFare, 400);
  assert.equal(VEHICLE_TIERS["haval-h6-gt"].ratePerKm, 15.5);
  assert.equal(VEHICLE_TIERS["haval-h6-gt"].baseRatePerKm, 15.5);
  assert.equal(VEHICLE_TIERS["haval-h6-gt"].longDistanceRatePerKm, 11.5);
  assert.equal(VEHICLE_TIERS["haval-h6-gt"].minFare, 650);

  assert.equal(PRICING_CONFIG.freeHubRadiusKm, 20);
  assert.equal(PRICING_CONFIG.deadheadRatePerKm, 5);
  assert.equal(PRICING_CONFIG.deadheadCapZar, 250);
  assert.equal(PRICING_CONFIG.longDistanceThresholdKm, 100);
  assert.equal(PRICING_CONFIG.emptyReturnMultiplier, 0.18);
  assert.equal(PRICING_CONFIG.emptyReturnEnabled, true);
  assert.equal(PRICING_CONFIG.afterHoursPercent, 15);
  assert.equal(PRICING_CONFIG.afterHoursCapZar, 120);
  assert.equal(PRICING_CONFIG.waitingRatePerHour, 200);
  assert.equal(PRICING_CONFIG.returnTripDiscountRate, 0.1);
  assert.equal(PRICING_CONFIG.roundingStepZar, 10);
  assert.equal(PRICING_CONFIG.holidayDates.length, 0);
  assert.equal(PRICING_CONFIG.peakFestiveMonthDays.length, 0);

  // Conservative no-loss floors per actual vehicle kilometre, calibrated to
  // protect margin without changing the required benchmark fares.
  assert.equal(VEHICLE_TIERS["suzuki-dzire"].operatingCostFloorPerKm, 5.2);
  assert.equal(VEHICLE_TIERS["haval-h6-gt"].operatingCostFloorPerKm, 7.7);
  assert.equal(VEHICLE_TIERS["group-shuttle"].operatingCostFloorPerKm, 10);
  assert.equal(VEHICLE_TIERS["group-shuttle"].ratePerKm, 18);
  assert.equal(VEHICLE_TIERS["group-shuttle"].baseRatePerKm, 18);
  assert.equal(VEHICLE_TIERS["group-shuttle"].minFare, 800);
  assert.equal(VEHICLE_TIERS["group-shuttle"].charterPerHour, 600);

  assert.deepEqual(getDispatchHub({}), {
    address: "Centurion, Gauteng, South Africa",
  });
  assert.deepEqual(
    getDispatchHub({
      DISPATCH_HUB_ADDRESS: "Midrand, Gauteng",
      DISPATCH_HUB_LAT: "-25.9992",
      DISPATCH_HUB_LNG: "28.1263",
    }),
    { address: "Midrand, Gauteng", lat: -25.9992, lng: 28.1263 }
  );

  assert.equal(formatZAR(12.5), "R 12.50");
  assert.equal(formatZAR(3018.75), "R 3 018.75");
  assert.equal(formatZAR(3020), "R 3 020");
});

test("required scenario 1: Pinehaven to Lanseria Haval at 05:00 SAST", () => {
  const result = calculateQuote({
    vehicle: "haval-h6-gt",
    tripKm: 21,
    hubToPickupKm: 40,
    dropoffToHubKm: 35,
    pickupDateTime: "2025-03-03T05:00:00+02:00",
    trip: { origin: "Pinehaven", destination: "Lanseria International Airport" },
  });

  assert.equal(result.pricingMode, "distance");
  assert.equal(result.corridor, null);
  assert.equal(result.tripKm, 21);
  assert.equal(result.hubToPickupKm, 40);
  assert.equal(result.dropoffToHubKm, 35);
  assert.equal(result.deadheadPickupKm, 20);
  assert.equal(result.deadheadReturnKm, 15);
  assert.equal(result.billableDeadheadKm, 35);
  assert.equal(result.tripCost, 325.5);
  assert.equal(result.deadheadFee, 175);
  assert.equal(result.emptyReturnFee, 0);
  assert.equal(result.minFareApplied, true);
  assert.equal(result.subtotalBeforeSurcharges, 650);
  assert.equal(result.afterHoursFee, 97.5);
  assert.equal(result.rawTotal, 747.5);
  assert.equal(result.total, 750);
  assert.equal(result.needsManualConfirmation, false);
  assert.ok(result.lineItems.some((item) => item.label === "Trip Fare"));
  assert.ok(result.lineItems.some((item) => item.label === "Positioning Fee"));
  assert.ok(result.lineItems.some((item) => item.label === "After-Hours"));
  assert.ok(result.lineItems.some((item) => item.label === "Final Total"));
  assert.ok(
    result.lineItems.every(
      (item) =>
        item.key !== "minimum" &&
        item.key !== "cost-floor" &&
        item.key !== "empty-return" &&
        !/minimum|cost recovery|empty-return/i.test(item.label)
    )
  );
});

test("required scenario 2: Pinehaven to Lanseria Dzire at 05:00 SAST", () => {
  const result = calculateQuote({
    vehicle: "suzuki-dzire",
    tripKm: 21,
    hubToPickupKm: 40,
    dropoffToHubKm: 35,
    pickupDateTime: "2025-03-03T05:00:00+02:00",
  });

  assert.equal(result.pricingMode, "distance");
  assert.equal(result.tripCost, 262.5);
  assert.equal(result.deadheadFee, 175);
  assert.equal(result.billableDeadheadKm, 35);
  assert.equal(result.minFareApplied, false);
  assert.equal(result.subtotalBeforeSurcharges, 437.5);
  assert.equal(result.afterHoursFee, 65.625);
  assert.equal(result.rawTotal, 503.125);
  assert.equal(result.total, 500);
});

test("required scenario 3: Centurion to Lanseria corridor flat rates", () => {
  const haval = quote({
    vehicle: "haval-h6-gt",
    corridor: "centurion_lanseria",
    tripKm: 36,
    hubToPickupKm: 40,
    dropoffToHubKm: 35,
  });
  assert.equal(haval.pricingMode, "corridor");
  assert.equal(haval.tripCost, 850);
  assert.equal(haval.deadheadFee, 0);
  assert.equal(haval.billableDeadheadKm, 0);
  assert.equal(haval.minFareApplied, false);
  assert.equal(haval.total, 850);

  const dzire = quote({
    vehicle: "suzuki-dzire",
    corridor: "centurion_lanseria",
    tripKm: 36,
  });
  assert.equal(dzire.pricingMode, "corridor");
  assert.equal(dzire.tripCost, 650);
  assert.equal(dzire.deadheadFee, 0);
  assert.equal(dzire.total, 650);
});

test("required scenario 4: Centurion to OR Tambo corridor flat rates", () => {
  const haval = quote({
    vehicle: "haval-h6-gt",
    corridor: "centurion_or_tambo",
    tripKm: 41,
    hubToPickupKm: 40,
    dropoffToHubKm: 35,
  });
  assert.equal(haval.pricingMode, "corridor");
  assert.equal(haval.tripCost, 790);
  assert.equal(haval.deadheadFee, 0);
  assert.equal(haval.total, 790);

  const dzire = quote({
    vehicle: "suzuki-dzire",
    corridor: "centurion_or_tambo",
    tripKm: 41,
  });
  assert.equal(dzire.pricingMode, "corridor");
  assert.equal(dzire.tripCost, 590);
  assert.equal(dzire.total, 590);
});

test("required scenario 5: round trip Centurion to OR Tambo applies 10% return-leg discount", () => {
  const result = quote({
    vehicle: "suzuki-dzire",
    corridor: "centurion_or_tambo",
    tripKm: 41,
    isRoundTrip: true,
  });

  assert.equal(result.tripCost, 1180);
  assert.equal(result.subtotalBeforeSurcharges, 1180);
  assert.equal(result.returnDiscount, 59);
  assert.equal(result.subtotal, 1121);
  assert.equal(result.total, 1120);
});

test("required scenario 6: after-hours surcharge is inclusive at boundaries and capped at R120", () => {
  const capped = quote({
    vehicle: "haval-h6-gt",
    tripKm: 100,
    hubToPickupKm: 20,
    dropoffToHubKm: 20,
    pickupDateTime: "2025-03-03T23:00:00+02:00",
  });
  assert.equal(capped.subtotalBeforeSurcharges, 1550);
  assert.equal(capped.afterHoursFee, 120);
  assert.equal(capped.rawTotal, 1670);
  assert.equal(capped.total, 1670);

  for (const time of ["21:00", "22:30", "05:00", "06:00"]) {
    const late = quote({
      tripKm: 40,
      hubToPickupKm: 20,
      dropoffToHubKm: 20,
      pickupDateTime: `2025-03-03T${time}:00+02:00`,
    });
    assert.equal(late.isAfterHours, true, `${time} should be after-hours`);
    assert.equal(late.afterHoursFee, 75);
  }

  for (const time of ["06:01", "12:00", "20:59"]) {
    const daytime = quote({
      tripKm: 40,
      hubToPickupKm: 20,
      dropoffToHubKm: 20,
      pickupDateTime: `2025-03-03T${time}:00+02:00`,
    });
    assert.equal(daytime.isAfterHours, false, `${time} should be daytime`);
    assert.equal(daytime.afterHoursFee, 0);
  }
});

test("required scenario 7: long-distance trips use reduced marginal rates and 18% empty-return recovery", () => {
  const dzire = quote({
    vehicle: "suzuki-dzire",
    tripKm: 120,
    hubToPickupKm: 40,
    dropoffToHubKm: 40,
  });
  assert.equal(dzire.pricingMode, "distance");
  assert.equal(dzire.longDistanceApplied, true);
  // First 100 km at R12.50, remaining 20 km at R9.20.
  assert.equal(dzire.tripCost, 1434);
  assert.equal(dzire.deadheadFee, 0);
  assert.equal(dzire.billableDeadheadKm, 0);
  assert.equal(dzire.emptyReturnFee, 258.12);
  assert.equal(dzire.subtotalBeforeSurcharges, 1692.12);
  assert.equal(dzire.total, 1690);
  assert.equal(
    dzire.subtotalBeforeSurcharges,
    dzire.tripCost + dzire.emptyReturnFee
  );

  const haval = quote({
    vehicle: "haval-h6-gt",
    tripKm: 120,
    hubToPickupKm: 40,
    dropoffToHubKm: 40,
  });
  // First 100 km at R15.50, remaining 20 km at R11.50.
  assert.equal(haval.tripCost, 1780);
  assert.equal(haval.deadheadFee, 0);
  assert.equal(haval.emptyReturnFee, 320.4);
  assert.equal(haval.total, 2100);

  // Long one-way trip: 283 km Dzire -> R2,933.60 trip + R528.05 recovery.
  const longDzire = quote({
    vehicle: "suzuki-dzire",
    tripKm: 283,
    hubToPickupKm: 0,
    dropoffToHubKm: 283,
  });
  assert.equal(longDzire.tripCost, 2933.6);
  assert.equal(longDzire.emptyReturnFee, 528.05);
  assert.equal(longDzire.subtotalBeforeSurcharges, 3461.65);
  assert.equal(longDzire.operatingCostFloor, 2950);
  assert.equal(longDzire.total, 3460);

  // Return loads and round trips do not carry an empty-return recovery.
  const withReturnLoad = quote({
    tripKm: 120,
    hubToPickupKm: 40,
    dropoffToHubKm: 40,
    hasReturnLoad: true,
  });
  assert.equal(withReturnLoad.emptyReturnFee, 0);
  assert.equal(withReturnLoad.total, 1430);

  const roundTrip = quote({
    tripKm: 120,
    hubToPickupKm: 40,
    dropoffToHubKm: 40,
    isRoundTrip: true,
  });
  assert.equal(roundTrip.emptyReturnFee, 0);
  assert.equal(roundTrip.returnDiscount, 143.4);
  assert.equal(roundTrip.total, 2720);
});

test("hub positioning fee is capped at R250 per short-distance quote", () => {
  const result = quote({
    tripKm: 100,
    hubToPickupKm: 80,
    dropoffToHubKm: 80,
  });
  // 60 km excess on each leg = 120 billable km, capped at R250.
  assert.equal(result.deadheadPickupKm, 60);
  assert.equal(result.deadheadReturnKm, 60);
  assert.equal(result.billableDeadheadKm, 120);
  assert.equal(result.deadheadFee, 250);
  assert.equal(result.tripCost, 1250);
  assert.equal(result.subtotalBeforeSurcharges, 1500);
  assert.equal(result.total, 1500);
});

test("required scenario 8: missing hub positioning leg requires manual confirmation", () => {
  const missingReturn = quote({
    tripKm: 21,
    hubToPickupKm: 40,
    dropoffToHubKm: null,
  });
  assert.equal(missingReturn.needsManualConfirmation, true);
  assert.equal(
    missingReturn.manualConfirmationMessage,
    MANUAL_CONFIRMATION_MESSAGE
  );

  const missingPickup = quote({
    tripKm: 21,
    hubToPickupKm: undefined,
    dropoffToHubKm: 35,
  });
  assert.equal(missingPickup.needsManualConfirmation, true);

  const missingBoth = calculateQuote({
    vehicle: "haval-h6-gt",
    tripKm: 21,
    pickupDateTime: DAYTIME,
  });
  assert.equal(missingBoth.needsManualConfirmation, true);
  assert.match(
    missingBoth.formattedWhatsAppConfirmation,
    /Manual route confirmation required \(outside instant quote radius\)/
  );

  // Corridor flat fares do not depend on hub positioning legs.
  const corridor = quote({
    corridor: "centurion_or_tambo",
    tripKm: 41,
    hubToPickupKm: null,
    dropoffToHubKm: null,
  });
  assert.equal(corridor.needsManualConfirmation, false);
  assert.equal(corridor.total, 590);
});

test("operating cost floor protects thin distance quotes without changing required scenarios", () => {
  // Same Pinehaven -> Lanseria trip as required scenario 2, but in daytime:
  // the pre-floor subtotal (R437.50) is below 96 actual km x R5.20 = R499.20.
  const dzireDay = calculateQuote({
    vehicle: "suzuki-dzire",
    tripKm: 21,
    hubToPickupKm: 40,
    dropoffToHubKm: 35,
    pickupDateTime: DAYTIME,
  });
  assert.equal(dzireDay.tripCost, 262.5);
  assert.equal(dzireDay.deadheadFee, 175);
  assert.equal(dzireDay.subtotalBeforeSurcharges, 437.5);
  assert.equal(dzireDay.actualVehicleKm, 96);
  assert.equal(dzireDay.costFloorPerKm, 5.2);
  assert.equal(dzireDay.operatingCostFloor, 500);
  assert.equal(dzireDay.costFloorAdjustment, 62.5);
  assert.equal(dzireDay.costFloorApplied, true);
  assert.equal(dzireDay.rawTotal, 500);
  assert.equal(dzireDay.total, 500);
  // Internal recovery is folded into the quote data, not into customer output.
  assert.ok(
    dzireDay.lineItems.some(
      (item) =>
        item.key === "base" && item.label === "Trip Fare" && item.amount === 325
    )
  );
  assert.ok(
    dzireDay.lineItems.every(
      (item) =>
        item.key !== "cost-floor" &&
        !/minimum|cost recovery/i.test(item.label)
    )
  );
  assert.match(dzireDay.formattedWhatsAppConfirmation, /Fare: R 500/);
  assert.doesNotMatch(
    dzireDay.formattedWhatsAppConfirmation,
    /Trip Fare|Positioning Fee|After-Hours|Final Total|pricingMode|Minimum|Cost Recovery|Empty-Return/i
  );
  const internal = formatInternalBreakdown(dzireDay);
  assert.match(internal, /Actual vehicle distance: 96 km/);
  assert.match(internal, /Operating cost floor: R 500/);

  const havalDay = calculateQuote({
    vehicle: "haval-h6-gt",
    tripKm: 21,
    hubToPickupKm: 40,
    dropoffToHubKm: 35,
    pickupDateTime: DAYTIME,
  });
  assert.equal(havalDay.subtotalBeforeSurcharges, 650);
  assert.equal(havalDay.actualVehicleKm, 96);
  assert.equal(havalDay.costFloorPerKm, 7.7);
  assert.equal(havalDay.operatingCostFloor, 740);
  assert.equal(havalDay.costFloorAdjustment, 90);
  assert.equal(havalDay.rawTotal, 740);
  assert.equal(havalDay.total, 740);
});

test("long-distance operating floor counts each driven kilometre once", () => {
  const sunCity = calculateQuote({
    vehicle: "haval-h6-gt",
    tripKm: 161,
    hubToPickupKm: 0,
    dropoffToHubKm: 161,
    pickupDateTime: DAYTIME,
  });
  assert.equal(sunCity.tripCost, 2251.5);
  assert.equal(sunCity.deadheadFee, 0);
  assert.equal(sunCity.emptyReturnFee, 405.27);
  // hub -> pickup -> drop-off -> hub is 322 km, not 483 km.
  assert.equal(sunCity.actualVehicleKm, 322);
  assert.equal(sunCity.operatingCostFloor, 2480);
  assert.equal(sunCity.costFloorAdjustment, 0);
  assert.equal(sunCity.costFloorApplied, false);
  assert.equal(sunCity.total, 2660);

  const shorter = quote({
    tripKm: 120,
    hubToPickupKm: 40,
    dropoffToHubKm: 40,
  });
  assert.equal(shorter.actualVehicleKm, 200);
  assert.equal(shorter.operatingCostFloor, 1040);
  assert.equal(shorter.costFloorAdjustment, 0);
  assert.equal(shorter.total, 1690);
});

test("distance quotes never return a total below the configured operating cost floor", () => {
  const vehicles = ["suzuki-dzire", "haval-h6-gt", "group-shuttle"] as const;
  const tripDistances = [5, 10, 21, 40, 60, 100, 101, 120, 161];
  const hubLegs: Array<[number, number]> = [
    [0, 0],
    [10, 15],
    [20, 20],
    [40, 35],
  ];

  for (const vehicle of vehicles) {
    const tier = VEHICLE_TIERS[vehicle];
    for (const tripKm of tripDistances) {
      for (const [hubToPickupKm, dropoffToHubKm] of hubLegs) {
        const result = calculateQuote({
          vehicle,
          tripKm,
          hubToPickupKm,
          dropoffToHubKm,
          pickupDateTime: DAYTIME,
        });
        const expectedFloor =
          Math.ceil(
            (result.actualVehicleKm * tier.operatingCostFloorPerKm) /
              PRICING_CONFIG.roundingStepZar
          ) * PRICING_CONFIG.roundingStepZar;
        assert.equal(
          result.operatingCostFloor,
          expectedFloor,
          `${vehicle} ${tripKm}km floor`
        );
        assert.equal(
          result.costFloorAdjustment,
          Math.max(0, Math.round((expectedFloor - result.subtotalBeforeSurcharges) * 100) / 100),
          `${vehicle} ${tripKm}km adjustment`
        );
        assert.ok(
          result.total >= expectedFloor,
          `${vehicle} ${tripKm}km total ${result.total} must cover floor ${expectedFloor}`
        );
      }
    }
  }
});

test("minimum fare is compared before surcharges and waiting is billed hourly", () => {
  const short = quote({
    tripKm: 10,
    hubToPickupKm: 10,
    dropoffToHubKm: 10,
  });
  assert.equal(short.tripCost, 125);
  assert.equal(short.deadheadFee, 0);
  assert.equal(short.minFareApplied, true);
  assert.equal(short.subtotalBeforeSurcharges, 400);
  assert.equal(short.total, 400);

  const shortAfterHours = quote({
    tripKm: 10,
    hubToPickupKm: 10,
    dropoffToHubKm: 10,
    pickupDateTime: "2025-03-03T22:00:00+02:00",
  });
  assert.equal(shortAfterHours.subtotalBeforeSurcharges, 400);
  assert.equal(shortAfterHours.afterHoursFee, 60);
  assert.equal(shortAfterHours.total, 460);

  const waiting = quote({
    tripKm: 40,
    hubToPickupKm: 20,
    dropoffToHubKm: 20,
    waitingHours: 1.5,
  });
  assert.equal(waiting.waitingFee, 300);
  assert.equal(waiting.rawTotal, 800);
  assert.equal(waiting.total, 800);
});

test("holiday surcharge is off by default and applies when configured or flagged", () => {
  const defaultDate = quote({
    tripKm: 40,
    hubToPickupKm: 20,
    dropoffToHubKm: 20,
    pickupDateTime: "2025-12-25T10:00:00+02:00",
  });
  assert.equal(defaultDate.holidayFee, 0);
  assert.equal(defaultDate.total, 500);

  const flagged = quote({
    tripKm: 40,
    hubToPickupKm: 20,
    dropoffToHubKm: 20,
    pickupDateTime: "2025-12-25T10:00:00+02:00",
    isPublicHoliday: true,
  });
  assert.equal(flagged.holidayFee, 125);
  assert.equal(flagged.rawTotal, 625);
  assert.equal(flagged.total, 630);
});

test("distance return trips discount 10% off the return leg only", () => {
  const result = quote({
    tripKm: 40,
    hubToPickupKm: 20,
    dropoffToHubKm: 20,
    isRoundTrip: true,
  });
  assert.equal(result.tripCost, 1000);
  assert.equal(result.subtotalBeforeSurcharges, 1000);
  assert.equal(result.returnDiscount, 50);
  assert.equal(result.subtotal, 950);
  assert.equal(result.total, 950);
});

test("WhatsApp summary shows only the all-in fare without internal breakdown", () => {
  const result = quote({
    vehicle: "haval-h6-gt",
    tripKm: 21,
    hubToPickupKm: 40,
    dropoffToHubKm: 35,
    pickupDateTime: "2025-03-03T05:00:00+02:00",
    trip: { origin: "Pinehaven", destination: "Lanseria" },
  });

  assert.match(result.formattedWhatsAppConfirmation, /Fare: R 750/);
  assert.doesNotMatch(
    result.formattedWhatsAppConfirmation,
    /Trip Distance|Trip Fare|Positioning Fee|After-Hours|Final Total|per vehicle|Centurion hub|pricingMode|Minimum|Cost Recovery|Empty-Return|deadhead/i
  );
  assert.equal(
    result.formattedWhatsAppSummary,
    result.formattedWhatsAppConfirmation
  );
});

test("customer explanation and internal breakdown stay aligned with the engine", () => {
  const corridor = quote({
    corridor: "centurion_or_tambo",
    tripKm: 41,
  });
  assert.equal(
    formatCustomerExplanation(corridor),
    "Fixed airport fare · tolls included"
  );

  const distance = quote({
    tripKm: 21,
    hubToPickupKm: 40,
    dropoffToHubKm: 35,
    pickupDateTime: "2025-03-03T05:00:00+02:00",
  });
  const explanation = formatCustomerExplanation(distance);
  assert.equal(explanation, "Private transfer · after-hours pickup");
  assert.doesNotMatch(explanation, /21 km|minimum|%|R 650/i);

  const internal = formatInternalBreakdown(distance);
  assert.match(internal, /Pricing mode: distance/);
  assert.match(internal, /Billable deadhead: 35 km/);
  assert.match(internal, /Positioning fee: R 175/);
});

test("charter pricing remains hourly with the configured minimum", () => {
  const minimum = calculateCharterFare({ hours: 1, vehicle: "suzuki-dzire" });
  assert.deepEqual(minimum, {
    hours: 1,
    billableHours: 2,
    hourlyRate: 400,
    minimumApplied: true,
    total: 800,
  });

  const partial = calculateCharterFare({
    hours: 2.5,
    vehicle: "haval-h6-gt",
  });
  assert.equal(partial.billableHours, 3);
  assert.equal(partial.total, 1200);
  assert.equal(partial.minimumApplied, false);
});
