import { headers } from "next/headers";
import { notFound } from "next/navigation";

import { BookingFlow } from "@/components/booking/booking-flow";
import { getBookingCatalog } from "@/lib/booking/catalog";
import { buildDays } from "@/lib/booking/days";
import { getLegalInfo } from "@/lib/legal/queries";
import { privacyNoticeShort } from "@/lib/legal/templates";
import { TENANT_BASE_HEADER } from "@/lib/tenant/headers";
import { resolveTenant } from "@/lib/tenant/resolve";

type Props = { params: Promise<{ tenant_slug: string }> };

/** Portal público de reservas: flujo móvil de 4 pasos (plan, sección 4). */
export default async function TenantBookingPage({ params }: Props) {
  const { tenant_slug } = await params;
  const tenant = await resolveTenant({ slug: tenant_slug });
  if (!tenant) notFound();

  const catalog = await getBookingCatalog(tenant.id);
  const days = buildDays(tenant.timezone);
  const legalInfo = await getLegalInfo(tenant.id);
  const base = (await headers()).get(TENANT_BASE_HEADER) ?? "";
  const legalBase = base.startsWith("/s/") ? base : "";

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col">
      <BookingFlow
        tenantSlug={tenant.slug}
        tenantName={tenant.name}
        logoUrl={tenant.logoUrl}
        catalog={catalog}
        days={days}
        legalBase={legalBase}
        privacySummary={legalInfo ? privacyNoticeShort(legalInfo) : null}
      />
    </main>
  );
}
