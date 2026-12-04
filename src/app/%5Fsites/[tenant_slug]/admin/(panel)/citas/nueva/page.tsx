import { ArrowLeft } from "lucide-react";
import Link from "next/link";

import { ActionForm } from "@/components/admin/action-form";
import { ServiceStaffFields } from "@/components/admin/appointment-fields";
import { Card } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { createAppointment } from "@/lib/admin/actions/appointments";
import { parseAgendaDate } from "@/lib/admin/dates";
import { formatPhone } from "@/lib/admin/format";
import { getCustomer, getServiceLinks, getServices, getStaff } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/admin/session";

type Props = { searchParams: Promise<{ date?: string; cliente?: string }> };

export default async function NewAppointmentPage({ searchParams }: Props) {
  const ctx = await requireAdmin();
  const sp = await searchParams;
  const date = parseAgendaDate(sp.date, ctx.tenant.timezone);
  const [services, staff, links, customer] = await Promise.all([
    getServices(ctx, { activeOnly: true }),
    getStaff(ctx, { activeOnly: true }),
    getServiceLinks(ctx),
    sp.cliente ? getCustomer(ctx, sp.cliente) : Promise.resolve(null),
  ]);
  const staffOptions = staff
    .filter((s) => ctx.isOwner || s.id === ctx.member.id)
    .map((s) => ({
    id: s.id,
    fullName: s.fullName,
    serviceIds: links.filter((l) => l.staffId === s.id).map((l) => l.serviceId),
  }));

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <Link href={`${ctx.href()}?date=${date}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
        <ArrowLeft className="size-4" aria-hidden /> Agenda
      </Link>
      <h1 className="text-xl font-semibold">Nueva cita</h1>
      <Card>
        <ActionForm action={createAppointment} submitLabel="Agendar">
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-2 text-sm font-semibold">Cliente</legend>
            {customer ? (
              <>
                <input type="hidden" name="customerId" value={customer.id} />
                <input type="hidden" name="customerName" value="" />
                <input type="hidden" name="customerPhone" value="" />
                <p className="text-sm">
                  {customer.fullName} · {formatPhone(customer.phone)}
                </p>
              </>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                <input type="hidden" name="customerId" value="" />
                <Field label="Nombre" htmlFor="customerName">
                  <Input id="customerName" name="customerName" required maxLength={120} autoComplete="off" />
                </Field>
                <Field label="Teléfono" htmlFor="customerPhone" hint="Si ya existe un cliente con este teléfono, se usa ese.">
                  <Input id="customerPhone" name="customerPhone" type="tel" inputMode="tel" required />
                </Field>
              </div>
            )}
          </fieldset>

          <ServiceStaffFields
            services={services.map((s) => ({ id: s.id, name: s.name, durationMinutes: s.durationMinutes, price: s.price }))}
            staff={staffOptions}
          />

          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Fecha" htmlFor="date">
              <Input id="date" name="date" type="date" required defaultValue={date} />
            </Field>
            <Field label="Hora" htmlFor="time">
              <Input id="time" name="time" type="time" required step={300} />
            </Field>
            <Field label="Estado" htmlFor="status">
              <Select id="status" name="status" defaultValue="confirmed">
                <option value="confirmed">Confirmada</option>
                <option value="pending">Pendiente</option>
              </Select>
            </Field>
          </div>

          <Field label="Notas (opcional)" htmlFor="notes">
            <Textarea id="notes" name="notes" maxLength={500} />
          </Field>
        </ActionForm>
      </Card>
    </div>
  );
}
