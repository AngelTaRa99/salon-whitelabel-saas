import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ActionForm, DeleteForm } from "@/components/admin/action-form";
import { ServiceFields } from "@/components/admin/service-fields";
import { Card } from "@/components/ui/card";
import { deleteService, updateService } from "@/lib/admin/actions/services";
import { getService, getServices } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/admin/session";

type Props = { params: Promise<{ id: string }> };

export default async function EditServicePage({ params }: Props) {
  const ctx = await requireAdmin({ ownerOnly: true });
  const { id } = await params;
  const [service, all] = await Promise.all([getService(ctx, id), getServices(ctx)]);
  if (!service) notFound();
  const categories = [...new Set(all.map((s) => s.category).filter((c): c is string => !!c))];
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <Link href={ctx.href("/servicios")} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
        <ArrowLeft className="size-4" aria-hidden /> Servicios
      </Link>
      <h1 className="text-xl font-semibold">{service.name}</h1>
      <Card>
        <ActionForm action={updateService} submitLabel="Guardar cambios">
          <ServiceFields service={service} categories={categories} />
        </ActionForm>
      </Card>
      <p className="text-xs text-muted-foreground">
        Cambiar precio o duración no afecta las citas ya agendadas. Si el servicio ya tiene citas, desactívalo en lugar de borrarlo.
      </p>
      <DeleteForm action={deleteService} id={service.id} label="Borrar servicio" />
    </div>
  );
}
