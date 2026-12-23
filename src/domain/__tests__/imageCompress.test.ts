import { describe, expect, it } from 'vitest';
import {
  computeResizedDimensions,
  IMAGE_COMPRESS_THRESHOLD_BYTES,
  shouldCompressImage,
} from '../imageCompress';

describe('imageCompress', () => {
  it('only flags large raster photos and never touches DWG, DXF, PDF, or small images', () => {
    expect(
      shouldCompressImage({
        name: 'santiye.jpg',
        type: 'image/jpeg',
        size: IMAGE_COMPRESS_THRESHOLD_BYTES + 100_000,
      }),
    ).toBe(true);
    expect(
      shouldCompressImage({
        name: 'detail.png',
        type: 'image/png',
        size: 1_200_000,
      }),
    ).toBe(true);
    expect(
      shouldCompressImage({
        name: 'small.jpg',
        type: 'image/jpeg',
        size: 120_000,
      }),
    ).toBe(false);
    expect(
      shouldCompressImage({
        name: 'plan.dwg',
        type: 'application/octet-stream',
        size: 5_000_000,
      }),
    ).toBe(false);
    expect(
      shouldCompressImage({
        name: 'offer.pdf',
        type: 'application/pdf',
        size: 4_000_000,
      }),
    ).toBe(false);
    expect(
      shouldCompressImage({
        name: 'vector.svg',
        type: 'image/svg+xml',
        size: 800_000,
      }),
    ).toBe(false);
  });

  it('resizes oversized dimensions proportionally without upscaling smaller images', () => {
    expect(computeResizedDimensions(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(computeResizedDimensions(2000, 4000, 1600)).toEqual({ width: 800, height: 1600 });
    expect(computeResizedDimensions(1200, 800, 1600)).toEqual({ width: 1200, height: 800 });
  });
});
