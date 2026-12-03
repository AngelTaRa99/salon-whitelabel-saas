"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

import { getAvailableSlots } from "@/lib/booking/availability";
import { formatDateTime, formatTime } from "@/lib/booking/format";
import { allowRequest } from "@/lib/booking/rate-limit";
import { isWellFormedToken } from "@/lib/confirmation/token";
import { RATE_LIMIT_MESSAGE, RESCHEDULE_MESSAGES } from "@/lib/manage/messages";
import { cancelByToken, lookupManage, rescheduleByToken } from "@/lib/manage/queries";
import { TENANT_BASE_HEADER, TENANT_SLUG_HEADER } from "@/lib/tenant/headers";
import { resolveTenant } from "@/lib/tenant/resolve";

/**
 * Server Actions de la página /cita/[token]. El tenant SIEMPRE sale del header que escribe
 * el proxy (nunca de los argumentos) y el token se valida de nuevo en SQL. Las mutaciones
 * solo ocurren aquí (POST), nunca al abrir la página.
 */

async function context() {
  const h = await headers();
  const slug = h.get(TENANT_SLUG_HEADER);
  if (!slug) return null;
  const tenant = await resolveTenant({ slug });
  if (!tenant || tenant.isSuspended) return null;
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  const base = h.get(TENANT_BASE_HEADER) ?? "";
  return { tenant, ip, base: base.startsWith("/s/") ? base : "" };
}

/** Cancelar: formulario con POST y redirección (PRG) a la misma página, que muestra el resultado. */
export async function cancelAppointment(formData: FormData): Promise<void> {
  const token = formData.get("token");
  const ctx = await context();
  if (!ctx || !isWellFormedToken(token)) redirect("/");
  const page = `${ctx.base}/cita/${token}`;
  if (!allowRequest(`manage-cancel:${ctx.ip}`, 10, 60_000)) redirect(`${page}?r=limite`);
  const outcome = await cancelByToken(ctx.tenant.id, token);
  redirect(`${page}?r=${outcome}`);
}

const slotsInput = z.object({ token: z.string(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) });

export interface RescheduleSlot {
  start: string;
  label: string;
}
export type RescheduleSlotsResult = { ok: true; slots: RescheduleSlot[] } | { ok: false; error: string };

/** Horarios libres del mismo servicio y especialista para un día (solo si aún puede cambiar). */
export async function fetchRescheduleSlots(input: z.input<typeof slotsInput>): Promise<RescheduleSlotsResult> {
  const parsed = slotsInput.safeParse(input);
  const ctx = await context();
  if (!parsed.success || !ctx || !isWellFormedToken(parsed.data.token)) return { ok: false, error: RESCHEDULE_MESSAGES.invalid };
  if (!allowRequest(`manage-slots:${ctx.ip}`, 60, 60_000)) return { ok: false, error: RATE_LIMIT_MESSAGE };

  const view = await lookupManage(ctx.tenant.id, parsed.data.token);
  if (view.outcome !== "ok" || !view.canChange || view.reschedulesLeft < 1 || !view.serviceId || !view.staffId) {
    return { ok: false, error: RESCHEDULE_MESSAGES.unavailable };
  }
  const slots = await getAvailableSlots({
    tenantId: ctx.tenant.id,
    timeZone: ctx.tenant.timezone,
    serviceId: view.serviceId,
    staffId: view.staffId,
    date: parsed.data.date,
  });
  return { ok: true, slots: slots.map((s) => ({ start: s.start.toISOString(), label: formatTime(s.start, ctx.tenant.timezone) })) };
}

const rescheduleInput = z.object({ token: z.string(), start: z.string().datetime() });

export type RescheduleResult = { ok: true; when: string } | { ok: false; error: string; slotTaken?: boolean };

/** Reprograma. Antes de llamar a SQL se confirma que el horario exista en la disponibilidad actual. */
export async function rescheduleAppointment(input: z.input<typeof rescheduleInput>): Promise<RescheduleResult> {
  const parsed = rescheduleInput.safeParse(input);
  const ctx = await context();
  if (!parsed.success || !ctx || !isWellFormedToken(parsed.data.token)) return { ok: false, error: RESCHEDULE_MESSAGES.invalid };
  if (!allowRequest(`manage-reschedule:${ctx.ip}`, 10, 60_000)) return { ok: false, error: RATE_LIMIT_MESSAGE };

  const { token } = parsed.data;
  const start = new Date(parsed.data.start);
  const view = await lookupManage(ctx.tenant.id, token);
  if (view.outcome !== "ok" || !view.canChange || view.reschedulesLeft < 1 || !view.serviceId || !view.staffId) {
    return { ok: false, error: RESCHEDULE_MESSAGES.unavailable };
  }
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: ctx.tenant.timezone }).format(start);
  const slots = await getAvailableSlots({
    tenantId: ctx.tenant.id,
    timeZone: ctx.tenant.timezone,
    serviceId: view.serviceId,
    staffId: view.staffId,
    date,
  });
  if (!slots.some((s) => s.start.getTime() === start.getTime())) {
    return { ok: false, error: RESCHEDULE_MESSAGES.slot_taken, slotTaken: true };
  }

  const res = await rescheduleByToken(ctx.tenant.id, token, start);
  if (res.outcome === "rescheduled" && res.start) {
    return { ok: true, when: formatDateTime(res.start, ctx.tenant.timezone) };
  }
  return { ok: false, error: RESCHEDULE_MESSAGES[res.outcome], slotTaken: res.outcome === "slot_taken" };
}
