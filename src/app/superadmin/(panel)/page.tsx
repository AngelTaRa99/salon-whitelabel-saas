import { Plus } from "lucide-react";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/card";
import { listTenants, STATUS_LABELS, type SubscriptionStatus } from "@/lib/superadmin/queries";
import { requireSuperadmin } from "@/lib/superadmin/session";

// Depende de la sesión: nunca se prerenderiza en el build (no requiere variables de entorno).
export const dynamic = "force-dynamic";

const STATUS_STYLE: Record<SubscriptionStatus, string> = {
  trialing: "border-sky-300 text-sky-800",
  active: "border-emerald-300 text-emerald-800",
  past_due: "border-amber-300 text-amber-800",
  suspended: "border-rose-300 text-rose-800",
};

export default async function SuperadminHomePage() {
  const { db } = await requireSuperadmin();
  const tenants = await listTenants(db);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Salones ({tenants.length})</h1>
        <Link href="/superadmin/nuevo" className={buttonVariants()}>
          <Plus aria-hidden /> Nuevo salón
        </Link>
      </div>
      {tenants.length === 0 ? (
        <p className="text-sm text-muted-foreground">Aún no hay salones.</p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-background">
          {tenants.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
              <div className="min-w-0">
                <p className="truncate font-medium">
                  {t.name} <span className="text-sm text-muted-foreground">/{t.slug}</span>
                </p>
                <p className="text-sm text-muted-foreground">
                  {t.ownerEmail ?? "sin dueño"} · personal {t.activeStaff}/{t.maxStaff} · {t.appointments30d} citas en 30 días ·
                  caja {t.cashControl ? "sí" : "no"}
                  {t.customDomain ? ` · ${t.customDomain}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-3 text-sm">
                <Badge className={STATUS_STYLE[t.status]}>{STATUS_LABELS[t.status]}</Badge>
                <Link href={`/s/${t.slug}/admin`} className="text-muted-foreground underline-offset-4 hover:underline">
                  Panel
                </Link>
                <Link href={`/superadmin/${t.id}`} className="font-medium underline-offset-4 hover:underline">
                  Editar
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
