import { describe, expect, it } from "vitest";

import { addMonths, monthEnd, monthStart, monthWeeks, parseAgendaDate, weekDays, weekStart } from "../dates";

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

describe("vista mensual", () => {
  it("calcula inicio, fin y navegación por meses", () => {
    expect(monthStart("2026-12-17")).toBe("2026-12-01");
    expect(monthEnd("2026-12-17")).toBe("2026-12-31");
    expect(monthEnd("2028-02-10")).toBe("2028-02-29"); // bisiesto
    expect(monthEnd("2026-02-10")).toBe("2026-02-28");
    expect(addMonths("2026-12-31", 1)).toBe("2027-01-01");
    expect(addMonths("2026-01-15", -1)).toBe("2025-12-01");
    expect(addMonths("2026-03-31", -1)).toBe("2026-02-01");
    expect(addMonths("2026-06-10", 0)).toBe("2026-06-01");
  });

  it("arma semanas de lunes a domingo que cubren todo el mes", () => {
    const weeks = monthWeeks("2026-12-10"); // 1 dic 2026 es martes; 31 dic es jueves
    expect(weeks).toHaveLength(5);
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    expect(weeks[0]?.[0]).toBe("2026-11-30");
    expect(weeks[4]?.[6]).toBe("2027-01-03");
    const flat = weeks.flat();
    expect(flat).toContain("2026-12-01");
    expect(flat).toContain("2026-12-31");
    expect(new Set(flat).size).toBe(flat.length);
  });

  it("no agrega una semana de más cuando el mes termina en domingo", () => {
    // Mayo 2026: del 1 (viernes) al 31 (domingo) => 5 semanas, de lunes 27 abr a domingo 31 may.
    const weeks = monthWeeks("2026-05-15");
    expect(weeks).toHaveLength(5);
    expect(weeks[0]?.[0]).toBe("2026-04-27");
    expect(weeks[4]?.[6]).toBe("2026-05-31");
    // Febrero 2027 empieza en lunes y termina en domingo: exactamente 4 semanas.
    expect(monthWeeks("2027-02-10")).toHaveLength(4);
  });
});
