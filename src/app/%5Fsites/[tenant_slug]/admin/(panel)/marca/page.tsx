import { BrandingFields } from "@/components/branding/branding-fields";
import { ActionForm } from "@/components/admin/action-form";
import { Card } from "@/components/ui/card";
import { updateBranding } from "@/lib/admin/actions/branding";
import { requireAdmin } from "@/lib/admin/session";
import { getBranding } from "@/lib/branding/queries";

export const dynamic = "force-dynamic";

export default async function BrandingPage() {
  const ctx = await requireAdmin({ ownerOnly: true });
  const branding = await getBranding(ctx.db, ctx.tenant.id);
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold">Marca</h1>
        <p className="text-sm text-muted-foreground">Así se ve tu salón para tus clientes en el portal de reservas y en este panel.</p>
      </div>
      <Card className="p-5">
        <ActionForm action={updateBranding} submitLabel="Guardar marca" className="gap-6">
          <BrandingFields salonName={ctx.tenant.name} colors={branding.colors} logoUrl={branding.logoUrl} />
        </ActionForm>
      </Card>
    </div>
  );
}
