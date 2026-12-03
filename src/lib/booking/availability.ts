import { getBookingCatalog, getBusyIntervals, getWorkingHours, type BookingCatalog } from "./catalog";
import { calculateAvailableSlots, type Slot } from "./slots";
import { addDays, localDate, zonedMinutesToUtc } from "./time";

/** Días hacia adelante que el portal ofrece (la BD acepta hasta 60). */
export const BOOKING_DAYS_AHEAD = 30;
/** Antelación mínima para reservar en línea. */
export const MIN_LEAD_MINUTES = 30;

export interface AvailabilityQuery {
  tenantId: string;
  timeZone: string;
  serviceId: string;
  /** null = "Cualquiera disponible". */
  staffId: string | null;
  date: string;
  now?: Date;
  catalog?: BookingCatalog;
}

/** ¿La fecha está dentro de la ventana que ofrece el portal? */
export function isBookableDate(date: string, timeZone: string, now = new Date()): boolean {
  const today = localDate(now, timeZone);
  return date >= today && date <= addDays(today, BOOKING_DAYS_AHEAD);
}

/** Orquesta las lecturas públicas y ejecuta calculateAvailableSlots para un día. */
export async function getAvailableSlots(q: AvailabilityQuery): Promise<Slot[]> {
  const now = q.now ?? new Date();
  if (!isBookableDate(q.date, q.timeZone, now)) return [];

  const catalog = q.catalog ?? (await getBookingCatalog(q.tenantId));
  const service = catalog.services.find((s) => s.id === q.serviceId);
  if (!service) return [];

  const staffIds = catalog.staff
    .filter((s) => s.serviceIds.includes(service.id))
    .filter((s) => q.staffId === null || s.id === q.staffId)
    .map((s) => s.id);
  if (staffIds.length === 0) return [];

  const dayStart = zonedMinutesToUtc(q.date, 0, q.timeZone);
  const dayEnd = zonedMinutesToUtc(addDays(q.date, 1), 0, q.timeZone);
  const [workingHours, busy] = await Promise.all([
    getWorkingHours(q.tenantId, staffIds),
    getBusyIntervals(q.tenantId, q.staffId, dayStart, dayEnd),
  ]);

  return calculateAvailableSlots({
    date: q.date,
    timeZone: q.timeZone,
    durationMinutes: service.durationMinutes,
    bufferMinutes: service.bufferMinutes,
    staffIds,
    workingHours,
    busy,
    now,
    minLeadMinutes: MIN_LEAD_MINUTES,
  });
}
