// Calendar dates as "YYYY-MM-DD" in local time. Arithmetic at noon, so a daylight-saving change never moves a date.
export function addDays(date: string, n: number) {
  const [y, m, d] = date.split('-').map(Number);
  return dayOf(new Date(y, m - 1, d + n, 12));
}

/** The calendar day of a moment. */
export const dayOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** One day in milliseconds, for moments (not calendar days: those use addDays and daysBetween). */
export const DAY = 86400000;

/** Whole days from one date to another (negative when `to` is earlier). */
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / DAY);

/** Day of the week, 0 = Sunday (as Date.getDay). */
export const dayOfWeek = (date: string) => { const [y, m, d] = date.split('-').map(Number); return new Date(y, m - 1, d, 12).getDay(); };
/** Day of the week as plans count it, 0 = Monday. */
export const weekdayOf = (date: string) => (dayOfWeek(date) + 6) % 7;
/** Monday of the week a date is in. */
export const mondayOf = (date: string) => addDays(date, -weekdayOf(date));
