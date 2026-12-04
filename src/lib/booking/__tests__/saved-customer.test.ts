import { describe, expect, it } from "vitest";

import { consentKey, hasAcceptedCurrent, parseSaved, serializeSaved, storageKey, type SavedCustomer } from "../saved-customer";

const data: SavedCustomer = { name: "Ana", phone: "5511111111", email: "a@x.com", reminders: true, consent: consentKey("resumen") };

describe("saved-customer", () => {
  it("guarda y lee los mismos datos", () => {
    expect(parseSaved(serializeSaved(data))).toEqual(data);
  });
  it("ignora basura, JSON roto y otra versión del formato", () => {
    expect(parseSaved(null)).toBeNull();
    expect(parseSaved("{")).toBeNull();
    expect(parseSaved(JSON.stringify({ v: 2, ...data }))).toBeNull();
    expect(parseSaved(JSON.stringify({ v: 1, name: 5 }))).toBeNull();
  });
  it("la llave es por salón", () => {
    expect(storageKey("a")).not.toBe(storageKey("b"));
  });
  it("la aceptación vale solo para el mismo aviso", () => {
    expect(hasAcceptedCurrent(data, "resumen")).toBe(true);
    expect(hasAcceptedCurrent(data, "resumen con otro domicilio")).toBe(false);
    expect(hasAcceptedCurrent({ ...data, consent: null }, "resumen")).toBe(false);
    expect(hasAcceptedCurrent(null, "resumen")).toBe(false);
  });
  it("la versión legal vigente va en la llave", () => {
    expect(consentKey("x")).toMatch(/^2026-12-v1:/);
    expect(consentKey("x")).toBe(consentKey("x"));
  });
});
