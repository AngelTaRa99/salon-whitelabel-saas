"use server";

import { revalidatePath } from "next/cache";

import { adminErrorMessage, type FormState } from "../errors";
import { requireAdmin } from "../session";

/** Enciende o apaga los recordatorios por correo. Solo el dueño (la función SQL lo exige y pide datos legales completos). */
export async function setRemindersEmail(_prev: FormState, form: FormData): Promise<FormState> {
  const ctx = await requireAdmin({ ownerOnly: true });
  const enabled = form.get("enabled") === "on";
  const { error } = await ctx.db.rpc("set_reminders_email", { p_enabled: enabled });
  if (error) {
    if (error.message === "LEGAL_INCOMPLETE") return { error: "Primero completa tus datos legales (nombre, domicilio y correo de privacidad)." };
    // Sin esta función la migración del Sprint 10 no se aplicó (o la API aún no recargó el esquema).
    if (error.code === "PGRST202" || error.code === "42883") {
      console.error("set_reminders_email no existe", { code: error.code });
      return { error: "Falta aplicar la migración de recordatorios (20261211000000_sprint10_recordatorios.sql) en Supabase." };
    }
    console.error("set_reminders_email falló", { code: error.code, message: error.message });
    return { error: adminErrorMessage(error) };
  }
  revalidatePath(ctx.href("/recordatorios"));
  return { ok: enabled ? "Recordatorios por correo activados." : "Recordatorios por correo desactivados." };
}
