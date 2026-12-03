"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { allowRequest } from "@/lib/booking/rate-limit";
import { verifyOptOut } from "@/lib/reminders/links";
import { createServiceClient } from "@/lib/supabase/service";
import { TENANT_BASE_HEADER, TENANT_SLUG_HEADER } from "@/lib/tenant/headers";
import { resolveTenant } from "@/lib/tenant/resolve";

/** Baja de recordatorios. El tenant sale del proxy y la firma del enlace se verifica aquí y no en el navegador. */
export async function unsubscribeReminders(formData: FormData): Promise<void> {
  const token = formData.get("token");
  const h = await headers();
  const slug = h.get(TENANT_SLUG_HEADER);
  const base = (h.get(TENANT_BASE_HEADER) ?? "").startsWith("/s/") ? (h.get(TENANT_BASE_HEADER) as string) : "";
  const tenant = slug ? await resolveTenant({ slug }) : null;
  const secret = process.env.CRON_SECRET;
  if (!tenant || tenant.isSuspended || !secret || typeof token !== "string") redirect("/");
  const page = `${base}/recordatorios/baja/${token}`;
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  if (!allowRequest(`optout:${ip}`, 10, 60_000)) redirect(`${page}?r=limite`);
  const jobId = verifyOptOut(secret, tenant.id, token);
  if (!jobId) redirect(`${page}?r=invalid`);
  const { data, error } = await createServiceClient().rpc("reminder_optout", { p_tenant_id: tenant.id, p_job_id: jobId, p_confirm: true });
  redirect(`${page}?r=${error ? "error" : data === "unsubscribed" || data === "already" ? "done" : "invalid"}`);
}
