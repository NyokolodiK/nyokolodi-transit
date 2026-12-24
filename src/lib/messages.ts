import { SITE, buildWhatsAppLink } from "./site";
import { POSITIONING_DISCOUNT_PERCENT } from "./rates";

export interface BookingMessageInput {
  reference: string;
}

export function bookingWhatsAppLink(input: BookingMessageInput): string {
  return buildWhatsAppLink(
    `Hello ${SITE.name}, I submitted booking request ${input.reference} and would like to confirm availability.`
  );
}

export interface BookingEnquiryMessageInput {
  service: string;
  pickup?: string;
  dropoff?: string;
  date?: string;
  time?: string;
  passengers?: number | string;
  luggage?: number | string;
  vehicle?: string;
}

function detailLine(label: string, value?: string | number): string {
  const detail = value === undefined ? "" : String(value).trim();
  return detail ? `- ${label}: ${detail}` : "";
}

export function bookingEnquiryWhatsAppLink(
  input: BookingEnquiryMessageInput
): string {
  const lines = [
    `Hello ${SITE.name}, I'd like to request a shuttle booking:`,
    detailLine("Service", input.service),
    detailLine("Pickup", input.pickup),
    detailLine("Destination", input.dropoff),
    detailLine("Date", input.date),
    detailLine("Time", input.time),
    detailLine("Passengers", input.passengers),
    detailLine("Luggage", input.luggage),
    detailLine("Vehicle", input.vehicle),
    "- Source: Website booking form",
    "Please confirm availability and the final fare.",
  ].filter(Boolean);

  return buildWhatsAppLink(lines.join("\n"));
}

export function quoteWhatsAppLink(quoteId: string): string {
  return buildWhatsAppLink(
    `Hello ${SITE.name}, I submitted quote request ${quoteId} and would like to follow up.`
  );
}

export function contactWhatsAppLink(): string {
  return buildWhatsAppLink(
    `Hello ${SITE.name}, I submitted an enquiry through the website and would like to follow up.`
  );
}

export interface RouteMessageInput {
  origin: string;
  destination: string;
  distanceKm: number;
  deadheadDistanceKm: number;
  chargeableDistanceKm: number;
  fareDisplay: string;
  slug?: string;
}

export function routeWhatsAppLink(input: RouteMessageInput): string {
  const lines = [
    `Hello ${SITE.name}, I'd like to book a shuttle:`,
    `- Route: ${input.origin} to ${input.destination} (~${input.distanceKm} km)`,
    `- Fare distance: ~${input.chargeableDistanceKm} km, including ${input.deadheadDistanceKm} km from Centurion to pickup (${POSITIONING_DISCOUNT_PERCENT}% discounted)`,
    `- Estimated Sedan Fare: from ${input.fareDisplay}`,
    `- Preferred Payment: Bank EFT / Cash`,
    input.slug ? `- Source: /shuttle/${input.slug}` : "",
  ].filter(Boolean);

  return buildWhatsAppLink(lines.join("\n"));
}
