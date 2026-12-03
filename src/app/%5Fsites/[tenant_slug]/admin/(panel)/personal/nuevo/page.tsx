import { ArrowLeft } from "lucide-react";
import Link from "next/link";

import { ActionForm } from "@/components/admin/action-form";
import { MemberFields } from "@/components/admin/member-fields";
import { Card } from "@/components/ui/card";
import { createStaffMember } from "@/lib/admin/actions/staff";
import { requireAdmin } from "@/lib/admin/session";

export default async function NewStaffPage() {
  const ctx = await requireAdmin({ ownerOnly: true });
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <Link href={ctx.href("/personal")} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
        <ArrowLeft className="size-4" aria-hidden /> Personal
      </Link>
      <h1 className="text-xl font-semibold">Agregar persona</h1>
      <Card>
        <ActionForm action={createStaffMember} submitLabel="Guardar y asignar servicios">
          <MemberFields />
        </ActionForm>
      </Card>
    </div>
  );
}
