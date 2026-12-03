"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { appointmentNotice, type AppointmentChange } from "@/lib/admin/realtime";
import { createBrowserSupabase } from "@/lib/supabase/browser";

const REFRESH_DEBOUNCE_MS = 400;
const NOTICE_MS = 6000;

/**
 * Mantiene la agenda al día: un solo canal Realtime por pestaña, filtrado por salón
 * (y además protegido por RLS), que refresca los datos del servidor cuando cambia una
 * cita. Sirve igual para las vistas de día, semana y mes. No renderiza la agenda.
 */
export function AgendaLive({ tenantId, timeZone }: { tenantId: string; timeZone: string }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [notice, setNotice] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const timers = useRef<{ refresh?: ReturnType<typeof setTimeout>; notice?: ReturnType<typeof setTimeout> }>({});

  useEffect(() => {
    const t = timers.current;
    let cancelled = false;
    const supabase = createBrowserSupabase();
    let wasDown = false;

    const refresh = () => {
      clearTimeout(t.refresh);
      t.refresh = setTimeout(() => startTransition(() => router.refresh()), REFRESH_DEBOUNCE_MS);
    };

    const channel = supabase.channel(`agenda:${tenantId}`).on(
      "postgres_changes",
      { event: "*", schema: "public", table: "appointments", filter: `tenant_id=eq.${tenantId}` },
      (payload) => {
        refresh();
        const text = appointmentNotice(payload as unknown as AppointmentChange, timeZone);
        if (text) {
          setNotice(text);
          clearTimeout(t.notice);
          t.notice = setTimeout(() => setNotice(null), NOTICE_MS);
        }
      },
    );

    // El canal necesita el JWT del usuario para que RLS aplique; se fija antes de suscribir.
    void supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return;
      if (data.session) supabase.realtime.setAuth(data.session.access_token);
      channel.subscribe((status) => {
        if (cancelled) return;
        if (status === "SUBSCRIBED") {
          setOffline(false);
          // Tras una reconexión se pudieron perder eventos: se vuelve a leer la agenda.
          if (wasDown) refresh();
          wasDown = false;
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          wasDown = true;
          setOffline(true);
        }
      });
    });

    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      clearTimeout(t.refresh);
      clearTimeout(t.notice);
      void supabase.removeChannel(channel);
    };
  }, [tenantId, timeZone, router]);

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-20 flex flex-col items-center gap-2 px-4" role="status" aria-live="polite">
      {notice ? (
        <p className="pointer-events-auto rounded-md border border-border bg-foreground px-3 py-2 text-sm text-background shadow-lg">
          {notice}
        </p>
      ) : null}
      {offline ? (
        <p className="rounded-md border border-border bg-background px-3 py-1.5 text-xs text-muted-foreground shadow">
          Reconectando la agenda en vivo…
        </p>
      ) : null}
    </div>
  );
}
