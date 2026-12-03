import { Plus, Search } from "lucide-react";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatPhone } from "@/lib/admin/format";
import { CUSTOMER_PAGE_SIZE, searchCustomers } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/admin/session";

type Props = { searchParams: Promise<{ q?: string; p?: string }> };

export default async function CustomersPage({ searchParams }: Props) {
  const ctx = await requireAdmin();
  const sp = await searchParams;
  const q = (sp.q ?? "").slice(0, 80);
  const page = Math.max(0, Math.min(1000, Number.parseInt(sp.p ?? "0", 10) || 0));
  const customers = await searchCustomers(ctx, q, page);
  const pageHref = (p: number) => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (p) params.set("p", String(p));
    const qs = params.toString();
    return qs ? `${ctx.href("/clientes")}?${qs}` : ctx.href("/clientes");
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Clientes</h1>
        <Link href={ctx.href("/clientes/nuevo")} className={buttonVariants()}>
          <Plus aria-hidden /> Nuevo cliente
        </Link>
      </div>
      <form method="get" className="flex gap-2">
        <Input name="q" defaultValue={q} placeholder="Buscar por nombre o teléfono" aria-label="Buscar" />
        <button type="submit" className={buttonVariants({ variant: "outline" })} aria-label="Buscar">
          <Search aria-hidden />
        </button>
      </form>
      {customers.length === 0 ? (
        <p className="text-sm text-muted-foreground">{q ? "Sin resultados." : "Aún no hay clientes."}</p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-background">
          {customers.map((c) => (
            <li key={c.id}>
              <Link href={ctx.href(`/clientes/${c.id}`)} className="flex items-center justify-between gap-3 p-3 hover:bg-muted/50">
                <span className="truncate font-medium">{c.fullName}</span>
                <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{formatPhone(c.phone)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div className="flex justify-between text-sm">
        {page > 0 ? <Link href={pageHref(page - 1)} className="underline">← Anteriores</Link> : <span />}
        {customers.length === CUSTOMER_PAGE_SIZE ? <Link href={pageHref(page + 1)} className="underline">Siguientes →</Link> : null}
      </div>
    </div>
  );
}
