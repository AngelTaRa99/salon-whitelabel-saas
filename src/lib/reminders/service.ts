import { getRootDomain } from "@/lib/env";
import { createServiceClient } from "@/lib/supabase/service";

import { sendEmail } from "./resend";
import { runReminders, type ClaimedReminder, type RunDeps, type RunSummary } from "./run";

/** Cadena real: Supabase (service_role) + Resend. Devuelve null si falta configuración. */
export async function runRemindersForReal(): Promise<RunSummary | { error: "not_configured" }> {
  const secret = process.env.CRON_SECRET;
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.REMINDER_FROM_EMAIL;
  if (!secret || !apiKey || !from || !process.env.SUPABASE_SERVICE_ROLE_KEY) return { error: "not_configured" };

  const db = createServiceClient();
  const dailyCap = Math.max(1, Number.parseInt(process.env.REMINDER_DAILY_LIMIT ?? "", 10) || 100);
  const deps: RunDeps = {
    config: { secret, apiKey, from, rootDomain: getRootDomain(), limit: 20, dailyCap },
    async claim(limit, cap) {
      const { data, error } = await db.rpc("claim_reminders", { p_limit: limit, p_daily_cap: cap });
      if (error) throw new Error("claim_reminders falló");
      return (data ?? []) as ClaimedReminder[];
    },
    async prepare(jobId, hash) {
      const { error } = await db.rpc("reminder_prepare", { p_job_id: jobId, p_manage_hash: hash });
      if (error) throw new Error("reminder_prepare falló");
    },
    async complete(jobId, outcome, providerId, err) {
      const { error } = await db.rpc("complete_reminder", { p_job_id: jobId, p_outcome: outcome, p_provider_id: providerId, p_error: err });
      if (error) throw new Error("complete_reminder falló");
    },
    send: (input) => sendEmail(input),
  };
  return runReminders(deps);
}
