/**
 * South African Standard Time (SAST) is fixed at UTC+02:00 with no daylight
 * saving, so we can convert deterministically without relying on the host
 * machine's timezone.
 */
const SAST_OFFSET_MINUTES = 120;

export interface SastDateTimeParts {
  /** Calendar date in SAST, formatted YYYY-MM-DD. */
  date: string;
  year: number;
  hour: number;
  minute: number;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/**
 * Normalizes an ISO-8601 pickup date/time to a parseable timestamp.
 * Naive strings (e.g. "2026-12-25T20:00") are interpreted as SAST.
 */
export function normalizeSastDateTime(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new RangeError("pickupDateTime is required");
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return `${trimmed}T00:00:00+02:00`;
  }
  const dateMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
  if (!dateMatch) {
    throw new RangeError(`Invalid pickupDateTime: "${input}"`);
  }
  const [, yearText, monthText, dayText, hourText, minuteText] = dateMatch;
  const check = new Date(
    Date.UTC(Number(yearText), Number(monthText) - 1, Number(dayText))
  );
  if (
    check.getUTCFullYear() !== Number(yearText) ||
    check.getUTCMonth() !== Number(monthText) - 1 ||
    check.getUTCDate() !== Number(dayText) ||
    (hourText !== undefined &&
      (Number(hourText) > 23 || Number(minuteText) > 59))
  ) {
    throw new RangeError(`Invalid pickupDateTime: "${input}"`);
  }
  let normalized = trimmed.replace(" ", "T");
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(normalized)) {
    normalized += ":00";
  }
  if (!/(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalized)) {
    normalized += "+02:00";
  }
  return normalized;
}

export function parsePickupDateTime(input: string): {
  date: Date;
  parts: SastDateTimeParts;
} {
  const normalized = normalizeSastDateTime(input);
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) {
    throw new RangeError(`Invalid pickupDateTime: "${input}"`);
  }

  // Shift to SAST and read UTC fields so the result is timezone-independent.
  const shifted = new Date(date.getTime() + SAST_OFFSET_MINUTES * 60_000);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  return {
    date,
    parts: {
      date: `${year}-${pad(month)}-${pad(day)}`,
      year,
      hour: shifted.getUTCHours(),
      minute: shifted.getUTCMinutes(),
    },
  };
}

function normalizeTime(time?: string): string {
  const match = (time ?? "").trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return "12:00:00";
  const hour = Math.min(23, Math.max(0, Number(match[1])));
  const minute = Math.min(59, Math.max(0, Number(match[2])));
  return `${pad(hour)}:${pad(minute)}:00`;
}

/**
 * Combines the booking form's date + time fields into an ISO-8601 SAST
 * timestamp for the pricing engine. When the date is still blank we use a
 * neutral weekday so the preview can still apply the time-of-day surcharge
 * without guessing a public holiday.
 */
export function buildPickupDateTime(date?: string, time?: string): string {
  const cleanDate = (date ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    return `${cleanDate}T${normalizeTime(time)}+02:00`;
  }
  return `2000-01-03T${normalizeTime(time)}+02:00`;
}
