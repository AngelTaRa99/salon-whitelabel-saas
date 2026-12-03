import { LOCALE } from "@/lib/booking/format";
import { zonedMinutesToUtc } from "@/lib/booking/time";

/** "jueves 3 de diciembre" para una fecha local YYYY-MM-DD del salón. */
export function formatDayLong(date: string, timeZone: string): string {
  return new Intl.DateTimeFormat(LOCALE, { timeZone, weekday: "long", day: "numeric", month: "long" }).format(
    zonedMinutesToUtc(date, 12 * 60, timeZone),
  );
}

/** "diciembre de 2026" para el mes de una fecha local YYYY-MM-DD. */
export function formatMonth(date: string, timeZone: string): string {
  return new Intl.DateTimeFormat(LOCALE, { timeZone, month: "long", year: "numeric" }).format(
    zonedMinutesToUtc(date, 12 * 60, timeZone),
  );
}

/** "jue 3" para encabezados compactos. */
export function formatDayShort(date: string, timeZone: string): string {
  return new Intl.DateTimeFormat(LOCALE, { timeZone, weekday: "short", day: "numeric" })
    .format(zonedMinutesToUtc(date, 12 * 60, timeZone))
    .replace(".", "");
}

export function formatDate(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat(LOCALE, { timeZone, day: "numeric", month: "short", year: "numeric" }).format(instant);
}

/** Hora local HH:MM (24 h) de un instante, para inputs type=time. */
export function localTimeValue(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(instant);
}

export function formatPhone(phone: string): string {
  const d = phone.replace(/\D/g, "");
  if (d.length === 10) return `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
  return d;
}

export const WEEKDAY_NAMES = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"] as const;
