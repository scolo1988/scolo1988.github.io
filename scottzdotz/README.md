# Photo Dot Art

Client-only tool that turns a photo into dot art: a black-and-white halftone or a numbered 4–32 color dot-painting template. Served at https://scolo1988.github.io/scottzdotz/.

```
npm install
npm run dev        # http://localhost:5173/scottzdotz/
npm test           # engine unit tests (Vitest)
npm run build      # typecheck + production build into dist/
```

## Layout

- `src/engine/` — pure, DOM-free pipeline: adjust → layout → grid → sample (summed-area table) → size → palette (k-means++ in OKLab), plus canvas/SVG/PDF/PNG writers. Unit-tested.
- `src/workers/` — `engine.worker.ts` runs generate/export off the main thread; `engine-client.ts` handles request ids, latest-wins and progress, and falls back to the main thread if the worker can't start.
- `src/state/` — settings defaults + schema validation (`dot-art:settings:v1`), undo history, `useDotArt` hook.
- `src/ui/` — Mantine components: settings, viewer (pan/zoom, compare modes), palette, export, stats.
