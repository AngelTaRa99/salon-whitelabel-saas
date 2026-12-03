import { ArrowLeft } from "lucide-react";
import Link from "next/link";

import { ActionForm } from "@/components/admin/action-form";
import { Card } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/input";
import { createTenant } from "@/lib/superadmin/actions";
import { STATUS_LABELS, SUBSCRIPTION_STATUSES } from "@/lib/superadmin/queries";
import { requireSuperadmin } from "@/lib/superadmin/session";

// Depende de la sesión: nunca se prerenderiza en el build (no requiere variables de entorno).
export const dynamic = "force-dynamic";

export default async function NewTenantPage() {
  await requireSuperadmin();
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <Link href="/superadmin" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
        <ArrowLeft className="size-4" aria-hidden /> Salones
      </Link>
      <h1 className="text-xl font-semibold">Nuevo salón</h1>
      <Card>
        <ActionForm action={createTenant} submitLabel="Crear salón">
          <Field label="Nombre del salón" htmlFor="name">
            <Input id="name" name="name" required maxLength={255} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Subdominio" htmlFor="slug" hint="Dirección: <subdominio>.tudominio.com o /s/<subdominio>.">
              <Input id="slug" name="slug" required maxLength={63} pattern="[a-z0-9]([a-z0-9\-]*[a-z0-9])?" />
            </Field>
            <Field label="Dominio propio (opcional)" htmlFor="custom_domain" hint="Ej. reservas.misalon.com">
              <Input id="custom_domain" name="custom_domain" maxLength={255} />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Zona horaria" htmlFor="timezone">
              <Input id="timezone" name="timezone" required defaultValue="America/Hermosillo" />
            </Field>
            <Field label="Estado" htmlFor="status">
              <Select id="status" name="status" defaultValue="trialing">
                {SUBSCRIPTION_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABELS[s]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nombre del dueño" htmlFor="owner_name">
              <Input id="owner_name" name="owner_name" required maxLength={255} />
            </Field>
            <Field
              label="Email del dueño"
              htmlFor="owner_email"
              hint="Con este email activa su acceso en /admin (Activa tu acceso)."
            >
              <Input id="owner_email" name="owner_email" type="email" required maxLength={255} />
            </Field>
          </div>
        </ActionForm>
      </Card>
    </div>
  );
}
