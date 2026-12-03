import { redirect } from "next/navigation";

import { ActionForm } from "@/components/admin/action-form";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { signInSuperadmin, signOutSuperadmin } from "@/lib/superadmin/actions";
import { loadSuperadmin, SUPERADMIN_HOME } from "@/lib/superadmin/session";

// Depende de la sesión: nunca se prerenderiza en el build (no requiere variables de entorno).
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ error?: string }> };

export default async function SuperadminLoginPage({ searchParams }: Props) {
  const { error } = await searchParams;
  const s = await loadSuperadmin();
  if (typeof s !== "string") redirect(SUPERADMIN_HOME);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm flex-col justify-center gap-6 p-6">
      <h1 className="text-center text-2xl font-semibold">Superadmin</h1>
      {error === "no-access" ? (
        <p role="alert" className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Esta cuenta no es de superadministrador.
        </p>
      ) : null}
      <Card>
        <ActionForm action={signInSuperadmin} submitLabel="Entrar">
          <Field label="Email" htmlFor="email">
            <Input id="email" name="email" type="email" autoComplete="email" required />
          </Field>
          <Field label="Contraseña" htmlFor="password">
            <Input id="password" name="password" type="password" autoComplete="current-password" minLength={8} required />
          </Field>
        </ActionForm>
      </Card>
      {s === "no-access" ? (
        <form action={signOutSuperadmin} className="text-center">
          <button type="submit" className="text-sm text-muted-foreground underline">
            Cerrar la sesión actual
          </button>
        </form>
      ) : null}
    </main>
  );
}
