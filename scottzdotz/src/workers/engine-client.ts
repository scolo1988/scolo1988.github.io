import type { ExportRequest, ExportResult } from '../engine/export';
import { createEngineHandler, type EngineHandler, type EngineRequest, type EngineResponse } from '../engine/protocol';
import type { Artwork, RGBAImage, Settings } from '../engine/types';

type Generated = Extract<EngineResponse, { type: 'generated' }>;

interface Pending {
  req: EngineRequest;
  resolve: (res: EngineResponse) => void;
  onProgress?: (fraction: number, label: string) => void;
}

const mainThreadSurface = (width: number, height: number) => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not create a drawing surface for the export.');
  return {
    ctx,
    toBlob: () =>
      new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encoding failed'))), 'image/png'),
      ),
  };
};

/**
 * Talks to the engine worker with request ids. Only the newest generate result is delivered.
 * If the worker can't start or crashes, requests run on the main thread instead.
 */
export class EngineClient {
  private worker: Worker | null = null;
  private fallback: EngineHandler | null = null;
  private nextId = 1;
  private latestGenerate = 0;
  private pending = new Map<number, Pending>();
  private imageKeyInEngine = '';
  private lastImage: RGBAImage | null = null;

  constructor() {
    try {
      this.worker = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent<EngineResponse>) => this.receive(e.data);
      this.worker.onerror = () => this.switchToFallback();
    } catch {
      this.switchToFallback();
    }
  }

  get usesWorker(): boolean {
    return this.worker !== null;
  }

  private switchToFallback() {
    this.worker?.terminate();
    this.worker = null;
    this.imageKeyInEngine = '';
    this.fallback ??= createEngineHandler(mainThreadSurface);
    const retry = [...this.pending.values()];
    this.pending.clear();
    for (const p of retry) {
      // The fallback engine starts empty, so resend the image with the generate request.
      const req = p.req.type === 'generate' ? { ...p.req, image: this.lastImage } : p.req;
      if (p.req.type === 'generate') this.imageKeyInEngine = p.req.imageKey;
      this.send(req, p);
    }
  }

  private receive(res: EngineResponse) {
    const p = this.pending.get(res.id);
    if (!p) return;
    if (res.type === 'progress') {
      p.onProgress?.(res.fraction, res.label);
      return;
    }
    this.pending.delete(res.id);
    p.resolve(res);
  }

  private send(req: EngineRequest, p: Omit<Pending, 'req'>) {
    this.pending.set(req.id, { ...p, req });
    if (this.worker) {
      const transfer: Transferable[] = [];
      let msg = req;
      if (req.type === 'generate' && req.image) {
        // Transfer a copy so the caller keeps its image.
        const data = new Uint8ClampedArray(req.image.data);
        msg = { ...req, image: { ...req.image, data } };
        transfer.push(data.buffer);
      }
      this.worker.postMessage(msg, transfer);
      return;
    }
    const handler = this.fallback!;
    setTimeout(() => void handler(req, (res) => this.receive(res)), 0);
  }

  /** Resolves null when a newer generate superseded this one. */
  generate(image: RGBAImage, imageKey: string, settings: Settings, wantAdjusted: boolean): Promise<Generated | null> {
    const id = this.nextId++;
    this.latestGenerate = id;
    const needsImage = this.imageKeyInEngine !== imageKey || this.lastImage !== image;
    this.imageKeyInEngine = imageKey;
    this.lastImage = image;
    return new Promise((resolve, reject) => {
      this.send(
        { type: 'generate', id, imageKey, image: needsImage ? image : null, settings, wantAdjusted },
        {
          resolve: (res) => {
            if (id !== this.latestGenerate) return resolve(null);
            if (res.type === 'generated') resolve(res);
            else if (res.type === 'error') {
              this.imageKeyInEngine = '';
              reject(new Error(res.message));
            }
          },
        },
      );
    });
  }

  export(artwork: Artwork, request: ExportRequest, onProgress?: (fraction: number, label: string) => void) {
    const id = this.nextId++;
    return new Promise<ExportResult>((resolve, reject) => {
      this.send(
        { type: 'export', id, artwork, request },
        {
          onProgress,
          resolve: (res) => {
            if (res.type === 'exported') resolve({ blob: res.blob, filename: res.filename, note: res.note });
            else if (res.type === 'error') reject(new Error(res.message));
          },
        },
      );
    });
  }

  dispose() {
    this.worker?.terminate();
    this.pending.clear();
  }
}
