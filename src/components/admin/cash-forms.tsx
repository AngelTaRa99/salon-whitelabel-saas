"use client";

import { useActionState } from "react";

import { FormMessage } from "@/components/admin/action-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { chargeAppointment } from "@/lib/admin/actions/cash";

/** Cobro de una cita terminada: monto editable (descuentos, propina) y un clic. */
export function ChargeForm({ id, defaultAmount, autoFocus = false }: { id: string; defaultAmount: number; autoFocus?: boolean }) {
  const [state, formAction, pending] = useActionState(chargeAppointment, null);
  return (
    <form action={formAction} className="flex flex-col gap-1">
      <input type="hidden" name="id" value={id} />
      <div className="flex items-center gap-2">
        <Input
          name="amount"
          type="number"
          min={0.01}
          step="0.01"
          required
          defaultValue={defaultAmount}
          aria-label="Monto a cobrar"
          autoFocus={autoFocus}
          className="h-9 w-28"
        />
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Cobrando…" : "Cobrar"}
        </Button>
      </div>
      <FormMessage state={state} />
    </form>
  );
}
