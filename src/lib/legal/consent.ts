import { z } from "zod";

/**
 * Lo que el cliente declara al reservar. `acceptedTerms` debe ser exactamente true:
 * la casilla viene sin marcar y es obligatoria (se valida aquí y otra vez en SQL).
 */
export const consentInput = z.object({
  acceptedTerms: z.literal(true),
  remindersEmail: z.boolean().default(false),
});

export type ConsentInput = z.input<typeof consentInput>;
