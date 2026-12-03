"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

import { createSessionClient } from "@/lib/supabase/server";

import type { FormState } from "../errors";
import { adminHref, currentSite } from "../session";

const credentials = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(72),
});

export async function signIn(_prev: FormState, form: FormData): Promise<FormState> {
  const site = await currentSite();
  if (!site) return { error: "Salón no encontrado." };
  const parsed = credentials.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { error: "Escribe tu email y una contraseña de al menos 8 caracteres." };

  const db = await createSessionClient();
  const { error } = await db.auth.signInWithPassword(parsed.data);
  if (error) {
    if (error.code === "email_not_confirmed") {
      return { error: "Primero confirma tu correo con el enlace que te enviamos." };
    }
    return { error: "Email o contraseña incorrectos." };
  }
  redirect(adminHref(site.base));
}

/**
 * Activación de acceso para personal que el dueño ya dio de alta en el panel.
 * Crea la cuenta en Supabase Auth; al confirmar el correo e iniciar sesión,
 * claim_membership() la vincula con su ficha. Un email sin ficha no obtiene acceso.
 */
export async function signUp(_prev: FormState, form: FormData): Promise<FormState> {
  const site = await currentSite();
  if (!site) return { error: "Salón no encontrado." };
  const parsed = credentials.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { error: "Escribe tu email y una contraseña de al menos 8 caracteres." };

  // El enlace del correo regresa al login de este salón (debe estar en las
  // Redirect URLs de Supabase Auth; si no, Supabase usa la Site URL).
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? (host?.startsWith("localhost") ? "http" : "https");
  const emailRedirectTo = host ? `${proto}://${host}${adminHref(site.base, "/login")}` : undefined;

  const db = await createSessionClient();
  const { data, error } = await db.auth.signUp({ ...parsed.data, options: { emailRedirectTo } });
  if (error) {
    if (error.code === "user_already_exists") return { error: "Ese email ya tiene cuenta. Inicia sesión." };
    if (error.code === "weak_password") return { error: "La contraseña es muy débil. Usa una más larga." };
    return { error: "No se pudo crear la cuenta. Intenta más tarde." };
  }
  // Si el proyecto no exige confirmar el correo, ya hay sesión.
  if (data.session) redirect(adminHref(site.base));
  return { ok: "Te enviamos un correo para confirmar tu cuenta. Después inicia sesión aquí." };
}

export async function signOut(): Promise<void> {
  const site = await currentSite();
  const db = await createSessionClient();
  await db.auth.signOut();
  redirect(adminHref(site?.base ?? "", "/login"));
}
