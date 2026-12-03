import { z } from "zod";

import { createAnonClient } from "@/lib/supabase/anon";

import type { LegalInfo } from "./types";

const rowSchema = z.object({
  salon_name: z.string(),
  legal_name: z.string().nullable(),
  legal_address: z.string().nullable(),
  privacy_contact_email: z.string().nullable(),
});

/**
 * Datos públicos del responsable (los mismos que van en el aviso de privacidad), vía la
 * función SQL tenant_legal_info() (SECURITY DEFINER). null si el salón no existe o está
 * suspendido. Sin caché: cambian poco y se piden solo al abrir el aviso o el formulario.
 */
export async function getLegalInfo(tenantId: string): Promise<LegalInfo | null> {
  const { data, error } = await createAnonClient().rpc("tenant_legal_info", { p_tenant_id: tenantId });
  if (error) throw new Error(`tenant_legal_info falló: ${error.message}`);
  const row = rowSchema.array().parse(data ?? [])[0];
  if (!row) return null;
  return {
    salonName: row.salon_name,
    legalName: row.legal_name,
    legalAddress: row.legal_address,
    contactEmail: row.privacy_contact_email,
  };
}
