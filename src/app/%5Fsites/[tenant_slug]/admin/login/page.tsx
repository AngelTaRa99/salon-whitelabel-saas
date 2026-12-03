import Link from "next/link";
import { redirect } from "next/navigation";

import { ActionForm } from "@/components/admin/action-form";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { signIn, signOut, signUp } from "@/lib/admin/actions/auth";
import { adminHref, currentSite, loadAdmin } from "@/lib/admin/session";

type Props = { searchParams: Promise<{ modo?: string; error?: string; code?: string }> };

const ERRORS: Record<string, string> = {
  "no-access":
    "Tu cuenta no tiene acceso a ningún salón. Pide al dueño que te dé de alta con este mismo email y confirma tu correo.",
  "other-salon": "Tu cuenta pertenece a otro salón. Entra desde la dirección de tu salón.",
};

export default async function AdminLoginPage({ searchParams }: Props) {
  const site = await currentSite();
  if (!site) redirect("/");
  const { modo, error, code } = await searchParams;
  const activating = modo === "activar";

  // Ya con sesión válida en este salón: directo a la agenda.
  const ctx = await loadAdmin();
  if (!("problem" in ctx)) redirect(ctx.href());
  const hasSession = ctx.problem !== "no-session";
  const loginHref = adminHref(site.base, "/login");

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm flex-col justify-center gap-6 p-6">
      <div className="text-center">
        <p className="text-sm text-muted-foreground">Panel de</p>
        <h1 className="text-2xl font-semibold">{site.tenant.name}</h1>
      </div>

      {code && !error ? (
        <p role="status" className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          Correo confirmado. Inicia sesión con tu email y contraseña.
        </p>
      ) : null}

      {error && ERRORS[error] ? (
        <p role="alert" className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {ERRORS[error]}
        </p>
      ) : null}

      <Card className="flex flex-col gap-4">
        <h2 className="text-lg font-semibold">{activating ? "Activar mi acceso" : "Iniciar sesión"}</h2>
        {activating ? (
          <p className="text-sm text-muted-foreground">
            Usa el email con el que el dueño te dio de alta. Te enviaremos un correo para confirmarlo.
          </p>
        ) : null}
        <ActionForm action={activating ? signUp : signIn} submitLabel={activating ? "Crear mi acceso" : "Entrar"}>
          <Field label="Email" htmlFor="email">
            <Input id="email" name="email" type="email" autoComplete="email" required />
          </Field>
          <Field label="Contraseña" htmlFor="password" hint={activating ? "Mínimo 8 caracteres." : undefined}>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete={activating ? "new-password" : "current-password"}
              minLength={8}
              required
            />
          </Field>
        </ActionForm>
      </Card>

      <p className="text-center text-sm text-muted-foreground">
        {activating ? (
          <>
            ¿Ya tienes cuenta?{" "}
            <Link className="font-medium text-foreground underline" href={loginHref}>
              Inicia sesión
            </Link>
          </>
        ) : (
          <>
            ¿Te dieron de alta y es tu primera vez?{" "}
            <Link className="font-medium text-foreground underline" href={`${loginHref}?modo=activar`}>
              Activa tu acceso
            </Link>
          </>
        )}
      </p>

      {hasSession ? (
        <form action={signOut} className="text-center">
          <button type="submit" className="text-sm text-muted-foreground underline">
            Cerrar la sesión actual
          </button>
        </form>
      ) : null}
    </main>
  );
}
