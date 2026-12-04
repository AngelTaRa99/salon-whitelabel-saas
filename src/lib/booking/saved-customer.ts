import { z } from "zod";

import { LEGAL_VERSION } from "@/lib/legal/version";

/**
 * Datos del cliente recordados en SU navegador (localStorage), sin cuenta ni servidor.
 * Solo se guardan si el cliente marca "Recordar mis datos en este dispositivo". La llave
 * incluye el salón: en el modo /s/<slug> todos los salones comparten origen.
 */
const savedSchema = z.object({
  v: z.literal(1),
  name: z.string().max(120),
  phone: z.string().max(30),
  email: z.string().max(255),
  reminders: z.boolean(),
  /** Versión del aviso de privacidad y términos que aceptó (ver consentKey). */
  consent: z.string().max(200).nullable(),
});

export type SavedCustomer = Omit<z.infer<typeof savedSchema>, "v">;

export const storageKey = (tenantSlug: string) => `salon:cliente:${tenantSlug}`;

/** Hash corto y estable (FNV-1a) para detectar que el texto legal del salón cambió. */
function fingerprint(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

/**
 * Identifica "este" aviso: la versión legal vigente más el resumen con los datos del salón
 * (responsable, domicilio, contacto). Si cualquiera cambia, se vuelve a pedir la aceptación.
 */
export function consentKey(privacySummary: string | null): string {
  return `${LEGAL_VERSION}:${fingerprint(privacySummary ?? "")}`;
}

export function parseSaved(raw: string | null): SavedCustomer | null {
  if (!raw) return null;
  try {
    const { v: _v, ...rest } = savedSchema.parse(JSON.parse(raw));
    void _v;
    return rest;
  } catch {
    return null;
  }
}

export function serializeSaved(data: SavedCustomer): string {
  return JSON.stringify({ v: 1, ...data });
}

/** ¿Ya aceptó exactamente este aviso en este dispositivo? */
export function hasAcceptedCurrent(saved: SavedCustomer | null, privacySummary: string | null): boolean {
  return !!saved && saved.consent === consentKey(privacySummary);
}

// Acceso a localStorage tolerante a fallos (modo privado, cuota, bloqueado).
export function loadSaved(tenantSlug: string): SavedCustomer | null {
  try {
    return parseSaved(window.localStorage.getItem(storageKey(tenantSlug)));
  } catch {
    return null;
  }
}

export function storeSaved(tenantSlug: string, data: SavedCustomer): void {
  try {
    window.localStorage.setItem(storageKey(tenantSlug), serializeSaved(data));
  } catch {
    // sin almacenamiento: simplemente no se recuerda
  }
}

export function clearSaved(tenantSlug: string): void {
  try {
    window.localStorage.removeItem(storageKey(tenantSlug));
  } catch {
    // nada que borrar
  }
}
