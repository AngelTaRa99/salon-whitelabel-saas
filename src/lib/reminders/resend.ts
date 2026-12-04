export type SendResult =
  | { kind: "sent"; providerId: string }
  | { kind: "retry"; error: string }
  | { kind: "failed"; error: string };

export interface SendInput {
  apiKey: string;
  from: string;
  to: string;
  replyTo?: string | null;
  subject: string;
  html: string;
  text: string;
  /** Misma llave en un reintento = Resend no duplica el correo. */
  idempotencyKey: string;
  /** Solo los correos de marketing/recordatorio al cliente; los avisos internos no la llevan. */
  optOutUrl?: string;
}

/**
 * Envío por la API de Resend (fetch, sin SDK). 429, 5xx y errores de red se reintentan;
 * el resto de 4xx (dirección inválida, dominio sin verificar) no. Nunca se registra el
 * cuerpo del correo ni la dirección: solo un código corto.
 */
export async function sendEmail(input: SendInput, fetchImpl: typeof fetch = fetch): Promise<SendResult> {
  let res: Response;
  try {
    res = await fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${input.apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": input.idempotencyKey,
      },
      body: JSON.stringify({
        from: input.from,
        to: [input.to],
        ...(input.replyTo ? { reply_to: input.replyTo } : {}),
        subject: input.subject,
        html: input.html,
        text: input.text,
        ...(input.optOutUrl ? { headers: { "List-Unsubscribe": `<${input.optOutUrl}>` } } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return { kind: "retry", error: "network" };
  }
  if (res.ok) {
    const body = (await res.json().catch(() => null)) as { id?: unknown } | null;
    return typeof body?.id === "string" ? { kind: "sent", providerId: body.id } : { kind: "sent", providerId: "unknown" };
  }
  if (res.status === 429 || res.status >= 500) return { kind: "retry", error: `resend_${res.status}` };
  return { kind: "failed", error: `resend_${res.status}` };
}
