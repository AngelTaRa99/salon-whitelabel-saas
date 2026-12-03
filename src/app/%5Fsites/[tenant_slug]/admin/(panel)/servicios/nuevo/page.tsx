import { ArrowLeft } from "lucide-react";
import Link from "next/link";

import { ActionForm } from "@/components/admin/action-form";
import { ServiceFields } from "@/components/admin/service-fields";
import { Card } from "@/components/ui/card";
import { createService } from "@/lib/admin/actions/services";
import { getServices } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/admin/session";

export default async function NewServicePage() {
  const ctx = await requireAdmin({ ownerOnly: true });
  const services = await getServices(ctx);
  const categories = [...new Set(services.map((s) => s.category).filter((c): c is string => !!c))];
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <Link href={ctx.href("/servicios")} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
        <ArrowLeft className="size-4" aria-hidden /> Servicios
      </Link>
      <h1 className="text-xl font-semibold">Nuevo servicio</h1>
      <Card>
        <ActionForm action={createService} submitLabel="Crear servicio">
          <ServiceFields categories={categories} />
        </ActionForm>
      </Card>
    </div>
  );
}
