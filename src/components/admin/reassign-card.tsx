import { ActionForm } from "@/components/admin/action-form";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/input";
import { reassignAppointment } from "@/lib/admin/actions/staff";
import { getServiceLinks, getStaff, type AgendaAppointment } from "@/lib/admin/queries";
import type { AdminContext } from "@/lib/admin/session";

const isFuture = (d: Date) => d.getTime() > Date.now();

/**
 * Reasignar una cita futura a otro especialista activo que ofrezca el servicio (solo dueño).
 * Sirve, sobre todo, cuando alguien renuncia y hay que repartir sus citas.
 */
export async function ReassignCard({ ctx, appointment: a }: { ctx: AdminContext; appointment: AgendaAppointment }) {
  if (!ctx.isOwner || !["pending", "confirmed"].includes(a.status) || !isFuture(a.start)) return null;
  const [staff, links] = await Promise.all([getStaff(ctx, { activeOnly: true }), getServiceLinks(ctx)]);
  const options = staff.filter((m) => m.id !== a.staffId && links.some((l) => l.staffId === m.id && l.serviceId === a.serviceId));
  if (options.length === 0) return null;
  return (
    <Card>
      <ActionForm action={reassignAppointment} submitLabel="Reasignar" variant="outline">
        <input type="hidden" name="id" value={a.id} />
        <label htmlFor="staffId" className="text-sm font-medium">
          Reasignar a otro especialista (ahora: {a.staffName})
        </label>
        <Select id="staffId" name="staffId" required defaultValue="">
          <option value="" disabled>
            Elige a quién…
          </option>
          {options.map((m) => (
            <option key={m.id} value={m.id}>
              {m.fullName}
            </option>
          ))}
        </Select>
      </ActionForm>
    </Card>
  );
}
