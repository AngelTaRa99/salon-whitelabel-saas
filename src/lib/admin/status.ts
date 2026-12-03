/**
 * Estados de una cita y transiciones permitidas. La misma tabla vive en SQL
 * (appointment_transition_allowed, migración del Sprint 3): mantener ambas iguales.
 */
export const APPOINTMENT_STATUSES = [
  "pending",
  "confirmed",
  "in_progress",
  "completed",
  "cancelled",
  "no_show",
] as const;

export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

export const STATUS_LABELS: Record<AppointmentStatus, string> = {
  pending: "Pendiente",
  confirmed: "Confirmada",
  in_progress: "En curso",
  completed: "Terminada",
  cancelled: "Cancelada",
  no_show: "No vino",
};

/** Clases Tailwind del distintivo de cada estado. */
export const STATUS_STYLES: Record<AppointmentStatus, string> = {
  pending: "bg-amber-100 text-amber-900 border-amber-300",
  confirmed: "bg-sky-100 text-sky-900 border-sky-300",
  in_progress: "bg-violet-100 text-violet-900 border-violet-300",
  completed: "bg-emerald-100 text-emerald-900 border-emerald-300",
  cancelled: "bg-zinc-100 text-zinc-500 border-zinc-300 line-through",
  no_show: "bg-rose-100 text-rose-900 border-rose-300",
};

export const TRANSITIONS: Record<AppointmentStatus, readonly AppointmentStatus[]> = {
  pending: ["confirmed", "cancelled", "no_show"],
  confirmed: ["in_progress", "completed", "cancelled", "no_show"],
  in_progress: ["completed", "confirmed"],
  completed: ["in_progress"],
  cancelled: ["pending"],
  no_show: ["confirmed"],
};

export function isAppointmentStatus(value: string): value is AppointmentStatus {
  return (APPOINTMENT_STATUSES as readonly string[]).includes(value);
}

export function canTransition(from: AppointmentStatus, to: AppointmentStatus): boolean {
  return from === to || TRANSITIONS[from].includes(to);
}

/** Estados que ocupan la agenda (la constraint anti-empalmes los considera). */
export function isActiveStatus(status: AppointmentStatus): boolean {
  return status !== "cancelled" && status !== "no_show";
}

export interface StatusAction {
  to: AppointmentStatus;
  label: string;
  /** Acción principal (botón destacado) o secundaria. */
  primary: boolean;
}

const ACTION_LABELS: Partial<Record<`${AppointmentStatus}>${AppointmentStatus}`, string>> = {
  "pending>confirmed": "Confirmar",
  "pending>cancelled": "Cancelar",
  "pending>no_show": "No vino",
  "confirmed>in_progress": "Iniciar",
  "confirmed>completed": "Terminar",
  "confirmed>cancelled": "Cancelar",
  "confirmed>no_show": "No vino",
  "in_progress>completed": "Terminar",
  "in_progress>confirmed": "Deshacer inicio",
  "completed>in_progress": "Reabrir",
  "cancelled>pending": "Reactivar",
  "no_show>confirmed": "Sí vino",
};

const PRIMARY: Partial<Record<AppointmentStatus, AppointmentStatus>> = {
  pending: "confirmed",
  confirmed: "in_progress",
  in_progress: "completed",
};

/** Botones de cambio de estado a un clic para una cita, el principal primero. */
export function statusActions(status: AppointmentStatus): StatusAction[] {
  const primary = PRIMARY[status];
  return [...TRANSITIONS[status]]
    .sort((a, b) => Number(b === primary) - Number(a === primary))
    .map((to) => ({ to, label: ACTION_LABELS[`${status}>${to}`] ?? STATUS_LABELS[to], primary: to === primary }));
}
