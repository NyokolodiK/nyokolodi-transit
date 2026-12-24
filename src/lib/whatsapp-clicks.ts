export const WHATSAPP_CLICK_PLACEMENTS = [
  "booking_form",
  "booking_confirmation",
  "contact_confirmation",
  "contact_page",
  "navbar",
  "other",
  "quote_confirmation",
  "route_page_footer",
  "route_page_hero",
] as const;

export type WhatsAppClickPlacement =
  (typeof WHATSAPP_CLICK_PLACEMENTS)[number];

const placementSet = new Set<string>(WHATSAPP_CLICK_PLACEMENTS);

export function isWhatsAppClickPlacement(
  value: unknown
): value is WhatsAppClickPlacement {
  return typeof value === "string" && placementSet.has(value);
}

export function parseWhatsAppClickEvent(
  value: unknown
): { placement: WhatsAppClickPlacement } | null {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value) ||
    Object.keys(value).length !== 1 ||
    !("placement" in value) ||
    !isWhatsAppClickPlacement(value.placement)
  ) {
    return null;
  }

  return { placement: value.placement };
}
