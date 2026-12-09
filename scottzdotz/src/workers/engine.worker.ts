import { artworkBuffers } from '../engine/generate';
import { createEngineHandler, type EngineRequest, type EngineResponse } from '../engine/protocol';

interface WorkerScope {
  postMessage(message: unknown, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent<EngineRequest>) => void) | null;
}

const scope = self as unknown as WorkerScope;

const handle = createEngineHandler((width, height) => {
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not create a drawing surface for the export.');
  return { ctx, toBlob: () => canvas.convertToBlob({ type: 'image/png' }) };
});

/** Transfer the typed arrays instead of copying them. */
const post = (res: EngineResponse) => {
  if (res.type !== 'generated') return scope.postMessage(res);
  const transfer: Transferable[] = artworkBuffers(res.artwork);
  if (res.adjusted) transfer.push(res.adjusted.data.buffer as ArrayBuffer);
  scope.postMessage(res, transfer);
};

scope.onmessage = (event) => {
  void handle(event.data, post);
};
