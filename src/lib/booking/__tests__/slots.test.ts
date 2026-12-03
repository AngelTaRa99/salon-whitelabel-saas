import { describe, expect, it } from "vitest";

import { calculateAvailableSlots, type SlotInput, type WorkingHoursRow } from "../slots";

const TZ = "America/Mexico_City"; // UTC-6
const DATE = "2026-12-10"; // jueves
const THURSDAY = 4;

function hours(staffId: string, start: string, end: string, isWorkingDay = true): WorkingHoursRow {
  return { staffId, dayOfWeek: THURSDAY, startTime: start, endTime: end, isWorkingDay };
}

function base(over: Partial<SlotInput> = {}): SlotInput {
  return {
    date: DATE,
    timeZone: TZ,
    durationMinutes: 45,
    bufferMinutes: 15,
    staffIds: ["ana"],
    workingHours: [hours("ana", "09:00:00", "13:00:00")],
    busy: [],
    now: new Date("2026-12-01T00:00:00Z"),
    ...over,
  };
}

/** Hora local HH:MM de un slot. */
const hhmm = (d: Date) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(d);

describe("calculateAvailableSlots", () => {
  it("genera slots cada duración + buffer dentro del horario", () => {
    const slots = calculateAvailableSlots(base());
    expect(slots.map((s) => hhmm(s.start))).toEqual(["09:00", "10:00", "11:00", "12:00"]);
    const first = slots[0]!;
    expect(first.end.getTime() - first.start.getTime()).toBe(60 * 60_000);
    expect(first.staffIds).toEqual(["ana"]);
  });

  it("no genera slots que terminen después del horario", () => {
    const slots = calculateAvailableSlots(base({ workingHours: [hours("ana", "09:00", "12:30")] }));
    expect(slots.map((s) => hhmm(s.start))).toEqual(["09:00", "10:00", "11:00"]);
  });

  it("excluye slots que se empalman con citas o bloqueos", () => {
    const slots = calculateAvailableSlots(
      base({
        busy: [
          // Cita 10:30-11:00 local: tapa los slots de 10:00 y nada más.
          { staffId: "ana", start: new Date("2026-12-10T16:30:00Z"), end: new Date("2026-12-10T17:00:00Z") },
          // Bloqueo que termina justo cuando empieza el slot de 12:00: no lo tapa.
          { staffId: "ana", start: new Date("2026-12-10T17:30:00Z"), end: new Date("2026-12-10T18:00:00Z") },
          // Ocupado de otro staff: no afecta a Ana.
          { staffId: "luis", start: new Date("2026-12-10T15:00:00Z"), end: new Date("2026-12-10T19:00:00Z") },
        ],
      }),
    );
    expect(slots.map((s) => hhmm(s.start))).toEqual(["09:00", "12:00"]);
  });

  it("descarta slots pasados y respeta la antelación mínima", () => {
    const now = new Date("2026-12-10T16:10:00Z"); // 10:10 local
    expect(calculateAvailableSlots(base({ now })).map((s) => hhmm(s.start))).toEqual(["11:00", "12:00"]);
    expect(
      calculateAvailableSlots(base({ now, minLeadMinutes: 60 })).map((s) => hhmm(s.start)),
    ).toEqual(["12:00"]);
  });

  it("sin horario ese día o día no laborable no hay slots", () => {
    expect(calculateAvailableSlots(base({ date: "2026-12-11" }))).toEqual([]);
    expect(
      calculateAvailableSlots(base({ workingHours: [hours("ana", "09:00", "13:00", false)] })),
    ).toEqual([]);
  });

  it("'Cualquiera disponible' consolida staff por horario", () => {
    const slots = calculateAvailableSlots(
      base({
        staffIds: ["ana", "luis"],
        workingHours: [hours("ana", "09:00", "11:00"), hours("luis", "10:00", "12:00")],
        busy: [{ staffId: "ana", start: new Date("2026-12-10T15:00:00Z"), end: new Date("2026-12-10T16:00:00Z") }],
      }),
    );
    expect(slots.map((s) => [hhmm(s.start), s.staffIds])).toEqual([
      ["10:00", ["ana", "luis"]],
      ["11:00", ["luis"]],
    ]);
  });

  it("ignora duraciones inválidas", () => {
    expect(calculateAvailableSlots(base({ durationMinutes: 0, bufferMinutes: 0 }))).toEqual([]);
  });
});
