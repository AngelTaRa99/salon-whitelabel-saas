import { createHash } from "node:crypto";

import { sendEmail } from "@/lib/reminders/resend";
import { createServiceClient } from "@/lib/supabase/service";

import { notifyNewBooking, type NewBookingNotice, type Recipient } from "./new-booking";

/**
 * Cadena real (Supabase service_role + Resend). Si falta configuración no hace nada:
 * la reserva del cliente nunca depende de este aviso.
 */
export async function notifyNewBookingForReal(args: {
  tenantId: string;
  staffId: string;
  appointmentKey: string;
  notice: NewBookingNotice;
}): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.REMINDER_FROM_EMAIL;
  if (!apiKey || !from || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    console.warn("aviso de cita nueva omitido: falta RESEND_API_KEY, REMINDER_FROM_EMAIL o SUPABASE_SERVICE_ROLE_KEY");
    return;
  }
  const db = createServiceClient();
  await notifyNewBooking(
    {
      async recipients() {
        const { data, error } = await db.rpc("booking_notice_recipients", { p_tenant_id: args.tenantId, p_staff_id: args.staffId });
        if (error) {
          // ¿Corriste la migración del Sprint 11? "Could not find the function" = falta.
          console.error("aviso de cita nueva: booking_notice_recipients falló", { code: error.code, message: error.message });
          throw new Error("booking_notice_recipients falló");
        }
        return (data ?? []) as Recipient[];
      },
      send: (input) => sendEmail(input),
      config: { apiKey, from },
      key: (email) => `new-booking-${createHash("sha256").update(`${args.appointmentKey}|${email}`).digest("hex").slice(0, 40)}`,
    },
    args.notice,
  );
}
