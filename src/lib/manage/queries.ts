import { z } from "zod";

import { hashToken, isWellFormedToken } from "@/lib/confirmation/token";
import { createAnonClient } from "@/lib/supabase/anon";

/**
 * Gestión de la cita por el propio cliente (Sprint 9). Única puerta: las funciones SQL
 * manage_*_by_token() (SECURITY DEFINER). El tenant viene del proxy; SQL exige que el
 * token sea de ese tenant y no distingue "no existe" de "es de otro salón".
 */

const VIEW_OUTCOMES = ["ok", "cancelled", "expired", "unavailable", "invalid"] as const;
export type ManageViewOutcome = (typeof VIEW_OUTCOMES)[number];

const viewRow = z.object({
  outcome: z.enum(VIEW_OUTCOMES),
  service_id: z.string().nullable(),
  staff_id: z.string().nullable(),
  service_name: z.string().nullable(),
  staff_name: z.string().nullable(),
  start_at: z.string().nullable(),
  can_change: z.boolean().nullable(),
  change_deadline: z.string().nullable(),
  reschedules_left: z.number().nullable(),
});

export interface ManageView {
  outcome: ManageViewOutcome;
  serviceId: string | null;
  staffId: string | null;
  serviceName: string | null;
  staffName: string | null;
  start: Date | null;
  /** ¿Todavía se puede cancelar o reprogramar (plazo del salón)? */
  canChange: boolean;
  changeDeadline: Date | null;
  reschedulesLeft: number;
}

const INVALID: ManageView = {
  outcome: "invalid",
  serviceId: null,
  staffId: null,
  serviceName: null,
  staffName: null,
  start: null,
  canChange: false,
  changeDeadline: null,
  reschedulesLeft: 0,
};

export async function lookupManage(tenantId: string, token: string): Promise<ManageView> {
  if (!isWellFormedToken(token)) return INVALID;
  const { data, error } = await createAnonClient().rpc("manage_view_by_token", {
    p_tenant_id: tenantId,
    p_token_hash: hashToken(token),
  });
  if (error) throw new Error(`manage_view_by_token falló: ${error.message}`);
  const parsed = viewRow.safeParse(Array.isArray(data) ? data[0] : data);
  if (!parsed.success) return INVALID;
  const r = parsed.data;
  return {
    outcome: r.outcome,
    serviceId: r.service_id,
    staffId: r.staff_id,
    serviceName: r.service_name,
    staffName: r.staff_name,
    start: r.start_at ? new Date(r.start_at) : null,
    canChange: r.can_change ?? false,
    changeDeadline: r.change_deadline ? new Date(r.change_deadline) : null,
    reschedulesLeft: r.reschedules_left ?? 0,
  };
}

const CANCEL_OUTCOMES = ["cancelled", "already_cancelled", "too_late", "expired", "unavailable", "invalid"] as const;
export type CancelOutcome = (typeof CANCEL_OUTCOMES)[number];

export async function cancelByToken(tenantId: string, token: string): Promise<CancelOutcome> {
  if (!isWellFormedToken(token)) return "invalid";
  const { data, error } = await createAnonClient().rpc("manage_cancel_by_token", {
    p_tenant_id: tenantId,
    p_token_hash: hashToken(token),
  });
  if (error) throw new Error(`manage_cancel_by_token falló: ${error.message}`);
  const parsed = z.enum(CANCEL_OUTCOMES).safeParse(data);
  return parsed.success ? parsed.data : "invalid";
}

const RESCHEDULE_OUTCOMES = [
  "rescheduled",
  "unchanged",
  "too_late",
  "limit_reached",
  "out_of_window",
  "outside_hours",
  "slot_taken",
  "expired",
  "unavailable",
  "invalid",
] as const;
export type RescheduleOutcome = (typeof RESCHEDULE_OUTCOMES)[number];

const rescheduleRow = z.object({ outcome: z.enum(RESCHEDULE_OUTCOMES), start_at: z.string().nullable() });

export async function rescheduleByToken(
  tenantId: string,
  token: string,
  newStart: Date,
): Promise<{ outcome: RescheduleOutcome; start: Date | null }> {
  if (!isWellFormedToken(token)) return { outcome: "invalid", start: null };
  const { data, error } = await createAnonClient().rpc("manage_reschedule_by_token", {
    p_tenant_id: tenantId,
    p_token_hash: hashToken(token),
    p_new_start: newStart.toISOString(),
  });
  if (error) throw new Error(`manage_reschedule_by_token falló: ${error.message}`);
  const parsed = rescheduleRow.safeParse(Array.isArray(data) ? data[0] : data);
  if (!parsed.success) return { outcome: "invalid", start: null };
  return { outcome: parsed.data.outcome, start: parsed.data.start_at ? new Date(parsed.data.start_at) : null };
}
