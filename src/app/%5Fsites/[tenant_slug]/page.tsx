import { Button } from "@/components/ui/button";
import { resolveTenant } from "@/lib/tenant/resolve";

type Props = { params: Promise<{ tenant_slug: string }> };

// Placeholder de Sprint 1: el portal de reservas de 4 pasos llega en Sprint 2.
export default async function TenantHomePage({ params }: Props) {
  const { tenant_slug } = await params;
  const tenant = await resolveTenant({ slug: tenant_slug });

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-6 p-6 text-center">
      <h1 className="text-3xl font-semibold">{tenant?.name}</h1>
      <p className="text-muted-foreground">Zona horaria: {tenant?.timezone}</p>
      <Button size="lg">Reservar cita</Button>
    </main>
  );
}
