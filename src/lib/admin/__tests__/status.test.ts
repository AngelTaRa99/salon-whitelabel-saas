import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { APPOINTMENT_STATUSES, canTransition, statusActions, TRANSITIONS } from "../status";

describe("transiciones de estado", () => {
  it("sigue el flujo normal de una cita", () => {
    expect(canTransition("pending", "confirmed")).toBe(true);
    expect(canTransition("confirmed", "in_progress")).toBe(true);
    expect(canTransition("in_progress", "completed")).toBe(true);
  });

  it("bloquea saltos inválidos", () => {
    expect(canTransition("completed", "cancelled")).toBe(false);
    expect(canTransition("cancelled", "completed")).toBe(false);
    expect(canTransition("pending", "completed")).toBe(false);
    expect(canTransition("confirmed", "pending")).toBe(false);
  });

  it("pone la acción principal primero", () => {
    expect(statusActions("pending")[0]).toMatchObject({ to: "confirmed", label: "Confirmar", primary: true });
    expect(statusActions("confirmed")[0]).toMatchObject({ to: "in_progress", primary: true });
    expect(statusActions("completed").every((a) => !a.primary)).toBe(true);
  });

  it("coincide con la tabla de la migración SQL", () => {
    const sql = readFileSync(
      fileURLToPath(new URL("../../../../supabase/migrations/20261204000000_sprint3_admin.sql", import.meta.url)),
      "utf8",
    );
    const body = sql.slice(sql.indexOf("FUNCTION appointment_transition_allowed"), sql.indexOf("$$;", sql.indexOf("FUNCTION appointment_transition_allowed")));
    const pairs = [...body.matchAll(/\('(\w+)'(?:::[\w.]+)?,\s*'(\w+)'(?:::[\w.]+)?\)/g)].map((m) => `${m[1]}>${m[2]}`);
    const ts = APPOINTMENT_STATUSES.flatMap((from) => TRANSITIONS[from].map((to) => `${from}>${to}`));
    expect(new Set(pairs)).toEqual(new Set(ts));
  });
});
