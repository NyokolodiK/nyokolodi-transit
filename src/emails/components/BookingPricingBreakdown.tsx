import React from "react";
import { Text } from "@react-email/components";
import type { BookingNotification } from "@/lib/notification";
import {
  PER_VEHICLE_POSITIONING_NOTE,
  getBookingPricingDisplayItems,
} from "@/lib/pricing";
import { COLORS, FONT_STACK } from "../theme";
import { DetailsCard } from "./DetailsCard";

export function BookingPricingBreakdown({
  data,
}: {
  data: BookingNotification;
}) {
  const items = getBookingPricingDisplayItems({
    pricingMode: data.pricingMode,
    tripKm: data.tripKm,
    tripDistanceKm: data.tripDistanceKm,
    distanceKm: data.distanceKm,
    tripCost: data.tripCost,
    deadheadFee: data.deadheadFee,
    emptyReturnFee: data.emptyReturnFee,
    costFloorAdjustment: data.costFloorAdjustment,
    subtotalBeforeSurcharges: data.subtotalBeforeSurcharges,
    returnDiscount: data.returnDiscount,
    afterHoursFee: data.afterHoursFee,
    holidayFee: data.holidayFee,
    waitingFee: data.waitingFee,
    total: data.total,
    fare: data.fare,
    needsManualConfirmation: data.needsManualConfirmation,
  });

  return (
    <>
      <Text style={sectionLabel}>Fare breakdown</Text>
      <DetailsCard
        items={items.map((item) => ({ label: item.label, value: item.value }))}
      />
      <Text style={note}>{PER_VEHICLE_POSITIONING_NOTE}</Text>
    </>
  );
}

const sectionLabel: React.CSSProperties = {
  margin: "4px 0 12px",
  color: COLORS.subtle,
  fontSize: "12px",
  fontWeight: 700,
  letterSpacing: "0.08em",
  textTransform: "uppercase",
  fontFamily: FONT_STACK,
};

const note: React.CSSProperties = {
  margin: "-10px 0 22px",
  color: COLORS.brandDark,
  fontSize: "12px",
  lineHeight: "1.55",
  fontFamily: FONT_STACK,
};
