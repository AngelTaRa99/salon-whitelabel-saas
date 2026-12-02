import { describe, expect, it } from "vitest";

import { buildThemeCss, readableForeground } from "../theme";

describe("theme", () => {
  it("elige texto legible según el fondo", () => {
    expect(readableForeground("#000000")).toBe("#ffffff");
    expect(readableForeground("#ffffff")).toBe("#000000");
    expect(readableForeground("#4f46e5")).toBe("#ffffff");
  });

  it("genera las variables CSS del tenant", () => {
    const css = buildThemeCss({ primary: "#E11D48", secondary: "#fff1f2", accent: "#4f46e5" });
    expect(css).toContain("--primary-color:#e11d48;");
    expect(css).toContain("--secondary-color:#fff1f2;");
    expect(css).toContain("--accent-color:#4f46e5;");
  });

  it("descarta valores no hex para evitar inyección de CSS", () => {
    const css = buildThemeCss({ primary: "red;}body{display:none", secondary: "#ffffff", accent: "#4f46e5" });
    expect(css).not.toContain("display:none");
    expect(css).toContain("--primary-color:#000000;");
  });
});
