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
  total?: number;
  fare?: string;
  needsManualConfirmation?: boolean;
}

export interface BookingPricingDisplayItem {
  label: string;
  value: string;
}

/**
 * Itemised pricing rows shared by the WhatsApp confirmation text and Resend
 * booking email templates so every channel shows identical numbers.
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

  const items: BookingPricingDisplayItem[] = [
    {
      label: "pricingMode",
      value: input.pricingMode ?? "distance",
    },
    {
      label: "Trip Distance",
      value: `${tripKm ?? 0} km`,
    },
  ];

  if (tripCost !== undefined) {
    items.push({
      label:
        input.pricingMode === "corridor"
          ? "Corridor Rate"
          : "Base Trip / Corridor Rate",
      value: formatZAR(tripCost),
    });
  }
  items.push({
    label: "Positioning Fee",
    value: formatZAR(positioning),
  });
  if (emptyReturn > 0) {
    items.push({
      label: "Empty-Return Fee",
      value: formatZAR(emptyReturn),
    });
  }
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
  const costFloorAdjustment = input.costFloorAdjustment ?? 0;
  if (costFloorAdjustment > 0) {
    items.push({
      label: "Minimum Cost Recovery",
      value: formatZAR(costFloorAdjustment),
    });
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
