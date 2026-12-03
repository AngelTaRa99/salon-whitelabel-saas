"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { fetchRescheduleSlots, rescheduleAppointment, type RescheduleSlot } from "@/app/%5Fsites/[tenant_slug]/cita/[token]/actions";
import { cn } from "@/lib/utils";

import type { DayOption } from "./booking-flow";

/** Elegir otro día y hora para la misma cita (mismo servicio y especialista). */
export function RescheduleForm({ token, days }: { token: string; days: DayOption[] }) {
  const [date, setDate] = useState<string | null>(null);
  const [slots, setSlots] = useState<RescheduleSlot[] | null>(null);
  const [slot, setSlot] = useState<RescheduleSlot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function pickDay(d: string) {
    setDate(d);
    setSlot(null);
    setSlots(null);
    setError(null);
    startTransition(async () => {
      const res = await fetchRescheduleSlots({ token, date: d });
      if (res.ok) setSlots(res.slots);
      else setError(res.error);
    });
  }

  function confirm() {
    if (!slot || !date) return;
    setError(null);
    startTransition(async () => {
      const res = await rescheduleAppointment({ token, start: slot.start });
      if (res.ok) {
        setDone(res.when);
        router.refresh();
        return;
      }
      setError(res.error);
      if (res.slotTaken) pickDay(date);
    });
  }

  if (done) {
    return (
      <p role="status" className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
        Listo, cambiamos tu cita. Nueva fecha: {done}.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="listbox" aria-label="Día">
        {days.map((d) => (
          <button
            key={d.date}
            type="button"
            role="option"
            aria-selected={date === d.date}
            onClick={() => pickDay(d.date)}
            className={cn(
              "flex w-14 shrink-0 flex-col items-center rounded-lg border px-2 py-2 text-xs",
              date === d.date ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted",
            )}
          >
            <span>{d.weekday}</span>
            <span className="text-base font-semibold">{d.day}</span>
            <span>{d.month}</span>
          </button>
        ))}
      </div>

      {date && slots ? (
        slots.length === 0 ? (
          <p className="text-sm text-muted-foreground">No hay horarios libres ese día. Prueba con otro.</p>
        ) : (
          <div className="grid grid-cols-4 gap-2" role="listbox" aria-label="Hora">
            {slots.map((s) => (
              <button
                key={s.start}
                type="button"
                role="option"
                aria-selected={slot?.start === s.start}
                onClick={() => setSlot(s)}
                className={cn(
                  "rounded-md border px-2 py-2 text-sm",
                  slot?.start === s.start ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted",
                )}
              >
                {s.label}
              </button>
            ))}
          </div>
        )
      ) : null}

      {error ? (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      ) : null}

      <Button type="button" onClick={confirm} disabled={!slot || pending} className="w-full">
        {pending ? "Un momento…" : "Cambiar mi cita a este horario"}
      </Button>
    </div>
  );
}
