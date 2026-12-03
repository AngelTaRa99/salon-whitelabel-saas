import { headers } from "next/headers";
import { notFound } from "next/navigation";

import { BookingFlow, type DayOption } from "@/components/booking/booking-flow";
import { BOOKING_DAYS_AHEAD } from "@/lib/booking/availability";
import { getBookingCatalog } from "@/lib/booking/catalog";
import { LOCALE } from "@/lib/booking/format";
import { addDays, localDate, zonedMinutesToUtc } from "@/lib/booking/time";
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

function buildDays(timeZone: string): DayOption[] {
  const today = localDate(new Date(), timeZone);
  const weekday = new Intl.DateTimeFormat(LOCALE, { timeZone, weekday: "short" });
  const month = new Intl.DateTimeFormat(LOCALE, { timeZone, month: "short" });
  const long = new Intl.DateTimeFormat(LOCALE, { timeZone, weekday: "long", day: "numeric", month: "long" });

  return Array.from({ length: BOOKING_DAYS_AHEAD + 1 }, (_, i) => {
    const date = addDays(today, i);
    // Mediodía local: evita saltos de día por cambios de horario.
    const noon = zonedMinutesToUtc(date, 12 * 60, timeZone);
    return {
      date,
      weekday: i === 0 ? "Hoy" : i === 1 ? "Mañana" : weekday.format(noon).replace(".", ""),
      day: Number(date.slice(8, 10)),
      month: month.format(noon).replace(".", ""),
      longLabel: long.format(noon),
    };
  });
}
