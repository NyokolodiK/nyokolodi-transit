import type { ServiceId } from "./booking";
import type { VehicleTierId } from "./pricing";

export interface ChatBookingPrefill {
  service?: ServiceId | string;
  pickup?: string;
  dropoff?: string;
  vehicle?: VehicleTierId;
}

export const OPEN_CHAT_BOOKING_EVENT = "nyokolodi:open-chat-booking";

/**
 * Opens the global Nyoks assistant with a prefilled structured booking draft.
 * Uses a browser event so route pages, fleet cards and the root layout widget
 * stay decoupled.
 */
export function openChatBooking(prefill: ChatBookingPrefill = {}): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<ChatBookingPrefill>(OPEN_CHAT_BOOKING_EVENT, {
      detail: prefill,
    })
  );
}
