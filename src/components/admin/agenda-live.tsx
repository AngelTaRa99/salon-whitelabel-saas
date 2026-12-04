"use client";

import { Bell, BellOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";

import { appointmentNotice, isNewAppointment, type AppointmentChange } from "@/lib/admin/realtime";
import { createBrowserSupabase } from "@/lib/supabase/browser";

const REFRESH_DEBOUNCE_MS = 400;
const NOTICE_MS = 6000;
const ALERTS_KEY = "agenda-alerts";
const ALERTS_EVENT = "agenda-alerts-change";

function subscribeAlerts(cb: () => void) {
  window.addEventListener(ALERTS_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(ALERTS_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}
const readAlerts = () => localStorage.getItem(ALERTS_KEY) === "on";

/** Pitido corto con Web Audio (sin archivos). Falla en silencio si el navegador lo bloquea. */
function beep() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const tone = (freq: number, at: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + at);
      gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + 0.25);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + at);
      osc.stop(ctx.currentTime + at + 0.3);
    };
    tone(880, 0);
    tone(1175, 0.22);
    setTimeout(() => void ctx.close(), 1000);
  } catch {
    // sin audio: el aviso visual sigue funcionando
  }
}

function showSystemNotification(text: string) {
  try {
    if ("Notification" in window && Notification.permission === "granted") {
      new Notification("Nueva cita", { body: text, tag: "nueva-cita" });
    }
  } catch {
    // algunos navegadores móviles exigen service worker: se ignora
  }
}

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
  const alertsOn = useSyncExternalStore(subscribeAlerts, readAlerts, () => false);
  const alertsRef = useRef(false);
  const timers = useRef<{ refresh?: ReturnType<typeof setTimeout>; notice?: ReturnType<typeof setTimeout> }>({});

  useEffect(() => {
    alertsRef.current = alertsOn;
  }, [alertsOn]);

  function toggleAlerts() {
    const next = !alertsOn;
    localStorage.setItem(ALERTS_KEY, next ? "on" : "off");
    window.dispatchEvent(new Event(ALERTS_EVENT));
    if (next) {
      beep(); // el gesto del clic desbloquea el audio y confirma que suena
      if ("Notification" in window && Notification.permission === "default") void Notification.requestPermission();
    }
  }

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
          if (alertsRef.current && isNewAppointment(payload as unknown as AppointmentChange)) {
            beep();
            showSystemNotification(text);
          }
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
    <>
      <button
        type="button"
        onClick={toggleAlerts}
        aria-pressed={alertsOn}
        className="fixed bottom-4 right-4 z-20 flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1.5 text-xs shadow"
      >
        {alertsOn ? <Bell className="size-3.5" /> : <BellOff className="size-3.5" />}
        {alertsOn ? "Avisos activados" : "Activar avisos de cita"}
      </button>
    <div className="pointer-events-none fixed inset-x-0 bottom-16 z-20 flex flex-col items-center gap-2 px-4" role="status" aria-live="polite">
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
    </>
  );
}
