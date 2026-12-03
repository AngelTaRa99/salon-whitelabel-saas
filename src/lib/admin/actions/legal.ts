"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { LEGAL_VERSION } from "@/lib/legal/version";

import { adminErrorMessage, type FormState } from "../errors";
import { requireAdmin } from "../session";

const legalInput = z.object({
  legal_name: z.string().trim().min(2, "Escribe el nombre o razón social.").max(200),
  legal_address: z.string().trim().min(5, "Escribe el domicilio completo.").max(400),
  privacy_contact_email: z.string().trim().toLowerCase().max(255).pipe(z.string().email("Correo de privacidad inválido.")),
});

/** Datos del responsable para el aviso de privacidad. Solo el dueño (RLS lo refuerza). */
export async function updateLegalInfo(_prev: FormState, form: FormData): Promise<FormState> {
  const ctx = await requireAdmin({ ownerOnly: true });
  const parsed = legalInput.safeParse({
    legal_name: form.get("legal_name") ?? "",
    legal_address: form.get("legal_address") ?? "",
    privacy_contact_email: form.get("privacy_contact_email") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Revisa los datos." };
  const { data, error } = await ctx.db.from("tenants").update(parsed.data).eq("id", ctx.tenant.id).select("id");
  if (error) return { error: adminErrorMessage(error) };
  if (!data?.length) return { error: adminErrorMessage({ code: "42501" }) };
  revalidatePath(ctx.href("/legal"));
  return { ok: "Datos legales guardados. Ya aparecen en tu aviso de privacidad." };
}

/** El dueño acepta los Términos del servicio (la hora la pone la base de datos). */
export async function acceptServiceTerms(_prev: FormState, form: FormData): Promise<FormState> {
  const ctx = await requireAdmin({ ownerOnly: true });
  if (form.get("accept") !== "on") return { error: "Marca la casilla para aceptar los términos del servicio." };
  const { error } = await ctx.db.rpc("accept_service_terms", { p_version: LEGAL_VERSION });
  if (error) return { error: adminErrorMessage(error) };
  revalidatePath(ctx.href("/legal"));
  return { ok: "Términos del servicio aceptados." };
}
