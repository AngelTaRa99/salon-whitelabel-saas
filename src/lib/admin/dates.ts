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

/** Primer día del mes de `date` (YYYY-MM-DD). */
export function monthStart(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

/** Último día del mes de `date`. */
export function monthEnd(date: string): string {
  return addDays(addMonths(date, 1), -1);
}

/** Primer día del mes `months` meses después (o antes, si es negativo) del de `date`. */
export function addMonths(date: string, months: number): string {
  const [y, m] = date.split("-").map(Number) as [number, number];
  const index = y * 12 + (m - 1) + months;
  return `${String(Math.floor(index / 12)).padStart(4, "0")}-${String((index % 12) + 1).padStart(2, "0")}-01`;
}

/**
 * Semanas (lunes a domingo) que cubren el mes de `date`, incluidos los días de los
 * meses vecinos que completan la primera y la última semana.
 */
export function monthWeeks(date: string): string[][] {
  const first = weekStart(monthStart(date));
  const last = weekDays(monthEnd(date))[6] as string;
  const weeks: string[][] = [];
  for (let d = first; d <= last; d = addDays(d, 7)) weeks.push(weekDays(d));
  return weeks;
}
