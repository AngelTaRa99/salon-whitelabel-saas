"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { adminErrorMessage, type FormState } from "../errors";
import { requireAdmin } from "../session";

const serviceInput = z.object({
  name: z.string().trim().min(2, "Escribe el nombre del servicio.").max(255),
  description: z.string().trim().max(1000),
  category: z.string().trim().max(100),
  duration_minutes: z.coerce.number().int().min(5, "La duración mínima es de 5 minutos.").max(720),
  buffer_minutes: z.coerce.number().int().min(0).max(240),
  price: z.coerce.number().min(0, "El precio no puede ser negativo.").max(99_999_999),
  is_active: z.preprocess((v) => v === "on" || v === "true", z.boolean()),
});

function parseService(form: FormData) {
  return serviceInput.safeParse({
    name: form.get("name") ?? "",
    description: form.get("description") ?? "",
    category: form.get("category") ?? "",
    duration_minutes: form.get("duration_minutes"),
    buffer_minutes: form.get("buffer_minutes") || 0,
    price: form.get("price"),
    is_active: form.get("is_active"),
  });
}

function toRow(d: z.infer<typeof serviceInput>) {
  return { ...d, description: d.description || null, category: d.category || null };
}

export async function createService(_prev: FormState, form: FormData): Promise<FormState> {
  const ctx = await requireAdmin({ ownerOnly: true });
  const parsed = parseService(form);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Revisa los datos." };
  const { data, error } = await ctx.db
    .from("services")
    .insert({ ...toRow(parsed.data), tenant_id: ctx.tenant.id })
    .select("id")
    .single();
  if (error || !data) return { error: adminErrorMessage(error) };
  redirect(ctx.href("/servicios"));
}

export async function updateService(_prev: FormState, form: FormData): Promise<FormState> {
  const ctx = await requireAdmin({ ownerOnly: true });
  const id = z.guid().safeParse(form.get("id"));
  const parsed = parseService(form);
  if (!id.success) return { error: "Solicitud inválida." };
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Revisa los datos." };
  const { error } = await ctx.db
    .from("services")
    .update(toRow(parsed.data))
    .eq("tenant_id", ctx.tenant.id)
    .eq("id", id.data);
  if (error) return { error: adminErrorMessage(error) };
  redirect(ctx.href("/servicios"));
}

/** Solo se borra si nunca se ha usado en una cita (FK RESTRICT); si no, desactivar. */
export async function deleteService(_prev: FormState, form: FormData): Promise<FormState> {
  const ctx = await requireAdmin({ ownerOnly: true });
  const id = z.guid().safeParse(form.get("id"));
  if (!id.success) return { error: "Solicitud inválida." };
  const { error } = await ctx.db.from("services").delete().eq("tenant_id", ctx.tenant.id).eq("id", id.data);
  if (error) return { error: adminErrorMessage(error) };
  redirect(ctx.href("/servicios"));
}
