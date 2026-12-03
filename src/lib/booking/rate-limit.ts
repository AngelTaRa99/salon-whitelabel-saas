/**
 * Rate limit en memoria por instancia (mejor esfuerzo). En serverless cada
 * instancia tiene su propio contador; el límite real está en book_appointment()
 * (por teléfono y por tenant). Sirve para frenar ráfagas desde una misma IP.
 */
const hits = new Map<string, number[]>();

export function allowRequest(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 10_000) {
    for (const [k, v] of hits) if (v.every((t) => now - t >= windowMs)) hits.delete(k);
  }
  return true;
}
