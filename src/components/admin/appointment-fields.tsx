"use client";

import { useState } from "react";

import { Field, Select } from "@/components/ui/input";
import { formatDuration, formatPrice } from "@/lib/booking/format";

export interface FieldService {
  id: string;
  name: string;
  durationMinutes: number;
  price: number;
}

export interface FieldStaff {
  id: string;
  fullName: string;
  serviceIds: string[];
}

/** Servicio y especialista: el segundo se filtra por quien ofrece el primero. */
export function ServiceStaffFields({ services, staff }: { services: FieldService[]; staff: FieldStaff[] }) {
  const [serviceId, setServiceId] = useState("");
  const options = serviceId ? staff.filter((s) => s.serviceIds.includes(serviceId)) : staff;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Servicio" htmlFor="serviceId">
        <Select id="serviceId" name="serviceId" required value={serviceId} onChange={(e) => setServiceId(e.target.value)}>
          <option value="">Elige…</option>
          {services.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} · {formatDuration(s.durationMinutes)} · {formatPrice(s.price)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Especialista" htmlFor="staffId">
        <Select id="staffId" name="staffId" required key={serviceId} defaultValue={options.length === 1 ? options[0]?.id : ""}>
          <option value="">{options.length ? "Elige…" : "Nadie ofrece este servicio"}</option>
          {options.map((s) => (
            <option key={s.id} value={s.id}>
              {s.fullName}
            </option>
          ))}
        </Select>
      </Field>
    </div>
  );
}
