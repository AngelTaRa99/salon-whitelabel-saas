import Link from "next/link";
import type { ReactNode } from "react";

import { AdminNav, type NavItem } from "@/components/admin/admin-nav";
import { signOut } from "@/lib/admin/actions/auth";
import { getLegalStatus, legalPending } from "@/lib/legal/admin";
import { LEGAL_VERSION } from "@/lib/legal/version";
import { isCashEnabled } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/admin/session";

/** Layout del panel: exige sesión de un miembro activo de este salón. */
export default async function AdminPanelLayout({ children }: { children: ReactNode }) {
  const ctx = await requireAdmin();
  const cash = ctx.isOwner && (await isCashEnabled(ctx));
  const pendingLegal = ctx.isOwner && legalPending(await getLegalStatus(ctx), LEGAL_VERSION);
  const items: NavItem[] = [
    { href: ctx.href(), label: "Agenda", segment: null },
    { href: ctx.href("/clientes"), label: "Clientes", segment: "clientes" },
    ...(ctx.isOwner
      ? [
          { href: ctx.href("/servicios"), label: "Servicios", segment: "servicios" },
          { href: ctx.href("/personal"), label: "Personal", segment: "personal" },
          { href: ctx.href("/marca"), label: "Marca", segment: "marca" },
          { href: ctx.href("/recordatorios"), label: "Recordatorios", segment: "recordatorios" },
          { href: ctx.href("/legal"), label: pendingLegal ? "Legal •" : "Legal", segment: "legal" },
        ]
      : []),
    ...(cash ? [{ href: ctx.href("/caja"), label: "Caja", segment: "caja" }] : []),
  ];

  return (
    <>
      <header className="sticky top-0 z-10 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-3">
          <div className="flex items-center justify-between gap-3">
            <Link href={ctx.href()} className="flex items-center gap-2 font-semibold">
              {ctx.tenant.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- WebP ya optimizado (≤ 512 px)
                <img src={ctx.tenant.logoUrl} alt="" className="size-7 rounded object-contain" />
              ) : (
                <span className="inline-block size-3 rounded-full bg-primary" aria-hidden />
              )}
              {ctx.tenant.name}
            </Link>
            <div className="flex items-center gap-3 text-sm">
              <span className="hidden text-muted-foreground sm:inline">
                {ctx.member.fullName} · {ctx.isOwner ? "Dueño" : "Staff"}
              </span>
              <form action={signOut}>
                <button type="submit" className="text-muted-foreground underline-offset-4 hover:underline">
                  Salir
                </button>
              </form>
            </div>
          </div>
          <AdminNav items={items} />
        </div>
      </header>
      {pendingLegal ? (
        <div role="status" className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-sm text-amber-900">
          Falta completar tus datos legales o aceptar los términos del servicio.{" "}
          <Link href={ctx.href("/legal")} className="font-medium underline underline-offset-2">
            Completar ahora
          </Link>
        </div>
      ) : null}
      <main className="mx-auto w-full max-w-6xl px-4 py-5">{children}</main>
    </>
  );
}
