import { describe, expect, it } from "vitest";

import { addDays, dayOfWeek, localDate, timeToMinutes, zonedMinutesToUtc } from "../time";

describe("time", () => {
  it("convierte hora local del salón a UTC", () => {
    // CDMX no tiene horario de verano desde 2022: UTC-6 todo el año.
    expect(zonedMinutesToUtc("2026-12-10", 9 * 60, "America/Mexico_City").toISOString()).toBe(
      "2026-12-10T15:00:00.000Z",
    );
    expect(zonedMinutesToUtc("2026-07-10", 9 * 60, "America/Mexico_City").toISOString()).toBe(
      "2026-07-10T15:00:00.000Z",
    );
    expect(zonedMinutesToUtc("2026-12-10", 0, "UTC").toISOString()).toBe("2026-12-10T00:00:00.000Z");
  });

  it("respeta el horario de verano", () => {
    // Nueva York: UTC-5 en invierno, UTC-4 en verano.
    expect(zonedMinutesToUtc("2026-01-15", 10 * 60, "America/New_York").toISOString()).toBe(
      "2026-01-15T15:00:00.000Z",
    );
    expect(zonedMinutesToUtc("2026-07-15", 10 * 60, "America/New_York").toISOString()).toBe(
      "2026-07-15T14:00:00.000Z",
    );
    // 2026-03-08 02:30 no existe en Nueva York: se corre una hora (03:30 EDT).
    expect(zonedMinutesToUtc("2026-03-08", 2 * 60 + 30, "America/New_York").toISOString()).toBe(
      "2026-03-08T07:30:00.000Z",
    );
  });

  it("calcula día de la semana, fechas locales y sumas de días", () => {
    expect(dayOfWeek("2026-12-06")).toBe(0); // domingo
    expect(dayOfWeek("2026-12-07")).toBe(1);
    expect(localDate(new Date("2026-12-03T03:00:00Z"), "America/Mexico_City")).toBe("2026-12-02");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(timeToMinutes("09:30:00")).toBe(570);
    expect(timeToMinutes("18:00")).toBe(1080);
  });
});
