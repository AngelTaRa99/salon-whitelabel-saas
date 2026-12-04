import { Field, Input, Select } from "@/components/ui/input";
import type { StaffMember } from "@/lib/admin/queries";

export function MemberFields({ member, isSelf = false }: { member?: StaffMember; isSelf?: boolean }) {
  return (
    <>
      {member ? <input type="hidden" name="id" value={member.id} /> : null}
      <Field label="Nombre" htmlFor="full_name">
        <Input id="full_name" name="full_name" required maxLength={255} defaultValue={member?.fullName} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Email" htmlFor="email" hint="Con este email activará su acceso al panel.">
          <Input id="email" name="email" type="email" required maxLength={255} defaultValue={member?.email} />
        </Field>
        <Field label="Teléfono (opcional)" htmlFor="phone">
          <Input id="phone" name="phone" type="tel" inputMode="tel" defaultValue={member?.phone ?? ""} />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Rol" htmlFor="role" hint={isSelf ? "No puedes cambiar tu propio rol." : "Dueño: administra servicios, personal y caja."}>
          <Select id="role" name="role" defaultValue={member?.role ?? "staff"} disabled={isSelf}>
            <option value="staff">Staff</option>
            <option value="owner">Dueño</option>
          </Select>
        </Field>
        <Field label="Comisión (%)" htmlFor="commission_rate" hint="Se usa en el corte de caja (Sprint 4).">
          <Input
            id="commission_rate"
            name="commission_rate"
            type="number"
            min={0}
            max={100}
            step="0.5"
            defaultValue={member?.commissionRate ?? 0}
          />
        </Field>
      </div>
      {/* El estado (activo / de baja) se cambia con "Dar de baja" y "Reactivar" en la ficha, no aquí. */}
      <input type="hidden" name="is_active" value={isSelf || (member?.isActive ?? true) ? "on" : ""} />
    </>
  );
}
