import type { ReactNode } from "react";

import { buildThemeCss } from "@/lib/tenant/theme";
import type { Tenant } from "@/lib/tenant/types";

import { TenantProvider } from "./tenant-provider";

/**
 * Server Component: inyecta las CSS variables de marca del tenant en el HTML inicial
 * (sin parpadeo de tema) y expone el tenant a los Client Components vía contexto.
 */
export function TenantThemeProvider({ tenant, children }: { tenant: Tenant; children: ReactNode }) {
  return (
    <TenantProvider tenant={tenant}>
      <style
        // Seguro: buildThemeCss solo emite colores hex validados.
        dangerouslySetInnerHTML={{ __html: buildThemeCss(tenant.brandColors) }}
      />
      {children}
    </TenantProvider>
  );
}
