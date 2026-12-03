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
    return { error: adminErrorMessage(error) };
  }
  revalidatePath(ctx.href("/recordatorios"));
  return { ok: enabled ? "Recordatorios por correo activados." : "Recordatorios por correo desactivados." };
}
