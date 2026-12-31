export const CURRENCY = "R";

export function formatZAR(amount: number): string {
  const formatted = amount
    .toLocaleString("en-ZA", {
      minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
      maximumFractionDigits: 2,
    })
    .replace(",", ".")
    .replace(/\u00a0/g, " ");
  return `${CURRENCY} ${formatted}`;
}

export interface BookingPricingDisplayInput {
  pricingMode?: "corridor" | "distance";
  tripKm?: number;
  tripDistanceKm?: number;
  distanceKm?: number;
  tripCost?: number;
  baseFare?: number;
  deadheadFee?: number;
  positioningFee?: number;
  emptyReturnFee?: number;
  returnDiscount?: number;
  afterHoursFee?: number;
  afterHoursSurcharge?: number;
  holidayFee?: number;
  holidaySurcharge?: number;
  waitingFee?: number;
  tolls?: number;
  costFloorAdjustment?: number;
  subtotalBeforeSurcharges?: number;
  total?: number;
  fare?: string;
  needsManualConfirmation?: boolean;
}

export interface BookingPricingDisplayItem {
  label: string;
  value: string;
}

/**
 * Internal/staff itemised pricing rows. Customer-facing surfaces show only
 * the all-in total; staff notifications use this breakdown for dispatch.
 */
export function getBookingPricingDisplayItems(
  input: BookingPricingDisplayInput
): BookingPricingDisplayItem[] {
  const tripKm = input.tripKm ?? input.tripDistanceKm ?? input.distanceKm;
  const tripCost = input.tripCost ?? input.baseFare;
  const positioning =
    input.deadheadFee ?? input.positioningFee ?? 0;
  const afterHours =
    input.afterHoursFee ?? input.afterHoursSurcharge ?? 0;
  const holiday = input.holidayFee ?? input.holidaySurcharge ?? 0;
  const returnDiscount = input.returnDiscount ?? 0;
  const emptyReturn = input.emptyReturnFee ?? 0;
  const waiting = input.waitingFee ?? 0;
  const tolls = input.tolls ?? 0;

  const costFloorAdjustment = input.costFloorAdjustment ?? 0;
  const baseTripCost = tripCost ?? 0;
  const minimumAdjustment =
    input.subtotalBeforeSurcharges !== undefined
      ? Math.max(
          0,
          Math.round(
            (input.subtotalBeforeSurcharges -
              (baseTripCost + positioning + emptyReturn)) *
              100
          ) / 100
        )
      : 0;
  // Keep internal minimum-fare, empty-return and cost-floor adjustments inside
  // the customer-facing trip fare rather than exposing internal line items.
  const tripFare =
    Math.round(
      (baseTripCost +
        minimumAdjustment +
        emptyReturn +
        costFloorAdjustment) *
        100
    ) / 100;

  const items: BookingPricingDisplayItem[] = [];
  if (tripKm !== undefined && tripKm > 0) {
    items.push({
      label: "Trip Distance",
      value: `${tripKm} km`,
    });
  }

  const hasHybridPricing =
    input.pricingMode !== undefined || tripCost !== undefined;
  if (hasHybridPricing) {
    items.push(
      {
        label:
          input.pricingMode === "corridor" ? "Airport Transfer" : "Trip Fare",
        value: formatZAR(tripFare),
      },
      {
        label: "Positioning Fee",
        value: formatZAR(positioning),
      }
    );

    if (returnDiscount > 0) {
      items.push({
        label: "Return Discount",
        value: `-${formatZAR(returnDiscount)}`,
      });
    }
    items.push({
      label: "After-Hours",
      value: formatZAR(afterHours),
    });
    if (holiday > 0) {
      items.push({
        label: "Holiday Surcharge",
        value: formatZAR(holiday),
      });
    }
    if (waiting > 0) {
      items.push({
        label: "Waiting",
        value: formatZAR(waiting),
      });
    }
    if (tolls > 0) {
      items.push({
        label: "Tolls",
        value: formatZAR(tolls),
      });
    }
  }

  items.push({
    label: "Final Total",
    value:
      input.needsManualConfirmation
        ? "Manual route confirmation required (outside instant quote radius)"
        : input.total !== undefined
          ? formatZAR(input.total)
          : input.fare ?? "To be confirmed",
  });

  return items;
}

export function formatBookingPricingLines(
  input: BookingPricingDisplayInput
): string[] {
  return getBookingPricingDisplayItems(input).map(
    (item) => `${item.label}: ${item.value}`
  );
}
