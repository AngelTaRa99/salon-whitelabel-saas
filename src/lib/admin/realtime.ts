import { formatDateTime } from "@/lib/booking/format";

/** Forma mínima del evento postgres_changes de la tabla appointments. */
export interface AppointmentChange {
  eventType: "INSERT" | "UPDATE" | "DELETE";
  new: Record<string, unknown>;
  old: Record<string, unknown>;
}

/** Texto del aviso para el panel, o null si el cambio no merece aviso visual. */
export function appointmentNotice(change: AppointmentChange, timeZone: string): string | null {
  const status = change.new.status;
  const startAt = typeof change.new.start_at === "string" ? new Date(change.new.start_at) : null;
  const when = startAt && !Number.isNaN(startAt.getTime()) ? ` para ${formatDateTime(startAt, timeZone)}` : "";
  if (change.eventType === "INSERT" && (status === "pending" || status === "confirmed")) {
    return `Nueva cita agendada${when}`;
  }
  // `old.status` solo llega completo con REPLICA IDENTITY FULL (ver migración del Sprint 7).
  if (change.eventType === "UPDATE" && status === "confirmed" && change.old.status === "pending") {
    return `Cita confirmada${when}`;
  }
  return null;
}

/** ¿Es una cita nueva que merece sonido y notificación del navegador? */
export function isNewAppointment(change: AppointmentChange): boolean {
  const status = change.new.status;
  return change.eventType === "INSERT" && (status === "pending" || status === "confirmed");
}
