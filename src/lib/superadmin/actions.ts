"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { saveBranding } from "@/lib/branding/apply";
import { parseBrandingForm } from "@/lib/branding/schema";
import { adminErrorMessage, type FormState } from "@/lib/admin/errors";
import { isValidTimeZone } from "@/lib/booking/time";
import { createSessionClient } from "@/lib/supabase/server";

import { SUBSCRIPTION_STATUSES } from "./queries";
import { requireSuperadmin, SUPERADMIN_HOME, SUPERADMIN_LOGIN } from "./session";

const credentials = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(72),
});

export async function signInSuperadmin(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = credentials.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { error: "Escribe tu email y una contraseña de al menos 8 caracteres." };
  const db = await createSessionClient();
  const { error } = await db.auth.signInWithPassword(parsed.data);
  if (error) return { error: "Email o contraseña incorrectos." };
  redirect(SUPERADMIN_HOME);
}

export async function signOutSuperadmin(): Promise<void> {
  const db = await createSessionClient();
  await db.auth.signOut();
  redirect(SUPERADMIN_LOGIN);
}

const text = (max: number) => z.string().trim().max(max);
const optionalDomain = text(255)
  .toLowerCase()
  .refine((d) => d === "" || /^([a-z0-9-]+\.)+[a-z]{2,}$/.test(d), "El dominio propio no es válido (ejemplo: reservas.misalon.com).");
const status = z.enum(SUBSCRIPTION_STATUSES);

const createInput = z.object({
  slug: text(63)
    .toLowerCase()
    .regex(/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/, "El subdominio solo admite letras, números y guiones (sin empezar ni terminar en guion)."),
  name: text(255).min(2, "Escribe el nombre del salón."),
  timezone: text(50).refine(isValidTimeZone, "La zona horaria no es válida (ejemplo: America/Hermosillo)."),
  owner_name: text(255).min(2, "Escribe el nombre del dueño."),
  owner_email: text(255).toLowerCase().pipe(z.email("El email del dueño no es válido.")),
  custom_domain: optionalDomain,
  status,
});

export async function createTenant(_prev: FormState, form: FormData): Promise<FormState> {
  const { db } = await requireSuperadmin();
  const parsed = createInput.safeParse({
    slug: form.get("slug") ?? "",
    name: form.get("name") ?? "",
    timezone: form.get("timezone") ?? "",
    owner_name: form.get("owner_name") ?? "",
    owner_email: form.get("owner_email") ?? "",
    custom_domain: form.get("custom_domain") ?? "",
    status: form.get("status") ?? "trialing",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Revisa los datos." };
  const d = parsed.data;
  const { error } = await db.rpc("superadmin_create_tenant", {
    p_slug: d.slug,
    p_name: d.name,
    p_timezone: d.timezone,
    p_owner_name: d.owner_name,
    p_owner_email: d.owner_email,
    p_custom_domain: d.custom_domain || null,
    p_status: d.status,
  });
  if (error) return { error: tenantError(error) };
  redirect(SUPERADMIN_HOME);
}

const updateInput = z.object({
  id: z.guid(),
  name: text(255).min(2, "Escribe el nombre del salón."),
  custom_domain: optionalDomain,
  status,
  max_staff: z.coerce.number().int().min(1, "El límite de personal debe ser de 1 a 100.").max(100, "El límite de personal debe ser de 1 a 100."),
  cash_control: z.preprocess((v) => v === "on" || v === "true", z.boolean()),
});

export async function updateTenant(_prev: FormState, form: FormData): Promise<FormState> {
  const { db } = await requireSuperadmin();
  const parsed = updateInput.safeParse({
    id: form.get("id"),
    name: form.get("name") ?? "",
    custom_domain: form.get("custom_domain") ?? "",
    status: form.get("status"),
    max_staff: form.get("max_staff"),
    cash_control: form.get("cash_control"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Revisa los datos." };
  const d = parsed.data;
  const { error } = await db.rpc("superadmin_update_tenant", {
    p_id: d.id,
    p_name: d.name,
    p_custom_domain: d.custom_domain || null,
    p_status: d.status,
    p_max_staff: d.max_staff,
    p_cash_control: d.cash_control,
  });
  if (error) return { error: tenantError(error) };
  redirect(SUPERADMIN_HOME);
}

function tenantError(error: { code?: string; message?: string }): string {
  if (error.code === "23505") return "Ese subdominio, dominio propio o email ya está en uso.";
  if (error.code === "23514") return "Subdominio reservado o formato inválido. Prueba con otro.";
  return adminErrorMessage(error);
}

/** Marca de cualquier salón (colores y logo) desde /superadmin. */
export async function updateTenantBranding(_prev: FormState, form: FormData): Promise<FormState> {
  const { db } = await requireSuperadmin();
  const id = z.guid().safeParse(form.get("id"));
  if (!id.success) return { error: "Solicitud inválida." };
  const parsed = parseBrandingForm(form);
  if (!parsed.ok) return { error: parsed.error };

  const { data: current } = await db.from("tenants").select("logo_path").eq("id", id.data).maybeSingle();
  return saveBranding({
    db,
    tenantId: id.data,
    input: parsed.data,
    currentLogoPath: (current?.logo_path as string | null | undefined) ?? null,
    persist: async (colors, logo) => {
      const { error } = await db.rpc("superadmin_set_branding", {
        p_id: id.data,
        p_brand_colors: colors,
        p_change_logo: logo.changed,
        p_logo_path: logo.changed ? logo.path : null,
      });
      return error;
    },
  });
}
