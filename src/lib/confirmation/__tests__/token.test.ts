import { describe, expect, it } from "vitest";

import { confirmationUrl, generateToken, hashToken, isWellFormedToken } from "../token";

describe("token de confirmación", () => {
  it("es aleatorio, de 256 bits y en base64url", () => {
    const tokens = new Set(Array.from({ length: 500 }, generateToken));
    expect(tokens.size).toBe(500);
    for (const t of tokens) {
      expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(isWellFormedToken(t)).toBe(true);
    }
  });

  it("no se parece a un id de cita (UUID)", () => {
    expect(generateToken()).not.toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-/i);
  });

  it("rechaza valores mal formados antes de tocar la base de datos", () => {
    for (const bad of ["", "abc", "a".repeat(42), "a".repeat(44), `${"a".repeat(42)}!`, `${"a".repeat(42)}/`, "../../etc/passwd", undefined, null, 42]) {
      expect(isWellFormedToken(bad)).toBe(false);
    }
  });

  it("guarda solo el hash: SHA-256 hex, determinista y distinto del token", () => {
    const t = generateToken();
    const h = hashToken(t);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(h).toBe(hashToken(t));
    expect(h).not.toContain(t);
    expect(hashToken(generateToken())).not.toBe(h);
    // Vector conocido de SHA-256.
    expect(hashToken("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("arma el enlace con el origen y el prefijo del salón", () => {
    const t = "a".repeat(43);
    expect(confirmationUrl("https://x.com", "", t)).toBe(`https://x.com/confirmar/${t}`);
    expect(confirmationUrl("https://plat.app", "/s/mi-salon", t)).toBe(`https://plat.app/s/mi-salon/confirmar/${t}`);
  });
});
