import { generateToken, hashToken } from "@/lib/confirmation/token";
import { formatDateTime } from "@/lib/booking/format";

import { renderReminderEmail } from "./email";
import { signOptOut, tenantBaseUrl } from "./links";
import type { SendInput, SendResult } from "./resend";

export interface ClaimedReminder {
  job_id: string;
  tenant_id: string;
  appointment_id: string;
  attempts: number;
  customer_name: string;
  customer_email: string | null;
  salon_name: string;
  salon_slug: string;
  custom_domain: string | null;
  timezone: string;
  contact_email: string | null;
  legal_name: string | null;
  service_name: string;
  staff_name: string;
  start_at: string;
  cancellation_min_hours: number;
}

/** Dependencias inyectadas: la ruta usa Supabase y Resend reales; las pruebas, dobles. */
export interface RunDeps {
  claim(limit: number, dailyCap: number): Promise<ClaimedReminder[]>;
  prepare(jobId: string, manageHash: string): Promise<void>;
  complete(jobId: string, outcome: "sent" | "retry" | "failed", providerId: string | null, error: string | null): Promise<void>;
  send(input: SendInput): Promise<SendResult>;
  config: { secret: string; apiKey: string; from: string; rootDomain: string; limit: number; dailyCap: number };
}

export interface RunSummary {
  claimed: number;
  sent: number;
  retried: number;
  failed: number;
}

const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

/** Un ciclo: reclamar, preparar el enlace, enviar y registrar. Un fallo no frena a los demás. */
export async function runReminders(deps: RunDeps): Promise<RunSummary> {
  const { config } = deps;
  const jobs = await deps.claim(config.limit, config.dailyCap);
  const out: RunSummary = { claimed: jobs.length, sent: 0, retried: 0, failed: 0 };

  for (const job of jobs) {
    try {
      if (!job.customer_email || !EMAIL_RE.test(job.customer_email)) {
        await deps.complete(job.job_id, "failed", null, "no_email");
        out.failed++;
        continue;
      }
      const base = tenantBaseUrl({ slug: job.salon_slug, customDomain: job.custom_domain }, config.rootDomain);
      const manageToken = generateToken();
      await deps.prepare(job.job_id, hashToken(manageToken));
      const optOutUrl = `${base}/recordatorios/baja/${signOptOut(config.secret, job.tenant_id, job.job_id)}`;
      const mail = renderReminderEmail({
        customerName: job.customer_name,
        salonName: job.salon_name,
        serviceName: job.service_name,
        staffName: job.staff_name,
        when: formatDateTime(new Date(job.start_at), job.timezone),
        manageUrl: `${base}/cita/${manageToken}`,
        optOutUrl,
        cancellationMinHours: job.cancellation_min_hours,
        responsible: job.legal_name || job.salon_name,
        contactEmail: job.contact_email,
      });
      const res = await deps.send({
        apiKey: config.apiKey,
        from: config.from,
        to: job.customer_email,
        replyTo: job.contact_email,
        idempotencyKey: job.job_id,
        optOutUrl,
        ...mail,
      });
      if (res.kind === "sent") {
        await deps.complete(job.job_id, "sent", res.providerId, null);
        out.sent++;
      } else {
        await deps.complete(job.job_id, res.kind, null, res.error);
        if (res.kind === "retry") out.retried++;
        else out.failed++;
      }
    } catch {
      // Falla interna (p. ej. la base de datos): se reintenta, sin guardar detalles ni datos personales.
      try {
        await deps.complete(job.job_id, "retry", null, "internal");
      } catch {
        // si tampoco se puede registrar, el trabajo vuelve a la cola solo a los 15 min
      }
      out.retried++;
    }
  }
  return out;
}
