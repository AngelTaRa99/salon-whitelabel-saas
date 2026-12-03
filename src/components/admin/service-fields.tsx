import { Field, Input, Textarea } from "@/components/ui/input";
import type { AdminService } from "@/lib/admin/queries";

export function ServiceFields({ service, categories }: { service?: AdminService; categories: string[] }) {
  return (
    <>
      {service ? <input type="hidden" name="id" value={service.id} /> : null}
      <Field label="Nombre" htmlFor="name">
        <Input id="name" name="name" required maxLength={255} defaultValue={service?.name} />
      </Field>
      <Field label="Categoría" htmlFor="category" hint="Agrupa los servicios en el portal (ej. Uñas, Cabello).">
        <Input id="category" name="category" list="categories" maxLength={100} defaultValue={service?.category ?? ""} />
        <datalist id="categories">
          {categories.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Duración (min)" htmlFor="duration_minutes">
          <Input
            id="duration_minutes"
            name="duration_minutes"
            type="number"
            min={5}
            max={720}
            step={5}
            required
            defaultValue={service?.durationMinutes ?? 30}
          />
        </Field>
        <Field label="Preparación (min)" htmlFor="buffer_minutes" hint="Limpieza entre clientes.">
          <Input
            id="buffer_minutes"
            name="buffer_minutes"
            type="number"
            min={0}
            max={240}
            step={5}
            defaultValue={service?.bufferMinutes ?? 0}
          />
        </Field>
        <Field label="Precio (MXN)" htmlFor="price">
          <Input id="price" name="price" type="number" min={0} step="0.01" required defaultValue={service?.price ?? ""} />
        </Field>
      </div>
      <Field label="Descripción (opcional)" htmlFor="description">
        <Textarea id="description" name="description" maxLength={1000} defaultValue={service?.description ?? ""} />
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="is_active" defaultChecked={service?.isActive ?? true} className="size-4" />
        Activo (se puede reservar)
      </label>
    </>
  );
}
