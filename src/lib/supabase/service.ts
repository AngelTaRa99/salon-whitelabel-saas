import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { getEnv } from "@/lib/env";

/**
 * Cliente con la llave service_role (se salta RLS). SOLO para tareas de servidor sin usuario,
 * como el envío de recordatorios, y solo para llamar funciones SQL con GRANT a service_role.
 * Nunca lo uses con datos que vengan del navegador sin validar y nunca lo importes desde
 * código de cliente ("server-only" lo impide).
 */
export function createServiceClient(): SupabaseClient {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("Falta SUPABASE_SERVICE_ROLE_KEY. Revisa .env.example");
  return createClient(getEnv().NEXT_PUBLIC_SUPABASE_URL, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
