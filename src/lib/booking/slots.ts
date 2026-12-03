import { dayOfWeek, timeToMinutes, zonedMinutesToUtc } from "./time";

export interface WorkingHoursRow {
  staffId: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  isWorkingDay: boolean;
}

export interface BusyInterval {
  staffId: string;
  start: Date;
  end: Date;
}

export interface SlotInput {
  /** Fecha local del salón, YYYY-MM-DD. */
  date: string;
  timeZone: string;
  durationMinutes: number;
  bufferMinutes: number;
  /** Staff candidato: el elegido, o todo el staff activo que presta el servicio. */
  staffIds: string[];
  workingHours: WorkingHoursRow[];
  /** Citas activas y bloqueos que tocan el día. */
  busy: BusyInterval[];
  now: Date;
  /** Antelación mínima para reservar. Por defecto 0. */
  minLeadMinutes?: number;
}

export interface Slot {
  start: Date;
  /** Fin incluyendo el buffer (es lo que ocupa en la agenda). */
  end: Date;
  /** Staff que puede atender en ese horario, en el orden de `staffIds`. */
  staffIds: string[];
}

/**
 * calculateAvailableSlots (plan técnico, sección 6).
 *
 * Para cada staff: toma su horario del día, genera slots cada
 * (duración + buffer) minutos y descarta los que se empalman con citas o
 * bloqueos, o que ya pasaron. Después consolida por hora de inicio indicando qué
 * staff puede tomar cada slot ("Cualquiera disponible").
 */
export function calculateAvailableSlots(input: SlotInput): Slot[] {
  const total = input.durationMinutes + input.bufferMinutes;
  if (!Number.isInteger(total) || total <= 0) return [];

  const dow = dayOfWeek(input.date);
  const earliest = input.now.getTime() + (input.minLeadMinutes ?? 0) * 60_000;
  const byStart = new Map<number, Slot>();

  for (const staffId of input.staffIds) {
    const hours = input.workingHours.find(
      (w) => w.staffId === staffId && w.dayOfWeek === dow && w.isWorkingDay,
    );
    if (!hours) continue;

    const busy = input.busy.filter((b) => b.staffId === staffId);
    const dayStart = timeToMinutes(hours.startTime);
    const dayEnd = timeToMinutes(hours.endTime);

    for (let minute = dayStart; minute + total <= dayEnd; minute += total) {
      const start = zonedMinutesToUtc(input.date, minute, input.timeZone);
      // Igual que book_appointment(): fin = inicio + duración + buffer.
      const end = new Date(start.getTime() + total * 60_000);
      if (start.getTime() <= earliest) continue;

      const overlaps = busy.some((b) => b.start < end && b.end > start);
      if (overlaps) continue;

      const key = start.getTime();
      const slot = byStart.get(key);
      if (slot) slot.staffIds.push(staffId);
      else byStart.set(key, { start, end, staffIds: [staffId] });
    }
  }

  return [...byStart.values()].sort((a, b) => a.start.getTime() - b.start.getTime());
}
