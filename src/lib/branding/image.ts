import sharp from "sharp";

import { LOGO_MAX_SIDE, MAX_INPUT_PIXELS, MAX_UPLOAD_BYTES, MIN_SIDE, OUTPUT_MAX_BYTES } from "./limits";

export type LogoErrorCode =
  | "EMPTY"
  | "TOO_LARGE"
  | "UNSUPPORTED_TYPE"
  | "INVALID_IMAGE"
  | "TOO_MANY_PIXELS"
  | "TOO_SMALL"
  | "ANIMATED"
  | "OUTPUT_TOO_LARGE";

export const LOGO_ERRORS: Record<LogoErrorCode, string> = {
  EMPTY: "El archivo está vacío.",
  TOO_LARGE: "La imagen pesa más de 4 MB. Elige una más ligera.",
  UNSUPPORTED_TYPE: "Formato no permitido. Sube una imagen PNG, JPG o WebP.",
  INVALID_IMAGE: "No pudimos leer la imagen. Puede estar dañada; prueba con otra.",
  TOO_MANY_PIXELS: "La imagen es demasiado grande en píxeles. Redúcela (máximo 5000 × 5000).",
  TOO_SMALL: "La imagen es muy pequeña. Usa una de al menos 32 × 32 píxeles.",
  ANIMATED: "No se permiten imágenes animadas.",
  OUTPUT_TOO_LARGE: "No pudimos reducir la imagen lo suficiente. Prueba con un logo más simple.",
};

export type LogoResult =
  | { ok: true; bytes: Buffer; width: number; height: number }
  | { ok: false; code: LogoErrorCode };

type Format = "png" | "jpeg" | "webp";

/**
 * Detecta el formato por los primeros bytes (firma real del archivo), no por la
 * extensión ni por el Content-Type que declara el navegador, que el usuario controla.
 * SVG, GIF, HTML, PDF y cualquier otro formato quedan fuera.
 */
export function detectFormat(buf: Uint8Array): Format | null {
  const at = (i: number) => buf[i];
  if (
    buf.length >= 8 &&
    at(0) === 0x89 && at(1) === 0x50 && at(2) === 0x4e && at(3) === 0x47 &&
    at(4) === 0x0d && at(5) === 0x0a && at(6) === 0x1a && at(7) === 0x0a
  ) {
    return "png";
  }
  if (buf.length >= 3 && at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return "jpeg";
  if (
    buf.length >= 12 &&
    at(0) === 0x52 && at(1) === 0x49 && at(2) === 0x46 && at(3) === 0x46 && // RIFF
    at(8) === 0x57 && at(9) === 0x45 && at(10) === 0x42 && at(11) === 0x50 // WEBP
  ) {
    return "webp";
  }
  return null;
}

/** Intentos de menor a mayor compresión hasta entrar en OUTPUT_MAX_BYTES. */
const ATTEMPTS = [
  { side: LOGO_MAX_SIDE, quality: 85 },
  { side: LOGO_MAX_SIDE, quality: 70 },
  { side: LOGO_MAX_SIDE, quality: 55 },
  { side: 384, quality: 55 },
  { side: 256, quality: 50 },
];

/**
 * Valida y optimiza el logo. Es la ÚNICA puerta de entrada de imágenes al bucket:
 * 1. Límite de tamaño y firma real del archivo (solo PNG, JPEG, WebP).
 * 2. Lee las dimensiones SIN decodificar y rechaza imágenes gigantes en píxeles.
 * 3. Decodifica y RE-CODIFICA a WebP: lo que se guarda lo genera este código, no el
 *    usuario. Así desaparecen EXIF/GPS, comentarios, perfiles y cualquier dato
 *    pegado al final del archivo (polyglots).
 * 4. Reduce a máx. 512 px y comprime hasta pesar menos de 200 KB.
 */
export async function processLogo(input: Uint8Array): Promise<LogoResult> {
  if (input.length === 0) return fail("EMPTY");
  if (input.length > MAX_UPLOAD_BYTES) return fail("TOO_LARGE");
  const format = detectFormat(input);
  if (!format) return fail("UNSUPPORTED_TYPE");

  const buf = Buffer.from(input);
  try {
    const meta = await sharp(buf, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error" }).metadata();
    // El formato que lee sharp debe coincidir con la firma detectada.
    if (meta.format !== format) return fail("INVALID_IMAGE");
    const { width, height } = meta;
    if (!width || !height) return fail("INVALID_IMAGE");
    if (width * height > MAX_INPUT_PIXELS) return fail("TOO_MANY_PIXELS");
    if (width < MIN_SIDE || height < MIN_SIDE) return fail("TOO_SMALL");
    if ((meta.pages ?? 1) > 1) return fail("ANIMATED");

    for (const { side, quality } of ATTEMPTS) {
      const { data, info } = await sharp(buf, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error" })
        .rotate() // aplica la orientación EXIF antes de descartarla
        .resize({ width: side, height: side, fit: "inside", withoutEnlargement: true })
        .webp({ quality, effort: 4 }) // sin withMetadata(): se descartan EXIF, XMP, ICC y comentarios
        .toBuffer({ resolveWithObject: true });
      if (data.length <= OUTPUT_MAX_BYTES) return { ok: true, bytes: data, width: info.width, height: info.height };
    }
    return fail("OUTPUT_TOO_LARGE");
  } catch (error) {
    if (error instanceof Error && /pixel limit/i.test(error.message)) return fail("TOO_MANY_PIXELS");
    return fail("INVALID_IMAGE");
  }
}

function fail(code: LogoErrorCode): LogoResult {
  return { ok: false, code };
}
