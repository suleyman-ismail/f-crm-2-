/**
 * Client-side automatic photo compression before uploading to Google Drive.
 * Only optimizes large raster photos (JPG/PNG/WEBP > 350 KB); never touches DWG, DXF, PDF, or Office files.
 */

const COMPRESSIBLE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
export const IMAGE_COMPRESS_THRESHOLD_BYTES = 350 * 1024;
export const IMAGE_MAX_DIMENSION = 1600;
const IMAGE_QUALITY = 0.82;
const MIN_SAVINGS_RATIO = 0.85; // Keep compressed version only if at least 15% smaller

export interface CompressedUploadResult {
  file: File;
  fileName: string;
  mimeType: string;
  originalSize: number;
  finalSize: number;
  compressed: boolean;
}

export function shouldCompressImage(file: { name: string; type: string; size: number }): boolean {
  const mime = (file.type || '').toLowerCase().split(';')[0].trim();
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'dwg' || ext === 'dxf' || ext === 'pdf' || ext === 'svg') return false;
  if (!COMPRESSIBLE_MIMES.has(mime)) return false;
  return file.size > IMAGE_COMPRESS_THRESHOLD_BYTES;
}

export function computeResizedDimensions(
  width: number,
  height: number,
  maxDimension: number = IMAGE_MAX_DIMENSION,
): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width: maxDimension, height: maxDimension };
  if (width <= maxDimension && height <= maxDimension) {
    return { width: Math.round(width), height: Math.round(height) };
  }
  const scale = maxDimension / Math.max(width, height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function replaceFileExtension(fileName: string, newExt: string): string {
  const idx = fileName.lastIndexOf('.');
  if (idx === -1) return `${fileName}.${newExt}`;
  return `${fileName.slice(0, idx)}.${newExt}`;
}

async function decodeImageSource(file: File): Promise<{
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    const bmp = await createImageBitmap(file);
    return {
      width: bmp.width,
      height: bmp.height,
      draw: (ctx, w, h) => ctx.drawImage(bmp, 0, 0, w, h),
      cleanup: () => bmp.close(),
    };
  }
  const objectUrl = URL.createObjectURL(file);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Изображението не можа да бъде декодирано'));
    el.src = objectUrl;
  });
  return {
    width: img.naturalWidth || img.width,
    height: img.naturalHeight || img.height,
    draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
    cleanup: () => URL.revokeObjectURL(objectUrl),
  };
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

export async function compressImageFileIfNeeded(file: File): Promise<CompressedUploadResult> {
  const fallback: CompressedUploadResult = {
    file,
    fileName: file.name,
    mimeType: file.type || 'application/octet-stream',
    originalSize: file.size,
    finalSize: file.size,
    compressed: false,
  };

  if (!shouldCompressImage(file) || typeof document === 'undefined') {
    return fallback;
  }

  try {
    const source = await decodeImageSource(file);
    try {
      const target = computeResizedDimensions(source.width, source.height, IMAGE_MAX_DIMENSION);
      const canvas = document.createElement('canvas');
      canvas.width = target.width;
      canvas.height = target.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return fallback;

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      source.draw(ctx, target.width, target.height);

      // Prefer WebP; fall back to JPEG when browser lacks WebP encoder
      let outMime = 'image/webp';
      let outExt = 'webp';
      let blob = await canvasToBlob(canvas, outMime, IMAGE_QUALITY);
      if (!blob || blob.type !== 'image/webp') {
        outMime = 'image/jpeg';
        outExt = 'jpg';
        blob = await canvasToBlob(canvas, outMime, IMAGE_QUALITY);
      }

      if (!blob || blob.size >= file.size * MIN_SAVINGS_RATIO) {
        return fallback;
      }

      const nextName = replaceFileExtension(file.name, outExt);
      const nextFile = new File([blob], nextName, {
        type: outMime,
        lastModified: file.lastModified,
      });
      return {
        file: nextFile,
        fileName: nextName,
        mimeType: outMime,
        originalSize: file.size,
        finalSize: nextFile.size,
        compressed: true,
      };
    } finally {
      source.cleanup();
    }
  } catch {
    return fallback;
  }
}
