import type { BrandColors } from "./types";

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

export const DEFAULT_BRAND_COLORS: BrandColors = {
  primary: "#000000",
  secondary: "#ffffff",
  accent: "#4f46e5",
};

/** Luminancia relativa WCAG de un color #rrggbb. */
function luminance(hex: string): number {
  const channel = (start: number): number => {
    const v = parseInt(hex.slice(start, start + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/** Texto negro o blanco, según cuál contraste mejor con el fondo dado. */
export function readableForeground(background: string): "#000000" | "#ffffff" {
  return luminance(background) > 0.179 ? "#000000" : "#ffffff";
}

/** Relación de contraste WCAG entre dos colores #rrggbb (1 a 21). */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

function safeHex(value: string, fallback: string): string {
  return HEX_RE.test(value) ? value.toLowerCase() : fallback;
}

/**
 * Genera el CSS de variables del tenant. Los valores se validan como hex estricto,
 * por lo que es seguro inyectarlo en un <style> (no hay forma de escapar del bloque).
 */
export function buildThemeCss(colors: BrandColors): string {
  const primary = safeHex(colors.primary, DEFAULT_BRAND_COLORS.primary);
  const secondary = safeHex(colors.secondary, DEFAULT_BRAND_COLORS.secondary);
  const accent = safeHex(colors.accent, DEFAULT_BRAND_COLORS.accent);
  return [
    ":root{",
    `--primary-color:${primary};`,
    `--secondary-color:${secondary};`,
    `--accent-color:${accent};`,
    `--primary-foreground:${readableForeground(primary)};`,
    `--secondary-foreground:${readableForeground(secondary)};`,
    `--accent-foreground:${readableForeground(accent)};`,
    "}",
  ].join("");
}
