"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { adminErrorMessage, type FormState } from "../errors";
import { isCashEnabled } from "../queries";
import { requireAdmin } from "../session";

const money = z.coerce
  .number("Escribe un monto válido.")
  .min(0.01, "El monto debe ser mayor a cero.")
  .max(99_999_999, "El monto es demasiado grande.")
  .transform((n) => Math.round(n * 100) / 100);

const movementInput = z.object({
  type: z.enum(["income", "expense"]),
  amount: money,
  concept: z.string().trim().min(2, "Escribe el concepto.").max(255),
});

/** Todas las acciones de caja son solo del dueño y exigen el módulo activo. */
async function requireCash() {
  const ctx = await requireAdmin({ ownerOnly: true });
  if (!(await isCashEnabled(ctx))) return null;
  return ctx;
}

export async function addCashMovement(_prev: FormState, form: FormData): Promise<FormState> {
  const ctx = await requireCash();
  if (!ctx) return { error: adminErrorMessage({ message: "CASH_DISABLED" }) };
  const parsed = movementInput.safeParse({
    type: form.get("type"),
    amount: form.get("amount"),
    concept: form.get("concept") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Revisa los datos." };
  const { error } = await ctx.db
    .from("cash_movements")
    .insert({ ...parsed.data, tenant_id: ctx.tenant.id, performed_by: ctx.member.id });
  if (error) return { error: adminErrorMessage(error) };
  revalidatePath("/", "layout");
  return { ok: "Movimiento registrado." };
}

/** Cobra una cita terminada: ingreso por el monto indicado (por defecto, el precio de la cita). */
export async function chargeAppointment(_prev: FormState, form: FormData): Promise<FormState> {
  const ctx = await requireCash();
  if (!ctx) return { error: adminErrorMessage({ message: "CASH_DISABLED" }) };
  const id = z.guid().safeParse(form.get("id"));
  const amount = money.safeParse(form.get("amount"));
  if (!id.success) return { error: "Solicitud inválida." };
  if (!amount.success) return { error: amount.error.issues[0]?.message ?? "Revisa el monto." };

  const { data: appt, error: readError } = await ctx.db
    .from("appointments")
    .select("id, status, services!appointments_service_fk(name), customers!appointments_customer_fk(full_name)")
    .eq("tenant_id", ctx.tenant.id)
    .eq("id", id.data)
    .maybeSingle();
  if (readError || !appt) return { error: "No se encontró la cita." };
  const parsedAppt = z
    .object({
      status: z.string(),
      services: z.object({ name: z.string() }).nullable(),
      customers: z.object({ full_name: z.string() }).nullable(),
    })
    .safeParse(appt);
  if (!parsedAppt.success || parsedAppt.data.status !== "completed") {
    return { error: adminErrorMessage({ message: "INVALID_CASH_MOVEMENT" }) };
  }
  const concept = `${parsedAppt.data.services?.name ?? "Servicio"} — ${parsedAppt.data.customers?.full_name ?? "Cliente"}`.slice(0, 255);

  const { error } = await ctx.db.from("cash_movements").insert({
    tenant_id: ctx.tenant.id,
    appointment_id: id.data,
    performed_by: ctx.member.id,
    type: "income",
    amount: amount.data,
    concept,
  });
  if (error) {
    return { error: error.code === "23505" ? "Esa cita ya está cobrada." : adminErrorMessage(error) };
  }
  revalidatePath("/", "layout");
  return { ok: "Cobro registrado." };
}

export async function deleteCashMovement(_prev: FormState, form: FormData): Promise<FormState> {
  const ctx = await requireCash();
  if (!ctx) return { error: adminErrorMessage({ message: "CASH_DISABLED" }) };
  const id = z.guid().safeParse(form.get("id"));
  if (!id.success) return { error: "Solicitud inválida." };
  const { error } = await ctx.db.from("cash_movements").delete().eq("tenant_id", ctx.tenant.id).eq("id", id.data);
  if (error) return { error: adminErrorMessage(error) };
  revalidatePath("/", "layout");
  return { ok: "Movimiento borrado." };
}
