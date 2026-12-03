import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { verifyOptOut } from "@/lib/reminders/links";
import { createServiceClient } from "@/lib/supabase/service";
import { resolveTenant } from "@/lib/tenant/resolve";

import { unsubscribeReminders } from "./actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Recordatorios",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type Props = { params: Promise<{ tenant_slug: string; token: string }>; searchParams: Promise<{ r?: string }> };

/** GET solo muestra la confirmación (no cambia nada); la baja es un POST. */
export default async function OptOutPage({ params, searchParams }: Props) {
  const { tenant_slug, token } = await params;
  const { r } = await searchParams;
  const tenant = await resolveTenant({ slug: tenant_slug });
  if (!tenant) notFound();

  const secret = process.env.CRON_SECRET;
  const jobId = secret ? verifyOptOut(secret, tenant.id, token) : null;
  let state: "confirm" | "done" | "invalid" = "invalid";
  if (r === "done") state = "done";
  else if (jobId) {
    const { data } = await createServiceClient().rpc("reminder_optout", { p_tenant_id: tenant.id, p_job_id: jobId, p_confirm: false });
    state = data === "pending" ? "confirm" : data === "already" ? "done" : "invalid";
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center gap-4 p-4">
      <p className="text-lg font-semibold">{tenant.name}</p>
      <Card className="flex flex-col gap-4 p-5">
        {state === "confirm" ? (
          <form action={unsubscribeReminders} className="flex flex-col gap-3">
            <input type="hidden" name="token" value={token} />
            <h1 className="text-xl font-semibold">¿Dejar de recibir recordatorios?</h1>
            <p className="text-sm text-muted-foreground">Ya no te enviaremos correos de recordatorio de tus citas. Tus citas no se cancelan.</p>
            <Button type="submit">Sí, dejar de recibirlos</Button>
          </form>
        ) : null}
        {state === "done" ? (
          <>
            <h1 className="text-xl font-semibold">Listo</h1>
            <p className="text-sm text-muted-foreground">No recibirás más recordatorios por correo de este salón.</p>
          </>
        ) : null}
        {state === "invalid" ? (
          <>
            <h1 className="text-xl font-semibold">Enlace no válido</h1>
            <p className="text-sm text-muted-foreground">Revisa que el enlace esté completo o escribe al salón para que te den de baja.</p>
          </>
        ) : null}
      </Card>
    </main>
  );
}
