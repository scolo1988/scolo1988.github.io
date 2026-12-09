import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { applyPaletteOverrides } from '../engine/generate';
import { computeStats } from '../engine/stats';
import type { Artwork, Settings } from '../engine/types';
import { EngineClient } from '../workers/engine-client';
import { historyReducer, initHistory } from './history';
import { cropImage, imageToCanvas, loadImageFile, sampleImage, type Crop, type LoadedImage } from './image';
import {
  DEFAULT_SETTINGS,
  loadSettings,
  resetSettings,
  SETTINGS_STORAGE_KEY,
  syncToImage,
} from './settings';

const REGENERATE_DEBOUNCE_MS = 140;
const PERSIST_DEBOUNCE_MS = 300;

/** Palette overrides only recolor, so they're stripped from what the engine sees. */
const engineSettings = (s: Settings): Settings => ({ ...s, color: { ...s.color, paletteOverrides: {} } });

export type Update = (key: string, fn: (s: Settings) => Settings) => void;

export function useDotArt() {
  const [state, dispatch] = useReducer(historyReducer<Settings>, DEFAULT_SETTINGS, initHistory);
  const settings = state.history.present;
  const [ready, setReady] = useState(false);
  const [image, setImage] = useState<LoadedImage | null>(null);
  const [rawArtwork, setRawArtwork] = useState<Artwork | null>(null);
  const [adjusted, setAdjusted] = useState<HTMLCanvasElement | null>(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastMs, setLastMs] = useState<number | null>(null);
  const engine = useRef<EngineClient | null>(null);
  const adjustedFor = useRef('');

  const imageSize = useMemo(() => (image ? { width: image.working.width, height: image.working.height } : null), [image]);

  useEffect(() => {
    dispatch({ type: 'replace', next: loadSettings() });
    setReady(true);
    engine.current = new EngineClient();
    return () => engine.current?.dispose();
  }, []);

  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => {
      try {
        localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
      } catch {
        // Storage full or blocked: settings just won't persist.
      }
    }, PERSIST_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [settings, ready]);

  const engineKey = useMemo(() => JSON.stringify(engineSettings(settings)), [settings]);
  const adjustKey = useMemo(() => JSON.stringify(settings.adjust), [settings.adjust]);

  useEffect(() => {
    const client = engine.current;
    if (!client || !image) return;
    setGenerating(true);
    const wantAdjusted = adjustedFor.current !== `${image.key}|${adjustKey}`;
    const t = setTimeout(() => {
      client
        .generate(image.working, image.key, JSON.parse(engineKey) as Settings, wantAdjusted)
        .then((res) => {
          if (!res) return; // superseded by a newer request
          setRawArtwork(res.artwork);
          setLastMs(res.ms);
          if (res.adjusted) {
            setAdjusted(imageToCanvas(res.adjusted));
            adjustedFor.current = `${image.key}|${adjustKey}`;
          }
          setError(null);
          setGenerating(false);
        })
        .catch((err: Error) => {
          setError(err.message);
          setGenerating(false);
        });
    }, REGENERATE_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [engineKey, adjustKey, image]);

  const artwork = useMemo(
    () => (rawArtwork ? applyPaletteOverrides(rawArtwork, settings.color.paletteOverrides) : null),
    [rawArtwork, settings.color.paletteOverrides],
  );
  const stats = useMemo(() => (artwork ? computeStats(artwork) : null), [artwork]);

  const update: Update = useCallback(
    (key, fn) => dispatch({ type: 'set', key, at: Date.now(), next: fn(state.history.present) }),
    [state.history.present],
  );

  const applyImage = useCallback(
    (next: LoadedImage, key = 'image') => {
      const size = { width: next.working.width, height: next.working.height };
      const synced = syncToImage(settings, size);
      dispatch({ type: 'set', key, at: Date.now(), next: { ...synced, color: { ...synced.color, paletteOverrides: {} } } });
      setImage(next);
    },
    [settings],
  );

  /** Re-cut the current upload; null restores the full frame. */
  const applyCrop = useCallback(
    (crop: Crop | null) => {
      if (image) applyImage(cropImage(image, crop), 'crop');
    },
    [image, applyImage],
  );

  const loadFile = useCallback(
    async (file: File) => {
      try {
        setError(null);
        applyImage(await loadImageFile(file));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not read that image.');
      }
    },
    [applyImage],
  );

  const loadSample = useCallback(() => applyImage(sampleImage()), [applyImage]);

  const reset = useCallback(
    () => dispatch({ type: 'set', key: 'reset', at: Date.now(), next: resetSettings(settings.canvas.unit, imageSize) }),
    [settings.canvas.unit, imageSize],
  );

  return {
    settings,
    update,
    image,
    imageSize,
    adjusted,
    artwork,
    stats,
    generating,
    error,
    dismissError: () => setError(null),
    lastMs,
    loadFile,
    loadSample,
    applyCrop,
    reset,
    undo: () => dispatch({ type: 'undo' }),
    redo: () => dispatch({ type: 'redo' }),
    canUndo: state.history.past.length > 0,
    canRedo: state.history.future.length > 0,
    engine,
  };
}

export type DotArt = ReturnType<typeof useDotArt>;
