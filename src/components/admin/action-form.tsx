"use client";

import { useActionState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import type { FormState } from "@/lib/admin/errors";
import { cn } from "@/lib/utils";

type Action = (prev: FormState, form: FormData) => Promise<FormState>;

/**
 * Formulario de una Server Action con mensajes de error/éxito y botón con estado.
 * Funciona sin JavaScript (mejora progresiva).
 */
export function ActionForm({
  action,
  submitLabel,
  children,
  className,
  variant = "default",
}: {
  action: Action;
  submitLabel: string;
  children?: ReactNode;
  className?: string;
  variant?: "default" | "outline" | "secondary";
}) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className={cn("flex flex-col gap-4", className)}>
      {children}
      <FormMessage state={state} />
      <div>
        <Button type="submit" variant={variant} disabled={pending}>
          {pending ? "Guardando…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}

export function FormMessage({ state }: { state: FormState }) {
  if (state?.error) {
    return (
      <p role="alert" className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-800">
        {state.error}
      </p>
    );
  }
  if (state?.ok) {
    return (
      <p role="status" className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
        {state.ok}
      </p>
    );
  }
  return null;
}

/** Borrado en dos pasos (sin diálogos nativos del navegador). */
export function DeleteForm({
  action,
  id,
  label = "Borrar",
  confirmLabel = "Sí, borrar",
}: {
  action: Action;
  id: string;
  label?: string;
  confirmLabel?: string;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="flex flex-col gap-2">
      <input type="hidden" name="id" value={id} />
      <details className="group">
        <summary className="cursor-pointer list-none text-sm text-rose-700 underline-offset-4 hover:underline">
          {label}
        </summary>
        <div className="mt-2 flex items-center gap-2">
          <span className="text-sm text-muted-foreground">No se puede deshacer.</span>
          <Button type="submit" size="sm" disabled={pending} className="bg-rose-700 text-white hover:bg-rose-800">
            {confirmLabel}
          </Button>
        </div>
      </details>
      <FormMessage state={state} />
    </form>
  );
}
