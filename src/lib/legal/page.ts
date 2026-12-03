import { headers } from "next/headers";
import { notFound } from "next/navigation";

import { TENANT_BASE_HEADER } from "@/lib/tenant/headers";
import { resolveTenant } from "@/lib/tenant/resolve";

import { getLegalInfo } from "./queries";
import type { LegalInfo } from "./types";

/** Datos comunes de /privacidad y /terminos: datos del salón y enlace de regreso. */
export async function loadLegalPage(slug: string): Promise<{ info: LegalInfo; backHref: string }> {
  const tenant = await resolveTenant({ slug });
  if (!tenant) notFound();
  const info = await getLegalInfo(tenant.id);
  if (!info) notFound();
  const base = (await headers()).get(TENANT_BASE_HEADER) ?? "";
  return { info, backHref: base.startsWith("/s/") ? `${base}/` : "/" };
}
