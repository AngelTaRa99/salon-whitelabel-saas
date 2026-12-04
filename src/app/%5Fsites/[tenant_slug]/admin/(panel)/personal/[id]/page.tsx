import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ActionForm } from "@/components/admin/action-form";
import { MemberFields } from "@/components/admin/member-fields";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { deactivateStaffMember, reactivateStaffMember, setStaffServices, setWorkingHours, updateStaffMember } from "@/lib/admin/actions/staff";
import { WEEKDAY_NAMES } from "@/lib/admin/format";
import { getServices, getStaffMember, getStaffServiceIds, getUpcomingStaffAppointments, getWorkingDays } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/admin/session";
import { formatDateTime, formatDuration } from "@/lib/booking/format";

type Props = { params: Promise<{ id: string }> };

/** Lunes primero; day_of_week sigue a Postgres (0 = domingo). */
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

export default async function EditStaffPage({ params }: Props) {
  const ctx = await requireAdmin({ ownerOnly: true });
  const { id } = await params;
  const member = await getStaffMember(ctx, id);
  if (!member) notFound();
  const [services, serviceIds, hours, upcoming] = await Promise.all([
    getServices(ctx),
    getStaffServiceIds(ctx, member.id),
    getWorkingDays(ctx, member.id),
    getUpcomingStaffAppointments(ctx, member.id),
  ]);
  const isSelf = member.id === ctx.member.id;

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <Link href={ctx.href("/personal")} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
        <ArrowLeft className="size-4" aria-hidden /> Personal
      </Link>
      <div>
        <h1 className="text-xl font-semibold">{member.fullName}</h1>
        <p className="text-sm text-muted-foreground">
          {member.hasAccount ? "Ya tiene acceso al panel." : "Aún no activa su acceso al panel."}
        </p>
      </div>

      {!member.isActive ? (
        <Card className="flex flex-col gap-3 border-amber-300 bg-amber-50">
          <CardTitle>Dado de baja</CardTitle>
          <p className="text-sm text-amber-900">
            No puede entrar al panel ni aparece en el portal de reservas. Su historial de citas, caja y comisiones se conserva.
          </p>
          <ActionForm action={reactivateStaffMember} submitLabel="Reactivar" variant="outline">
            <input type="hidden" name="id" value={member.id} />
          </ActionForm>
        </Card>
      ) : null}

      {upcoming.length > 0 ? (
        <Card className="flex flex-col gap-3">
          <CardTitle>
            {upcoming.length} {upcoming.length === 1 ? "cita futura" : "citas futuras"}
          </CardTitle>
          {!member.isActive ? (
            <p className="text-sm font-medium text-amber-900">
              Esta persona ya no atiende: reasigna cada cita a otro especialista o cancélala.
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">Si la das de baja, tendrás que reasignarlas o cancelarlas.</p>
          )}
          <ul className="divide-y divide-border text-sm">
            {upcoming.map((a) => (
              <li key={a.id}>
                <Link href={ctx.href(`/citas/${a.id}`)} className="flex items-center justify-between gap-3 py-2 hover:underline">
                  <span className="first-letter:uppercase">{formatDateTime(a.start, ctx.tenant.timezone)}</span>
                  <span className="truncate text-muted-foreground">
                    {a.customerName} · {a.serviceName}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card className="flex flex-col gap-3">
        <CardTitle>Datos</CardTitle>
        <ActionForm action={updateStaffMember} submitLabel="Guardar datos">
          <MemberFields member={member} isSelf={isSelf} />
        </ActionForm>
      </Card>

      <Card className="flex flex-col gap-3">
        <CardTitle>Servicios que ofrece</CardTitle>
        {services.length === 0 ? (
          <p className="text-sm text-muted-foreground">Primero crea servicios en la sección Servicios.</p>
        ) : (
          <ActionForm action={setStaffServices} submitLabel="Guardar servicios" variant="outline">
            <input type="hidden" name="id" value={member.id} />
            <div className="grid gap-2 sm:grid-cols-2">
              {services.map((s) => (
                <label key={s.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    name="service_ids"
                    value={s.id}
                    defaultChecked={serviceIds.includes(s.id)}
                    className="size-4"
                  />
                  <span>
                    {s.name} <span className="text-muted-foreground">· {formatDuration(s.durationMinutes)}</span>
                    {!s.isActive ? <span className="text-muted-foreground"> (inactivo)</span> : null}
                  </span>
                </label>
              ))}
            </div>
          </ActionForm>
        )}
      </Card>

      <Card className="flex flex-col gap-3">
        <CardTitle>Horario de trabajo</CardTitle>
        <p className="text-sm text-muted-foreground">Hora local del salón ({ctx.tenant.timezone}). El portal ofrece citas solo en este horario.</p>
        <ActionForm action={setWorkingHours} submitLabel="Guardar horario" variant="outline">
          <input type="hidden" name="id" value={member.id} />
          <div className="flex flex-col gap-2">
            {DAY_ORDER.map((d) => {
              const h = hours.find((x) => x.dayOfWeek === d);
              return (
                <div key={d} className="grid grid-cols-[7.5rem_1fr_1fr] items-center gap-2">
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name={`working_${d}`} defaultChecked={h?.isWorkingDay ?? false} className="size-4" />
                    {WEEKDAY_NAMES[d]}
                  </label>
                  <Input type="time" name={`start_${d}`} defaultValue={h?.startTime ?? "09:00"} aria-label={`Entrada ${WEEKDAY_NAMES[d]}`} />
                  <Input type="time" name={`end_${d}`} defaultValue={h?.endTime ?? "18:00"} aria-label={`Salida ${WEEKDAY_NAMES[d]}`} />
                </div>
              );
            })}
          </div>
        </ActionForm>
      </Card>

      {member.isActive && !isSelf ? (
        <Card className="flex flex-col gap-3">
          <CardTitle>Dar de baja</CardTitle>
          <p className="text-sm text-muted-foreground">
            Si {member.fullName} renunció, dale de baja en lugar de borrarla: pierde el acceso al panel de inmediato y deja de
            salir en el portal de reservas, pero se conserva su historial de citas, caja y comisiones. Puedes reactivarla cuando
            quieras.
          </p>
          <ActionForm action={deactivateStaffMember} submitLabel="Dar de baja" variant="outline">
            <input type="hidden" name="id" value={member.id} />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="confirm" className="size-4" required />
              Entiendo que ya no podrá entrar ni recibir citas.
            </label>
          </ActionForm>
        </Card>
      ) : null}
    </div>
  );
}
