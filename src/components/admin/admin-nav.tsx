"use client";

import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";

import { cn } from "@/lib/utils";

export interface NavItem {
  href: string;
  label: string;
  /** Segmento de ruta bajo el panel ("clientes", "servicios"…); null = agenda. */
  segment: string | null;
}

/**
 * Navegación del panel. Usa el segmento de la ruta (no usePathname): con el
 * proxy la URL del navegador (/s/<slug>/admin…) difiere de la ruta interna.
 */
export function AdminNav({ items }: { items: NavItem[] }) {
  const segment = useSelectedLayoutSegment();
  const current = segment === "citas" ? null : segment;
  return (
    <nav className="-mx-4 flex gap-1 overflow-x-auto px-4 sm:mx-0 sm:px-0" aria-label="Secciones del panel">
      {items.map((item) => {
        const active = item.segment === current;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
              active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
