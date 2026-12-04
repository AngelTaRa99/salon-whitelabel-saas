"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { timeToMinutes } from "@/lib/booking/time";

import { adminErrorMessage, type FormState } from "../errors";
import { requireAdmin } from "../session";

const memberInput = z.object({
  full_name: z.string().trim().min(2, "Escribe el nombre.").max(255),
  email: z.string().trim().toLowerCase().email("Email inválido.").max(255),
  phone: z
    .string()
    .transform((v) => v.replace(/\D/g, ""))
    .pipe(z.union([z.literal(""), z.string().min(10, "El teléfono debe tener de 10 a 15 dígitos.").max(15)]))
    .transform((v) => v || null),
  role: z.enum(["owner", "staff"]),
  commission_rate: z.coerce.number().min(0, "La comisión va de 0 a 100%.").max(100, "La comisión va de 0 a 100%."),
  is_active: z.preprocess((v) => v === "on" || v === "true", z.boolean()),
});

function parseMember(form: FormData) {
  return memberInput.safeParse({
    full_name: form.get("full_name") ?? "",
    email: form.get("email") ?? "",
    phone: form.get("phone") ?? "",
    role: form.get("role") ?? "staff",
    commission_rate: form.get("commission_rate") || 0,
    is_active: form.get("is_active"),
  });
}

export async function createStaffMember(_prev: FormState, form: FormData): Promise<FormState> {
  const ctx = await requireAdmin({ ownerOnly: true });
  const parsed = parseMember(form);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Revisa los datos." };
  const { data, error } = await ctx.db
    .from("tenant_members")
    .insert({ ...parsed.data, tenant_id: ctx.tenant.id })
    .select("id")
    .single();
  if (error || !data) return { error: adminErrorMessage(error) };
  // Siguiente paso natural: asignarle servicios y horario.
  redirect(ctx.href(`/personal/${z.object({ id: z.string() }).parse(data).id}`));
}

export async function updateStaffMember(_prev: FormState, form: FormData): Promise<FormState> {
  const ctx = await requireAdmin({ ownerOnly: true });
  const id = z.guid().safeParse(form.get("id"));
  const parsed = parseMember(form);
  if (!id.success) return { error: "Solicitud inválida." };
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Revisa los datos." };
  // Tu propia ficha: el rol y el acceso no se tocan (también lo bloquea SQL).
  const row =
    id.data === ctx.member.id
      ? { full_name: parsed.data.full_name, email: parsed.data.email, phone: parsed.data.phone, commission_rate: parsed.data.commission_rate }
      : parsed.data;
  const { error } = await ctx.db
    .from("tenant_members")
    .update(row)
    .eq("tenant_id", ctx.tenant.id)
    .eq("id", id.data)
    .neq("role", "superadmin");
  if (error) return { error: adminErrorMessage(error) };
  refresh();
  return { ok: "Datos guardados." };
}

export async function setStaffServices(_prev: FormState, form: FormData): Promise<FormState> {
  const ctx = await requireAdmin({ ownerOnly: true });
  const staffId = z.guid().safeParse(form.get("id"));
  const selected = z.array(z.guid()).safeParse(form.getAll("service_ids"));
  if (!staffId.success || !selected.success) return { error: "Solicitud inválida." };

  const { data: current, error: readError } = await ctx.db
    .from("staff_services")
    .select("service_id")
    .eq("tenant_id", ctx.tenant.id)
    .eq("staff_id", staffId.data);
  if (readError) return { error: adminErrorMessage(readError) };
  const have = new Set(z.object({ service_id: z.string() }).array().parse(current ?? []).map((r) => r.service_id));
  const want = new Set(selected.data);
  const toRemove = [...have].filter((s) => !want.has(s));
  const toAdd = [...want].filter((s) => !have.has(s));

  if (toRemove.length) {
    const { error } = await ctx.db
      .from("staff_services")
      .delete()
      .eq("tenant_id", ctx.tenant.id)
      .eq("staff_id", staffId.data)
      .in("service_id", toRemove);
    if (error) return { error: adminErrorMessage(error) };
  }
  if (toAdd.length) {
    // Las FKs compuestas rechazan servicios de otro salón.
    const { error } = await ctx.db
      .from("staff_services")
      .insert(toAdd.map((service_id) => ({ tenant_id: ctx.tenant.id, staff_id: staffId.data, service_id })));
    if (error) return { error: adminErrorMessage(error) };
  }
  refresh();
  return { ok: "Servicios guardados." };
}

const TIME_RE = /^\d{2}:\d{2}$/;

export async function setWorkingHours(_prev: FormState, form: FormData): Promise<FormState> {
  const ctx = await requireAdmin({ ownerOnly: true });
  const staffId = z.guid().safeParse(form.get("id"));
  if (!staffId.success) return { error: "Solicitud inválida." };

  const rows = [];
  for (let day = 0; day < 7; day++) {
    const working = form.get(`working_${day}`) === "on";
    const start = String(form.get(`start_${day}`) ?? "");
    const end = String(form.get(`end_${day}`) ?? "");
    const valid = TIME_RE.test(start) && TIME_RE.test(end) && timeToMinutes(end) > timeToMinutes(start);
    if (working && !valid) return { error: "Revisa los horarios: la salida debe ser después de la entrada." };
    rows.push({
      tenant_id: ctx.tenant.id,
      staff_id: staffId.data,
      day_of_week: day,
      start_time: valid ? start : "09:00",
      end_time: valid ? end : "18:00",
      is_working_day: working,
    });
  }
  const { error } = await ctx.db.from("working_hours").upsert(rows, { onConflict: "staff_id,day_of_week" });
  if (error) return { error: adminErrorMessage(error) };
  refresh();
  return { ok: "Horario guardado." };
}

const idInput = z.object({ id: z.guid() });

/**
 * "Dar de baja" en lugar de borrar: la ficha se conserva (historial de citas, caja y comisiones)
 * pero la persona pierde el acceso al panel al instante y deja de salir en el portal de reservas.
 * SQL impide que alguien se dé de baja a sí mismo.
 */
export async function deactivateStaffMember(_prev: FormState, form: FormData): Promise<FormState> {
  const ctx = await requireAdmin({ ownerOnly: true });
  const id = idInput.safeParse({ id: form.get("id") });
  if (!id.success) return { error: "Solicitud inválida." };
  if (form.get("confirm") !== "on") return { error: "Marca la casilla para confirmar la baja." };
  if (id.data.id === ctx.member.id) return { error: adminErrorMessage({ message: "CANNOT_EDIT_SELF" }) };
  const { error } = await ctx.db
    .from("tenant_members")
    .update({ is_active: false })
    .eq("tenant_id", ctx.tenant.id)
    .eq("id", id.data.id)
    .neq("role", "superadmin");
  if (error) return { error: adminErrorMessage(error) };
  refresh();
  return { ok: "Listo: ya no puede entrar al panel ni recibe citas nuevas. Revisa abajo sus citas futuras." };
}

export async function reactivateStaffMember(_prev: FormState, form: FormData): Promise<FormState> {
  const ctx = await requireAdmin({ ownerOnly: true });
  const id = idInput.safeParse({ id: form.get("id") });
  if (!id.success) return { error: "Solicitud inválida." };
  const { error } = await ctx.db
    .from("tenant_members")
    .update({ is_active: true })
    .eq("tenant_id", ctx.tenant.id)
    .eq("id", id.data.id)
    .neq("role", "superadmin");
  if (error) return { error: adminErrorMessage(error) };
  refresh();
  return { ok: "Reactivado: vuelve a tener acceso y a recibir citas." };
}

const reassignInput = z.object({ id: z.guid(), staffId: z.guid("Elige a quién reasignarla.") });

/** Pasa una cita futura a otro especialista activo que ofrezca el servicio y esté libre. Solo el dueño. */
export async function reassignAppointment(_prev: FormState, form: FormData): Promise<FormState> {
  const ctx = await requireAdmin({ ownerOnly: true });
  const parsed = reassignInput.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Solicitud inválida." };
  const { id, staffId } = parsed.data;
  const tenantId = ctx.tenant.id;

  const { data } = await ctx.db
    .from("appointments")
    .select("service_id, start_at, end_at, status")
    .eq("tenant_id", tenantId)
    .eq("id", id)
    .maybeSingle();
  const appt = z
    .object({ service_id: z.string(), start_at: z.string(), end_at: z.string(), status: z.string() })
    .safeParse(data);
  if (!appt.success) return { error: "La cita no existe." };
  if (!["pending", "confirmed"].includes(appt.data.status) || new Date(appt.data.start_at) <= new Date()) {
    return { error: "Solo se pueden reasignar citas futuras pendientes o confirmadas." };
  }

  const { data: link } = await ctx.db
    .from("staff_services")
    .select("staff_id, tenant_members!staff_services_staff_fk!inner(is_active)")
    .eq("tenant_id", tenantId)
    .eq("staff_id", staffId)
    .eq("service_id", appt.data.service_id)
    .eq("tenant_members.is_active", true)
    .maybeSingle();
  if (!link) return { error: "Esa persona no ofrece este servicio o está dada de baja." };

  const { count: blocks } = await ctx.db
    .from("time_blocks")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", tenantId)
    .eq("staff_id", staffId)
    .lt("start_at", appt.data.end_at)
    .gt("end_at", appt.data.start_at);
  if (blocks) return { error: "Esa persona tiene un bloqueo (ausencia o comida) en ese horario." };

  const { error } = await ctx.db.from("appointments").update({ staff_id: staffId }).eq("tenant_id", tenantId).eq("id", id);
  if (error) return { error: adminErrorMessage(error) };
  refresh();
  return { ok: "Cita reasignada." };
}
