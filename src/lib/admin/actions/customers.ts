"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { adminErrorMessage, type FormState } from "../errors";
import { requireAdmin } from "../session";

const customerInput = z.object({
  full_name: z.string().trim().min(2, "Escribe el nombre del cliente.").max(120),
  phone: z
    .string()
    .transform((v) => v.replace(/\D/g, ""))
    .pipe(z.string().min(10, "El teléfono debe tener de 10 a 15 dígitos.").max(15, "El teléfono debe tener de 10 a 15 dígitos.")),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(255)
    .transform((v) => v || null)
    .pipe(z.string().email("Email inválido.").nullable()),
  notes: z
    .string()
    .trim()
    .max(2000)
    .transform((v) => v || null),
});

function parseCustomer(form: FormData) {
  return customerInput.safeParse({
    full_name: form.get("full_name") ?? "",
    phone: form.get("phone") ?? "",
    email: form.get("email") ?? "",
    notes: form.get("notes") ?? "",
  });
}

async function phoneTaken(ctx: Awaited<ReturnType<typeof requireAdmin>>, phone: string, exceptId?: string) {
  let q = ctx.db.from("customers").select("id").eq("tenant_id", ctx.tenant.id).eq("phone", phone).limit(1);
  if (exceptId) q = q.neq("id", exceptId);
  const { data } = await q;
  return (data?.length ?? 0) > 0;
}

export async function createCustomer(_prev: FormState, form: FormData): Promise<FormState> {
  const ctx = await requireAdmin();
  const parsed = parseCustomer(form);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Revisa los datos." };
  // El portal reutiliza clientes por teléfono: un duplicado partiría su historial.
  if (await phoneTaken(ctx, parsed.data.phone)) return { error: "Ya hay un cliente con ese teléfono. Búscalo en la lista." };
  const { data, error } = await ctx.db
    .from("customers")
    .insert({ ...parsed.data, tenant_id: ctx.tenant.id })
    .select("id")
    .single();
  if (error || !data) return { error: adminErrorMessage(error) };
  redirect(ctx.href(`/clientes/${z.object({ id: z.string() }).parse(data).id}`));
}

export async function updateCustomer(_prev: FormState, form: FormData): Promise<FormState> {
  const ctx = await requireAdmin();
  const id = z.guid().safeParse(form.get("id"));
  const parsed = parseCustomer(form);
  if (!id.success) return { error: "Solicitud inválida." };
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Revisa los datos." };
  if (await phoneTaken(ctx, parsed.data.phone, id.data)) return { error: "Otro cliente ya tiene ese teléfono." };
  const { error } = await ctx.db
    .from("customers")
    .update(parsed.data)
    .eq("tenant_id", ctx.tenant.id)
    .eq("id", id.data);
  if (error) return { error: adminErrorMessage(error) };
  return { ok: "Cliente guardado." };
}

/** Solo clientes sin citas (FK RESTRICT): el historial no se pierde. */
export async function deleteCustomer(_prev: FormState, form: FormData): Promise<FormState> {
  const ctx = await requireAdmin();
  const id = z.guid().safeParse(form.get("id"));
  if (!id.success) return { error: "Solicitud inválida." };
  const { error } = await ctx.db.from("customers").delete().eq("tenant_id", ctx.tenant.id).eq("id", id.data);
  if (error) {
    if (error.code === "23503") return { error: "No se puede borrar: el cliente tiene citas registradas." };
    return { error: adminErrorMessage(error) };
  }
  redirect(ctx.href("/clientes"));
}

/**
 * Derecho de cancelación (ARCO): quita nombre, teléfono, correo y notas del cliente y de
 * sus citas, y conserva las citas y la caja sin identificarlo. Solo el dueño; no se revierte.
 */
export async function anonymizeCustomer(_prev: FormState, form: FormData): Promise<FormState> {
  const ctx = await requireAdmin({ ownerOnly: true });
  const id = z.guid().safeParse(form.get("id"));
  if (!id.success) return { error: "Solicitud inválida." };
  const { error } = await ctx.db.rpc("anonymize_customer", { p_customer_id: id.data });
  if (error) return { error: adminErrorMessage(error) };
  redirect(ctx.href(`/clientes/${id.data}`));
}
