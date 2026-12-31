import type { BookingDirective } from "./ai/protocol";
import { normalizeVehicleId } from "./ai/fare";
import {
  DEFAULT_VEHICLE,
  isVehicleAvailable,
  type VehicleTierId,
} from "./pricing";
import {
  DEFAULT_PAYMENT_METHOD,
  normalizePaymentMethod,
  type PaymentMethod,
} from "./payment";
import {
  SERVICE_LABELS,
  normalizeService,
  resolveFare,
  type FareResult,
  type ServiceId,
} from "./booking";
import type { BookingNotification } from "./notification";
import type { ChatBookingPrefill } from "./chat-events";
import { findRouteForTrip } from "./routes";

/**
 * Editable state for the structured Nyoks booking assistant. It mirrors the
 * booking form fields, plus the internal positioning distance needed by the
 * shared pricing engine.
 */
export interface ChatBookingDraft {
  service: ServiceId;
  pickup: string;
  dropoff: string;
  /** Internal: driving distance from the Centurion hub to pickup. */
  hubToPickupKm: string;
  /** Internal: driving distance from drop-off back to the hub. */
  dropoffToHubKm: string;
  /** Driving distance calculated from Google Routes or a known route. */
  distanceKm: string;
  needsManualConfirmation?: boolean;
  charterHours: string;
  pickupDate: string;
  pickupTime: string;
  passengers: string;
  luggage: string;
  vehicle: VehicleTierId;
  isRoundTrip: boolean;
  paymentMethod: PaymentMethod;
  name: string;
  phone: string;
  email: string;
  flightNumber: string;
}

export type ChatBookingDraftErrors = Partial<
  Record<keyof ChatBookingDraft, string>
>;

export function createChatBookingDraft(
  overrides: Partial<ChatBookingDraft> = {}
): ChatBookingDraft {
  return {
    service: "airport",
    pickup: "",
    dropoff: "",
    hubToPickupKm: "",
    dropoffToHubKm: "",
    distanceKm: "",
    charterHours: "4",
    pickupDate: "",
    pickupTime: "09:00",
    passengers: "1",
    luggage: "1",
    vehicle: DEFAULT_VEHICLE,
    isRoundTrip: false,
    paymentMethod: DEFAULT_PAYMENT_METHOD,
    name: "",
    phone: "",
    email: "",
    flightNumber: "",
    ...overrides,
  };
}

export function draftFromDirective(
  directive: BookingDirective
): ChatBookingDraft {
  const requestedVehicle = normalizeVehicleId(directive.vehicle);
  const vehicle = isVehicleAvailable(requestedVehicle)
    ? requestedVehicle
    : DEFAULT_VEHICLE;
  const passengers = Math.max(1, Math.round(Number(directive.passengers) || 1));

  return createChatBookingDraft({
    service: normalizeService(directive.service ?? "airport"),
    pickup: directive.pickup ?? "",
    dropoff: directive.dropoff ?? "",
    pickupDate: directive.date ?? "",
    pickupTime: directive.time || "09:00",
    passengers: String(passengers),
    luggage: String(
      Math.max(0, Math.round(Number(directive.luggage) || 0))
    ),
    vehicle,
    paymentMethod: normalizePaymentMethod(directive.paymentMethod),
    name: directive.name ?? "",
    phone: directive.phone ?? "",
    email: directive.email ?? "",
    flightNumber: directive.flightNumber ?? "",
  });
}

export function draftFromPrefill(
  prefill: ChatBookingPrefill
): ChatBookingDraft {
  const requestedVehicle = prefill.vehicle ?? DEFAULT_VEHICLE;
  return createChatBookingDraft({
    service: normalizeService(prefill.service ?? "airport"),
    pickup: prefill.pickup ?? "",
    dropoff: prefill.dropoff ?? "",
    vehicle: isVehicleAvailable(requestedVehicle)
      ? requestedVehicle
      : DEFAULT_VEHICLE,
  });
}

export interface ChatTripDistance {
  distanceKm: string;
  hubToPickupKm: string;
  dropoffToHubKm: string;
}

/**
 * Published-route fallback used when the live distance service is unavailable
 * or the address is not recognised. Returns null for custom addresses so the
 * customer can enter an approximate distance.
 */
export function resolveKnownRouteDistance(
  pickup: string,
  dropoff: string
): ChatTripDistance | null {
  const route = findRouteForTrip(pickup.trim(), dropoff.trim());
  if (!route) return null;
  return {
    distanceKm: String(route.distanceKm),
    hubToPickupKm: String(route.hubToPickupKm),
    dropoffToHubKm: String(route.dropoffToHubKm),
  };
}

export function validateChatBookingDraft(
  draft: ChatBookingDraft
): ChatBookingDraftErrors {
  const errors: ChatBookingDraftErrors = {};

  if (!draft.pickup.trim()) errors.pickup = "Pickup location is required";
  if (!draft.dropoff.trim()) errors.dropoff = "Drop-off location is required";
  if (!draft.pickupDate.trim()) errors.pickupDate = "Pickup date is required";
  if (!draft.pickupTime.trim()) errors.pickupTime = "Pickup time is required";

  if (draft.service === "hourly") {
    if (!(Number(draft.charterHours) >= 1)) {
      errors.charterHours = "Enter at least 1 hour";
    }
  } else {
    const distanceKm = Number(draft.distanceKm);
    if (!Number.isFinite(distanceKm) || distanceKm < 1) {
      errors.distanceKm = "Enter the approximate trip distance";
    }
  }

  if (!draft.name.trim()) errors.name = "Your name is required";
  if (draft.phone.replace(/\D/g, "").length < 9) {
    errors.phone = "Enter a valid phone number";
  }
  const email = draft.email.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = "Enter a valid email address";
  }

  return errors;
}

/**
 * Runs the shared deterministic pricing engine for the chat draft. Returns
 * null until enough information is available for a meaningful estimate.
 */
export function resolveChatBookingFare(
  draft: ChatBookingDraft
): FareResult | null {
  if (draft.service === "hourly") {
    if (!(Number(draft.charterHours) >= 1)) return null;
  } else if (!(Number(draft.distanceKm) >= 1)) {
    return null;
  }

  return resolveFare({
    service: draft.service,
    vehicle: draft.vehicle,
    pickup: draft.pickup,
    dropoff: draft.dropoff,
    hubToPickupKm: draft.hubToPickupKm,
    dropoffToHubKm: draft.dropoffToHubKm,
    distanceKm: draft.distanceKm,
    charterHours: draft.charterHours,
    pickupDate: draft.pickupDate,
    pickupTime: draft.pickupTime,
    isRoundTrip: draft.isRoundTrip,
    needsManualConfirmation: draft.needsManualConfirmation,
  });
}

export function buildChatBookingPayload(
  draft: ChatBookingDraft,
  fare: FareResult,
  reference: string
): BookingNotification {
  const flightNumber =
    draft.service === "airport" ? draft.flightNumber.trim() : "";

  return {
    type: "booking",
    reference,
    service: SERVICE_LABELS[draft.service] ?? draft.service,
    pickup: draft.pickup.trim(),
    dropoff: draft.dropoff.trim(),
    date: draft.pickupDate,
    time: draft.pickupTime,
    passengers: Number(draft.passengers),
    luggage: Number(draft.luggage),
    vehicle: fare.vehicleRate.label,
    distanceKm: fare.isCharter ? undefined : fare.distanceKm,
    tripDistanceKm: fare.isCharter ? undefined : fare.tripDistanceKm,
    approachDistanceKm: fare.isCharter ? undefined : fare.approachDistanceKm,
    pricingMode: fare.isCharter ? undefined : fare.pricingMode,
    tripKm: fare.isCharter ? undefined : fare.tripKm,
    hubToPickupKm: fare.isCharter ? undefined : fare.hubToPickupKm,
    dropoffToHubKm: fare.isCharter ? undefined : fare.dropoffToHubKm,
    billableDeadheadKm: fare.isCharter ? undefined : fare.billableDeadheadKm,
    tripCost: fare.isCharter ? undefined : fare.tripCost,
    deadheadFee: fare.isCharter ? undefined : fare.deadheadFee,
    emptyReturnFee: fare.isCharter ? undefined : fare.emptyReturnFee,
    minFareApplied: fare.isCharter ? undefined : fare.minFareApplied,
    actualVehicleKm: fare.isCharter ? undefined : fare.actualVehicleKm,
    costFloorPerKm: fare.isCharter ? undefined : fare.costFloorPerKm,
    operatingCostFloor: fare.isCharter ? undefined : fare.operatingCostFloor,
    costFloorAdjustment: fare.isCharter
      ? undefined
      : fare.costFloorAdjustment,
    costFloorApplied: fare.isCharter ? undefined : fare.costFloorApplied,
    subtotalBeforeSurcharges: fare.isCharter
      ? undefined
      : fare.subtotalBeforeSurcharges,
    afterHoursFee: fare.isCharter ? undefined : fare.afterHoursFee,
    holidayFee: fare.isCharter ? undefined : fare.holidayFee,
    waitingFee: fare.isCharter ? undefined : fare.waitingFee,
    returnDiscount: fare.isCharter ? undefined : fare.returnDiscount,
    total: fare.total,
    needsManualConfirmation: fare.needsManualConfirmation,
    lineItems: fare.lineItems,
    breakdown: fare.breakdown,
    hours: fare.isCharter ? fare.billableHours : undefined,
    fare: fare.display,
    paymentMethod: draft.paymentMethod,
    flightNumber: flightNumber || undefined,
    name: draft.name.trim(),
    phone: draft.phone.trim(),
    email: draft.email.trim(),
  };
}
