import { createCache, generate } from './generate';
import { runExport, type ExportRequest, type SurfaceFactory } from './export';
import type { Artwork, RGBAImage, Settings } from './types';

export type EngineRequest =
  | {
      type: 'generate';
      id: number;
      imageKey: string;
      /** Sent only when the engine doesn't already hold this image. */
      image: RGBAImage | null;
      settings: Settings;
      wantAdjusted: boolean;
    }
  | { type: 'export'; id: number; artwork: Artwork; request: ExportRequest };

export type EngineResponse =
  | { type: 'generated'; id: number; artwork: Artwork; adjusted: RGBAImage | null; ms: number }
  | { type: 'progress'; id: number; fraction: number; label: string }
  | { type: 'exported'; id: number; blob: Blob; filename: string; note?: string }
  | { type: 'error'; id: number; message: string };

export type EngineHandler = (req: EngineRequest, reply: (res: EngineResponse) => void) => Promise<void>;

/** Shared by the worker and the main-thread fallback. */
export function createEngineHandler(makeSurface: SurfaceFactory): EngineHandler {
  const cache = createCache();
  let image: RGBAImage | null = null;
  let imageKey = '';

  return async (req, reply) => {
    try {
      if (req.type === 'generate') {
        if (req.image) {
          image = req.image;
          imageKey = req.imageKey;
        }
        if (!image || imageKey !== req.imageKey) throw new Error('No image loaded');
        const start = performance.now();
        const before = cache.imageKey + cache.adjustKey;
        const artwork = generate(req.settings, image, imageKey, cache);
        const adjustedChanged = before !== cache.imageKey + cache.adjustKey;
        const adjusted =
          (req.wantAdjusted || adjustedChanged) && cache.adjusted
            ? { ...cache.adjusted, data: new Uint8ClampedArray(cache.adjusted.data) }
            : null;
        reply({ type: 'generated', id: req.id, artwork, adjusted, ms: performance.now() - start });
        return;
      }
      const result = await runExport(req.artwork, req.request, makeSurface, (fraction, label) =>
        reply({ type: 'progress', id: req.id, fraction, label }),
      );
      reply({ type: 'exported', id: req.id, ...result });
    } catch (err) {
      reply({ type: 'error', id: req.id, message: err instanceof Error ? err.message : String(err) });
    }
  };
}
