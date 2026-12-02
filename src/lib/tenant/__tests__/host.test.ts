import { describe, expect, it } from "vitest";

import { parseHost } from "../host";

const ROOT = "midominio.com";

describe("parseHost", () => {
  it("trata el dominio raíz y www como plataforma", () => {
    expect(parseHost("midominio.com", ROOT)).toEqual({ kind: "platform" });
    expect(parseHost("www.midominio.com", ROOT)).toEqual({ kind: "platform" });
    expect(parseHost(null, ROOT)).toEqual({ kind: "platform" });
  });

  it("extrae el slug de un subdominio e ignora puerto y mayúsculas", () => {
    expect(parseHost("Salon-Demo.midominio.com:443", ROOT)).toEqual({ kind: "slug", slug: "salon-demo" });
  });

  it("no considera tenants los subdominios reservados", () => {
    for (const sub of ["admin", "api", "app", "superadmin"]) {
      expect(parseHost(`${sub}.midominio.com`, ROOT)).toEqual({ kind: "platform" });
    }
  });

  it("no acepta subdominios anidados como slug", () => {
    expect(parseHost("a.b.midominio.com", ROOT)).toEqual({ kind: "custom_domain", domain: "a.b.midominio.com" });
  });

  it("trata cualquier otro host como dominio propio", () => {
    expect(parseHost("www.minegocio.mx", ROOT)).toEqual({ kind: "custom_domain", domain: "www.minegocio.mx" });
  });

  it("funciona en desarrollo con localhost", () => {
    expect(parseHost("localhost:3000", "localhost:3000")).toEqual({ kind: "platform" });
    expect(parseHost("demo.localhost:3000", "localhost:3000")).toEqual({ kind: "slug", slug: "demo" });
  });

  it("ignora IPs y previews de Vercel", () => {
    expect(parseHost("127.0.0.1:3000", ROOT)).toEqual({ kind: "platform" });
    expect(parseHost("proyecto-abc.vercel.app", ROOT)).toEqual({ kind: "platform" });
  });
});
