import { z } from "zod";

import { createAnonClient } from "@/lib/supabase/anon";

import { hashToken, isWellFormedToken } from "./token";

const OUTCOMES = ["pending", "confirmed", "already_confirmed", "expired", "unavailable", "invalid"] as const;
export type ConfirmationOutcome = (typeof OUTCOMES)[number];

const row = z.object({
  outcome: z.enum(OUTCOMES),
  service_name: z.string().nullable(),
  staff_name: z.string().nullable(),
  start_at: z.string().nullable(),
});

export interface ConfirmationView {
  outcome: ConfirmationOutcome;
  serviceName: string | null;
  staffName: string | null;
  start: Date | null;
}

const INVALID: ConfirmationView = { outcome: "invalid", serviceName: null, staffName: null, start: null };

/**
 * Consulta o confirma una cita con su token, vía confirmation_by_token() (única
 * puerta pública). El tenant viene del proxy; la función exige que el token sea de
 * ese tenant. Con `confirm = false` no cambia nada.
 */
export async function lookupConfirmation(tenantId: string, token: string, confirm: boolean): Promise<ConfirmationView> {
  if (!isWellFormedToken(token)) return INVALID;
  const { data, error } = await createAnonClient().rpc("confirmation_by_token", {
    p_tenant_id: tenantId,
    p_token_hash: hashToken(token),
    p_confirm: confirm,
  });
  if (error) throw new Error(`confirmation_by_token falló: ${error.message}`);
  const parsed = row.safeParse(Array.isArray(data) ? data[0] : data);
  if (!parsed.success) return INVALID;
  return {
    outcome: parsed.data.outcome,
    serviceName: parsed.data.service_name,
    staffName: parsed.data.staff_name,
    start: parsed.data.start_at ? new Date(parsed.data.start_at) : null,
  };
}
