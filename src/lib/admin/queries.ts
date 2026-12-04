import { cache } from "react";
import { z } from "zod";

import { addDays, zonedMinutesToUtc } from "@/lib/booking/time";

import type { AdminContext } from "./session";
import { APPOINTMENT_STATUSES, type AppointmentStatus } from "./status";

/**
 * Lecturas del panel. Usan el cliente con sesión: RLS limita al tenant del
 * usuario y, además, cada consulta filtra por tenant_id (regla del plan).
 */

const name = z.object({ full_name: z.string() });

const appointmentRow = z.object({
  id: z.string(),
  start_at: z.string(),
  end_at: z.string(),
  status: z.enum(APPOINTMENT_STATUSES),
  total_price: z.coerce.number(),
  notes: z.string().nullable(),
  source: z.string(),
  staff_id: z.string(),
  service_id: z.string(),
  customer_id: z.string(),
  services: z.object({ name: z.string(), duration_minutes: z.number() }).nullable(),
  tenant_members: name.nullable(),
  customers: z.object({ full_name: z.string(), phone: z.string() }).nullable(),
});

export interface AgendaAppointment {
  id: string;
  start: Date;
  end: Date;
  status: AppointmentStatus;
  totalPrice: number;
  notes: string | null;
  source: string;
  staffId: string;
  staffName: string;
  serviceId: string;
  serviceName: string;
  /** Duración del servicio sin buffer (la cita en BD incluye el buffer). */
  serviceMinutes: number;
  customerId: string;
  customerName: string;
  customerPhone: string;
}

// Relaciones con nombre de FK: cash_movements también une citas con tenant_members,
// y sin la pista PostgREST podría considerar ambiguo el embed.
const APPOINTMENT_SELECT =
  "id, start_at, end_at, status, total_price, notes, source, staff_id, service_id, customer_id, services!appointments_service_fk(name, duration_minutes), tenant_members!appointments_staff_fk(full_name), customers!appointments_customer_fk(full_name, phone)";

function toAppointment(r: z.infer<typeof appointmentRow>): AgendaAppointment {
  return {
    id: r.id,
    start: new Date(r.start_at),
    end: new Date(r.end_at),
    status: r.status,
    totalPrice: r.total_price,
    notes: r.notes,
    source: r.source,
    staffId: r.staff_id,
    staffName: r.tenant_members?.full_name ?? "",
    serviceId: r.service_id,
    serviceName: r.services?.name ?? "",
    serviceMinutes: r.services?.duration_minutes ?? 0,
    customerId: r.customer_id,
    customerName: r.customers?.full_name ?? "",
    customerPhone: r.customers?.phone ?? "",
  };
}

/** Citas que empiezan entre `fromDate` y `toDate` (inclusive), fechas locales del salón. */
export async function getAppointments(
  ctx: AdminContext,
  fromDate: string,
  toDate: string,
): Promise<AgendaAppointment[]> {
  const tz = ctx.tenant.timezone;
  const from = zonedMinutesToUtc(fromDate, 0, tz);
  const to = zonedMinutesToUtc(addDays(toDate, 1), 0, tz);
  const { data, error } = await ctx.db
    .from("appointments")
    .select(APPOINTMENT_SELECT)
    .eq("tenant_id", ctx.tenant.id)
    .gte("start_at", from.toISOString())
    .lt("start_at", to.toISOString())
    .order("start_at");
  if (error) throw new Error(`No se pudo cargar la agenda: ${error.message}`);
  return appointmentRow.array().parse(data ?? []).map(toAppointment);
}

export async function getAppointment(ctx: AdminContext, id: string): Promise<AgendaAppointment | null> {
  if (!z.guid().safeParse(id).success) return null;
  const { data, error } = await ctx.db
    .from("appointments")
    .select(APPOINTMENT_SELECT)
    .eq("tenant_id", ctx.tenant.id)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`No se pudo cargar la cita: ${error.message}`);
  return data ? toAppointment(appointmentRow.parse(data)) : null;
}

/** Citas futuras (pendientes o confirmadas) de un especialista: las que hay que reasignar o cancelar al dar de baja. */
export async function getUpcomingStaffAppointments(ctx: AdminContext, staffId: string): Promise<AgendaAppointment[]> {
  const { data, error } = await ctx.db
    .from("appointments")
    .select(APPOINTMENT_SELECT)
    .eq("tenant_id", ctx.tenant.id)
    .eq("staff_id", staffId)
    .in("status", ["pending", "confirmed"])
    .gte("start_at", new Date().toISOString())
    .order("start_at")
    .limit(100);
  if (error) throw new Error(`No se pudieron cargar las citas futuras: ${error.message}`);
  return appointmentRow.array().parse(data ?? []).map(toAppointment);
}

export async function getCustomerAppointments(ctx: AdminContext, customerId: string): Promise<AgendaAppointment[]> {
  const { data, error } = await ctx.db
    .from("appointments")
    .select(APPOINTMENT_SELECT)
    .eq("tenant_id", ctx.tenant.id)
    .eq("customer_id", customerId)
    .order("start_at", { ascending: false })
    .limit(50);
  if (error) throw new Error(`No se pudo cargar el historial: ${error.message}`);
  return appointmentRow.array().parse(data ?? []).map(toAppointment);
}

// ---- Personal -----------------------------------------------------------------

const memberRow = z.object({
  id: z.string(),
  user_id: z.string().nullable(),
  full_name: z.string(),
  email: z.string(),
  phone: z.string().nullable(),
  role: z.enum(["superadmin", "owner", "staff"]),
  is_active: z.boolean(),
  commission_rate: z.coerce.number(),
});

export interface StaffMember {
  id: string;
  hasAccount: boolean;
  fullName: string;
  email: string;
  phone: string | null;
  role: "owner" | "staff";
  isActive: boolean;
  commissionRate: number;
}

function toMember(r: z.infer<typeof memberRow>): StaffMember {
  return {
    id: r.id,
    hasAccount: r.user_id !== null,
    fullName: r.full_name,
    email: r.email,
    phone: r.phone,
    role: r.role === "owner" ? "owner" : "staff",
    isActive: r.is_active,
    commissionRate: r.commission_rate,
  };
}

const MEMBER_SELECT = "id, user_id, full_name, email, phone, role, is_active, commission_rate";

export async function getStaff(ctx: AdminContext, opts: { activeOnly?: boolean } = {}): Promise<StaffMember[]> {
  let q = ctx.db
    .from("tenant_members")
    .select(MEMBER_SELECT)
    .eq("tenant_id", ctx.tenant.id)
    .in("role", ["owner", "staff"])
    .order("full_name");
  if (opts.activeOnly) q = q.eq("is_active", true);
  const { data, error } = await q;
  if (error) throw new Error(`No se pudo cargar el personal: ${error.message}`);
  return memberRow.array().parse(data ?? []).map(toMember);
}

export async function getStaffMember(ctx: AdminContext, id: string): Promise<StaffMember | null> {
  if (!z.guid().safeParse(id).success) return null;
  const { data, error } = await ctx.db
    .from("tenant_members")
    .select(MEMBER_SELECT)
    .eq("tenant_id", ctx.tenant.id)
    .in("role", ["owner", "staff"])
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`No se pudo cargar la ficha: ${error.message}`);
  return data ? toMember(memberRow.parse(data)) : null;
}

export async function getStaffServiceIds(ctx: AdminContext, staffId: string): Promise<string[]> {
  const { data, error } = await ctx.db
    .from("staff_services")
    .select("service_id")
    .eq("tenant_id", ctx.tenant.id)
    .eq("staff_id", staffId);
  if (error) throw new Error(`No se pudieron cargar los servicios: ${error.message}`);
  return z.object({ service_id: z.string() }).array().parse(data ?? []).map((r) => r.service_id);
}

export async function getServiceLinks(ctx: AdminContext): Promise<{ staffId: string; serviceId: string }[]> {
  const { data, error } = await ctx.db
    .from("staff_services")
    .select("staff_id, service_id")
    .eq("tenant_id", ctx.tenant.id);
  if (error) throw new Error(`No se pudieron cargar los servicios: ${error.message}`);
  return z
    .object({ staff_id: z.string(), service_id: z.string() })
    .array()
    .parse(data ?? [])
    .map((r) => ({ staffId: r.staff_id, serviceId: r.service_id }));
}

export interface WorkingDay {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  isWorkingDay: boolean;
}

export async function getWorkingDays(ctx: AdminContext, staffId: string): Promise<WorkingDay[]> {
  const { data, error } = await ctx.db
    .from("working_hours")
    .select("day_of_week, start_time, end_time, is_working_day")
    .eq("tenant_id", ctx.tenant.id)
    .eq("staff_id", staffId);
  if (error) throw new Error(`No se pudieron cargar los horarios: ${error.message}`);
  return z
    .object({ day_of_week: z.number(), start_time: z.string(), end_time: z.string(), is_working_day: z.boolean() })
    .array()
    .parse(data ?? [])
    .map((r) => ({
      dayOfWeek: r.day_of_week,
      startTime: r.start_time.slice(0, 5),
      endTime: r.end_time.slice(0, 5),
      isWorkingDay: r.is_working_day,
    }));
}

// ---- Servicios ------------------------------------------------------------------

const serviceRow = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  category: z.string().nullable(),
  duration_minutes: z.number(),
  buffer_minutes: z.number(),
  price: z.coerce.number(),
  is_active: z.boolean(),
});

export interface AdminService {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  durationMinutes: number;
  bufferMinutes: number;
  price: number;
  isActive: boolean;
}

function toService(r: z.infer<typeof serviceRow>): AdminService {
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    category: r.category,
    durationMinutes: r.duration_minutes,
    bufferMinutes: r.buffer_minutes,
    price: r.price,
    isActive: r.is_active,
  };
}

const SERVICE_SELECT = "id, name, description, category, duration_minutes, buffer_minutes, price, is_active";

export async function getServices(ctx: AdminContext, opts: { activeOnly?: boolean } = {}): Promise<AdminService[]> {
  let q = ctx.db.from("services").select(SERVICE_SELECT).eq("tenant_id", ctx.tenant.id).order("name");
  if (opts.activeOnly) q = q.eq("is_active", true);
  const { data, error } = await q;
  if (error) throw new Error(`No se pudieron cargar los servicios: ${error.message}`);
  return serviceRow.array().parse(data ?? []).map(toService);
}

export async function getService(ctx: AdminContext, id: string): Promise<AdminService | null> {
  if (!z.guid().safeParse(id).success) return null;
  const { data, error } = await ctx.db
    .from("services")
    .select(SERVICE_SELECT)
    .eq("tenant_id", ctx.tenant.id)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`No se pudo cargar el servicio: ${error.message}`);
  return data ? toService(serviceRow.parse(data)) : null;
}

// ---- Clientes -------------------------------------------------------------------

const customerRow = z.object({
  id: z.string(),
  full_name: z.string(),
  phone: z.string(),
  email: z.string().nullable(),
  notes: z.string().nullable(),
  created_at: z.string(),
  anonymized_at: z.string().nullable(),
});

export interface Customer {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  notes: string | null;
  createdAt: Date;
  /** Si no es null, el cliente ya fue anonimizado (derecho de cancelación). */
  anonymizedAt: Date | null;
}

function toCustomer(r: z.infer<typeof customerRow>): Customer {
  return {
    id: r.id,
    fullName: r.full_name,
    phone: r.phone,
    email: r.email,
    notes: r.notes,
    createdAt: new Date(r.created_at),
    anonymizedAt: r.anonymized_at ? new Date(r.anonymized_at) : null,
  };
}

const CUSTOMER_SELECT = "id, full_name, phone, email, notes, created_at, anonymized_at";
export const CUSTOMER_PAGE_SIZE = 50;

/** Busca por nombre o teléfono. Los comodines de LIKE en la búsqueda se escapan. */
export async function searchCustomers(ctx: AdminContext, query: string, page = 0): Promise<Customer[]> {
  let q = ctx.db
    .from("customers")
    .select(CUSTOMER_SELECT)
    .eq("tenant_id", ctx.tenant.id)
    .order("full_name")
    .range(page * CUSTOMER_PAGE_SIZE, page * CUSTOMER_PAGE_SIZE + CUSTOMER_PAGE_SIZE - 1);
  const term = query.trim().slice(0, 80);
  if (term) {
    const digits = term.replace(/\D/g, "");
    if (digits.length >= 3 && digits.length === term.replace(/[\s()+-]/g, "").length) {
      q = q.like("phone", `%${digits}%`);
    } else {
      q = q.ilike("full_name", `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
    }
  }
  const { data, error } = await q;
  if (error) throw new Error(`No se pudieron cargar los clientes: ${error.message}`);
  return customerRow.array().parse(data ?? []).map(toCustomer);
}

export async function getCustomer(ctx: AdminContext, id: string): Promise<Customer | null> {
  if (!z.guid().safeParse(id).success) return null;
  const { data, error } = await ctx.db
    .from("customers")
    .select(CUSTOMER_SELECT)
    .eq("tenant_id", ctx.tenant.id)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`No se pudo cargar el cliente: ${error.message}`);
  return data ? toCustomer(customerRow.parse(data)) : null;
}

// ---- Caja -----------------------------------------------------------------------

export interface CashMovement {
  id: string;
  type: "income" | "expense";
  amount: number;
  concept: string;
  appointmentId: string | null;
  createdAt: Date;
  performedByName: string;
}

const cashRow = z.object({
  id: z.string(),
  type: z.enum(["income", "expense"]),
  amount: z.coerce.number(),
  concept: z.string(),
  appointment_id: z.string().nullable(),
  created_at: z.string(),
  tenant_members: z.object({ full_name: z.string() }).nullable(),
});

/** Movimientos de caja registrados entre dos fechas locales del salón (inclusive). */
export async function getCashMovements(ctx: AdminContext, fromDate: string, toDate: string): Promise<CashMovement[]> {
  const tz = ctx.tenant.timezone;
  const { data, error } = await ctx.db
    .from("cash_movements")
    .select("id, type, amount, concept, appointment_id, created_at, tenant_members!cash_movements_member_fk(full_name)")
    .eq("tenant_id", ctx.tenant.id)
    .gte("created_at", zonedMinutesToUtc(fromDate, 0, tz).toISOString())
    .lt("created_at", zonedMinutesToUtc(addDays(toDate, 1), 0, tz).toISOString())
    .order("created_at", { ascending: false });
  if (error) throw new Error(`No se pudo cargar la caja: ${error.message}`);
  return cashRow
    .array()
    .parse(data ?? [])
    .map((r) => ({
      id: r.id,
      type: r.type,
      amount: r.amount,
      concept: r.concept,
      appointmentId: r.appointment_id,
      createdAt: new Date(r.created_at),
      performedByName: r.tenant_members?.full_name ?? "",
    }));
}

/** ¿Citas ya cobradas? Devuelve los ids (de la lista dada) con un ingreso registrado. */
export async function getChargedAppointmentIds(ctx: AdminContext, appointmentIds: string[]): Promise<Set<string>> {
  if (appointmentIds.length === 0) return new Set();
  const { data, error } = await ctx.db
    .from("cash_movements")
    .select("appointment_id")
    .eq("tenant_id", ctx.tenant.id)
    .eq("type", "income")
    .in("appointment_id", appointmentIds);
  if (error) throw new Error(`No se pudo cargar la caja: ${error.message}`);
  return new Set(
    z
      .object({ appointment_id: z.string() })
      .array()
      .parse(data ?? [])
      .map((r) => r.appointment_id),
  );
}

/** ¿El salón tiene activo el módulo de caja (tenants.features.cash_control)? */
export const isCashEnabled = cache(async (ctx: AdminContext): Promise<boolean> => {
  const { data, error } = await ctx.db.from("tenants").select("features").eq("id", ctx.tenant.id).maybeSingle();
  if (error) throw new Error(`No se pudo cargar la configuración: ${error.message}`);
  const parsed = z.object({ features: z.object({ cash_control: z.boolean().optional() }).passthrough() }).safeParse(data);
  return parsed.success ? parsed.data.features.cash_control !== false : true;
});
