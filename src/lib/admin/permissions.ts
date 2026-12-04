/**
 * Quién puede modificar una cita: el dueño, todas; el staff, solo las asignadas a él.
 * Es la misma regla que la política RLS de appointments (Sprint 12); aquí sirve para
 * ocultar acciones y para dar un mensaje claro antes de llegar a la base.
 */
export function canManageAppointment(who: { isOwner: boolean; memberId: string }, appointmentStaffId: string): boolean {
  return who.isOwner || who.memberId === appointmentStaffId;
}

export const NOT_YOUR_APPOINTMENT = "Solo el especialista asignado o el dueño pueden modificar esta cita.";
