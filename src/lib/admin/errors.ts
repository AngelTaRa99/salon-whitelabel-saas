/** Traduce errores de Postgres/PostgREST del panel a mensajes para el usuario. */
const CODES: Record<string, string> = {
  INVALID_TRANSITION: "Ese cambio de estado no está permitido.",
  CANNOT_EDIT_SELF: "No puedes cambiar tu propio rol ni desactivar tu acceso.",
  MAX_STAFF_REACHED: "Llegaste al límite de personal activo de tu plan. Desactiva a alguien o pide ampliar el plan.",
  CASH_DISABLED: "La caja no está activa en tu plan.",
  INVALID_CASH_MOVEMENT: "Ese movimiento no es válido. Solo se cobran citas terminadas.",
  NOT_SUPERADMIN: "No tienes permiso de superadministrador.",
  INVALID_TIMEZONE: "La zona horaria no es válida (ejemplo: America/Hermosillo).",
  INVALID_FEATURES: "El límite de personal debe estar entre 1 y 100.",
  CONSENT_REQUIRED: "La versión de los términos cambió. Recarga la página e intenta de nuevo.",
  NOT_AUTHORIZED: "Solo el dueño del salón puede hacer esto.",
  CUSTOMER_NOT_FOUND: "No se encontró el cliente.",
  TENANT_NOT_FOUND: "No se encontró el salón.",
};

export interface DbError {
  code?: string;
  message?: string;
}

export function adminErrorMessage(error: DbError | null | undefined, fallback = "No se pudo guardar. Intenta de nuevo."): string {
  if (!error) return fallback;
  const msg = error.message?.trim() ?? "";
  if (msg in CODES) return CODES[msg] as string;
  switch (error.code) {
    case "23P01":
      return "Ese horario se empalma con otra cita del especialista.";
    case "23503":
      return "No se puede borrar porque tiene citas registradas. Desactívalo en su lugar.";
    case "23505":
      return "Ya existe un registro con esos datos (por ejemplo, el mismo email).";
    case "23514":
      return "Revisa los datos: hay un valor fuera de rango.";
    case "42501":
      return "No tienes permiso para hacer esto.";
    default:
      return fallback;
  }
}

/** Estado que devuelven las Server Actions de formularios (useActionState). */
export type FormState = { error?: string; ok?: string } | null;
