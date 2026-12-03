import { describe, expect, it } from "vitest";

import { isLogoPath, logoUrl, newLogoPath } from "../path";

const T = "aaaaaaaa-0000-0000-0000-000000000001";
const OTHER = "bbbbbbbb-0000-0000-0000-000000000001";

describe("rutas del logo", () => {
  it("genera nombres únicos con la forma exacta, en la carpeta del salón", () => {
    const a = newLogoPath(T);
    const b = newLogoPath(T);
    expect(a).toMatch(/^aaaaaaaa-0000-0000-0000-000000000001\/logo-[0-9a-f]{16}\.webp$/);
    expect(a).not.toBe(b);
    expect(isLogoPath(a, T)).toBe(true);
  });

  it("rechaza rutas de otro salón, con '../', subcarpetas o extensiones raras", () => {
    const ok = `${T}/logo-0123456789abcdef.webp`;
    expect(isLogoPath(ok, T)).toBe(true);
    expect(isLogoPath(ok, OTHER)).toBe(false); // otro salón
    const bad = [
      `${T}/../${OTHER}/logo-0123456789abcdef.webp`,
      `../${T}/logo-0123456789abcdef.webp`,
      `${T}/x/logo-0123456789abcdef.webp`,
      `${T}/logo-0123456789abcdef.svg`,
      `${T}/logo-0123456789abcdef.webp.php`,
      `${T}/logo-0123456789abcdef.php.webp`,
      `${T}/logo-0123456789ABCDEF.webp`,
      `${T}/logo-short.webp`,
      `${T}/logo-0123456789abcdef.webp\n`,
      `/${T}/logo-0123456789abcdef.webp`,
      `https://evil.test/${T}/logo-0123456789abcdef.webp`,
      "",
    ];
    for (const p of bad) expect(isLogoPath(p, T), p).toBe(false);
    expect(isLogoPath(null)).toBe(false);
    expect(isLogoPath(undefined)).toBe(false);
  });

  it("logoUrl solo construye URLs del bucket público para rutas válidas", () => {
    const path = `${T}/logo-0123456789abcdef.webp`;
    expect(logoUrl(path, "https://x.supabase.co/")).toBe(`https://x.supabase.co/storage/v1/object/public/branding/${path}`);
    expect(logoUrl("javascript:alert(1)", "https://x.supabase.co")).toBeNull();
    expect(logoUrl(`../${path}`, "https://x.supabase.co")).toBeNull();
    expect(logoUrl(null, "https://x.supabase.co")).toBeNull();
    expect(logoUrl(path, undefined)).toBeNull();
  });
});
