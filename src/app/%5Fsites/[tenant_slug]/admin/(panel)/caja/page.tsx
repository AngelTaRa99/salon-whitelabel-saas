import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";

import { ActionForm, DeleteForm } from "@/components/admin/action-form";
import { ChargeForm } from "@/components/admin/cash-forms";
import { Badge, Card, CardTitle } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/input";
import { addCashMovement, deleteCashMovement } from "@/lib/admin/actions/cash";
import { cashRange, computeCommissions, parseCashView, shiftCashDate, summarizeMovements, type CashView } from "@/lib/admin/cash";
import { parseAgendaDate } from "@/lib/admin/dates";
import { formatDayLong, formatDayShort } from "@/lib/admin/format";
import {
  getAppointments,
  getCashMovements,
  getChargedAppointmentIds,
  getStaff,
  isCashEnabled,
} from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/admin/session";
import { formatPrice, formatTime } from "@/lib/booking/format";
import { localDate } from "@/lib/booking/time";

type Props = { searchParams: Promise<{ fecha?: string; vista?: string; cobrar?: string }> };

const VIEW_LABELS: Record<CashView, string> = { dia: "Día", semana: "Semana", mes: "Mes" };

export default async function CashPage({ searchParams }: Props) {
  const ctx = await requireAdmin({ ownerOnly: true });
  if (!(await isCashEnabled(ctx))) {
    return (
      <Card>
        <p className="text-sm text-muted-foreground">La caja no está activa en el plan de este salón.</p>
      </Card>
    );
  }
  const tz = ctx.tenant.timezone;
  const sp = await searchParams;
  const view = parseCashView(sp.vista);
  const date = parseAgendaDate(sp.fecha, tz);
  const { from, to } = cashRange(view, date);

  const [movements, appointments, staff] = await Promise.all([
    getCashMovements(ctx, from, to),
    getAppointments(ctx, from, to),
    getStaff(ctx),
  ]);
  const completed = appointments.filter((a) => a.status === "completed");
  const charged = await getChargedAppointmentIds(
    ctx,
    completed.map((a) => a.id),
  );
  const pending = completed.filter((a) => !charged.has(a.id));
  // Cita recién terminada desde la agenda: se resalta para cobrarla de inmediato.
  const highlightId = pending.some((a) => a.id === sp.cobrar) ? sp.cobrar : undefined;
  const summary = summarizeMovements(movements);
  const commissions = computeCommissions(
    appointments,
    new Map(staff.map((s) => [s.id, s.commissionRate])),
  );
  const totalCommission = commissions.reduce((sum, c) => sum + Math.round(c.commission * 100), 0) / 100;

  const link = (d: string, v: CashView = view) => `${ctx.href("/caja")}?vista=${v}&fecha=${d}`;
  const title = from === to ? formatDayLong(from, tz) : `${formatDayShort(from, tz)} – ${formatDayShort(to, tz)}`;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Caja</h1>
        <div className="flex gap-1" role="group" aria-label="Periodo">
          {(Object.keys(VIEW_LABELS) as CashView[]).map((v) => (
            <Link
              key={v}
              href={link(date, v)}
              aria-current={v === view ? "page" : undefined}
              className={`rounded-md px-3 py-1.5 text-sm font-medium ${v === view ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}
            >
              {VIEW_LABELS[v]}
            </Link>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2">
        <Link href={link(shiftCashDate(view, date, -1))} aria-label="Anterior" className="rounded-md p-2 hover:bg-muted">
          <ChevronLeft className="size-5" aria-hidden />
        </Link>
        <form method="get" className="flex items-center gap-2">
          <input type="hidden" name="vista" value={view} />
          <p className="text-sm font-medium capitalize">{title}</p>
          <Input type="date" name="fecha" defaultValue={date} className="h-9 w-40" aria-label="Ir a la fecha" />
          <button type="submit" className="text-sm underline">
            Ir
          </button>
        </form>
        <Link href={link(shiftCashDate(view, date, 1))} aria-label="Siguiente" className="rounded-md p-2 hover:bg-muted">
          <ChevronRight className="size-5" aria-hidden />
        </Link>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <p className="text-sm text-muted-foreground">Entradas</p>
          <p className="text-2xl font-semibold text-emerald-700">{formatPrice(summary.income)}</p>
        </Card>
        <Card>
          <p className="text-sm text-muted-foreground">Salidas</p>
          <p className="text-2xl font-semibold text-rose-700">{formatPrice(summary.expense)}</p>
        </Card>
        <Card>
          <p className="text-sm text-muted-foreground">Saldo del corte</p>
          <p className="text-2xl font-semibold">{formatPrice(summary.balance)}</p>
        </Card>
      </div>

      {pending.length > 0 ? (
        <Card className="flex flex-col gap-3">
          <CardTitle>Citas terminadas por cobrar ({pending.length})</CardTitle>
          <ul className="divide-y divide-border">
            {pending.map((a) => (
              <li
                key={a.id}
                className={`flex flex-wrap items-center justify-between gap-3 py-2 ${a.id === highlightId ? "-mx-2 rounded-md bg-primary/10 px-2 ring-2 ring-primary" : ""}`}
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    {a.serviceName} — {a.customerName}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {from === to ? "" : `${formatDayShort(localDate(a.start, tz), tz)} · `}
                    {formatTime(a.start, tz)} · {a.staffName} · {formatPrice(a.totalPrice)}
                  </p>
                </div>
                <ChargeForm id={a.id} defaultAmount={a.totalPrice} autoFocus={a.id === highlightId} />
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card className="flex flex-col gap-3">
        <CardTitle>Movimientos</CardTitle>
        {movements.length === 0 ? (
          <p className="text-sm text-muted-foreground">Sin movimientos en este periodo.</p>
        ) : (
          <ul className="divide-y divide-border">
            {movements.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className="truncate font-medium">{m.concept}</p>
                  <p className="text-sm text-muted-foreground">
                    {formatTime(m.createdAt, tz)} · {m.performedByName}
                    {m.appointmentId ? " · cobro de cita" : ""}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <Badge className={m.type === "income" ? "border-emerald-300 text-emerald-800" : "border-rose-300 text-rose-800"}>
                    {m.type === "income" ? "+" : "−"} {formatPrice(m.amount)}
                  </Badge>
                  <DeleteForm action={deleteCashMovement} id={m.id} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="flex flex-col gap-3">
        <CardTitle>Registrar movimiento</CardTitle>
        <ActionForm action={addCashMovement} submitLabel="Registrar">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Tipo" htmlFor="type">
              <Select id="type" name="type" defaultValue="expense">
                <option value="income">Entrada</option>
                <option value="expense">Salida</option>
              </Select>
            </Field>
            <Field label="Monto (MXN)" htmlFor="amount">
              <Input id="amount" name="amount" type="number" min={0.01} step="0.01" required />
            </Field>
            <Field label="Concepto" htmlFor="concept">
              <Input id="concept" name="concept" required maxLength={255} placeholder="Insumos, propina, renta…" />
            </Field>
          </div>
        </ActionForm>
        <p className="text-xs text-muted-foreground">
          Se registra con la fecha y hora actuales. Para corregir un error, bórralo y regístralo de nuevo.
        </p>
      </Card>

      <Card className="flex flex-col gap-3">
        <CardTitle>Comisiones del periodo</CardTitle>
        {commissions.length === 0 ? (
          <p className="text-sm text-muted-foreground">No hay citas terminadas en este periodo.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th className="py-1 pr-3 font-medium">Especialista</th>
                  <th className="py-1 pr-3 text-right font-medium">Citas</th>
                  <th className="py-1 pr-3 text-right font-medium">Ventas</th>
                  <th className="py-1 pr-3 text-right font-medium">%</th>
                  <th className="py-1 text-right font-medium">Comisión</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {commissions.map((c) => (
                  <tr key={c.staffId}>
                    <td className="py-1.5 pr-3">{c.staffName}</td>
                    <td className="py-1.5 pr-3 text-right">{c.appointments}</td>
                    <td className="py-1.5 pr-3 text-right">{formatPrice(c.sales)}</td>
                    <td className="py-1.5 pr-3 text-right">{c.rate}%</td>
                    <td className="py-1.5 text-right font-medium">{formatPrice(c.commission)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-border font-medium">
                  <td className="py-1.5" colSpan={4}>
                    Total comisiones
                  </td>
                  <td className="py-1.5 text-right">{formatPrice(totalCommission)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          Se calcula sobre las citas terminadas del periodo, con el porcentaje actual de cada ficha en Personal.
        </p>
      </Card>
    </div>
  );
}
