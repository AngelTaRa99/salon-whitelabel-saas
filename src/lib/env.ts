import { z } from "zod";

const envSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1),
});

export type Env = z.infer<typeof envSchema>;

/** Variables de Supabase, válidas en servidor y navegador. Falla con un mensaje claro. */
export function getEnv(): Env {
  const parsed = envSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });
  if (!parsed.success) {
    const fields = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Variables de entorno inválidas o faltantes: ${fields}. Revisa .env.example`);
  }
  return parsed.data;
}

/**
 * Dominio raíz de la plataforma. Solo lo usa el proxy (servidor), así que no
 * necesita el prefijo NEXT_PUBLIC_. Acepta, en este orden: NEXT_PUBLIC_ROOT_DOMAIN,
 * NEXT_ROOT_DOMAIN y ROOT_DOMAIN. Si no hay ninguna, usa el dominio de producción
 * que Vercel define solo (VERCEL_PROJECT_PRODUCTION_URL).
 */
export function getRootDomain(): string {
  const value =
    process.env.NEXT_PUBLIC_ROOT_DOMAIN ||
    process.env.NEXT_ROOT_DOMAIN ||
    process.env.ROOT_DOMAIN ||
    process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const domain = value?.trim().replace(/^https?:\/\//, "").replace(/\/+$/, "");
  if (!domain) {
    throw new Error("Falta el dominio raíz: define NEXT_ROOT_DOMAIN (o NEXT_PUBLIC_ROOT_DOMAIN). Revisa .env.example");
  }
  return domain;
}
