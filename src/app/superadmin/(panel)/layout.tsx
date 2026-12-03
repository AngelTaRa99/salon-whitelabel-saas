import Link from "next/link";
import type { ReactNode } from "react";

import { requireSuperadmin, SUPERADMIN_HOME } from "@/lib/superadmin/session";
import { signOutSuperadmin } from "@/lib/superadmin/actions";

// Depende de la sesión: nunca se prerenderiza en el build (no requiere variables de entorno).
export const dynamic = "force-dynamic";

export default async function SuperadminPanelLayout({ children }: { children: ReactNode }) {
  const { email } = await requireSuperadmin();
  return (
    <>
      <header className="border-b border-border bg-background">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <Link href={SUPERADMIN_HOME} className="font-semibold">
            Superadmin · Salones
          </Link>
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden text-muted-foreground sm:inline">{email}</span>
            <form action={signOutSuperadmin}>
              <button type="submit" className="text-muted-foreground underline-offset-4 hover:underline">
                Salir
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl px-4 py-5">{children}</main>
    </>
  );
}
