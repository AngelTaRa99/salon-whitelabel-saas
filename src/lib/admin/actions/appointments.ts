"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { localDate, timeToMinutes, zonedMinutesToUtc } from "@/lib/booking/time";

import { chargeRedirectPath } from "../cash";
import { adminErrorMessage, type FormState } from "../errors";
import { getChargedAppointmentIds, isCashEnabled } from "../queries";
import { canManageAppointment, NOT_YOUR_APPOINTMENT } from "../permissions";
import { requireAdmin } from "../session";
import { APPOINTMENT_STATUSES, canTransition } from "../status";

const statusInput = z.object({ id: z.guid(), to: z.enum(APPOINTMENT_STATUSES) });

/** `redirectTo`: al terminar una cita, la caja con esa cita lista para cobrar (solo dueño). */
export type StatusResult = { ok: true; redirectTo?: string } | { ok: false; error: string };

/** Cambio de estado a un clic. La transición se valida aquí y otra vez en SQL. */
export async function changeAppointmentStatus(id: string, to: string): Promise<StatusResult> {
  const ctx = await requireAdmin();
  const parsed = statusInput.safeParse({ id, to });
  if (!parsed.success) return { ok: false, error: "Solicitud inválida." };

  const { data: current } = await ctx.db
    .from("appointments")
    .select("status, start_at, staff_id")
    .eq("tenant_id", ctx.tenant.id)
    .eq("id", parsed.data.id)
    .maybeSingle();
  const from = z
    .object({ status: z.enum(APPOINTMENT_STATUSES), start_at: z.string(), staff_id: z.string() })
    .safeParse(current);
  if (!from.success) return { ok: false, error: "La cita no existe." };
  if (!canManageAppointment({ isOwner: ctx.isOwner, memberId: ctx.member.id }, from.data.staff_id)) {
    return { ok: false, error: NOT_YOUR_APPOINTMENT };
  }
  if (!canTransition(from.data.status, parsed.data.to)) {
    return { ok: false, error: adminErrorMessage({ message: "INVALID_TRANSITION" }) };
  }

  const { error } = await ctx.db
    .from("appointments")
    .update({ status: parsed.data.to })
    .eq("tenant_id", ctx.tenant.id)
    .eq("id", parsed.data.id)
    .eq("status", from.data.status); // evita pisar un cambio simultáneo
  if (error) {
    if (error.code === "23P01") {
      return { ok: false, error: "No se puede reactivar: ese horario ya lo ocupa otra cita." };
    }
    return { ok: false, error: adminErrorMessage(error) };
  }
  refresh();

  // La caja es solo del dueño y puede estar desactivada; una cita ya cobrada no se vuelve a cobrar.
  if (parsed.data.to === "completed" && ctx.isOwner && (await isCashEnabled(ctx))) {
    const charged = await getChargedAppointmentIds(ctx, [parsed.data.id]);
    if (!charged.has(parsed.data.id)) {
      const day = localDate(new Date(from.data.start_at), ctx.tenant.timezone);
      return { ok: true, redirectTo: chargeRedirectPath(ctx.href("/caja"), day, parsed.data.id) };
    }
  }
  return { ok: true };
}

const phoneSchema = z
  .string()
  .transform((v) => v.replace(/\D/g, ""))
  .pipe(z.string().min(10, "El teléfono debe tener de 10 a 15 dígitos.").max(15, "El teléfono debe tener de 10 a 15 dígitos."));

const newAppointment = z
  .object({
    customerId: z.union([z.guid(), z.literal("")]),
    customerName: z.string().trim().max(120),
    customerPhone: z.string(),
    serviceId: z.guid("Elige un servicio."),
    staffId: z.guid("Elige un especialista."),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Elige una fecha."),
    time: z.string().regex(/^\d{2}:\d{2}$/, "Elige una hora."),
    status: z.enum(["pending", "confirmed"]),
    notes: z.string().trim().max(500),
  });

/**
 * Cita creada desde el panel (llamada, visita sin cita). El precio y la duración
 * salen del servicio; la constraint anti-empalmes evita choques con otras citas y
 * aquí se revisan los bloqueos. El horario laboral no se exige: el salón puede
 * atender fuera de horario si así lo decide.
 */
export async function createAppointment(_prev: FormState, form: FormData): Promise<FormState> {
  const ctx = await requireAdmin();
  const parsed = newAppointment.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Revisa los datos." };
  const d = parsed.data;
  const tenantId = ctx.tenant.id;
  if (!canManageAppointment({ isOwner: ctx.isOwner, memberId: ctx.member.id }, d.staffId)) {
    return { error: "Solo puedes agendar citas a tu nombre." };
  }

  const { data: service } = await ctx.db
    .from("services")
    .select("id, price, duration_minutes, buffer_minutes")
    .eq("tenant_id", tenantId)
    .eq("id", d.serviceId)
    .eq("is_active", true)
    .maybeSingle();
  const svc = z
    .object({ price: z.coerce.number(), duration_minutes: z.number(), buffer_minutes: z.number() })
    .safeParse(service);
  if (!svc.success) return { error: "Ese servicio no existe o está inactivo." };

  const { data: link } = await ctx.db
    .from("staff_services")
    .select("staff_id, tenant_members!staff_services_staff_fk!inner(is_active)")
    .eq("tenant_id", tenantId)
    .eq("staff_id", d.staffId)
    .eq("service_id", d.serviceId)
    .eq("tenant_members.is_active", true)
    .maybeSingle();
  if (!link) return { error: "Ese especialista no ofrece este servicio o está inactivo." };

  const start = zonedMinutesToUtc(d.date, timeToMinutes(d.time), ctx.tenant.timezone);
  const end = new Date(start.getTime() + (svc.data.duration_minutes + svc.data.buffer_minutes) * 60_000);

  const { count: blocks } = await ctx.db
    .from("time_blocks")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", tenantId)
    .eq("staff_id", d.staffId)
    .lt("start_at", end.toISOString())
    .gt("end_at", start.toISOString());
  if (blocks) return { error: "El especialista tiene un bloqueo (ausencia o comida) en ese horario." };

  let customerId = d.customerId;
  if (!customerId) {
    const name = d.customerName;
    const phone = phoneSchema.safeParse(d.customerPhone);
    if (name.length < 2) return { error: "Escribe el nombre del cliente o elige uno existente." };
    if (!phone.success) return { error: phone.error.issues[0]?.message ?? "Teléfono inválido." };
    const { data: existing } = await ctx.db
      .from("customers")
      .select("id")
      .eq("tenant_id", tenantId)
      .eq("phone", phone.data)
      .order("created_at")
      .limit(1)
      .maybeSingle();
    const found = z.object({ id: z.string() }).safeParse(existing);
    if (found.success) {
      customerId = found.data.id;
    } else {
      const { data: created, error } = await ctx.db
        .from("customers")
        .insert({ tenant_id: tenantId, full_name: name, phone: phone.data })
        .select("id")
        .single();
      if (error || !created) return { error: adminErrorMessage(error) };
      customerId = z.object({ id: z.string() }).parse(created).id;
    }
  }

  const { error } = await ctx.db.from("appointments").insert({
    tenant_id: tenantId,
    service_id: d.serviceId,
    staff_id: d.staffId,
    customer_id: customerId,
    start_at: start.toISOString(),
    end_at: end.toISOString(),
    status: d.status,
    total_price: svc.data.price,
    notes: d.notes || null,
    source: "admin",
  });
  if (error) return { error: adminErrorMessage(error) };
  redirect(`${ctx.href()}?date=${d.date}`);
}

const notesInput = z.object({ id: z.guid(), notes: z.string().trim().max(500) });

export async function updateAppointmentNotes(_prev: FormState, form: FormData): Promise<FormState> {
  const ctx = await requireAdmin();
  const parsed = notesInput.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Las notas admiten hasta 500 caracteres." };
  const { data: owner } = await ctx.db
    .from("appointments")
    .select("staff_id")
    .eq("tenant_id", ctx.tenant.id)
    .eq("id", parsed.data.id)
    .maybeSingle();
  const row = z.object({ staff_id: z.string() }).safeParse(owner);
  if (!row.success) return { error: "La cita no existe." };
  if (!canManageAppointment({ isOwner: ctx.isOwner, memberId: ctx.member.id }, row.data.staff_id)) {
    return { error: NOT_YOUR_APPOINTMENT };
  }
  const { error } = await ctx.db
    .from("appointments")
    .update({ notes: parsed.data.notes || null })
    .eq("tenant_id", ctx.tenant.id)
    .eq("id", parsed.data.id);
  if (error) return { error: adminErrorMessage(error) };
  refresh();
  return { ok: "Notas guardadas." };
}
