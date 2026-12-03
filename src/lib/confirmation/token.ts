import { createHash, randomBytes } from "node:crypto";

/**
 * Token de confirmación de cita: 32 bytes aleatorios (256 bits) en base64url,
 * 43 caracteres. No contiene ni deriva del id de la cita. En la base de datos solo
 * se guarda su hash SHA-256 (hex), así que el token en claro vive únicamente en el
 * mensaje de WhatsApp.
 */
export const TOKEN_BYTES = 32;
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export function generateToken(): string {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

export function isWellFormedToken(value: unknown): value is string {
  return typeof value === "string" && TOKEN_RE.test(value);
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** Enlace público que recibe el cliente: <origen><base>/confirmar/<token>. */
export function confirmationUrl(origin: string, base: string, token: string): string {
  return `${origin}${base}/confirmar/${token}`;
}
