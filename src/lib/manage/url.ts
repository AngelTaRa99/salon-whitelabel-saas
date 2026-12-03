/** Enlace público de gestión que recibe el cliente: <origen><base>/cita/<token>. */
export function manageUrl(origin: string, base: string, token: string): string {
  return `${origin}${base}/cita/${token}`;
}
