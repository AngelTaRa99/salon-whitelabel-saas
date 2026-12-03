import { afterEach, describe, expect, it } from "vitest";

import { consentInput } from "../consent";
import { legalInfoComplete, platformName, privacyNotice, privacyNoticeShort, responsibleName, serviceTerms, termsOfUse } from "../templates";
import type { LegalDoc, LegalInfo } from "../types";
import { LEGAL_VERSION, REMINDER_OPT_IN_VISIBLE } from "../version";

const full: LegalInfo = {
  salonName: "Estética Luna",
  legalName: "Ana Pérez García",
  legalAddress: "Calle Sol 12, Col. Centro, Hermosillo, Son. 83000",
  contactEmail: "privacidad@luna.mx",
};
const empty: LegalInfo = { salonName: "Estética Luna", legalName: null, legalAddress: null, contactEmail: null };

function flat(doc: LegalDoc): string {
  return [doc.title, ...doc.sections.flatMap((s) => [s.heading, ...(s.paragraphs ?? []), ...(s.items ?? [])])].join("\n");
}

afterEach(() => {
  delete process.env.PLATFORM_LEGAL_NAME;
});

describe("aviso de privacidad", () => {
  it("nombra al responsable, su domicilio y su correo de privacidad", () => {
    const text = flat(privacyNotice(full));
    expect(text).toContain("Ana Pérez García");
    expect(text).toContain("Calle Sol 12");
    expect(text).toContain("privacidad@luna.mx");
  });

  it("cubre lo que exige la ley: datos, finalidades separadas, ARCO, conservación y autoridad", () => {
    const text = flat(privacyNotice(full));
    for (const needle of ["datos personales", "Finalidades necesarias", "con tu autorización", "acceso", "rectificación", "cancelación", "oposición", "conservamos", "Secretaría Anticorrupción y Buen Gobierno"]) {
      expect(text.toLowerCase()).toContain(needle.toLowerCase());
    }
  });

  it("sin datos legales usa el nombre del salón y nunca imprime null/undefined", () => {
    const text = flat(privacyNotice(empty));
    expect(text).toContain("Estética Luna");
    expect(text).not.toMatch(/undefined|null|\[object/);
  });

  it("lleva la versión vigente", () => {
    expect(privacyNotice(full).version).toBe(LEGAL_VERSION);
    expect(termsOfUse(full).version).toBe(LEGAL_VERSION);
    expect(serviceTerms().version).toBe(LEGAL_VERSION);
  });

  it("el aviso corto menciona al responsable y el correo, y no promete nada de más", () => {
    const short = privacyNoticeShort(full);
    expect(short).toContain("Ana Pérez García");
    expect(short).toContain("privacidad@luna.mx");
    expect(privacyNoticeShort(empty)).not.toMatch(/undefined|null/);
  });
});

describe("términos", () => {
  it("los términos de uso nombran al salón y distinguen salón de plataforma", () => {
    const text = flat(termsOfUse(full));
    expect(text).toContain("Ana Pérez García");
    expect(text.toLowerCase()).toContain("plataforma");
  });

  it("los términos del servicio fijan los roles de responsable y encargada", () => {
    const text = flat(serviceTerms()).toLowerCase();
    expect(text).toContain("responsable");
    expect(text).toContain("encargada");
  });

  it("el operador de la plataforma sale de PLATFORM_LEGAL_NAME o de un texto neutro", () => {
    expect(platformName()).toBe("el operador de la plataforma de reservas");
    process.env.PLATFORM_LEGAL_NAME = "  Angel Tapia  ";
    expect(platformName()).toBe("Angel Tapia");
    expect(flat(serviceTerms())).toContain("Angel Tapia");
  });
});

describe("datos legales", () => {
  it("el responsable es la razón social o, si falta, el nombre del salón", () => {
    expect(responsibleName(full)).toBe("Ana Pérez García");
    expect(responsibleName({ ...full, legalName: "   " })).toBe("Estética Luna");
  });

  it("están completos solo con nombre, domicilio y correo", () => {
    expect(legalInfoComplete(full)).toBe(true);
    expect(legalInfoComplete(empty)).toBe(false);
    expect(legalInfoComplete({ ...full, contactEmail: " " })).toBe(false);
  });
});

describe("consentimiento al reservar", () => {
  it("exige aceptar los términos: false, ausente o texto no pasan", () => {
    expect(consentInput.safeParse({ acceptedTerms: true }).success).toBe(true);
    expect(consentInput.safeParse({ acceptedTerms: false }).success).toBe(false);
    expect(consentInput.safeParse({}).success).toBe(false);
    expect(consentInput.safeParse({ acceptedTerms: "true" }).success).toBe(false);
  });

  it("los recordatorios son opcionales y por defecto no", () => {
    expect(consentInput.parse({ acceptedTerms: true }).remindersEmail).toBe(false);
    expect(consentInput.parse({ acceptedTerms: true, remindersEmail: true }).remindersEmail).toBe(true);
  });

  it("la casilla de recordatorios sigue oculta hasta que exista el envío (Sprint 10)", () => {
    expect(REMINDER_OPT_IN_VISIBLE).toBe(false);
  });
});
