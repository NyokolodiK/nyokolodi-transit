import type { BookingRecord } from "../bookings-store";

export function normalizePhoneDigits(value?: string | null): string {
  const digits = (value ?? "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("0027")) return digits.slice(2);
  if (digits.startsWith("0") && digits.length === 10) return `27${digits.slice(1)}`;
  return digits;
}

export function normalizeEmail(value?: string | null): string {
  return (value ?? "").trim().toLowerCase();
}

export function isValidContactInput(contact: string): boolean {
  const trimmed = contact.trim();
  if (!trimmed) return false;
  if (trimmed.includes("@")) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
  }
  const digits = normalizePhoneDigits(trimmed);
  return digits.length >= 9 && digits.length <= 15;
}

/**
 * A portal lookup succeeds only when the supplied contact matches the phone
 * or email stored on the booking. Mismatches are intentionally indistinguishable
 * from missing bookings to prevent reference enumeration.
 */
export function contactMatchesBooking(
  booking: Pick<BookingRecord, "customer_phone" | "customer_email">,
  contact: string
): boolean {
  const trimmed = contact.trim();
  if (!trimmed) return false;
  if (trimmed.includes("@")) {
    return (
      Boolean(booking.customer_email) &&
      normalizeEmail(contact) === normalizeEmail(booking.customer_email)
    );
  }
  const supplied = normalizePhoneDigits(contact);
  const stored = normalizePhoneDigits(booking.customer_phone);
  return supplied.length >= 9 && stored.length >= 9 && supplied === stored;
}
