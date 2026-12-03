import { addDays, parseDate } from "@/lib/booking/time";
import { weekStart } from "./dates";

export const CASH_VIEWS = ["dia", "semana", "mes"] as const;
export type CashView = (typeof CASH_VIEWS)[number];

export function parseCashView(value: string | string[] | undefined): CashView {
  const v = Array.isArray(value) ? value[0] : value;
  return CASH_VIEWS.find((x) => x === v) ?? "dia";
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** Rango de fechas locales (YYYY-MM-DD, ambos inclusive) del corte que contiene `date`. */
export function cashRange(view: CashView, date: string): { from: string; to: string } {
  if (view === "dia") return { from: date, to: date };
  if (view === "semana") {
    const from = weekStart(date);
    return { from, to: addDays(from, 6) };
  }
  const { y, m } = parseDate(date);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${pad(last)}` };
}

/** Fecha de referencia del corte anterior (-1) o siguiente (+1). */
export function shiftCashDate(view: CashView, date: string, direction: -1 | 1): string {
  if (view === "dia") return addDays(date, direction);
  if (view === "semana") return addDays(date, 7 * direction);
  const { y, m } = parseDate(date);
  const d = new Date(Date.UTC(y, m - 1 + direction, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-01`;
}

const cents = (n: number) => Math.round(n * 100);

export interface MovementLike {
  type: "income" | "expense";
  amount: number;
}

/** Totales del corte, calculados en centavos para no arrastrar errores de punto flotante. */
export function summarizeMovements(movements: MovementLike[]): { income: number; expense: number; balance: number } {
  let income = 0;
  let expense = 0;
  for (const m of movements) {
    if (m.type === "income") income += cents(m.amount);
    else expense += cents(m.amount);
  }
  return { income: income / 100, expense: expense / 100, balance: (income - expense) / 100 };
}

export interface CommissionAppointment {
  staffId: string;
  staffName: string;
  totalPrice: number;
  status: string;
}

export interface CommissionRow {
  staffId: string;
  staffName: string;
  appointments: number;
  sales: number;
  rate: number;
  commission: number;
}

/**
 * Comisión por especialista sobre las citas TERMINADAS del periodo (precio de la
 * cita × porcentaje actual de su ficha). Ordenado de mayor a menor comisión.
 */
export function computeCommissions(
  appointments: CommissionAppointment[],
  rates: Map<string, number>,
): CommissionRow[] {
  const byStaff = new Map<string, { name: string; count: number; sales: number }>();
  for (const a of appointments) {
    if (a.status !== "completed") continue;
    const row = byStaff.get(a.staffId) ?? { name: a.staffName, count: 0, sales: 0 };
    row.count += 1;
    row.sales += cents(a.totalPrice);
    byStaff.set(a.staffId, row);
  }
  return [...byStaff.entries()]
    .map(([staffId, r]) => {
      const rate = rates.get(staffId) ?? 0;
      return {
        staffId,
        staffName: r.name,
        appointments: r.count,
        sales: r.sales / 100,
        rate,
        commission: Math.round((r.sales * rate) / 100) / 100,
      };
    })
    .sort((a, b) => b.commission - a.commission || a.staffName.localeCompare(b.staffName));
}

/** Ruta de la caja con la cita recién terminada lista para cobrar (en el día de esa cita). */
export function chargeRedirectPath(cashHref: string, localDay: string, appointmentId: string): string {
  const q = new URLSearchParams({ vista: "dia", fecha: localDay, cobrar: appointmentId });
  return `${cashHref}?${q.toString()}`;
}
