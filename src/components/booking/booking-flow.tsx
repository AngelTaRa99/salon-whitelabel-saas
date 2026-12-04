"use client";

import { ArrowLeft, Check, Clock, MessageCircle, User, Users } from "lucide-react";
import { useMemo, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { REMINDER_OPT_IN_VISIBLE } from "@/lib/legal/version";
import { createBooking, fetchSlots, type BookingResult, type SlotOption } from "@/lib/booking/actions";
import type { BookingCatalog, PublicService } from "@/lib/booking/catalog";
import { formatDuration, formatPrice } from "@/lib/booking/format";
import { clearSaved, consentKey, hasAcceptedCurrent, loadSaved, storeSaved, type SavedCustomer } from "@/lib/booking/saved-customer";
import { cn } from "@/lib/utils";

export interface DayOption {
  date: string;
  weekday: string;
  day: number;
  month: string;
  longLabel: string;
}

type Step = 1 | 2 | 3 | 4;
const ANY = "any";
const STEP_TITLES: Record<Step, string> = {
  1: "Elige un servicio",
  2: "¿Con quién?",
  3: "Elige fecha y hora",
  4: "Tus datos",
};

interface Props {
  tenantSlug: string;
  tenantName: string;
  logoUrl?: string | null;
  catalog: BookingCatalog;
  days: DayOption[];
  /** Prefijo público del salón ("" o "/s/<slug>") para enlazar /privacidad y /terminos. */
  legalBase: string;
  /** Aviso de privacidad simplificado (el integral está en /privacidad). */
  privacySummary: string | null;
}

export function BookingFlow({ tenantSlug, tenantName, logoUrl, catalog, days, legalBase, privacySummary }: Props) {
  const [step, setStep] = useState<Step>(1);
  const [service, setService] = useState<PublicService | null>(null);
  const [staffChoice, setStaffChoice] = useState<string>(ANY);
  const [date, setDate] = useState(days[0]?.date ?? "");
  const [slots, setSlots] = useState<SlotOption[] | null>(null);
  const [slot, setSlot] = useState<SlotOption | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Extract<BookingResult, { ok: true }> | null>(null);
  const [pending, startTransition] = useTransition();
  // Datos recordados en este dispositivo (solo se usan en el paso 4, que nunca se renderiza en el servidor).
  const [saved, setSaved] = useState<SavedCustomer | null>(() => (typeof window === "undefined" ? null : loadSaved(tenantSlug)));
  const [formKey, setFormKey] = useState(0);
  const acceptedBefore = hasAcceptedCurrent(saved, privacySummary);

  const staffForService = useMemo(
    () => (service ? catalog.staff.filter((s) => s.serviceIds.includes(service.id)) : []),
    [catalog.staff, service],
  );
  const staffName = (id: string) => catalog.staff.find((s) => s.id === id)?.fullName ?? "";

  function loadSlots(nextDate: string, staff = staffChoice, svc = service) {
    if (!svc) return;
    setDate(nextDate);
    setSlot(null);
    setSlots(null);
    setError(null);
    startTransition(async () => {
      const res = await fetchSlots({
        serviceId: svc.id,
        staffId: staff === ANY ? null : staff,
        date: nextDate,
      });
      if (res.ok) setSlots(res.slots);
      else setError(res.error);
    });
  }

  function chooseService(svc: PublicService) {
    setService(svc);
    setStaffChoice(ANY);
    setStep(2);
  }

  function chooseStaff(id: string) {
    setStaffChoice(id);
    setStep(3);
    loadSlots(date, id);
  }

  function submit(form: FormData) {
    if (!service || !slot) return;
    setError(null);
    // Respaldo del atributo "required": el servidor y SQL lo exigen de todos modos.
    if (!acceptedBefore && form.get("accept") !== "on") {
      setError("Para reservar necesitas aceptar el aviso de privacidad y los términos de uso.");
      return;
    }
    const wantsReminders = REMINDER_OPT_IN_VISIBLE && form.get("reminders") === "on";
    if (wantsReminders && !String(form.get("email") ?? "").trim()) {
      setError("Escribe tu correo para recibir recordatorios.");
      return;
    }
    startTransition(async () => {
      const res = await createBooking({
        serviceId: service.id,
        staffId: staffChoice === ANY ? null : staffChoice,
        start: slot.start,
        customerName: String(form.get("name") ?? ""),
        customerPhone: String(form.get("phone") ?? ""),
        customerEmail: String(form.get("email") ?? ""),
        notes: String(form.get("notes") ?? ""),
        acceptedTerms: true,
        remindersEmail: wantsReminders,
      });
      if (res.ok) {
        if (form.get("remember") === "on") {
          const next: SavedCustomer = {
            name: String(form.get("name") ?? "").trim(),
            phone: String(form.get("phone") ?? "").trim(),
            email: String(form.get("email") ?? "").trim(),
            reminders: wantsReminders,
            consent: consentKey(privacySummary),
          };
          storeSaved(tenantSlug, next);
          setSaved(next);
        } else {
          clearSaved(tenantSlug);
          setSaved(null);
        }
        setResult(res);
        return;
      }
      setError(res.error);
      if (res.slotTaken) {
        setStep(3);
        loadSlots(date);
        setError(res.error);
      }
    });
  }

  function restart() {
    setResult(null);
    setService(null);
    setSlot(null);
    setSlots(null);
    setError(null);
    setDate(days[0]?.date ?? "");
    setStep(1);
  }

  if (result) {
    return <Confirmation tenantName={tenantName} result={result} onRestart={restart} />;
  }

  return (
    <div className="flex flex-1 flex-col">
      <header className="sticky top-0 z-10 border-b border-border bg-background/95 px-4 pb-3 pt-4 backdrop-blur">
        <div className="flex items-center gap-2">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setStep((s) => (s - 1) as Step);
              }}
              className="-ml-2 rounded-full p-2 hover:bg-muted"
              aria-label="Volver"
            >
              <ArrowLeft className="size-5" />
            </button>
          ) : null}
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- WebP ya optimizado (≤ 512 px)
            <img src={logoUrl} alt="" className="size-9 shrink-0 rounded-md object-contain" />
          ) : null}
          <div className="min-w-0">
            <p className="truncate text-sm text-muted-foreground">{tenantName}</p>
            <h1 className="text-lg font-semibold">{STEP_TITLES[step]}</h1>
          </div>
        </div>
        <ol className="mt-3 grid grid-cols-4 gap-1.5" aria-label={`Paso ${step} de 4`}>
          {[1, 2, 3, 4].map((n) => (
            <li key={n} className={cn("h-1.5 rounded-full", n <= step ? "bg-primary" : "bg-muted")} />
          ))}
        </ol>
      </header>

      <div className="flex-1 px-4 py-4">
        {step === 1 && <ServiceStep services={catalog.services} onChoose={chooseService} />}

        {step === 2 && service && (
          <div className="flex flex-col gap-2">
            <OptionCard
              icon={<Users className="size-5" />}
              title="Cualquiera disponible"
              subtitle="Te asignamos al primer especialista libre"
              onClick={() => chooseStaff(ANY)}
            />
            {staffForService.map((s) => (
              <OptionCard
                key={s.id}
                icon={<User className="size-5" />}
                title={s.fullName}
                onClick={() => chooseStaff(s.id)}
              />
            ))}
          </div>
        )}

        {step === 3 && service && (
          <div className="flex flex-col gap-4">
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="listbox" aria-label="Fecha">
              {days.map((d) => (
                <button
                  key={d.date}
                  type="button"
                  role="option"
                  aria-selected={d.date === date}
                  aria-label={d.longLabel}
                  onClick={() => loadSlots(d.date)}
                  className={cn(
                    "flex w-16 shrink-0 flex-col items-center rounded-lg border px-2 py-2 text-sm capitalize transition-colors",
                    d.date === date
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border hover:bg-muted",
                  )}
                >
                  <span className="text-xs">{d.weekday}</span>
                  <span className="text-lg font-semibold leading-tight">{d.day}</span>
                  <span className="text-xs">{d.month}</span>
                </button>
              ))}
            </div>

            {error && <ErrorNote message={error} />}

            {pending && !slots ? (
              <p className="py-8 text-center text-sm text-muted-foreground">Buscando horarios…</p>
            ) : slots && slots.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No hay horarios disponibles este día. Prueba con otra fecha.
              </p>
            ) : slots ? (
              <div className="grid grid-cols-3 gap-2">
                {slots.map((s) => (
                  <button
                    key={s.start}
                    type="button"
                    onClick={() => {
                      setSlot(s);
                      setError(null);
                      setStep(4);
                    }}
                    className="rounded-lg border border-border py-3 text-sm font-medium transition-colors hover:border-primary hover:bg-muted"
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        )}

        {step === 4 && service && slot && (
          <form key={formKey} action={submit} className="flex flex-col gap-4">
            <div className="rounded-lg bg-muted p-3 text-sm">
              <p className="font-medium">{service.name}</p>
              <p className="text-muted-foreground">
                {capitalizeFirst(days.find((d) => d.date === date)?.longLabel ?? "")}, {slot.label}
              </p>
              <p className="text-muted-foreground">
                {staffChoice === ANY
                  ? slot.staffIds.length === 1 && slot.staffIds[0]
                    ? `Con ${staffName(slot.staffIds[0])}`
                    : "Con el primer especialista disponible"
                  : `Con ${staffName(staffChoice)}`}
              </p>
              <p className="mt-1 font-medium">{formatPrice(service.price)}</p>
            </div>

            <Field label="Nombre" name="name" autoComplete="name" defaultValue={saved?.name} required minLength={2} maxLength={120} />
            <Field
              label="Teléfono (WhatsApp)"
              name="phone"
              defaultValue={saved?.phone}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="10 dígitos"
              required
              pattern="[0-9 +\(\)\-]{10,20}"
            />
            <Field label="Correo (opcional)" name="email" defaultValue={saved?.email} type="email" autoComplete="email" maxLength={255} />
            <label className="flex flex-col gap-1 text-sm font-medium">
              Notas (opcional)
              <span className="text-xs font-normal text-muted-foreground">Preferencias para tu cita. No escribas datos de salud.</span>
              <textarea
                name="notes"
                maxLength={500}
                rows={2}
                className="rounded-md border border-input bg-background px-3 py-2 text-base font-normal outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </label>

            <div className="flex flex-col gap-2 rounded-lg border border-border p-3 text-sm">
              {privacySummary ? <p className="text-xs text-muted-foreground">{privacySummary}</p> : null}
              {acceptedBefore ? (
                <p className="text-xs text-muted-foreground">
                  Ya aceptaste en este dispositivo el{" "}
                  <a href={`${legalBase}/privacidad`} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
                    aviso de privacidad
                  </a>{" "}
                  y los{" "}
                  <a href={`${legalBase}/terminos`} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
                    términos de uso
                  </a>{" "}
                  vigentes. Al confirmar, se registra de nuevo tu aceptación.
                </p>
              ) : (
                <label className="flex items-start gap-2">
                  <input type="checkbox" name="accept" required className="mt-0.5 size-4 shrink-0 accent-primary" />
                  <span>
                    He leído el{" "}
                    <a href={`${legalBase}/privacidad`} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
                      aviso de privacidad
                    </a>{" "}
                    y los{" "}
                    <a href={`${legalBase}/terminos`} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
                      términos de uso
                    </a>{" "}
                    y los acepto.
                  </span>
                </label>
              )}
              {REMINDER_OPT_IN_VISIBLE ? (
                <label className="flex items-start gap-2">
                  <input type="checkbox" name="reminders" defaultChecked={saved?.reminders} className="mt-0.5 size-4 shrink-0 accent-primary" />
                  <span>Quiero recibir un recordatorio de mi cita por correo (opcional).</span>
                </label>
              ) : null}
            </div>

            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="remember" defaultChecked={saved !== null} className="mt-0.5 size-4 shrink-0 accent-primary" />
              <span>
                Recordar mis datos en este dispositivo
                <span className="block text-xs text-muted-foreground">
                  Se guardan solo en tu navegador (nombre, teléfono, correo y tu aceptación del aviso) para no volver a escribirlos.
                </span>
              </span>
            </label>
            {saved ? (
              <button
                type="button"
                onClick={() => {
                  clearSaved(tenantSlug);
                  setSaved(null);
                  setFormKey((k) => k + 1);
                }}
                className="self-start text-xs text-muted-foreground underline underline-offset-2"
              >
                Borrar mis datos guardados
              </button>
            ) : null}

            {error && <ErrorNote message={error} />}

            <Button type="submit" size="lg" disabled={pending} className="w-full">
              {pending ? "Reservando…" : "Confirmar reserva"}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}

function ServiceStep({
  services,
  onChoose,
}: {
  services: PublicService[];
  onChoose: (s: PublicService) => void;
}) {
  const categories = useMemo(
    () => [...new Set(services.map((s) => s.category).filter((c): c is string => !!c))].sort(),
    [services],
  );
  const [category, setCategory] = useState<string | null>(null);
  const visible = category ? services.filter((s) => s.category === category) : services;

  if (services.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        Este salón todavía no tiene servicios disponibles en línea.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {categories.length > 1 && (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {[null, ...categories].map((c) => (
            <button
              key={c ?? "all"}
              type="button"
              onClick={() => setCategory(c)}
              className={cn(
                "shrink-0 rounded-full border px-3 py-1.5 text-sm transition-colors",
                category === c ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted",
              )}
            >
              {c ?? "Todos"}
            </button>
          ))}
        </div>
      )}
      {visible.map((s) => (
        <button
          key={s.id}
          type="button"
          onClick={() => onChoose(s)}
          className="flex items-start justify-between gap-3 rounded-lg border border-border p-4 text-left transition-colors hover:border-primary hover:bg-muted"
        >
          <span className="min-w-0">
            <span className="block font-medium">{s.name}</span>
            {s.description && (
              <span className="mt-0.5 line-clamp-2 block text-sm text-muted-foreground">{s.description}</span>
            )}
            <span className="mt-1 flex items-center gap-1 text-sm text-muted-foreground">
              <Clock className="size-3.5" /> {formatDuration(s.durationMinutes)}
            </span>
          </span>
          <span className="shrink-0 font-semibold">{formatPrice(s.price)}</span>
        </button>
      ))}
    </div>
  );
}

function OptionCard({
  icon,
  title,
  subtitle,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-3 rounded-lg border border-border p-4 text-left transition-colors hover:border-primary hover:bg-muted"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted">{icon}</span>
      <span>
        <span className="block font-medium">{title}</span>
        {subtitle && <span className="block text-sm text-muted-foreground">{subtitle}</span>}
      </span>
    </button>
  );
}

function Field({ label, ...props }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex flex-col gap-1 text-sm font-medium">
      {label}
      <input
        {...props}
        className="h-11 rounded-md border border-input bg-background px-3 text-base font-normal outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
    </label>
  );
}

function capitalizeFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function ErrorNote({ message }: { message: string }) {
  return (
    <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
      {message}
    </p>
  );
}

function Confirmation({
  tenantName,
  result,
  onRestart,
}: {
  tenantName: string;
  result: Extract<BookingResult, { ok: true }>;
  onRestart: () => void;
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-5 p-6 text-center">
      <span className="flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground">
        <Check className="size-7" />
      </span>
      <div>
        <h1 className="text-xl font-semibold">¡Reserva recibida!</h1>
        <p className="mt-1 text-sm text-muted-foreground">{tenantName} confirmará tu cita.</p>
      </div>
      <div className="w-full rounded-lg bg-muted p-4 text-left text-sm">
        <p className="font-medium">{result.serviceName}</p>
        <p className="text-muted-foreground">{capitalizeFirst(result.when)}</p>
        <p className="text-muted-foreground">Con {result.staffName}</p>
        <p className="mt-1 font-medium">{result.price}</p>
      </div>
      {result.whatsappUrl && (
        <Button asChild size="lg" className="w-full">
          <a href={result.whatsappUrl} target="_blank" rel="noopener noreferrer">
            <MessageCircle /> Enviar resumen por WhatsApp
          </a>
        </Button>
      )}
      <Button variant="outline" size="lg" className="w-full" onClick={onRestart}>
        Hacer otra reserva
      </Button>
    </div>
  );
}
