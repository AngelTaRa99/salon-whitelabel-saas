import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import Link from "next/link";

import { AgendaLive } from "@/components/admin/agenda-live";
import { AppointmentCard, type CardContext } from "@/components/admin/appointment-card";
import { buttonVariants } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { addMonths, monthEnd, monthStart, monthWeeks, parseAgendaDate, weekDays } from "@/lib/admin/dates";
import { formatDayLong, formatDayShort, formatMonth } from "@/lib/admin/format";
import { getAppointments, getStaff, type AgendaAppointment } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/admin/session";
import { isActiveStatus, STATUS_LABELS, STATUS_STYLES } from "@/lib/admin/status";
import { formatTime } from "@/lib/booking/format";
import { addDays, localDate } from "@/lib/booking/time";
import { cn } from "@/lib/utils";

type Props = { searchParams: Promise<{ date?: string; vista?: string; staff?: string }> };

/** Agenda: vista diaria (columnas por especialista), semanal y mensual. */
export default async function AgendaPage({ searchParams }: Props) {
  const ctx = await requireAdmin();
  const sp = await searchParams;
  const tz = ctx.tenant.timezone;
  const date = parseAgendaDate(sp.date, tz);
  const view = sp.vista === "semana" ? "semana" : sp.vista === "mes" ? "mes" : "dia";
  const weeks = view === "mes" ? monthWeeks(date) : [];
  const days = view === "mes" ? weeks.flat() : view === "semana" ? weekDays(date) : [date];
  const firstDay = days[0] as string;
  const lastDay = days[days.length - 1] as string;

  const [staff, appointments] = await Promise.all([
    getStaff(ctx),
    getAppointments(ctx, firstDay, lastDay),
  ]);
  // El staff abre la agenda filtrada a sus propias citas; "Todo el personal" (staff=) las muestra todas.
  const staffFilter =
    sp.staff === undefined && !ctx.isOwner
      ? ctx.member.id
      : staff.some((s) => s.id === sp.staff)
        ? (sp.staff as string)
        : "";
  const visible = staffFilter ? appointments.filter((a) => a.staffId === staffFilter) : appointments;
  // Columnas: personal activo, más quien tenga citas aunque ya esté inactivo.
  const columns = staff.filter(
    (s) => (!staffFilter || s.id === staffFilter) && (s.isActive || visible.some((a) => a.staffId === s.id)),
  );

  const today = localDate(new Date(), tz);
  const goTo = (direction: 1 | -1) =>
    view === "mes" ? addMonths(date, direction) : addDays(date, direction * (view === "semana" ? 7 : 1));
  const link = (params: { date?: string; vista?: string; staff?: string }) => {
    const q = new URLSearchParams();
    const d = params.date ?? date;
    const v = params.vista ?? view;
    const s = params.staff ?? staffFilter;
    if (d !== today) q.set("date", d);
    if (v === "semana" || v === "mes") q.set("vista", v);
    if (s) q.set("staff", s);
    else if (!ctx.isOwner) q.set("staff", ""); // para el staff, "todos" debe ser explícito
    const qs = q.toString();
    return qs ? `${ctx.href()}?${qs}` : ctx.href();
  };

  const card: CardContext = {
    timeZone: tz,
    tenantName: ctx.tenant.name,
    tenantPhone: ctx.tenant.whatsappPhone,
    href: ctx.href,
    viewer: { isOwner: ctx.isOwner, memberId: ctx.member.id },
  };
  // En la vista mensual el resumen cuenta solo el mes, no los días vecinos de la cuadrícula.
  const counted =
    view === "mes"
      ? visible.filter((a) => {
          const d = localDate(a.start, tz);
          return d >= monthStart(date) && d <= monthEnd(date);
        })
      : visible;
  const activeCount = counted.filter((a) => isActiveStatus(a.status)).length;
  const pendingCount = counted.filter((a) => a.status === "pending").length;
  const title =
    view === "mes"
      ? formatMonth(date, tz)
      : view === "semana"
        ? `Semana del ${formatDayLong(firstDay, tz)}`
        : `${date === today ? "Hoy, " : ""}${formatDayLong(date, tz)}`;

  return (
    <div className="flex flex-col gap-4">
      <AgendaLive tenantId={ctx.tenant.id} timeZone={tz} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold first-letter:uppercase">{title}</h1>
          <p className="text-sm text-muted-foreground">
            {activeCount} {activeCount === 1 ? "cita" : "citas"}
            {pendingCount ? ` · ${pendingCount} por confirmar` : ""}
          </p>
        </div>
        <Link href={`${ctx.href("/citas/nueva")}?date=${date}`} className={buttonVariants()}>
          <Plus aria-hidden /> Nueva cita
        </Link>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center rounded-md border border-border bg-background">
          <Link href={link({ date: goTo(-1) })} className="p-2 hover:bg-muted" aria-label="Anterior">
            <ChevronLeft className="size-4" />
          </Link>
          <Link href={link({ date: today })} className="px-3 py-1.5 text-sm font-medium hover:bg-muted">
            Hoy
          </Link>
          <Link href={link({ date: goTo(1) })} className="p-2 hover:bg-muted" aria-label="Siguiente">
            <ChevronRight className="size-4" />
          </Link>
        </div>
        <div className="flex rounded-md border border-border bg-background p-0.5 text-sm">
          {(["dia", "semana", "mes"] as const).map((v) => (
            <Link
              key={v}
              href={link({ vista: v })}
              aria-current={view === v ? "page" : undefined}
              className={cn(
                "rounded px-3 py-1",
                view === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted",
              )}
            >
              {v === "dia" ? "Día" : v === "semana" ? "Semana" : "Mes"}
            </Link>
          ))}
        </div>
        <form method="get" className="flex items-center gap-2">
          {date !== today ? <input type="hidden" name="date" value={date} /> : null}
          {view !== "dia" ? <input type="hidden" name="vista" value={view} /> : null}
          <Select name="staff" defaultValue={staffFilter} aria-label="Especialista" className="h-9 w-auto">
            <option value="">Todo el personal</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.fullName}
              </option>
            ))}
          </Select>
          <button type="submit" className={buttonVariants({ variant: "outline", size: "sm" })}>
            Filtrar
          </button>
        </form>
        <form method="get" className="flex items-center gap-2">
          {view !== "dia" ? <input type="hidden" name="vista" value={view} /> : null}
          {staffFilter || !ctx.isOwner ? <input type="hidden" name="staff" value={staffFilter} /> : null}
          <input
            type="date"
            name="date"
            defaultValue={date}
            aria-label="Ir a fecha"
            className="h-9 rounded-md border border-input bg-background px-2 text-sm"
          />
          <button type="submit" className={buttonVariants({ variant: "outline", size: "sm" })}>
            Ir
          </button>
        </form>
      </div>

      {view === "dia" ? (
        <DayView columns={columns} appointments={visible} card={card} />
      ) : view === "mes" ? (
        <MonthView
          weeks={weeks}
          month={monthStart(date)}
          today={today}
          appointments={visible}
          card={card}
          dayHref={(d) => link({ date: d, vista: "dia" })}
        />
      ) : (
        <WeekView days={days} today={today} appointments={visible} card={card} dayHref={(d) => link({ date: d, vista: "dia" })} />
      )}
    </div>
  );
}

function DayView({
  columns,
  appointments,
  card,
}: {
  columns: { id: string; fullName: string; isActive: boolean }[];
  appointments: AgendaAppointment[];
  card: CardContext;
}) {
  if (columns.length === 0) {
    return <p className="text-sm text-muted-foreground">No hay personal activo. Da de alta a tu equipo en Personal.</p>;
  }
  return (
    <div className="grid gap-4 md:auto-cols-[minmax(260px,1fr)] md:grid-flow-col md:overflow-x-auto md:pb-2">
      {columns.map((s) => {
        const mine = appointments.filter((a) => a.staffId === s.id);
        const active = mine.filter((a) => isActiveStatus(a.status));
        const inactive = mine.filter((a) => !isActiveStatus(a.status));
        return (
          <section key={s.id} className="flex flex-col gap-2">
            <h2 className="flex items-baseline justify-between text-sm font-semibold">
              <span>
                {s.fullName}
                {!s.isActive ? <span className="ml-1 font-normal text-muted-foreground">(inactivo)</span> : null}
              </span>
              <span className="font-normal text-muted-foreground">{active.length}</span>
            </h2>
            {active.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border p-3 text-sm text-muted-foreground">
                Sin citas.
              </p>
            ) : (
              active.map((a) => <AppointmentCard key={a.id} a={a} c={card} />)
            )}
            {inactive.length > 0 ? (
              <details className="text-sm">
                <summary className="cursor-pointer text-muted-foreground">
                  {inactive.length} cancelada(s) o no asistió
                </summary>
                <div className="mt-2 flex flex-col gap-2">
                  {inactive.map((a) => (
                    <AppointmentCard key={a.id} a={a} c={card} />
                  ))}
                </div>
              </details>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}

function WeekView({
  days,
  today,
  appointments,
  card,
  dayHref,
}: {
  days: string[];
  today: string;
  appointments: AgendaAppointment[];
  card: CardContext;
  dayHref: (date: string) => string;
}) {
  const tz = card.timeZone;
  return (
    <div className="grid gap-3 md:grid-cols-7">
      {days.map((d) => {
        const items = appointments.filter((a) => localDate(a.start, tz) === d);
        return (
          <section key={d} className="flex flex-col gap-1.5 rounded-lg border border-border bg-background p-2">
            <Link
              href={dayHref(d)}
              className={cn(
                "flex items-baseline justify-between rounded px-1 text-sm font-semibold capitalize hover:bg-muted",
                d === today && "text-primary",
              )}
            >
              {formatDayShort(d, tz)}
              <span className="text-xs font-normal text-muted-foreground">
                {items.filter((a) => isActiveStatus(a.status)).length}
              </span>
            </Link>
            {items.length === 0 ? <p className="px-1 text-xs text-muted-foreground">—</p> : null}
            {items.map((a) => (
              <Link
                key={a.id}
                href={card.href(`/citas/${a.id}`)}
                className={cn(
                  "flex flex-col rounded-md border-l-4 bg-muted/50 px-2 py-1 text-xs hover:bg-muted",
                  STATUS_STYLES[a.status].split(" ").find((c) => c.startsWith("border-")),
                  !isActiveStatus(a.status) && "opacity-50 line-through",
                )}
                title={STATUS_LABELS[a.status]}
              >
                <span className="font-semibold tabular-nums">{formatTime(a.start, tz)}</span>
                <span className="truncate">{a.customerName}</span>
                <span className="truncate text-muted-foreground">
                  {a.serviceName} · {a.staffName}
                </span>
              </Link>
            ))}
          </section>
        );
      })}
    </div>
  );
}

const WEEKDAY_HEADERS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"] as const;
const MONTH_CELL_ITEMS = 3;

function MonthView({
  weeks,
  month,
  today,
  appointments,
  card,
  dayHref,
}: {
  weeks: string[][];
  /** Primer día del mes que se muestra; los demás días son de relleno. */
  month: string;
  today: string;
  appointments: AgendaAppointment[];
  card: CardContext;
  dayHref: (date: string) => string;
}) {
  const tz = card.timeZone;
  const byDay = new Map<string, AgendaAppointment[]>();
  for (const a of appointments) {
    const d = localDate(a.start, tz);
    byDay.set(d, [...(byDay.get(d) ?? []), a]);
  }
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-background">
      <div className="grid grid-cols-7 border-b border-border bg-muted/50 text-center text-xs font-medium text-muted-foreground">
        {WEEKDAY_HEADERS.map((w) => (
          <div key={w} className="py-1.5">
            {w}
          </div>
        ))}
      </div>
      {weeks.map((week) => (
        <div key={week[0]} className="grid grid-cols-7 border-b border-border last:border-b-0">
          {week.map((d) => {
            const items = byDay.get(d) ?? [];
            const active = items.filter((a) => isActiveStatus(a.status));
            const inMonth = d.slice(0, 7) === month.slice(0, 7);
            const shown = active.slice(0, MONTH_CELL_ITEMS);
            return (
              <div
                key={d}
                className={cn(
                  "flex min-h-16 flex-col gap-1 border-r border-border p-1 last:border-r-0 md:min-h-28",
                  !inMonth && "bg-muted/30 text-muted-foreground",
                )}
              >
                <Link
                  href={dayHref(d)}
                  aria-label={`${formatDayLong(d, tz)}: ${active.length} ${active.length === 1 ? "cita" : "citas"}`}
                  className={cn(
                    "flex items-center justify-between rounded px-1 text-sm font-semibold hover:bg-muted",
                    d === today && "text-primary",
                  )}
                >
                  <span>{Number(d.slice(8, 10))}</span>
                  {active.length > 0 ? (
                    <span className="rounded-full bg-primary px-1.5 text-[11px] font-medium text-primary-foreground md:hidden">
                      {active.length}
                    </span>
                  ) : null}
                </Link>
                <div className="hidden flex-col gap-0.5 md:flex">
                  {shown.map((a) => (
                    <Link
                      key={a.id}
                      href={card.href(`/citas/${a.id}`)}
                      title={`${STATUS_LABELS[a.status]}: ${a.customerName} · ${a.serviceName}`}
                      className={cn(
                        "truncate rounded border-l-4 bg-muted/50 px-1 text-xs hover:bg-muted",
                        STATUS_STYLES[a.status].split(" ").find((c) => c.startsWith("border-")),
                      )}
                    >
                      <span className="font-semibold tabular-nums">{formatTime(a.start, tz)}</span> {a.customerName}
                    </Link>
                  ))}
                  {active.length > shown.length ? (
                    <Link href={dayHref(d)} className="px-1 text-xs text-muted-foreground hover:underline">
                      +{active.length - shown.length} más
                    </Link>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
