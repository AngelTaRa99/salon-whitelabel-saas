"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { changeAppointmentStatus } from "@/lib/admin/actions/appointments";
import { statusActions, type AppointmentStatus } from "@/lib/admin/status";
import { cn } from "@/lib/utils";

/** Cambio de estado a un clic. `compact` muestra solo la acción principal y un menú. */
export function StatusButtons({
  id,
  status,
  compact = false,
}: {
  id: string;
  status: AppointmentStatus;
  compact?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const actions = statusActions(status);
  if (actions.length === 0) return null;

  function run(to: AppointmentStatus) {
    setError(null);
    startTransition(async () => {
      const res = await changeAppointmentStatus(id, to);
      if (!res.ok) setError(res.error);
      else if (res.redirectTo) router.push(res.redirectTo);
    });
  }

  const visible = compact ? actions.filter((a) => a.primary).slice(0, 1) : actions;
  const rest = compact ? actions.filter((a) => !visible.includes(a)) : [];

  return (
    <div className="flex flex-col gap-1">
      <div className={cn("flex flex-wrap items-center gap-1.5", pending && "opacity-60")}>
        {visible.map((a) => (
          <Button
            key={a.to}
            type="button"
            size="sm"
            variant={a.primary ? "default" : "outline"}
            disabled={pending}
            onClick={() => run(a.to)}
            className={compact ? "h-8 px-2.5 text-xs" : undefined}
          >
            {a.label}
          </Button>
        ))}
        {rest.length > 0 ? (
          <select
            aria-label="Más acciones"
            disabled={pending}
            value=""
            onChange={(e) => e.target.value && run(e.target.value as AppointmentStatus)}
            className="h-8 rounded-md border border-input bg-background px-1.5 text-xs"
          >
            <option value="">Más…</option>
            {rest.map((a) => (
              <option key={a.to} value={a.to}>
                {a.label}
              </option>
            ))}
          </select>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="text-xs text-rose-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}
