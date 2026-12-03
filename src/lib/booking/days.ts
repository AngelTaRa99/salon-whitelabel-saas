import type { DayOption } from "@/components/booking/booking-flow";

import { BOOKING_DAYS_AHEAD } from "./availability";
import { LOCALE } from "./format";
import { addDays, localDate, zonedMinutesToUtc } from "./time";

/** Días que el portal ofrece (hoy + BOOKING_DAYS_AHEAD) con sus etiquetas en la zona del salón. */
export function buildDays(timeZone: string): DayOption[] {
  const today = localDate(new Date(), timeZone);
  const weekday = new Intl.DateTimeFormat(LOCALE, { timeZone, weekday: "short" });
  const month = new Intl.DateTimeFormat(LOCALE, { timeZone, month: "short" });
  const long = new Intl.DateTimeFormat(LOCALE, { timeZone, weekday: "long", day: "numeric", month: "long" });

  return Array.from({ length: BOOKING_DAYS_AHEAD + 1 }, (_, i) => {
    const date = addDays(today, i);
    // Mediodía local: evita saltos de día por cambios de horario.
    const noon = zonedMinutesToUtc(date, 12 * 60, timeZone);
    return {
      date,
      weekday: i === 0 ? "Hoy" : i === 1 ? "Mañana" : weekday.format(noon).replace(".", ""),
      day: Number(date.slice(8, 10)),
      month: month.format(noon).replace(".", ""),
      longLabel: long.format(noon),
    };
  });
}
