import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

import { getEnv } from "@/lib/env";

/** Cliente con sesión del usuario (cookies) para Server Components y Server Actions. */
export async function createSessionClient(): Promise<SupabaseClient> {
  const env = getEnv();
  const cookieStore = await cookies();
  return createServerClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (items) => {
        try {
          for (const { name, value, options } of items) cookieStore.set(name, value, options);
        } catch {
          // Llamado desde un Server Component: las cookies solo se pueden escribir en
          // Server Actions / Route Handlers. Se ignora de forma segura.
        }
      },
    },
  });
}
