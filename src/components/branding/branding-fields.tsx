"use client";

import { ImagePlus, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { formatBytes, ImageRejected, optimizeImage } from "@/lib/branding/client";
import { DEFAULT_BRAND_COLORS, contrastRatio, readableForeground } from "@/lib/tenant/theme";
import type { BrandColors } from "@/lib/tenant/types";
import { cn } from "@/lib/utils";

const HEX = /^#[0-9a-f]{6}$/i;

const PRESETS: { name: string; colors: BrandColors }[] = [
  { name: "Rosa", colors: { primary: "#be185d", secondary: "#fdf2f8", accent: "#7c3aed" } },
  { name: "Barbería", colors: { primary: "#111827", secondary: "#f3f4f6", accent: "#b45309" } },
  { name: "Océano", colors: { primary: "#0e7490", secondary: "#ecfeff", accent: "#f59e0b" } },
  { name: "Bosque", colors: { primary: "#166534", secondary: "#f0fdf4", accent: "#a16207" } },
  { name: "Vino", colors: { primary: "#881337", secondary: "#fff1f2", accent: "#0f766e" } },
  { name: "Lavanda", colors: { primary: "#6d28d9", secondary: "#f5f3ff", accent: "#db2777" } },
];

const COLOR_FIELDS = [
  { key: "primary", label: "Principal", hint: "Botones, menú y pasos de reserva." },
  { key: "secondary", label: "Secundario", hint: "Fondos suaves y etiquetas." },
  { key: "accent", label: "Acento", hint: "Detalles, precios y enfoque." },
] as const;

type ColorKey = (typeof COLOR_FIELDS)[number]["key"];

interface Props {
  salonName: string;
  colors: BrandColors;
  logoUrl: string | null;
}

/** Campos de marca: logo (con optimización previa), colores y vista previa en vivo. */
export function BrandingFields({ salonName, colors: initial, logoUrl }: Props) {
  const [colors, setColors] = useState<BrandColors>(initial);
  const [pickedUrl, setPickedUrl] = useState<string | null>(null);
  const [removeLogo, setRemoveLogo] = useState(false);
  const [note, setNote] = useState<{ kind: "info" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const fileId = useId();

  useEffect(() => () => {
    if (pickedUrl) URL.revokeObjectURL(pickedUrl);
  }, [pickedUrl]);

  const shownLogo = pickedUrl ?? (removeLogo ? null : logoUrl);

  function clearPick() {
    if (fileRef.current) fileRef.current.value = "";
    setPickedUrl(null);
  }

  async function onPick(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setBusy(true);
    setNote(null);
    try {
      const out = await optimizeImage(file);
      const transfer = new DataTransfer();
      transfer.items.add(out.file);
      input.files = transfer.files; // el formulario enviará la versión ya optimizada
      setPickedUrl(URL.createObjectURL(out.file));
      setRemoveLogo(false);
      const saved = out.beforeBytes > out.afterBytes ? ` (ahorramos ${Math.round((1 - out.afterBytes / out.beforeBytes) * 100)} %)` : "";
      setNote({ kind: "info", text: `${formatBytes(out.beforeBytes)} → ${formatBytes(out.afterBytes)}${saved}. Se optimizará de nuevo al guardar.` });
    } catch (error) {
      clearPick();
      setNote({ kind: "error", text: error instanceof ImageRejected ? error.message : "No pudimos leer esa imagen." });
    } finally {
      setBusy(false);
    }
  }

  function setColor(key: ColorKey, value: string) {
    setColors((c) => ({ ...c, [key]: value }));
  }

  const valid = (v: string) => HEX.test(v);
  const safe: BrandColors = {
    primary: valid(colors.primary) ? colors.primary : DEFAULT_BRAND_COLORS.primary,
    secondary: valid(colors.secondary) ? colors.secondary : DEFAULT_BRAND_COLORS.secondary,
    accent: valid(colors.accent) ? colors.accent : DEFAULT_BRAND_COLORS.accent,
  };
  const pale = contrastRatio(safe.primary, "#ffffff") < 1.5;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_17rem]">
      <div className="flex flex-col gap-6">
        <section aria-labelledby="logo-title" className="flex flex-col gap-3">
          <div>
            <h2 id="logo-title" className="text-base font-semibold">Logo</h2>
            <p className="text-sm text-muted-foreground">PNG, JPG o WebP. Lo reducimos y comprimimos solos; no necesitas editarlo.</p>
          </div>
          <div className="flex items-center gap-4">
            <div
              className="grid size-24 shrink-0 place-items-center overflow-hidden rounded-xl border border-border bg-[length:12px_12px] bg-[linear-gradient(45deg,#f4f4f5_25%,transparent_25%,transparent_75%,#f4f4f5_75%),linear-gradient(45deg,#f4f4f5_25%,#fff_25%,#fff_75%,#f4f4f5_75%)] bg-[position:0_0,6px_6px]"
              aria-hidden
            >
              {shownLogo ? (
                // eslint-disable-next-line @next/next/no-img-element -- ya viene optimizado (WebP ≤ 512 px)
                <img src={shownLogo} alt="" className="size-full object-contain p-1.5" />
              ) : (
                <ImagePlus className="size-7 text-muted-foreground" />
              )}
            </div>
            <div className="flex flex-col items-start gap-2">
              <input
                ref={fileRef}
                id={fileId}
                name="logo"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={onPick}
                className="sr-only"
              />
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => fileRef.current?.click()}>
                  <ImagePlus aria-hidden /> {busy ? "Procesando…" : shownLogo ? "Cambiar logo" : "Subir logo"}
                </Button>
                {shownLogo ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-rose-700 hover:bg-rose-50 hover:text-rose-800"
                    onClick={() => {
                      clearPick();
                      setRemoveLogo(true);
                      setNote(null);
                    }}
                  >
                    <Trash2 aria-hidden /> Quitar
                  </Button>
                ) : null}
              </div>
              {removeLogo ? <p className="text-xs text-muted-foreground">Se quitará el logo al guardar.</p> : null}
              {note ? (
                <p role={note.kind === "error" ? "alert" : "status"} className={cn("text-xs", note.kind === "error" ? "text-rose-700" : "text-muted-foreground")}>
                  {note.text}
                </p>
              ) : null}
            </div>
          </div>
          <input type="hidden" name="remove_logo" value={removeLogo ? "true" : "false"} />
        </section>

        <section aria-labelledby="colors-title" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 id="colors-title" className="text-base font-semibold">Colores</h2>
              <p className="text-sm text-muted-foreground">Elige una paleta o ajusta cada color. El texto se adapta solo para leerse bien.</p>
            </div>
            <Button type="button" variant="ghost" size="sm" onClick={() => setColors(DEFAULT_BRAND_COLORS)}>
              <RotateCcw aria-hidden /> Restablecer
            </Button>
          </div>

          <div className="flex flex-wrap gap-2" role="group" aria-label="Paletas sugeridas">
            {PRESETS.map((p) => {
              const active = (["primary", "secondary", "accent"] as const).every((k) => colors[k].toLowerCase() === p.colors[k]);
              return (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => setColors(p.colors)}
                  aria-pressed={active}
                  className={cn(
                    "flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-muted",
                    active ? "border-foreground bg-muted" : "border-border",
                  )}
                >
                  <span className="flex -space-x-1" aria-hidden>
                    {(["primary", "secondary", "accent"] as const).map((k) => (
                      <span key={k} className="size-4 rounded-full border border-black/10" style={{ background: p.colors[k] }} />
                    ))}
                  </span>
                  {p.name}
                </button>
              );
            })}
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            {COLOR_FIELDS.map(({ key, label, hint }) => {
              const bad = !valid(colors[key]);
              return (
                <Field key={key} label={label} htmlFor={`color-${key}`} hint={bad ? "Usa un hex de 6 dígitos, como #be185d." : hint}>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      aria-label={`Selector de color ${label.toLowerCase()}`}
                      value={safe[key]}
                      onChange={(e) => setColor(key, e.target.value)}
                      className="size-10 shrink-0 cursor-pointer rounded-md border border-input bg-background p-1"
                    />
                    <Input
                      id={`color-${key}`}
                      name={key}
                      value={colors[key]}
                      onChange={(e) => setColor(key, e.target.value.trim())}
                      maxLength={7}
                      spellCheck={false}
                      autoComplete="off"
                      aria-invalid={bad}
                      className={cn("font-mono uppercase", bad && "border-rose-400")}
                    />
                  </div>
                </Field>
              );
            })}
          </div>
          {pale ? (
            <p role="status" className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
              El color principal es casi blanco: los botones y el menú se verán pálidos. Prueba uno más oscuro.
            </p>
          ) : null}
        </section>
      </div>

      <aside aria-label="Vista previa" className="lg:sticky lg:top-24 lg:self-start">
        <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Vista previa</p>
        <Card className="overflow-hidden p-0">
          <div className="flex items-center gap-2 border-b border-border px-3 py-2.5">
            {shownLogo ? (
              // eslint-disable-next-line @next/next/no-img-element -- vista previa local
              <img src={shownLogo} alt="" className="size-8 rounded object-contain" />
            ) : (
              <span className="inline-block size-3 rounded-full" style={{ background: safe.primary }} aria-hidden />
            )}
            <span className="truncate text-sm font-semibold">{salonName}</span>
          </div>
          <div className="flex flex-col gap-3 p-3">
            <div className="grid grid-cols-4 gap-1" aria-hidden>
              {[1, 2, 3, 4].map((n) => (
                <span key={n} className="h-1.5 rounded-full" style={{ background: n <= 2 ? safe.primary : "#e4e4e7" }} />
              ))}
            </div>
            <div className="rounded-lg border p-3" style={{ background: safe.secondary, color: readableForeground(safe.secondary) }}>
              <p className="text-sm font-medium">Corte de cabello</p>
              <p className="text-xs opacity-70">45 min</p>
              <p className="mt-1 text-sm font-semibold" style={{ color: safe.accent }}>$250.00</p>
            </div>
            <span
              className="inline-flex h-10 items-center justify-center rounded-md text-sm font-medium"
              style={{ background: safe.primary, color: readableForeground(safe.primary) }}
            >
              Reservar
            </span>
          </div>
        </Card>
      </aside>
    </div>
  );
}
