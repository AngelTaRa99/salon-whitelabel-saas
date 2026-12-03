import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ActionForm } from "@/components/admin/action-form";
import { BrandingFields } from "@/components/branding/branding-fields";
import { Card } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/input";
import { getBranding } from "@/lib/branding/queries";
import { updateTenant, updateTenantBranding } from "@/lib/superadmin/actions";
import { listTenants, STATUS_LABELS, SUBSCRIPTION_STATUSES } from "@/lib/superadmin/queries";
import { requireSuperadmin } from "@/lib/superadmin/session";

type Props = { params: Promise<{ id: string }> };

export default async function EditTenantPage({ params }: Props) {
  const { db } = await requireSuperadmin();
  const { id } = await params;
  const tenant = (await listTenants(db)).find((t) => t.id === id);
  if (!tenant) notFound();
  const branding = await getBranding(db, tenant.id);
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <Link href="/superadmin" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
        <ArrowLeft className="size-4" aria-hidden /> Salones
      </Link>
      <h1 className="text-xl font-semibold">
        {tenant.name} <span className="text-base font-normal text-muted-foreground">/{tenant.slug}</span>
      </h1>
      <Card>
        <ActionForm action={updateTenant} submitLabel="Guardar cambios">
          <input type="hidden" name="id" value={tenant.id} />
          <Field label="Nombre del salón" htmlFor="name">
            <Input id="name" name="name" required maxLength={255} defaultValue={tenant.name} />
          </Field>
          <Field label="Dominio propio" htmlFor="custom_domain" hint="Déjalo vacío para quitarlo.">
            <Input id="custom_domain" name="custom_domain" maxLength={255} defaultValue={tenant.customDomain ?? ""} />
          </Field>
          <Field
            label="Estado de la suscripción"
            htmlFor="status"
            hint="Suspendido bloquea el portal de reservas del salón."
          >
            <Select id="status" name="status" defaultValue={tenant.status}>
              {SUBSCRIPTION_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABELS[s]}
                </option>
              ))}
            </Select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Límite de personal activo" htmlFor="max_staff" hint={`Hoy hay ${tenant.activeStaff} activos.`}>
              <Input id="max_staff" name="max_staff" type="number" min={1} max={100} required defaultValue={tenant.maxStaff} />
            </Field>
            <label className="flex items-center gap-2 self-end pb-2 text-sm">
              <input type="checkbox" name="cash_control" defaultChecked={tenant.cashControl} className="size-4" />
              Módulo de caja activo
            </label>
          </div>
        </ActionForm>
      </Card>
      <h2 className="mt-2 text-lg font-semibold">Marca</h2>
      <Card className="p-5">
        <ActionForm action={updateTenantBranding} submitLabel="Guardar marca" className="gap-6">
          <input type="hidden" name="id" value={tenant.id} />
          <BrandingFields salonName={tenant.name} colors={branding.colors} logoUrl={branding.logoUrl} />
        </ActionForm>
      </Card>
      <p className="text-xs text-muted-foreground">
        Zona horaria: {tenant.timezone} · Dueño: {tenant.ownerEmail ?? "—"}
      </p>
    </div>
  );
}
