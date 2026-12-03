import { ACCEPTED_TYPES, MAX_UPLOAD_BYTES } from "./limits";

/** Lado máximo que se envía al servidor: el doble del final (512 px) para no perder nitidez. */
const CLIENT_MAX_SIDE = 1024;

export interface OptimizedImage {
  file: File;
  beforeBytes: number;
  afterBytes: number;
}

export class ImageRejected extends Error {}

/**
 * Reduce la imagen EN EL NAVEGADOR antes de enviarla (ahorra datos del celular y evita
 * el límite de 4 MB). Es solo una comodidad: el servidor vuelve a validar y a
 * re-codificar todo, así que saltarse este paso no abre ninguna puerta.
 */
export async function optimizeImage(file: File): Promise<OptimizedImage> {
  if (!(ACCEPTED_TYPES as readonly string[]).includes(file.type)) {
    throw new ImageRejected("Formato no permitido. Sube una imagen PNG, JPG o WebP.");
  }
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, CLIENT_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.85));
    if (blob && blob.type === "image/webp" && (blob.size < file.size || file.size > MAX_UPLOAD_BYTES)) {
      return { file: new File([blob], "logo.webp", { type: "image/webp" }), beforeBytes: file.size, afterBytes: blob.size };
    }
  } catch {
    // El navegador no pudo leerla: se manda tal cual y el servidor decide.
  }
  if (file.size > MAX_UPLOAD_BYTES) throw new ImageRejected("La imagen pesa más de 4 MB y no pudimos reducirla. Elige otra.");
  return { file, beforeBytes: file.size, afterBytes: file.size };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
