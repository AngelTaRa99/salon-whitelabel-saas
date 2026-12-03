/** Headers internos que el proxy escribe tras resolver el tenant. */
export const TENANT_ID_HEADER = "x-tenant-id";
export const TENANT_SLUG_HEADER = "x-tenant-slug";
/**
 * Prefijo público de las URLs del tenant: "" en su subdominio o dominio propio,
 * "/s/<slug>" cuando se abre por ruta desde el dominio de la plataforma.
 */
export const TENANT_BASE_HEADER = "x-tenant-base";
