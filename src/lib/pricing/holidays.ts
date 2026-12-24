/**
 * South African public holidays (Public Holidays Act 36 of 1994).
 *
 * Computes the statutory fixed dates plus Easter-derived holidays, and
 * applies the Sunday -> following Monday observed rule. Callers can still
 * override the result per quote (e.g. for a proclaimed special holiday).
 */

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function toIso(year: number, month: number, day: number): string {
  return `${year}-${pad(month)}-${pad(day)}`;
}

function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return toIso(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

/** UTC weekday: 0 = Sunday. */
function weekday(isoDate: string): number {
  return new Date(`${isoDate}T00:00:00Z`).getUTCDay();
}

/** Gregorian Easter Sunday (Meeus/Jones/Butcher algorithm). */
function easterSunday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return toIso(year, month, day);
}

const holidayCache = new Map<number, Set<string>>();

/** Returns every public holiday date (YYYY-MM-DD) for a given year. */
export function getSouthAfricanPublicHolidays(year: number): string[] {
  const cached = holidayCache.get(year);
  if (cached) return Array.from(cached).sort();

  const easter = easterSunday(year);
  const statutory = [
    toIso(year, 1, 1), // New Year's Day
    toIso(year, 3, 21), // Human Rights Day
    addDays(easter, -2), // Good Friday
    addDays(easter, 1), // Family Day
    toIso(year, 4, 27), // Freedom Day
    toIso(year, 5, 1), // Workers' Day
    toIso(year, 6, 16), // Youth Day
    toIso(year, 8, 9), // National Women's Day
    toIso(year, 9, 24), // Heritage Day
    toIso(year, 12, 16), // Day of Reconciliation
    toIso(year, 12, 25), // Christmas Day
    toIso(year, 12, 26), // Day of Goodwill
  ];

  const all = new Set(statutory);
  for (const date of statutory) {
    if (weekday(date) === 0) {
      all.add(addDays(date, 1));
    }
  }
  holidayCache.set(year, all);
  return Array.from(all).sort();
}

export function isSouthAfricanPublicHoliday(isoDate: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return false;
  const year = Number(isoDate.slice(0, 4));
  if (!Number.isFinite(year)) return false;
  return getSouthAfricanPublicHolidays(year).includes(isoDate);
}
