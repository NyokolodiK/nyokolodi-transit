import { ApiError } from "@/lib/api/http";
import type { PaymentMethod } from "@/lib/payment";
import type { PricingMode, QuoteLineItem } from "@/lib/pricing";

export const NOTIFICATION_ENDPOINT = "/api/booking";

/**
 * Deterministic pricing fields persisted with a booking so later emails
 * (confirmation, dispatch reply, confirmed) show the same breakdown as the
 * live quote. Every field is optional for legacy records created before the
 * hybrid pricing engine.
 */
export interface BookingPricingSnapshot {
  pricingMode?: PricingMode;
  tripKm?: number;
  hubToPickupKm?: number;
  dropoffToHubKm?: number;
  billableDeadheadKm?: number;
  tripCost?: number;
  deadheadFee?: number;
  emptyReturnFee?: number;
  minFareApplied?: boolean;
  actualVehicleKm?: number;
  costFloorPerKm?: number;
  operatingCostFloor?: number;
  costFloorAdjustment?: number;
  costFloorApplied?: boolean;
  afterHoursFee?: number;
  holidayFee?: number;
  waitingFee?: number;
  returnDiscount?: number;
  subtotalBeforeSurcharges?: number;
  total?: number;
  needsManualConfirmation?: boolean;
  lineItems?: QuoteLineItem[];
  /** Detailed internal pricing breakdown for dispatch only. */
  breakdown?: string;
}

export interface BookingNotification extends BookingPricingSnapshot {
  type: "booking";
  reference: string;
  service: string;
  pickup: string;
  dropoff: string;
  date: string;
  time: string;
  passengers: number;
  luggage: number;
  vehicle: string;
  /** Total chargeable distance (trip + positioning) for internal records. */
  distanceKm?: number;
  tripDistanceKm?: number;
  approachDistanceKm?: number;
  hours?: number;
  fare: string;
  paymentMethod?: PaymentMethod;
  flightNumber?: string;
  name: string;
  phone: string;
  email: string;
  /** Set for bookings created inside the corporate portal. */
  corporateAccountId?: string;
  costCentreId?: string;
}

export interface QuoteNotification {
  type: "quote";
  quoteId: string;
  companyName: string;
  contactName: string;
  phone: string;
  email: string;
  serviceType: string;
  vehicleType?: string;
  estimatedVehicles: string;
  notes: string;
}

export interface ContactNotification {
  type: "contact";
  name: string;
  phone: string;
  email: string;
  subject: string;
  message: string;
}

export type NotificationPayload =
  | BookingNotification
  | QuoteNotification
  | ContactNotification;

const FALLBACK_ERROR =
  "We couldn't send that automatically, but you can still reach us on WhatsApp.";

/**
 * Client-side helper that posts a notification to the API route.
 * Throws an ApiError carrying a user-facing message on failure.
 */
export async function submitNotification(
  payload: NotificationPayload
): Promise<void> {
  let response: Response;
  try {
    response = await fetch(NOTIFICATION_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new ApiError(
      "We couldn't reach the server. Please try again or use WhatsApp."
    );
  }

  if (!response.ok) {
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    throw new ApiError(data.error || FALLBACK_ERROR, response.status);
  }
}
