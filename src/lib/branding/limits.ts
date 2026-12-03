/** Límites compartidos por cliente, servidor y pruebas. */
/** Tamaño máximo del archivo que recibe el servidor (Vercel corta cuerpos de ~4.5 MB). */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
/** Píxeles máximos de la imagen de entrada (evita "bombas de descompresión"). */
export const MAX_INPUT_PIXELS = 25_000_000;
/** Lado mínimo aceptado del logo. */
export const MIN_SIDE = 32;
/** Lado máximo del logo ya optimizado. */
export const LOGO_MAX_SIDE = 512;
/** Peso máximo del logo ya optimizado; el bucket rechaza más de 256 KB. */
export const OUTPUT_MAX_BYTES = 200 * 1024;
export const ACCEPTED_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
