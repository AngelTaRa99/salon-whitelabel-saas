import { ActionForm } from "@/components/admin/action-form";
import { Badge, Card, CardTitle } from "@/components/ui/card";
import { setRemindersEmail } from "@/lib/admin/actions/reminders";
import { requireAdmin } from "@/lib/admin/session";

export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = {
  queued: "En cola",
  sending: "Enviando",
  sent: "Enviado",
  failed: "Falló",
  skipped: "Omitido",
};

const SKIP: Record<string, string> = {
  "sin consentimiento": "El cliente no pidió recordatorios",
  "cliente sin correo": "Sin correo",
  "cita no activa": "Cita cancelada o terminada",
  "falta poco para la cita": "Faltaba muy poco",
  "faltan datos legales del salon": "Faltan datos legales",
  "recordatorios apagados": "Recordatorios apagados",
};

/** Recordatorios por correo: interruptor del dueño y últimos envíos (sin datos personales del cliente). */
export default async function RemindersPage() {
  const ctx = await requireAdmin({ ownerOnly: true });
  const [{ data: tenant, error: tenantError }, { data: jobs, error: jobsError }] = await Promise.all([
    ctx.db.from("tenants").select("reminders_email_enabled").eq("id", ctx.tenant.id).maybeSingle(),
    ctx.db
      .from("reminder_jobs")
      .select("id, status, sent_at, attempts, last_error, created_at")
      .order("created_at", { ascending: false })
      .limit(20),
  ]);
  const broken = Boolean(tenantError || jobsError);
  if (broken) console.error("recordatorios: no se pudo leer", { tenant: tenantError?.code, jobs: jobsError?.code });
  const enabled = Boolean(tenant?.reminders_email_enabled);
  const fmt = new Intl.DateTimeFormat("es-MX", { timeZone: ctx.tenant.timezone, dateStyle: "medium", timeStyle: "short" });

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold">Recordatorios</h1>
        <p className="text-sm text-muted-foreground">
          Enviamos un correo a tus clientes unas 24 horas antes de su cita, solo a quienes lo pidieron al reservar, entre las 8:00 y las
          21:00. El correo incluye un enlace para cancelar o cambiar la cita y otro para dejar de recibir recordatorios.
        </p>
      </div>

      {broken ? (
        <p role="alert" className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          No se pudo leer el estado de los recordatorios. Lo más probable es que falte aplicar la migración
          20261211000000_sprint10_recordatorios.sql en Supabase.
        </p>
      ) : null}

      <Card className="flex flex-col gap-4 p-5">
        <CardTitle>Recordatorios por correo</CardTitle>
        <ActionForm action={setRemindersEmail} submitLabel="Guardar">
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="enabled" defaultChecked={enabled} className="mt-0.5 size-4 shrink-0" />
            <span>Enviar recordatorios por correo a mis clientes que lo aceptaron.</span>
          </label>
        </ActionForm>
        <p className="text-xs text-muted-foreground">Requiere tus datos legales completos (sección Legal).</p>
      </Card>

      <Card className="flex flex-col gap-3 p-5">
        <CardTitle>Últimos envíos</CardTitle>
        {jobs?.length ? (
          <ul className="divide-y divide-border text-sm">
            {jobs.map((j) => (
              <li key={j.id as string} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>{fmt.format(new Date((j.sent_at ?? j.created_at) as string))}</span>
                <span className="flex items-center gap-2">
                  <Badge>{STATUS[j.status as string] ?? String(j.status)}</Badge>
                  {j.status === "skipped" && j.last_error ? (
                    <span className="text-muted-foreground">{SKIP[j.last_error as string] ?? "Omitido"}</span>
                  ) : null}
                  {j.status === "failed" ? <span className="text-muted-foreground">tras {String(j.attempts)} intentos</span> : null}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Aún no hay envíos.</p>
        )}
      </Card>
    </div>
  );
}
