import { Field, Input, Textarea } from "@/components/ui/input";
import type { Customer } from "@/lib/admin/queries";

export function CustomerFields({ customer }: { customer?: Customer }) {
  return (
    <>
      {customer ? <input type="hidden" name="id" value={customer.id} /> : null}
      <Field label="Nombre" htmlFor="full_name">
        <Input id="full_name" name="full_name" required maxLength={120} defaultValue={customer?.fullName} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Teléfono" htmlFor="phone" hint="10 dígitos, o con lada internacional.">
          <Input id="phone" name="phone" type="tel" inputMode="tel" required defaultValue={customer?.phone} />
        </Field>
        <Field label="Email (opcional)" htmlFor="email">
          <Input id="email" name="email" type="email" maxLength={255} defaultValue={customer?.email ?? ""} />
        </Field>
      </div>
      <Field label="Notas" htmlFor="notes" hint="Alergias, preferencias, colores usados…">
        <Textarea id="notes" name="notes" maxLength={2000} defaultValue={customer?.notes ?? ""} />
      </Field>
    </>
  );
}
