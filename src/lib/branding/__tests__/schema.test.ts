import { describe, expect, it } from "vitest";

import { contrastRatio } from "@/lib/tenant/theme";

import { MAX_UPLOAD_BYTES } from "../limits";
import { parseBrandingForm } from "../schema";

function form(entries: Record<string, string | File>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) f.set(k, v);
  return f;
}
const colors = { primary: "#BE185D", secondary: "#fdf2f8", accent: "#7c3aed" };

describe("parseBrandingForm", () => {
  it("acepta colores hex y los normaliza a minúsculas", () => {
    const r = parseBrandingForm(form(colors));
    expect(r.ok && r.data.colors).toEqual({ primary: "#be185d", secondary: "#fdf2f8", accent: "#7c3aed" });
  });

  it("rechaza valores que no son hex de 6 dígitos (incluida inyección de CSS)", () => {
    for (const bad of ["red", "#fff", "#12345", "#gggggg", "red;}body{display:none", "url(javascript:alert(1))", "#ffffff;", ""]) {
      const r = parseBrandingForm(form({ ...colors, primary: bad }));
      expect(r.ok, bad).toBe(false);
    }
  });

  it("limita el peso del archivo antes de leerlo", () => {
    const big = new File([new Uint8Array(MAX_UPLOAD_BYTES + 1)], "logo.png", { type: "image/png" });
    expect(parseBrandingForm(form({ ...colors, logo: big })).ok).toBe(false);
  });

  it("ignora un campo de archivo vacío y respeta 'quitar logo'", () => {
    const empty = new File([], "", { type: "application/octet-stream" });
    const r = parseBrandingForm(form({ ...colors, logo: empty, remove_logo: "true" }));
    expect(r.ok && r.data.logo).toBeNull();
    expect(r.ok && r.data.removeLogo).toBe(true);
  });

  it("si se sube un logo nuevo, 'quitar' no aplica", () => {
    const file = new File([new Uint8Array(10)], "a.png", { type: "image/png" });
    const r = parseBrandingForm(form({ ...colors, logo: file, remove_logo: "true" }));
    expect(r.ok && r.data.removeLogo).toBe(false);
  });
});

describe("contrastRatio", () => {
  it("calcula la relación WCAG", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 0);
    expect(contrastRatio("#ffffff", "#ffffff")).toBe(1);
  });
});
