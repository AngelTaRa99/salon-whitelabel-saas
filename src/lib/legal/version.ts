/**
 * Versión vigente del paquete legal (aviso de privacidad + términos). Debe existir en
 * la tabla legal_versions y ser la más reciente: book_appointment() rechaza cualquier
 * otra con CONSENT_REQUIRED. Al cambiar el texto de src/lib/legal/templates.ts:
 * 1) sube esta versión, 2) agrega la misma en una migración nueva (INSERT en
 * legal_versions). Los consentimientos anteriores conservan la versión que aceptaron.
 */
export const LEGAL_VERSION = "2026-12-v1";

/** Fecha legible de publicación de esa versión (para el pie de las páginas legales). */
export const LEGAL_VERSION_DATE = "4 de diciembre de 2026";

/**
 * El recordatorio por correo se construye en el Sprint 10. Hasta entonces la casilla
 * de "quiero recordatorios" no se muestra (no se pide permiso para algo que aún no existe).
 * Se cambia a true junto con el envío real.
 */
export const REMINDER_OPT_IN_VISIBLE = false;
