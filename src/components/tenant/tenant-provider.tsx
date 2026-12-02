"use client";

import { createContext, useContext, type ReactNode } from "react";

import type { Tenant } from "@/lib/tenant/types";

const TenantContext = createContext<Tenant | null>(null);

export function TenantProvider({ tenant, children }: { tenant: Tenant; children: ReactNode }) {
  return <TenantContext.Provider value={tenant}>{children}</TenantContext.Provider>;
}

/** Acceso al tenant actual desde Client Components (zona horaria, nombre, colores). */
export function useTenant(): Tenant {
  const tenant = useContext(TenantContext);
  if (!tenant) throw new Error("useTenant debe usarse dentro de <TenantThemeProvider>");
  return tenant;
}
