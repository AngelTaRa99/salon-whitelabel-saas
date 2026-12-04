import { Plus } from "lucide-react";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/card";
import { getStaff } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/admin/session";

export default async function StaffPage() {
  const ctx = await requireAdmin({ ownerOnly: true });
  // Activos primero; los dados de baja al final (se conservan por el historial).
  const staff = (await getStaff(ctx)).sort((a, b) => Number(b.isActive) - Number(a.isActive));
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Personal</h1>
        <Link href={ctx.href("/personal/nuevo")} className={buttonVariants()}>
          <Plus aria-hidden /> Agregar persona
        </Link>
      </div>
      <ul className="divide-y divide-border rounded-lg border border-border bg-background">
        {staff.map((m) => (
          <li key={m.id}>
            <Link href={ctx.href(`/personal/${m.id}`)} className="flex items-center justify-between gap-3 p-3 hover:bg-muted/50">
              <div className="min-w-0">
                <p className="truncate font-medium">
                  {m.fullName}
                  {m.id === ctx.member.id ? <span className="ml-1 text-xs text-muted-foreground">(tú)</span> : null}
                </p>
                <p className="truncate text-sm text-muted-foreground">
                  {m.role === "owner" ? "Dueño" : "Staff"} · {m.email}
                </p>
              </div>
              <div className="flex shrink-0 gap-1">
                {!m.hasAccount ? <Badge className="border-amber-300 bg-amber-50 text-amber-900">Sin acceso</Badge> : null}
                {!m.isActive ? <Badge className="border-zinc-300 text-zinc-500">De baja</Badge> : null}
              </div>
            </Link>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        «Sin acceso»: la persona aún no activa su cuenta. Pídele que entre a{" "}
        <span className="font-mono">{ctx.href("/login")}?modo=activar</span> en la dirección de tu salón con su email.
      </p>
    </div>
  );
}
