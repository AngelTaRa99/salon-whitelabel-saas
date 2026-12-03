import { ArrowLeft } from "lucide-react";
import Link from "next/link";

import { ActionForm } from "@/components/admin/action-form";
import { CustomerFields } from "@/components/admin/customer-fields";
import { Card } from "@/components/ui/card";
import { createCustomer } from "@/lib/admin/actions/customers";
import { requireAdmin } from "@/lib/admin/session";

export default async function NewCustomerPage() {
  const ctx = await requireAdmin();
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <Link href={ctx.href("/clientes")} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
        <ArrowLeft className="size-4" aria-hidden /> Clientes
      </Link>
      <h1 className="text-xl font-semibold">Nuevo cliente</h1>
      <Card>
        <ActionForm action={createCustomer} submitLabel="Guardar cliente">
          <CustomerFields />
        </ActionForm>
      </Card>
    </div>
  );
}
