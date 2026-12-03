import { randomBytes } from "node:crypto";
import { crc32 } from "node:zlib";

import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { detectFormat, processLogo } from "../image";
import { MAX_UPLOAD_BYTES, OUTPUT_MAX_BYTES } from "../limits";

const solid = (w: number, h: number, channels: 3 | 4 = 3) =>
  sharp({ create: { width: w, height: h, channels, background: { r: 190, g: 24, b: 93, ...(channels === 4 ? { alpha: 0.5 } : {}) } } });

const png = (w = 200, h = 100) => solid(w, h).png().toBuffer();
const text = (s: string) => Buffer.from(s, "utf8");

const le24 = (n: number) => Buffer.from([n & 255, (n >> 8) & 255, (n >> 16) & 255]);
const le32 = (n: number) => {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n);
  return b;
};
const chunk = (fourcc: string, data: Buffer) =>
  Buffer.concat([text(fourcc), le32(data.length), data, data.length % 2 ? Buffer.alloc(1) : Buffer.alloc(0)]);

/** WebP animado de 2 cuadros armado a mano (sharp no lo genera desde cuadros sueltos). */
async function animatedWebp(): Promise<Buffer> {
  const still = await solid(64, 64).webp({ lossless: true }).toBuffer();
  const frameChunk = still.subarray(12); // VP8L (WebP simple: el primer chunk es el cuadro)
  const anmf = chunk("ANMF", Buffer.concat([le24(0), le24(0), le24(63), le24(63), le24(100), Buffer.from([0]), frameChunk]));
  const vp8x = chunk("VP8X", Buffer.concat([Buffer.from([0x02, 0, 0, 0]), le24(63), le24(63)]));
  const anim = chunk("ANIM", Buffer.concat([le32(0), Buffer.from([0, 0])]));
  const body = Buffer.concat([text("WEBP"), vp8x, anim, anmf, anmf]);
  return Buffer.concat([text("RIFF"), le32(body.length), body]);
}

/** Inserta un chunk tEXt (con CRC) antes de IEND en un PNG. */
function pngWithText(pngBuf: Buffer, keyword: string, value: string): Buffer {
  const data = Buffer.concat([text(keyword), Buffer.from([0]), text(value)]);
  const type = text("tEXt");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([type, data])) >>> 0);
  const full = Buffer.concat([le32BE(data.length), type, data, crc]);
  const iend = pngBuf.length - 12;
  return Buffer.concat([pngBuf.subarray(0, iend), full, pngBuf.subarray(iend)]);
}
const le32BE = (n: number) => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
};

/** Comprueba que lo guardado es un WebP "limpio": RIFF cuyo tamaño declarado cubre todo el archivo. */
function expectPureWebp(buf: Buffer) {
  expect(buf.subarray(0, 4).toString("latin1")).toBe("RIFF");
  expect(buf.subarray(8, 12).toString("latin1")).toBe("WEBP");
  expect(buf.readUInt32LE(4) + 8).toBe(buf.length);
}

describe("processLogo: imágenes válidas", () => {
  it("convierte PNG, JPEG y WebP a WebP y reduce a máx. 512 px", async () => {
    const inputs = [
      await solid(2000, 1000).png().toBuffer(),
      await solid(1500, 1500).jpeg().toBuffer(),
      await solid(900, 600).webp().toBuffer(),
    ];
    for (const input of inputs) {
      const r = await processLogo(input);
      if (!r.ok) throw new Error(`debía aceptarse: ${r.code}`);
      expectPureWebp(r.bytes);
      expect(Math.max(r.width, r.height)).toBeLessThanOrEqual(512);
      expect(r.bytes.length).toBeLessThanOrEqual(OUTPUT_MAX_BYTES);
      expect((await sharp(r.bytes).metadata()).format).toBe("webp");
    }
  });

  it("no agranda imágenes pequeñas y conserva la transparencia", async () => {
    const r = await processLogo(await solid(64, 48, 4).png().toBuffer());
    if (!r.ok) throw new Error(r.code);
    expect([r.width, r.height]).toEqual([64, 48]);
    expect((await sharp(r.bytes).metadata()).hasAlpha).toBe(true);
  });

  it("una imagen enorme en peso queda debajo del tope del bucket (256 KB)", async () => {
    // Ruido aleatorio: el peor caso para la compresión.
    const noise = await sharp(randomBytes(1000 * 1000 * 3), { raw: { width: 1000, height: 1000, channels: 3 } }).png({ compressionLevel: 9 }).toBuffer();
    expect(noise.length).toBeLessThanOrEqual(MAX_UPLOAD_BYTES);
    const r = await processLogo(noise);
    if (!r.ok) throw new Error(r.code);
    expect(r.bytes.length).toBeLessThanOrEqual(OUTPUT_MAX_BYTES);
    expect(r.bytes.length).toBeLessThan(256 * 1024);
  });

  it("aplica la orientación EXIF antes de descartarla", async () => {
    const tall = await solid(300, 100).jpeg().withMetadata({ orientation: 6 }).toBuffer();
    const r = await processLogo(tall);
    if (!r.ok) throw new Error(r.code);
    expect([r.width, r.height]).toEqual([100, 300]);
  });
});

describe("processLogo: archivos maliciosos o inválidos", () => {
  const rejects = async (input: Uint8Array, code: string) => {
    const r = await processLogo(input);
    expect(r).toEqual({ ok: false, code });
  };

  it("rechaza SVG (puede llevar <script>) aunque el nombre diga .png", async () => {
    await rejects(text('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(1)</script></svg>'), "UNSUPPORTED_TYPE");
    await rejects(text('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"/>'), "UNSUPPORTED_TYPE");
  });

  it("rechaza HTML, JavaScript, PHP y scripts de shell", async () => {
    await rejects(text("<!DOCTYPE html><html><script>alert(1)</script></html>"), "UNSUPPORTED_TYPE");
    await rejects(text("alert(document.cookie)"), "UNSUPPORTED_TYPE");
    await rejects(text("<?php system($_GET['c']); ?>"), "UNSUPPORTED_TYPE");
    await rejects(text("#!/bin/sh\nrm -rf /"), "UNSUPPORTED_TYPE");
  });

  it("rechaza GIF (incluido el truco 'GIF89a' + PHP), PDF, ZIP y ejecutables", async () => {
    await rejects(text("GIF89a<?php system($_GET['c']); ?>"), "UNSUPPORTED_TYPE");
    await rejects(text("%PDF-1.7 ..."), "UNSUPPORTED_TYPE");
    await rejects(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0]), "UNSUPPORTED_TYPE"); // ZIP
    await rejects(Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03]), "UNSUPPORTED_TYPE"); // EXE
    await rejects(Buffer.from([0x7f, 0x45, 0x4c, 0x46]), "UNSUPPORTED_TYPE"); // ELF
  });

  it("rechaza archivos vacíos y demasiado pesados", async () => {
    await rejects(new Uint8Array(0), "EMPTY");
    const big = Buffer.concat([await png(), Buffer.alloc(MAX_UPLOAD_BYTES)]);
    await rejects(big, "TOO_LARGE");
  });

  it("rechaza firma de PNG con contenido que no es una imagen", async () => {
    const fake = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), text("<script>alert(1)</script>")]);
    await rejects(fake, "INVALID_IMAGE");
    const jpegFake = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), randomBytes(200)]);
    await rejects(jpegFake, "INVALID_IMAGE");
  });

  it("rechaza imágenes truncadas o corruptas", async () => {
    const good = await png(400, 400);
    await rejects(good.subarray(0, Math.floor(good.length / 2)), "INVALID_IMAGE");
  });

  it("rechaza si la firma dice una cosa y el contenido otra (JPEG con firma de PNG)", async () => {
    const jpeg = await solid(100, 100).jpeg().toBuffer();
    const mislabeled = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), jpeg]);
    await rejects(mislabeled, "INVALID_IMAGE");
  });

  it("rechaza 'bombas de descompresión': pocos KB que se expanden a decenas de millones de píxeles", async () => {
    const bomb = await sharp({ create: { width: 6000, height: 6000, channels: 3, background: "#fff" } }).png({ compressionLevel: 9 }).toBuffer();
    expect(bomb.length).toBeLessThan(MAX_UPLOAD_BYTES); // pasa el filtro de peso...
    await rejects(bomb, "TOO_MANY_PIXELS"); // ...pero no el de píxeles
  });

  it("rechaza logos diminutos", async () => {
    await rejects(await png(8, 8), "TOO_SMALL");
  });

  it("rechaza imágenes animadas (WebP con cuadros ANMF)", async () => {
    const animated = await animatedWebp();
    expect(animated.includes(text("ANIM"))).toBe(true); // de verdad es animado
    expect((await sharp(animated, { pages: -1 }).metadata()).pages).toBe(2);
    await rejects(animated, "ANIMATED");
  });
});

describe("processLogo: lo que se guarda lo genera el servidor (sanitización)", () => {
  it("descarta EXIF, GPS y comentarios del JPEG", async () => {
    const jpeg = await solid(300, 300)
      .jpeg()
      .withExif({ IFD0: { Copyright: "SECRETO-GPS-12345", ImageDescription: "<script>alert(1)</script>" } })
      .toBuffer();
    expect(jpeg.includes(text("SECRETO-GPS-12345"))).toBe(true); // el original sí los trae
    const r = await processLogo(jpeg);
    if (!r.ok) throw new Error(r.code);
    expect(r.bytes.includes(text("SECRETO-GPS-12345"))).toBe(false);
    expect(r.bytes.includes(text("<script"))).toBe(false);
    const meta = await sharp(r.bytes).metadata();
    expect(meta.exif).toBeUndefined();
    expect(meta.xmp).toBeUndefined();
  });

  it("elimina cargas pegadas al final de un PNG válido (polyglot)", async () => {
    const payload = text("<script>alert('xss')</script><?php system($_GET['c']); ?>");
    const polyglot = Buffer.concat([await png(300, 300), payload]);
    expect(polyglot.includes(payload)).toBe(true);
    const r = await processLogo(polyglot);
    if (!r.ok) throw new Error(r.code);
    expect(r.bytes.includes(text("<script"))).toBe(false);
    expect(r.bytes.includes(text("<?php"))).toBe(false);
    expectPureWebp(r.bytes);
  });

  it("elimina chunks de texto (tEXt) de un PNG", async () => {
    const withText = pngWithText(await png(300, 300), "Comment", "<script>alert(1)</script>");
    expect(withText.includes(text("<script"))).toBe(true); // el original sí lo trae
    expect((await sharp(withText).metadata()).format).toBe("png"); // y sigue siendo un PNG válido
    const r = await processLogo(withText);
    if (!r.ok) throw new Error(r.code);
    expect(r.bytes.includes(text("<script"))).toBe(false);
  });

  it("detectFormat usa la firma real, no la extensión", async () => {
    expect(detectFormat(await png())).toBe("png");
    expect(detectFormat(await solid(10, 10).jpeg().toBuffer())).toBe("jpeg");
    expect(detectFormat(await solid(10, 10).webp().toBuffer())).toBe("webp");
    expect(detectFormat(text("<svg/>"))).toBeNull();
    expect(detectFormat(text("GIF89a"))).toBeNull();
  });
});
