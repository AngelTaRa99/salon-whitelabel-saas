import { z } from "zod";

import { createAnonClient } from "@/lib/supabase/anon";

import type { BusyInterval, WorkingHoursRow } from "./slots";

/**
 * Lecturas públicas para el portal de reservas. Usan el cliente anónimo: las
 * políticas RLS ya limitan a servicios activos, horarios laborables y staff
 * público de tenants no suspendidos. Siempre se filtra por tenant_id.
 */

const serviceRow = z.object({
  id: z.guid(),
  name: z.string(),
  description: z.string().nullable(),
  category: z.string().nullable().optional(),
  duration_minutes: z.number().int(),
  buffer_minutes: z.number().int(),
  price: z.coerce.number(),
});

export interface PublicService {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  durationMinutes: number;
  bufferMinutes: number;
  price: number;
}

export interface PublicStaff {
  id: string;
  fullName: string;
  serviceIds: string[];
}

export interface BookingCatalog {
  services: PublicService[];
  staff: PublicStaff[];
}

export async function getBookingCatalog(tenantId: string): Promise<BookingCatalog> {
  const db = createAnonClient();
  const [services, staff, links] = await Promise.all([
    db.from("services").select("*").eq("tenant_id", tenantId).order("name"),
    db.from("public_staff").select("id, full_name").eq("tenant_id", tenantId).order("full_name"),
    db.from("staff_services").select("staff_id, service_id").eq("tenant_id", tenantId),
  ]);
  for (const r of [services, staff, links]) {
    if (r.error) throw new Error(`No se pudo cargar el catálogo: ${r.error.message}`);
  }

  const linkRows = z
    .object({ staff_id: z.string(), service_id: z.string() })
    .array()
    .parse(links.data ?? []);
  const staffRows = z
    .object({ id: z.string(), full_name: z.string() })
    .array()
    .parse(staff.data ?? []);

  const publicStaff: PublicStaff[] = staffRows
    .map((s) => ({
      id: s.id,
      fullName: s.full_name,
      serviceIds: linkRows.filter((l) => l.staff_id === s.id).map((l) => l.service_id),
    }))
    .filter((s) => s.serviceIds.length > 0);

  const bookable = new Set(publicStaff.flatMap((s) => s.serviceIds));
  const publicServices: PublicService[] = serviceRow
    .array()
    .parse(services.data ?? [])
    .filter((s) => bookable.has(s.id))
    .map((s) => ({
      id: s.id,
      name: s.name,
      description: s.description,
      category: s.category ?? null,
      durationMinutes: s.duration_minutes,
      bufferMinutes: s.buffer_minutes,
      price: s.price,
    }));

  return { services: publicServices, staff: publicStaff };
}

const workingHoursRow = z.object({
  staff_id: z.string(),
  day_of_week: z.number().int(),
  start_time: z.string(),
  end_time: z.string(),
  is_working_day: z.boolean(),
});

export async function getWorkingHours(tenantId: string, staffIds: string[]): Promise<WorkingHoursRow[]> {
  if (staffIds.length === 0) return [];
  const { data, error } = await createAnonClient()
    .from("working_hours")
    .select("staff_id, day_of_week, start_time, end_time, is_working_day")
    .eq("tenant_id", tenantId)
    .in("staff_id", staffIds);
  if (error) throw new Error(`No se pudieron cargar los horarios: ${error.message}`);
  return workingHoursRow
    .array()
    .parse(data ?? [])
    .map((w) => ({
      staffId: w.staff_id,
      dayOfWeek: w.day_of_week,
      startTime: w.start_time,
      endTime: w.end_time,
      isWorkingDay: w.is_working_day,
    }));
}

const busyRow = z.object({ staff_id: z.string(), start_at: z.string(), end_at: z.string() });

/** Rangos ocupados (citas activas y bloqueos) sin motivo ni cliente. */
export async function getBusyIntervals(
  tenantId: string,
  staffId: string | null,
  from: Date,
  to: Date,
): Promise<BusyInterval[]> {
  const { data, error } = await createAnonClient().rpc("public_busy_intervals", {
    p_tenant_id: tenantId,
    p_staff_id: staffId,
    p_from: from.toISOString(),
    p_to: to.toISOString(),
  });
  if (error) throw new Error(`No se pudo consultar la agenda: ${error.message}`);
  return busyRow
    .array()
    .parse(data ?? [])
    .map((b) => ({ staffId: b.staff_id, start: new Date(b.start_at), end: new Date(b.end_at) }));
}
