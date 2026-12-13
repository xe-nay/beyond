// Calendar dates as "YYYY-MM-DD" in local time. Arithmetic at noon, so a daylight-saving change never moves a date.
export function addDays(date: string, n: number) {
  const [y, m, d] = date.split('-').map(Number);
  const x = new Date(y, m - 1, d + n, 12);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

/** Day of the week, 0 = Sunday (as Date.getDay). */
export const dayOfWeek = (date: string) => { const [y, m, d] = date.split('-').map(Number); return new Date(y, m - 1, d, 12).getDay(); };
