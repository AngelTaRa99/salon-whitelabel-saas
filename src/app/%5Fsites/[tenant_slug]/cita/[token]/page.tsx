import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";

import { RescheduleForm } from "@/components/booking/reschedule-form";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { buildDays } from "@/lib/booking/days";
import { formatDateTime } from "@/lib/booking/format";
import { allowRequest } from "@/lib/booking/rate-limit";
import { CANCEL_MESSAGES, RATE_LIMIT_MESSAGE } from "@/lib/manage/messages";
import { lookupManage, type CancelOutcome, type ManageView } from "@/lib/manage/queries";
import { resolveTenant } from "@/lib/tenant/resolve";

import { cancelAppointment } from "./actions";

// Lee la base de datos en cada visita (el token cambia el resultado): nunca estática.
export const dynamic = "force-dynamic";

// El enlace es secreto: sin indexar y sin mandarlo como Referer a otros sitios.
export const metadata: Metadata = {
  title: "Tu cita",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type Props = { params: Promise<{ tenant_slug: string; token: string }>; searchParams: Promise<{ r?: string }> };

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

/**
 * Página pública del enlace de gestión. GET solo muestra la cita (sin cambiar nada, para que
 * las vistas previas de enlaces no cancelen); cancelar y reprogramar son POST.
 */
export default async function ManagePage({ params, searchParams }: Props) {
  const { tenant_slug, token } = await params;
  const { r } = await searchParams;
  const tenant = await resolveTenant({ slug: tenant_slug });
  if (!tenant) notFound();

  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  const limited = !allowRequest(`manage-view:${ip}`, 60, 60_000);
  const view = limited ? INVALID : await lookupManage(tenant.id, token);

  const when = view.start ? formatDateTime(view.start, tenant.timezone) : null;
  const detail = view.serviceName && when ? `${view.serviceName}${view.staffName ? ` con ${view.staffName}` : ""}, ${when}` : null;
  const contact = tenant.whatsappPhone ? `https://wa.me/${tenant.whatsappPhone}` : null;
  const banner = r === "limite" ? RATE_LIMIT_MESSAGE : r && r in CANCEL_MESSAGES ? CANCEL_MESSAGES[r as CancelOutcome] : null;
  const deadline = view.changeDeadline ? formatDateTime(view.changeDeadline, tenant.timezone) : null;

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center gap-4 p-4">
      <header className="flex items-center gap-3">
        {tenant.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- WebP ya optimizado (≤ 512 px)
          <img src={tenant.logoUrl} alt="" className="size-10 shrink-0 rounded-md object-contain" />
        ) : null}
        <p className="text-lg font-semibold">{tenant.name}</p>
      </header>
      <Card className="flex flex-col gap-4 p-5">
        {banner ? (
          <p role="status" className="rounded-md bg-muted px-3 py-2 text-sm">
            {banner}
          </p>
        ) : null}

        {view.outcome === "ok" ? (
          <>
            <div>
              <h1 className="text-xl font-semibold">Tu cita</h1>
              <p className="mt-1">{detail}</p>
            </div>
            {view.canChange ? (
              <>
                {view.reschedulesLeft > 0 ? (
                  <section className="flex flex-col gap-2">
                    <h2 className="text-base font-semibold">Cambiar fecha u hora</h2>
                    <RescheduleForm token={token} days={buildDays(tenant.timezone)} />
                  </section>
                ) : (
                  <p className="text-sm text-muted-foreground">Ya usaste los cambios permitidos para esta cita.</p>
                )}
                <form action={cancelAppointment} className="flex flex-col gap-2 border-t border-border pt-4">
                  <input type="hidden" name="token" value={token} />
                  <details className="group">
                    <summary className="cursor-pointer list-none text-sm text-rose-700 underline-offset-4 hover:underline">Cancelar mi cita</summary>
                    <div className="mt-2 flex flex-col gap-2">
                      <p className="text-sm text-muted-foreground">Se libera tu horario. Esto no se puede deshacer.</p>
                      <Button type="submit" className="bg-rose-700 text-white hover:bg-rose-800">
                        Sí, cancelar mi cita
                      </Button>
                    </div>
                  </details>
                </form>
                {deadline ? <p className="text-xs text-muted-foreground">Puedes cambiarla o cancelarla hasta el {deadline}.</p> : null}
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                Ya pasó el plazo para cambiar o cancelar tu cita por este medio. Escríbenos por WhatsApp y con gusto te ayudamos.
              </p>
            )}
          </>
        ) : null}

        {view.outcome === "cancelled" ? (
          <>
            <h1 className="text-xl font-semibold">Cita cancelada</h1>
            <p>{detail}</p>
            <p className="text-sm text-muted-foreground">Si quieres agendar otra, puedes hacerlo en cualquier momento.</p>
          </>
        ) : null}
        {view.outcome === "expired" ? (
          <>
            <h1 className="text-xl font-semibold">Este enlace ya venció</h1>
            <p className="text-sm text-muted-foreground">Escríbenos por WhatsApp si necesitas ayuda con tu cita.</p>
          </>
        ) : null}
        {view.outcome === "unavailable" ? (
          <>
            <h1 className="text-xl font-semibold">No se puede gestionar</h1>
            <p className="text-sm text-muted-foreground">Esta cita ya no admite cambios desde aquí. Escríbenos si tienes dudas.</p>
          </>
        ) : null}
        {view.outcome === "invalid" ? (
          <>
            <h1 className="text-xl font-semibold">Enlace no válido</h1>
            <p className="text-sm text-muted-foreground">Revisa que el enlace esté completo o pídenos uno nuevo por WhatsApp.</p>
          </>
        ) : null}

        {contact && view.outcome !== "cancelled" ? (
          <a href={contact} target="_blank" rel="noopener noreferrer" className="text-sm underline underline-offset-2">
            Escribir al salón por WhatsApp
          </a>
        ) : null}
      </Card>
    </main>
  );
}
