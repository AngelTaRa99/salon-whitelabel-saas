import { describe, expect, it } from "vitest";

import { parseAgendaDate, weekDays, weekStart } from "../dates";

describe("fechas de la agenda", () => {
  it("acepta fechas válidas y cae a hoy en la zona del salón", () => {
    expect(parseAgendaDate("2026-12-10", "UTC")).toBe("2026-12-10");
    const now = new Date("2026-12-04T03:00:00Z"); // 3 dic, 21:00 en CDMX
    expect(parseAgendaDate(undefined, "America/Mexico_City", now)).toBe("2026-12-03");
    expect(parseAgendaDate("2026-02-30", "America/Mexico_City", now)).toBe("2026-12-03");
    expect(parseAgendaDate("basura", "UTC", now)).toBe("2026-12-04");
  });

  it("calcula la semana de lunes a domingo", () => {
    expect(weekStart("2026-12-03")).toBe("2026-11-30"); // jueves -> lunes
    expect(weekStart("2026-12-06")).toBe("2026-11-30"); // domingo -> lunes anterior
    expect(weekDays("2026-12-03")).toHaveLength(7);
    expect(weekDays("2026-12-03")[6]).toBe("2026-12-06");
  });
});
