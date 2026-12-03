import { Plus } from "lucide-react";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/card";
import { getServiceLinks, getServices } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/admin/session";
import { formatDuration, formatPrice } from "@/lib/booking/format";

export default async function ServicesPage() {
  const ctx = await requireAdmin({ ownerOnly: true });
  const [services, links] = await Promise.all([getServices(ctx), getServiceLinks(ctx)]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Servicios</h1>
        <Link href={ctx.href("/servicios/nuevo")} className={buttonVariants()}>
          <Plus aria-hidden /> Nuevo servicio
        </Link>
      </div>
      {services.length === 0 ? (
        <p className="text-sm text-muted-foreground">Aún no hay servicios.</p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-background">
          {services.map((s) => {
            const people = links.filter((l) => l.serviceId === s.id).length;
            return (
              <li key={s.id}>
                <Link href={ctx.href(`/servicios/${s.id}`)} className="flex items-center justify-between gap-3 p-3 hover:bg-muted/50">
                  <div className="min-w-0">
                    <p className="truncate font-medium">
                      {s.name}
                      {s.category ? <span className="ml-2 text-xs text-muted-foreground">{s.category}</span> : null}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {formatDuration(s.durationMinutes)}
                      {s.bufferMinutes ? ` + ${s.bufferMinutes} min prep.` : ""} · {formatPrice(s.price)} ·{" "}
                      {people === 0 ? (
                        <span className="text-amber-700">nadie lo ofrece</span>
                      ) : (
                        `${people} ${people === 1 ? "persona" : "personas"}`
                      )}
                    </p>
                  </div>
                  {!s.isActive ? <Badge className="border-zinc-300 text-zinc-500">Inactivo</Badge> : null}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">
        Para que un servicio aparezca en el portal debe estar activo y tener al menos una persona asignada (en Personal).
      </p>
    </div>
  );
}
