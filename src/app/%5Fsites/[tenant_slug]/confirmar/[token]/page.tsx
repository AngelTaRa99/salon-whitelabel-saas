import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { allowRequest } from "@/lib/booking/rate-limit";
import { formatDateTime } from "@/lib/booking/format";
import { lookupConfirmation, type ConfirmationView } from "@/lib/confirmation/queries";
import { resolveTenant } from "@/lib/tenant/resolve";

import { confirmAppointment } from "./actions";

// Lee la base de datos en cada visita (el token cambia el resultado): nunca estática.
export const dynamic = "force-dynamic";

// El enlace es secreto: sin indexar y sin mandarlo como Referer a otros sitios.
export const metadata: Metadata = {
  title: "Confirmar cita",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type Props = { params: Promise<{ tenant_slug: string; token: string }>; searchParams: Promise<{ error?: string }> };

/**
 * Página pública del enlace de WhatsApp. GET solo muestra la cita (sin cambiar nada,
 * para que las vistas previas de enlaces no confirmen); el botón la confirma.
 */
export default async function ConfirmPage({ params, searchParams }: Props) {
  const { tenant_slug, token } = await params;
  const { error } = await searchParams;
  const tenant = await resolveTenant({ slug: tenant_slug });
  if (!tenant) notFound();

  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  const limited = !allowRequest(`confirm-view:${ip}`, 60, 60_000);
  const view: ConfirmationView = limited
    ? { outcome: "invalid", serviceName: null, staffName: null, start: null }
    : await lookupConfirmation(tenant.id, token, false);

  const when = view.start ? formatDateTime(view.start, tenant.timezone) : null;
  const detail = view.serviceName && when ? `${view.serviceName}${view.staffName ? ` con ${view.staffName}` : ""}, ${when}` : null;

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center gap-4 p-4">
      <header className="flex items-center gap-3">
        {tenant.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- WebP ya optimizado (≤ 512 px)
          <img src={tenant.logoUrl} alt="" className="size-10 shrink-0 rounded-md object-contain" />
        ) : null}
        <p className="text-lg font-semibold">{tenant.name}</p>
      </header>
      <Card className="flex flex-col gap-3 p-5">
        {error === "limite" ? (
          <p role="alert" className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-800">
            Demasiados intentos. Espera un minuto e inténtalo de nuevo.
          </p>
        ) : null}
        {view.outcome === "pending" ? (
          <>
            <h1 className="text-xl font-semibold">Confirma tu cita</h1>
            <p>{detail}</p>
            <form action={confirmAppointment}>
              <input type="hidden" name="token" value={token} />
              <Button type="submit" size="lg" className="w-full">
                Confirmar mi asistencia
              </Button>
            </form>
          </>
        ) : null}
        {view.outcome === "confirmed" || view.outcome === "already_confirmed" ? (
          <>
            <h1 className="text-xl font-semibold">¡Cita confirmada!</h1>
            <p>{detail}</p>
            <p className="text-sm text-muted-foreground">Te esperamos. Si necesitas cambiarla, escríbenos por WhatsApp.</p>
          </>
        ) : null}
        {view.outcome === "expired" ? (
          <>
            <h1 className="text-xl font-semibold">Este enlace ya venció</h1>
            <p className="text-sm text-muted-foreground">Escríbenos por WhatsApp para confirmar tu cita.</p>
          </>
        ) : null}
        {view.outcome === "unavailable" ? (
          <>
            <h1 className="text-xl font-semibold">No se puede confirmar</h1>
            <p className="text-sm text-muted-foreground">Esta cita ya no está pendiente. Escríbenos si tienes dudas.</p>
          </>
        ) : null}
        {view.outcome === "invalid" ? (
          <>
            <h1 className="text-xl font-semibold">Enlace no válido</h1>
            <p className="text-sm text-muted-foreground">Revisa que el enlace esté completo o pídenos uno nuevo por WhatsApp.</p>
          </>
        ) : null}
      </Card>
    </main>
  );
}
