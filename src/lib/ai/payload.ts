import { normalizePaymentMethod } from "../payment";
import type { NotificationPayload } from "../notification";
import type { ChatDirective } from "./protocol";
import type { FareEstimate } from "./fare";

export function makeReference(prefix: string = "NYT"): string {
  return `${prefix}-${Date.now().toString(36).toUpperCase().slice(-6)}`;
}

/**
 * Maps an AI directive to the same notification payload the website forms
 * submit, so the widget and the WhatsApp assistant share one pipeline.
 */
export function directiveToPayload(
  directive: ChatDirective,
  reference: string,
  estimate?: FareEstimate | null
): NotificationPayload {
  if (directive.kind === "quote") {
    return {
      type: "quote",
      quoteId: reference,
      companyName: directive.companyName ?? "",
      contactName: directive.contactName ?? "",
      phone: directive.phone ?? "",
      email: directive.email ?? "",
      serviceType: directive.serviceType ?? "",
      estimatedVehicles: directive.estimatedVehicles ?? "",
      notes: directive.notes ?? "",
    };
  }

  return {
    type: "booking",
    reference,
    service: directive.service ?? "Shuttle Transfer",
    pickup: directive.pickup ?? "",
    dropoff: directive.dropoff ?? "",
    date: directive.date ?? "",
    time: directive.time ?? "",
    passengers: directive.passengers ?? 0,
    luggage: directive.luggage ?? 0,
    vehicle: estimate?.vehicleLabel ?? directive.vehicle ?? "Suzuki Dzire (Sedan)",
    distanceKm: estimate?.distanceKm,
    tripDistanceKm: estimate?.tripDistanceKm,
    approachDistanceKm: estimate?.approachDistanceKm,
    pricingMode: estimate?.pricingMode,
    tripKm: estimate?.tripKm,
    hubToPickupKm: estimate?.hubToPickupKm,
    dropoffToHubKm: estimate?.dropoffToHubKm,
    billableDeadheadKm: estimate?.billableDeadheadKm,
    tripCost: estimate?.tripCost,
    deadheadFee: estimate?.deadheadFee,
    emptyReturnFee: estimate?.emptyReturnFee,
    minFareApplied: estimate?.minFareApplied,
    actualVehicleKm: estimate?.actualVehicleKm,
    costFloorPerKm: estimate?.costFloorPerKm,
    operatingCostFloor: estimate?.operatingCostFloor,
    costFloorAdjustment: estimate?.costFloorAdjustment,
    costFloorApplied: estimate?.costFloorApplied,
    subtotalBeforeSurcharges: estimate?.subtotalBeforeSurcharges,
    afterHoursFee: estimate?.afterHoursFee,
    holidayFee: estimate?.holidayFee,
    waitingFee: estimate?.waitingFee,
    returnDiscount: estimate?.returnDiscount,
    total: estimate?.total,
    needsManualConfirmation: estimate?.needsManualConfirmation,
    lineItems: estimate?.lineItems,
    breakdown: estimate?.breakdown,
    hours: estimate?.hours,
    fare: estimate?.display ?? "To be confirmed",
    paymentMethod: normalizePaymentMethod(directive.paymentMethod),
    flightNumber: directive.flightNumber,
    name: directive.name ?? "",
    phone: directive.phone ?? "",
    email: directive.email ?? "",
  };
}
