import { ArrowLeft, CalendarPlus, MessageCircle } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ActionForm, DeleteForm } from "@/components/admin/action-form";
import { CustomerFields } from "@/components/admin/customer-fields";
import { buttonVariants } from "@/components/ui/button";
import { Badge, Card, CardTitle } from "@/components/ui/card";
import { anonymizeCustomer, deleteCustomer, updateCustomer } from "@/lib/admin/actions/customers";
import { formatDate } from "@/lib/admin/format";
import { getCustomer, getCustomerAppointments } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/admin/session";
import { STATUS_LABELS, STATUS_STYLES } from "@/lib/admin/status";
import { whatsAppLink } from "@/lib/admin/whatsapp";
import { formatPrice, formatTime } from "@/lib/booking/format";

type Props = { params: Promise<{ id: string }> };

export default async function CustomerPage({ params }: Props) {
  const ctx = await requireAdmin();
  const { id } = await params;
  const customer = await getCustomer(ctx, id);
  if (!customer) notFound();
  const history = await getCustomerAppointments(ctx, customer.id);
  const tz = ctx.tenant.timezone;
  const visits = history.filter((a) => a.status === "completed").length;
  const noShows = history.filter((a) => a.status === "no_show").length;
  const anonymized = customer.anonymizedAt !== null;
  const wa = anonymized ? null : whatsAppLink(customer.phone, `Hola ${customer.fullName.split(" ")[0]}, te escribimos de ${ctx.tenant.name}.`, ctx.tenant.whatsappPhone);

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <Link href={ctx.href("/clientes")} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
        <ArrowLeft className="size-4" aria-hidden /> Clientes
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">{customer.fullName}</h1>
          <p className="text-sm text-muted-foreground">
            {visits} {visits === 1 ? "visita" : "visitas"}
            {noShows ? ` · ${noShows} sin asistir` : ""} · cliente desde {formatDate(customer.createdAt, tz)}
          </p>
        </div>
        <div className="flex gap-2">
          {wa ? (
            <a href={wa} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "outline" })}>
              <MessageCircle aria-hidden /> WhatsApp
            </a>
          ) : null}
          {anonymized ? null : (
            <Link href={`${ctx.href("/citas/nueva")}?cliente=${customer.id}`} className={buttonVariants()}>
              <CalendarPlus aria-hidden /> Agendar
            </Link>
          )}
        </div>
      </div>

      {anonymized ? (
        <Card>
          <p className="text-sm text-muted-foreground">
            Este cliente pidió que se eliminaran sus datos personales. Se conservan sus citas y cobros sin identificarlo.
          </p>
        </Card>
      ) : (
        <Card>
          <ActionForm action={updateCustomer} submitLabel="Guardar cambios">
            <CustomerFields customer={customer} />
          </ActionForm>
        </Card>
      )}

      <Card className="flex flex-col gap-3">
        <CardTitle>Historial</CardTitle>
        {history.length === 0 ? (
          <p className="text-sm text-muted-foreground">Sin citas todavía.</p>
        ) : (
          <ul className="divide-y divide-border">
            {history.map((a) => (
              <li key={a.id}>
                <Link href={ctx.href(`/citas/${a.id}`)} className="flex items-center justify-between gap-3 py-2 hover:bg-muted/40">
                  <div className="min-w-0 text-sm">
                    <p className="font-medium">
                      {formatDate(a.start, tz)}, {formatTime(a.start, tz)}
                    </p>
                    <p className="truncate text-muted-foreground">
                      {a.serviceName} · {a.staffName} · {formatPrice(a.totalPrice)}
                    </p>
                  </div>
                  <Badge className={STATUS_STYLES[a.status]}>{STATUS_LABELS[a.status]}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {ctx.isOwner && !anonymized ? (
        <Card className="flex flex-col gap-2">
          <CardTitle>Eliminar datos personales</CardTitle>
          <p className="text-sm text-muted-foreground">
            Si el cliente ejerce su derecho de cancelación, borra su nombre, teléfono, correo y notas (también las de sus citas). Las citas y la caja se conservan sin identificarlo.
          </p>
          <DeleteForm action={anonymizeCustomer} id={customer.id} label="Eliminar sus datos personales" confirmLabel="Sí, eliminar datos" />
        </Card>
      ) : null}

      {history.length === 0 ? <DeleteForm action={deleteCustomer} id={customer.id} label="Borrar cliente" /> : null}
    </div>
  );
}
