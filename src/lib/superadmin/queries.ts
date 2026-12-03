import { z } from "zod";

import type { SupabaseClient } from "@supabase/supabase-js";

export const SUBSCRIPTION_STATUSES = ["trialing", "active", "past_due", "suspended"] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export const STATUS_LABELS: Record<SubscriptionStatus, string> = {
  trialing: "En prueba",
  active: "Activo",
  past_due: "Pago vencido",
  suspended: "Suspendido",
};

const tenantRow = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  custom_domain: z.string().nullable(),
  timezone: z.string(),
  subscription_status: z.enum(SUBSCRIPTION_STATUSES),
  max_staff: z.number().nullable(),
  cash_control: z.boolean(),
  active_staff: z.number(),
  appointments_30d: z.number(),
  owner_email: z.string().nullable(),
  created_at: z.string(),
});

export interface TenantSummary {
  id: string;
  slug: string;
  name: string;
  customDomain: string | null;
  timezone: string;
  status: SubscriptionStatus;
  maxStaff: number;
  cashControl: boolean;
  activeStaff: number;
  appointments30d: number;
  ownerEmail: string | null;
  createdAt: Date;
}

export async function listTenants(db: SupabaseClient): Promise<TenantSummary[]> {
  const { data, error } = await db.rpc("superadmin_list_tenants");
  if (error) throw new Error(`No se pudieron cargar los salones: ${error.message}`);
  return tenantRow
    .array()
    .parse(data ?? [])
    .map((r) => ({
      id: r.id,
      slug: r.slug,
      name: r.name,
      customDomain: r.custom_domain,
      timezone: r.timezone,
      status: r.subscription_status,
      maxStaff: r.max_staff ?? 3,
      cashControl: r.cash_control,
      activeStaff: r.active_staff,
      appointments30d: r.appointments_30d,
      ownerEmail: r.owner_email,
      createdAt: new Date(r.created_at),
    }));
}
