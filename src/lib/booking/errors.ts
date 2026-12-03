/** Códigos que lanza book_appointment() en SQL, traducidos para el cliente. */
const MESSAGES: Record<string, string> = {
  TENANT_UNAVAILABLE: "Este salón no está recibiendo reservas en línea por ahora.",
  SERVICE_UNAVAILABLE: "Ese servicio ya no está disponible. Elige otro.",
  STAFF_UNAVAILABLE: "Ese especialista no está disponible para este servicio.",
  OUT_OF_WINDOW: "Ese horario ya no se puede reservar. Elige otro.",
  OUTSIDE_WORKING_HOURS: "Ese horario está fuera del horario de atención.",
  SLOT_TAKEN: "Alguien acaba de tomar ese horario. Elige otro, por favor.",
  INVALID_CUSTOMER: "Revisa tu nombre y teléfono (10 a 15 dígitos).",
  TOO_MANY_BOOKINGS: "Ya tienes 3 citas próximas con este número. Escríbenos por WhatsApp para agendar más.",
  TENANT_RATE_LIMIT: "Estamos recibiendo muchas reservas. Intenta de nuevo en unos minutos.",
  CONSENT_REQUIRED: "Para reservar necesitas aceptar el aviso de privacidad y los términos de uso.",
  LEGAL_VERSION_STALE: "Actualizamos nuestros textos legales. Recarga la página y vuelve a intentarlo.",
  RATE_LIMITED: "Demasiados intentos. Espera unos minutos e intenta de nuevo.",
};

export type BookingErrorCode = keyof typeof MESSAGES;

export function bookingErrorMessage(code: string): string {
  return MESSAGES[code] ?? "No pudimos completar la reserva. Intenta de nuevo.";
}

/** Extrae el código de un error de PostgREST (el MESSAGE de RAISE EXCEPTION). */
export function bookingErrorCode(error: { message?: string } | null | undefined): string | null {
  const msg = error?.message?.trim();
  return msg && msg in MESSAGES ? msg : null;
}
