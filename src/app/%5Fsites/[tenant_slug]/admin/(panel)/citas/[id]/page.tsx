import { ArrowLeft, MessageCircle } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ActionForm } from "@/components/admin/action-form";
import { ReassignCard } from "@/components/admin/reassign-card";
import { appointmentWhatsApp } from "@/components/admin/appointment-card";
import { StatusButtons } from "@/components/admin/status-buttons";
import { Badge, Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/input";
import { updateAppointmentNotes } from "@/lib/admin/actions/appointments";
import { canManageAppointment, NOT_YOUR_APPOINTMENT } from "@/lib/admin/permissions";
import { formatPhone } from "@/lib/admin/format";
import { getAppointment } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/admin/session";
import { STATUS_LABELS, STATUS_STYLES } from "@/lib/admin/status";
import { formatDateTime, formatDuration, formatPrice, formatTime } from "@/lib/booking/format";
import { localDate } from "@/lib/booking/time";

type Props = { params: Promise<{ id: string }> };

export default async function AppointmentPage({ params }: Props) {
  const ctx = await requireAdmin();
  const { id } = await params;
  const a = await getAppointment(ctx, id);
  if (!a) notFound();

  const tz = ctx.tenant.timezone;
  const viewer = { isOwner: ctx.isOwner, memberId: ctx.member.id };
  const canManage = canManageAppointment(viewer, a.staffId);
  const wa = canManage
    ? appointmentWhatsApp(a, {
        timeZone: tz,
        tenantName: ctx.tenant.name,
        tenantPhone: ctx.tenant.whatsappPhone,
        href: ctx.href,
        viewer,
      })
    : null;
  const blockMinutes = Math.round((a.end.getTime() - a.start.getTime()) / 60_000);

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <Link href={`${ctx.href()}?date=${localDate(a.start, tz)}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
        <ArrowLeft className="size-4" aria-hidden /> Agenda
      </Link>
      {ctx.isOwner ? <ReassignCard ctx={ctx} appointment={a} /> : null}

      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h1 className="text-xl font-semibold first-letter:uppercase">{formatDateTime(a.start, tz)}</h1>
            <p className="text-sm text-muted-foreground">
              {a.serviceName} con {a.staffName} · {formatDuration(a.serviceMinutes || blockMinutes)}
              {a.serviceMinutes && blockMinutes > a.serviceMinutes
                ? ` (agenda ocupada hasta ${formatTime(a.end, tz)})`
                : ""}
            </p>
          </div>
          <Badge className={STATUS_STYLES[a.status]}>{STATUS_LABELS[a.status]}</Badge>
        </div>

        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted-foreground">Cliente</dt>
          <dd>
            <Link href={ctx.href(`/clientes/${a.customerId}`)} className="font-medium underline-offset-4 hover:underline">
              {a.customerName}
            </Link>{" "}
            · {formatPhone(a.customerPhone)}
          </dd>
          <dt className="text-muted-foreground">Precio</dt>
          <dd>{formatPrice(a.totalPrice)}</dd>
          <dt className="text-muted-foreground">Origen</dt>
          <dd>{a.source === "public" ? "Reserva en línea" : "Panel"}</dd>
        </dl>

        {canManage ? (
          <div className="flex flex-wrap items-center gap-3">
            <StatusButtons id={a.id} status={a.status} />
          </div>
        ) : null}

        {!canManage ? (
          <p className="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
            {NOT_YOUR_APPOINTMENT} Aquí solo puedes verla.
          </p>
        ) : wa ? (
          <a
            href={wa}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex w-fit items-center gap-2 rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
          >
            <MessageCircle className="size-4" aria-hidden />
            Escribir por WhatsApp
          </a>
        ) : (
          <p className="text-sm text-muted-foreground">El teléfono del cliente no es válido para WhatsApp.</p>
        )}
      </Card>

      {canManage ? (
      <Card>
        <ActionForm action={updateAppointmentNotes} submitLabel="Guardar notas" variant="outline">
          <input type="hidden" name="id" value={a.id} />
          <label htmlFor="notes" className="text-sm font-medium">
            Notas
          </label>
          <Textarea id="notes" name="notes" defaultValue={a.notes ?? ""} maxLength={500} />
        </ActionForm>
      </Card>
      ) : a.notes ? (
        <Card>
          <h2 className="text-sm font-medium">Notas</h2>
          <p className="mt-1 whitespace-pre-line text-sm">{a.notes}</p>
        </Card>
      ) : null}
    </div>
  );
}
