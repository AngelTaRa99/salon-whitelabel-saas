import type { CancelOutcome, RescheduleOutcome } from "./queries";

/** Mensajes para el cliente (sin tecnicismos); el salón siempre queda como salida. */
export const CANCEL_MESSAGES: Record<CancelOutcome, string> = {
  cancelled: "Tu cita quedó cancelada. ¡Gracias por avisar!",
  already_cancelled: "Tu cita ya estaba cancelada.",
  too_late: "Ya pasó el plazo para cancelar por este medio. Escríbenos por WhatsApp y con gusto te ayudamos.",
  expired: "Este enlace ya venció. Escríbenos por WhatsApp.",
  unavailable: "Esta cita ya no se puede cancelar desde aquí. Escríbenos si tienes dudas.",
  invalid: "Enlace no válido. Revisa que esté completo o pídenos uno nuevo por WhatsApp.",
};

export const RESCHEDULE_MESSAGES: Record<RescheduleOutcome, string> = {
  rescheduled: "Listo, cambiamos tu cita.",
  unchanged: "Elegiste el mismo horario que ya tenías.",
  too_late: "Ya pasó el plazo para cambiar la cita por este medio. Escríbenos por WhatsApp.",
  limit_reached: "Ya usaste los cambios permitidos para esta cita. Escríbenos por WhatsApp si necesitas otro.",
  out_of_window: "Ese horario ya no se puede reservar. Elige otro.",
  outside_hours: "Ese horario está fuera del horario de atención. Elige otro.",
  slot_taken: "Alguien acaba de tomar ese horario. Elige otro, por favor.",
  expired: "Este enlace ya venció. Escríbenos por WhatsApp.",
  unavailable: "Esta cita ya no se puede cambiar desde aquí. Escríbenos si tienes dudas.",
  invalid: "Enlace no válido. Revisa que esté completo o pídenos uno nuevo por WhatsApp.",
};

export const RATE_LIMIT_MESSAGE = "Demasiados intentos. Espera un minuto e inténtalo de nuevo.";
