"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { lookupConfirmation } from "@/lib/confirmation/queries";
import { isWellFormedToken } from "@/lib/confirmation/token";
import { allowRequest } from "@/lib/booking/rate-limit";
import { TENANT_BASE_HEADER, TENANT_SLUG_HEADER } from "@/lib/tenant/headers";
import { resolveTenant } from "@/lib/tenant/resolve";

/**
 * Confirma la cita. El tenant sale del header del proxy, no del formulario; el token
 * viaja en un campo oculto y se valida de nuevo en SQL. Después redirige (PRG) a la
 * misma página, que ya muestra el resultado.
 */
export async function confirmAppointment(formData: FormData): Promise<void> {
  const h = await headers();
  const slug = h.get(TENANT_SLUG_HEADER);
  const base = h.get(TENANT_BASE_HEADER) ?? "";
  const token = formData.get("token");
  if (!slug || !isWellFormedToken(token)) redirect("/");
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  const page = `${base.startsWith("/s/") ? base : ""}/confirmar/${token}`;
  if (!allowRequest(`confirm:${ip}`, 20, 60_000)) redirect(`${page}?error=limite`);

  const tenant = await resolveTenant({ slug });
  if (!tenant || tenant.isSuspended) redirect(page);
  await lookupConfirmation(tenant.id, token, true);
  redirect(page);
}
