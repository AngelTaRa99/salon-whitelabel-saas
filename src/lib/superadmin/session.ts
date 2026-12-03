import type { SupabaseClient } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { cache } from "react";

import { createSessionClient } from "@/lib/supabase/server";

export const SUPERADMIN_HOME = "/superadmin";
export const SUPERADMIN_LOGIN = "/superadmin/login";

/** null = sin sesión; "no-access" = hay sesión pero la cuenta no es superadmin. */
export const loadSuperadmin = cache(
  async (): Promise<{ db: SupabaseClient; email: string } | "no-session" | "no-access"> => {
    const db = await createSessionClient();
    const { data } = await db.auth.getUser();
    if (!data.user) return "no-session";
    // is_superadmin() consulta la ficha con rol 'superadmin' ligada a esta cuenta.
    const { data: ok } = await db.rpc("is_superadmin");
    if (ok !== true) return "no-access";
    return { db, email: data.user.email ?? "" };
  },
);

/** Exige superadmin en páginas y Server Actions. Las funciones SQL lo vuelven a verificar. */
export async function requireSuperadmin() {
  const s = await loadSuperadmin();
  if (typeof s === "string") redirect(s === "no-session" ? SUPERADMIN_LOGIN : `${SUPERADMIN_LOGIN}?error=no-access`);
  return s;
}
