import { ActionIcon, Badge, Button, Group, Loader, Paper, Text } from '@mantine/core';
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { drawArtwork } from '../engine/render-canvas';
import type { Artwork, RenderMode, TemplateStyle } from '../engine/types';

export type ViewMode = 'original' | 'adjusted' | RenderMode;
export type CompareMode = 'off' | 'side' | 'slider';

export interface ViewerProps {
  artwork: Artwork | null;
  original: HTMLCanvasElement | null;
  adjusted: HTMLCanvasElement | null;
  mode: ViewMode;
  compare: CompareMode;
  highlight: number | null;
  templateStyle: TemplateStyle;
  outlineMm: number;
  busy: boolean;
}

interface View {
  zoom: number;
  panX: number;
  panY: number;
}

interface Frame {
  scale: number;
  ox: number;
  oy: number;
}

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 40;
/** Share of the pane the canvas fills at zoom 1. */
const FIT_FRACTION = 0.92;
/** Redraw at full quality once pan/zoom pauses this long. */
const SETTLE_MS = 140;
/** On-screen labels smaller than this are skipped. */
const MIN_LABEL_PX = 5;

const frameFor = (art: Artwork, w: number, h: number, v: View): Frame => {
  const scale = Math.min(w / art.layout.widthMm, h / art.layout.heightMm) * FIT_FRACTION * v.zoom;
  return {
    scale,
    ox: w / 2 - (art.layout.widthMm * scale) / 2 + v.panX,
    oy: h / 2 - (art.layout.heightMm * scale) / 2 + v.panY,
  };
};

function paint(ctx: CanvasRenderingContext2D, w: number, h: number, art: Artwork, f: Frame, mode: ViewMode, p: ViewerProps) {
  const pw = art.layout.widthMm * f.scale;
  const ph = art.layout.heightMm * f.scale;
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.18)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(f.ox, f.oy, pw, ph);
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.rect(f.ox, f.oy, pw, ph);
  ctx.clip();
  if (mode === 'original' || mode === 'adjusted') {
    const src = mode === 'adjusted' ? (p.adjusted ?? p.original) : p.original;
    if (src) {
      const img = art.layout.image;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(src, f.ox + img.x * f.scale, f.oy + img.y * f.scale, img.w * f.scale, img.h * f.scale);
    }
  } else {
    drawArtwork(ctx, art, {
      mode,
      scale: f.scale,
      offsetX: f.ox,
      offsetY: f.oy,
      transparent: false,
      highlight: p.highlight,
      templateStyle: p.templateStyle,
      outlineMm: p.outlineMm,
      minLabelPx: MIN_LABEL_PX,
      viewport: { width: w, height: h },
    });
  }
  ctx.restore();
}

interface PaneProps {
  props: ViewerProps;
  mode: ViewMode;
  view: View;
  /** Before/after split position 0–1, or null for no split. */
  sliderAt: number | null;
  onSize: (w: number, h: number) => void;
}

/** One canvas. Pan/zoom first transforms a snapshot, then redraws properly once input settles. */
function Pane({ props, mode, view, sliderAt, onSize }: PaneProps) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const snapshot = useRef<{ canvas: HTMLCanvasElement; frame: Frame } | null>(null);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastContent = useRef<unknown[]>([]);
  const [size, setSize] = useState({ w: 0, h: 0, dpr: 1 });

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ w: Math.round(width), h: Math.round(height), dpr: Math.min(window.devicePixelRatio || 1, 2) });
      onSize(width, height);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [onSize]);

  const fullDraw = useCallback(() => {
    const c = canvas.current;
    const art = props.artwork;
    if (!c || !art || size.w === 0) return;
    const ctx = c.getContext('2d')!;
    ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
    const f = frameFor(art, size.w, size.h, view);
    paint(ctx, size.w, size.h, art, f, mode, props);
    if (sliderAt !== null) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, size.w * sliderAt, size.h);
      ctx.clip();
      paint(ctx, size.w, size.h, art, f, 'original', props);
      ctx.restore();
    }
    const snap = snapshot.current?.canvas ?? document.createElement('canvas');
    snap.width = c.width;
    snap.height = c.height;
    snap.getContext('2d')!.drawImage(c, 0, 0);
    snapshot.current = { canvas: snap, frame: f };
  }, [props, mode, view, size, sliderAt]);

  useEffect(() => {
    const art = props.artwork;
    const content = [art, mode, props.highlight, props.templateStyle, props.outlineMm, props.adjusted, props.original, sliderAt, size];
    const changed = content.some((v, i) => v !== lastContent.current[i]);
    lastContent.current = content;
    const c = canvas.current;
    const snap = snapshot.current;
    if (changed || !snap || !c || !art) {
      fullDraw();
      return;
    }
    const f = frameFor(art, size.w, size.h, view);
    const k = f.scale / snap.frame.scale;
    const ctx = c.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(
      snap.canvas,
      (f.ox - snap.frame.ox * k) * size.dpr,
      (f.oy - snap.frame.oy * k) * size.dpr,
      snap.canvas.width * k,
      snap.canvas.height * k,
    );
    if (settle.current) clearTimeout(settle.current);
    settle.current = setTimeout(fullDraw, SETTLE_MS);
  }, [fullDraw, props, mode, view, size, sliderAt]);

  useEffect(() => () => void (settle.current && clearTimeout(settle.current)), []);

  return (
    <div ref={box} className="pane-box">
      <canvas
        ref={canvas}
        width={Math.max(1, size.w * size.dpr)}
        height={Math.max(1, size.h * size.dpr)}
        style={{ width: size.w, height: size.h, display: 'block' }}
        role="img"
        aria-label={`Preview: ${mode}`}
      />
    </div>
  );
}

function PaneLabel({ children, right }: { children: ReactNode; right?: boolean }) {
  return (
    <Badge className={right ? 'pane-label pane-label-right' : 'pane-label'} color="dark" variant="filled" size="sm" radius="xl">
      {children}
    </Badge>
  );
}

export function Viewer(props: ViewerProps) {
  const [view, setView] = useState<View>({ zoom: 1, panX: 0, panY: 0 });
  const [sliderAt, setSliderAt] = useState(0.5);
  const stage = useRef<HTMLDivElement>(null);
  const paneSize = useRef({ w: 1, h: 1 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; zoom: number } | null>(null);
  const draggingSlider = useRef(false);

  const onSize = useCallback((w: number, h: number) => {
    paneSize.current = { w, h };
  }, []);

  /** Zoom by `factor`, keeping the point under (cx, cy) fixed. */
  const zoomBy = useCallback(
    (factor: number, cx?: number, cy?: number) => {
      const art = props.artwork;
      setView((v) => {
        const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, v.zoom * factor));
        if (!art) return { ...v, zoom };
        const { w, h } = paneSize.current;
        const px = cx ?? w / 2;
        const py = cy ?? h / 2;
        const before = frameFor(art, w, h, v);
        const after = frameFor(art, w, h, { ...v, zoom });
        const tx = px - ((px - before.ox) * after.scale) / before.scale;
        const ty = py - ((py - before.oy) * after.scale) / before.scale;
        return { zoom, panX: v.panX + (tx - after.ox), panY: v.panY + (ty - after.oy) };
      });
    },
    [props.artwork],
  );

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const pane = (e.target as HTMLElement).closest('[data-pane]') ?? el;
      const r = pane.getBoundingClientRect();
      zoomBy(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomBy]);

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (draggingSlider.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: view.zoom };
    }
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (draggingSlider.current) {
      const r = stage.current!.getBoundingClientRect();
      setSliderAt(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)));
      return;
    }
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const target = pinch.current.zoom * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.current.dist);
      zoomBy(target / view.zoom);
      return;
    }
    setView((v) => ({ ...v, panX: v.panX + e.clientX - prev.x, panY: v.panY + e.clientY - prev.y }));
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    draggingSlider.current = false;
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  };

  const resetView = () => setView({ zoom: 1, panX: 0, panY: 0 });
  // Comparing "original" against itself is pointless, so the comparison side shows dots.
  const sideMode: ViewMode = props.compare === 'side' && props.mode === 'original' ? 'artwork' : props.mode;
  const sliderMode: ViewMode = props.mode === 'original' ? 'artwork' : props.mode;

  return (
    <div className="viewer">
      <div
        ref={stage}
        className="stage"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={resetView}
      >
        {props.compare === 'side' ? (
          <>
            <div data-pane className="pane pane-half pane-divider">
              <Pane props={props} mode="original" view={view} sliderAt={null} onSize={onSize} />
              <PaneLabel>Original</PaneLabel>
            </div>
            <div data-pane className="pane pane-half">
              <Pane props={props} mode={sideMode} view={view} sliderAt={null} onSize={onSize} />
              <PaneLabel>Dots</PaneLabel>
            </div>
          </>
        ) : (
          <div data-pane className="pane">
            <Pane
              props={props}
              mode={props.compare === 'slider' ? sliderMode : props.mode}
              view={view}
              sliderAt={props.compare === 'slider' ? sliderAt : null}
              onSize={onSize}
            />
          </div>
        )}

        {props.compare === 'slider' && (
          <div className="slider-line" style={{ left: `${sliderAt * 100}%` }}>
            <div className="slider-rule" />
            <button
              type="button"
              className="slider-handle"
              aria-label="Drag to compare before and after"
              onPointerDown={(e) => {
                e.stopPropagation();
                draggingSlider.current = true;
                stage.current?.setPointerCapture(e.pointerId);
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft') setSliderAt((v) => Math.max(0, v - 0.05));
                if (e.key === 'ArrowRight') setSliderAt((v) => Math.min(1, v + 0.05));
              }}
            >
              ⇆
            </button>
            <PaneLabel right>Before</PaneLabel>
          </div>
        )}
      </div>

      {!props.artwork && (
        <div className="stage-message">
          <Text size="sm" c="dimmed">
            Preparing preview…
          </Text>
        </div>
      )}

      {props.busy && props.artwork && (
        <Paper className="busy" shadow="xs" radius="xl" px="sm" py={4} withBorder>
          <Group gap={6} wrap="nowrap">
            <Loader size={10} type="dots" />
            <Text size="xs" c="dimmed">
              Updating
            </Text>
          </Group>
        </Paper>
      )}

      <Paper className="zoom-controls" shadow="xs" radius="md" p={4} withBorder>
        <Group gap={2} wrap="nowrap">
          <ActionIcon variant="subtle" color="gray" aria-label="Zoom out" onClick={() => zoomBy(1 / 1.4)}>
            −
          </ActionIcon>
          <Text size="xs" c="dimmed" w={44} ta="center" className="tabular">
            {Math.round(view.zoom * 100)}%
          </Text>
          <ActionIcon variant="subtle" color="gray" aria-label="Zoom in" onClick={() => zoomBy(1.4)}>
            +
          </ActionIcon>
          <Button size="compact-xs" variant="subtle" color="gray" onClick={resetView}>
            Fit
          </Button>
        </Group>
      </Paper>
    </div>
  );
}
