import { describe, expect, it } from "vitest";

import { appointmentNotice, isNewAppointment } from "../realtime";

const tz = "America/Mexico_City";
const start = "2026-12-10T16:00:00+00:00";

describe("appointmentNotice", () => {
  it("avisa de una cita nueva", () => {
    const text = appointmentNotice({ eventType: "INSERT", new: { status: "pending", start_at: start }, old: {} }, tz);
    expect(text).toMatch(/^Nueva cita agendada para /);
  });

  it("avisa cuando una cita pendiente pasa a confirmada", () => {
    const text = appointmentNotice(
      { eventType: "UPDATE", new: { status: "confirmed", start_at: start }, old: { status: "pending" } },
      tz,
    );
    expect(text).toMatch(/^Cita confirmada para /);
  });

  it("no avisa de otros cambios", () => {
    const base = { start_at: start };
    expect(appointmentNotice({ eventType: "UPDATE", new: { ...base, status: "completed" }, old: { status: "confirmed" } }, tz)).toBeNull();
    expect(appointmentNotice({ eventType: "UPDATE", new: { ...base, status: "confirmed" }, old: { status: "confirmed" } }, tz)).toBeNull();
    expect(appointmentNotice({ eventType: "INSERT", new: { ...base, status: "cancelled" }, old: {} }, tz)).toBeNull();
    expect(appointmentNotice({ eventType: "DELETE", new: {}, old: { id: "x" } }, tz)).toBeNull();
  });

  it("tolera una fecha ausente", () => {
    expect(appointmentNotice({ eventType: "INSERT", new: { status: "pending" }, old: {} }, tz)).toBe("Nueva cita agendada");
  });
});

describe("isNewAppointment", () => {
  it("solo INSERT pendiente o confirmada", () => {
    expect(isNewAppointment({ eventType: "INSERT", new: { status: "pending" }, old: {} })).toBe(true);
    expect(isNewAppointment({ eventType: "INSERT", new: { status: "cancelled" }, old: {} })).toBe(false);
    expect(isNewAppointment({ eventType: "UPDATE", new: { status: "confirmed" }, old: { status: "pending" } })).toBe(false);
  });
});
