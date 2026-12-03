import { z } from "zod";

import type { AdminContext } from "@/lib/admin/session";

import { legalInfoComplete } from "./templates";
import type { LegalInfo } from "./types";

const rowSchema = z.object({
  name: z.string(),
  legal_name: z.string().nullable(),
  legal_address: z.string().nullable(),
  privacy_contact_email: z.string().nullable(),
  service_terms_version: z.string().nullable(),
  service_terms_accepted_at: z.string().nullable(),
});

export interface LegalStatus {
  info: LegalInfo;
  serviceTermsVersion: string | null;
  serviceTermsAcceptedAt: Date | null;
}

/** Datos legales del salón y estado de la aceptación de los términos del servicio. */
export async function getLegalStatus(ctx: AdminContext): Promise<LegalStatus> {
  const { data, error } = await ctx.db
    .from("tenants")
    .select("name, legal_name, legal_address, privacy_contact_email, service_terms_version, service_terms_accepted_at")
    .eq("id", ctx.tenant.id)
    .maybeSingle();
  if (error) throw new Error(`No se pudieron cargar los datos legales: ${error.message}`);
  const row = rowSchema.parse(data);
  return {
    info: {
      salonName: row.name,
      legalName: row.legal_name,
      legalAddress: row.legal_address,
      contactEmail: row.privacy_contact_email,
    },
    serviceTermsVersion: row.service_terms_version,
    serviceTermsAcceptedAt: row.service_terms_accepted_at ? new Date(row.service_terms_accepted_at) : null,
  };
}

/** ¿Falta algo para que el salón cumpla (datos del aviso o términos de la versión vigente)? */
export function legalPending(status: LegalStatus, currentVersion: string): boolean {
  return !legalInfoComplete(status.info) || status.serviceTermsVersion !== currentVersion;
}
