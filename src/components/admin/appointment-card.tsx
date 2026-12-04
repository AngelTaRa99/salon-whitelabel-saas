import { MessageCircle } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/components/ui/card";
import type { AgendaAppointment } from "@/lib/admin/queries";
import { isActiveStatus, STATUS_LABELS, STATUS_STYLES } from "@/lib/admin/status";
import { appointmentMessage, toWhatsAppNumber, whatsAppLink } from "@/lib/admin/whatsapp";
import { canManageAppointment } from "@/lib/admin/permissions";
import { formatDateTime, formatTime } from "@/lib/booking/format";
import { cn } from "@/lib/utils";

import { StatusButtons } from "./status-buttons";

export interface CardContext {
  timeZone: string;
  tenantName: string;
  tenantPhone: string | null;
  href: (path?: string) => string;
  /** Quién mira la agenda: las acciones solo salen en citas propias (o todas, si es dueño). */
  viewer: { isOwner: boolean; memberId: string };
}

/**
 * Destino del botón de WhatsApp. Para citas pendientes apunta al handler del panel,
 * que genera el enlace de confirmación al momento y redirige a wa.me; para el resto
 * es un wa.me directo.
 */
export function appointmentWhatsApp(a: AgendaAppointment, c: CardContext): string | null {
  if (a.status === "pending") {
    return toWhatsAppNumber(a.customerPhone, c.tenantPhone) ? c.href(`/citas/${a.id}/whatsapp`) : null;
  }
  return whatsAppLink(
    a.customerPhone,
    appointmentMessage({
      tenantName: c.tenantName,
      customerName: a.customerName,
      serviceName: a.serviceName,
      staffName: a.staffName,
      when: formatDateTime(a.start, c.timeZone),
      status: a.status,
    }),
    c.tenantPhone,
  );
}

/** Tarjeta de la agenda diaria: datos clave, estado a un clic y WhatsApp. */
export function AppointmentCard({ a, c }: { a: AgendaAppointment; c: CardContext }) {
  const serviceEnd = new Date(a.start.getTime() + (a.serviceMinutes || (a.end.getTime() - a.start.getTime()) / 60_000) * 60_000);
  const canManage = canManageAppointment(c.viewer, a.staffId);
  const wa = canManage ? appointmentWhatsApp(a, c) : null;
  const active = isActiveStatus(a.status);
  return (
    <article
      className={cn(
        "flex flex-col gap-2 rounded-lg border border-border bg-background p-3 shadow-xs",
        !active && "opacity-60",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <Link href={c.href(`/citas/${a.id}`)} className="min-w-0 flex-1">
          <p className="text-sm font-semibold tabular-nums">
            {formatTime(a.start, c.timeZone)} – {formatTime(serviceEnd, c.timeZone)}
          </p>
          <p className="truncate font-medium">{a.customerName}</p>
          <p className="truncate text-sm text-muted-foreground">{a.serviceName}</p>
        </Link>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <Badge className={STATUS_STYLES[a.status]}>{STATUS_LABELS[a.status]}</Badge>
          {a.source === "public" ? <span className="text-[11px] text-muted-foreground">En línea</span> : null}
        </div>
      </div>
      <div className="flex items-center justify-between gap-2">
        {canManage ? <StatusButtons id={a.id} status={a.status} compact /> : <span className="text-xs text-muted-foreground">Solo lectura</span>}
        {wa ? (
          <a
            href={wa}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-8 items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
            aria-label={`WhatsApp a ${a.customerName}`}
          >
            <MessageCircle className="size-3.5" aria-hidden />
            WhatsApp
          </a>
        ) : null}
      </div>
    </article>
  );
}
