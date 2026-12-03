import { addDays, dayOfWeek, localDate } from "@/lib/booking/time";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Fecha válida YYYY-MM-DD de los searchParams, o hoy en la zona del salón. */
export function parseAgendaDate(value: string | string[] | undefined, timeZone: string, now = new Date()): string {
  const v = Array.isArray(value) ? value[0] : value;
  if (v && DATE_RE.test(v)) {
    const [y, m, d] = v.split("-").map(Number) as [number, number, number];
    const check = new Date(Date.UTC(y, m - 1, d));
    if (check.getUTCFullYear() === y && check.getUTCMonth() === m - 1 && check.getUTCDate() === d) return v;
  }
  return localDate(now, timeZone);
}

/** Lunes de la semana de `date` (semana de lunes a domingo). */
export function weekStart(date: string): string {
  const dow = dayOfWeek(date); // 0 = domingo
  return addDays(date, dow === 0 ? -6 : 1 - dow);
}

export function weekDays(date: string): string[] {
  const start = weekStart(date);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}
