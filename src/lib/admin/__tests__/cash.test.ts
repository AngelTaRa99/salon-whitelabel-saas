import { describe, expect, it } from "vitest";

import { cashRange, computeCommissions, parseCashView, shiftCashDate, summarizeMovements } from "../cash";

describe("corte de caja", () => {
  it("calcula el rango de día, semana y mes", () => {
    expect(cashRange("dia", "2026-12-03")).toEqual({ from: "2026-12-03", to: "2026-12-03" });
    expect(cashRange("semana", "2026-12-03")).toEqual({ from: "2026-11-30", to: "2026-12-06" });
    expect(cashRange("mes", "2026-02-10")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(cashRange("mes", "2028-02-10").to).toBe("2028-02-29");
  });

  it("navega al corte anterior y siguiente", () => {
    expect(shiftCashDate("dia", "2026-12-01", -1)).toBe("2026-11-30");
    expect(shiftCashDate("semana", "2026-12-03", 1)).toBe("2026-12-10");
    expect(shiftCashDate("mes", "2026-12-15", 1)).toBe("2027-01-01");
    expect(shiftCashDate("mes", "2026-01-15", -1)).toBe("2025-12-01");
  });

  it("valida la vista", () => {
    expect(parseCashView("semana")).toBe("semana");
    expect(parseCashView("x")).toBe("dia");
    expect(parseCashView(undefined)).toBe("dia");
  });

  it("suma sin errores de punto flotante", () => {
    const s = summarizeMovements([
      { type: "income", amount: 0.1 },
      { type: "income", amount: 0.2 },
      { type: "expense", amount: 0.05 },
    ]);
    expect(s).toEqual({ income: 0.3, expense: 0.05, balance: 0.25 });
  });

  it("calcula comisiones solo de citas terminadas", () => {
    const rows = computeCommissions(
      [
        { staffId: "a", staffName: "Ana", totalPrice: 350, status: "completed" },
        { staffId: "a", staffName: "Ana", totalPrice: 250, status: "completed" },
        { staffId: "a", staffName: "Ana", totalPrice: 999, status: "cancelled" },
        { staffId: "b", staffName: "Beto", totalPrice: 150, status: "completed" },
      ],
      new Map([
        ["a", 40],
        ["b", 33.33],
      ]),
    );
    expect(rows[0]).toMatchObject({ staffId: "a", appointments: 2, sales: 600, commission: 240 });
    expect(rows[1]).toMatchObject({ staffId: "b", commission: 50 });
  });
});
