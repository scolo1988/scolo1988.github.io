import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  DIFFICULTIES,
  estimatedDots,
  matchPreset,
  setCanvasSize,
  setDifficulty,
  setDotsPerInch,
  setSizePreset,
  spacingToDpi,
  syncToImage,
} from './settings';

const portraitImg = { width: 900, height: 1200 };
const landscapeImg = { width: 1200, height: 900 };

describe('dot density (dots per inch)', () => {
  it('presets set spacing from dots per inch', () => {
    for (const d of DIFFICULTIES) {
      const s = setDifficulty(DEFAULT_SETTINGS, d.id);
      expect(spacingToDpi(s.dots.spacingMm)).toBeCloseTo(d.dotsPerInch, 6);
    }
  });

  it('density stays put when the canvas changes; dot count scales with area', () => {
    const letter = setDifficulty(DEFAULT_SETTINGS, 'standard');
    const poster = setSizePreset(letter, '24x36', portraitImg);
    expect(poster.dots.spacingMm).toBe(letter.dots.spacingMm);
    const ratio = estimatedDots(poster, portraitImg) / estimatedDots(letter, portraitImg);
    expect(ratio).toBeGreaterThan(7.5); // 24×36 is ~9.2× the area of letter, minus edge effects
    expect(setCanvasSize(letter, { widthMm: 300 }, portraitImg).dots.spacingMm).toBe(letter.dots.spacingMm);
  });

  it('custom density snaps to a matching preset and clamps', () => {
    expect(setDotsPerInch(DEFAULT_SETTINGS, 5).dots.difficulty).toBe('detailed');
    expect(setDotsPerInch(DEFAULT_SETTINGS, 4.5).dots.difficulty).toBe('custom');
    expect(setDotsPerInch(DEFAULT_SETTINGS, 1000).dots.spacingMm).toBeCloseTo(0.5, 6);
  });
});

describe('standard sizes', () => {
  it('defaults to US Letter', () => {
    expect(matchPreset(DEFAULT_SETTINGS.canvas.widthMm, DEFAULT_SETTINGS.canvas.heightMm)?.id).toBe('letter');
  });

  it('picks the orientation of the photo', () => {
    const p = setSizePreset(DEFAULT_SETTINGS, 'folio', portraitImg).canvas;
    expect([p.widthMm, p.heightMm]).toEqual([215.9, 330.2]);
    const l = setSizePreset(DEFAULT_SETTINGS, 'folio', landscapeImg).canvas;
    expect([l.widthMm, l.heightMm]).toEqual([330.2, 215.9]);
    expect(l.lockAspect).toBe(false);
  });

  it('turns a standard sheet when a photo of the other orientation loads', () => {
    const c = syncToImage(DEFAULT_SETTINGS, landscapeImg).canvas;
    expect([c.widthMm, c.heightMm]).toEqual([279.4, 215.9]);
    const custom = { ...DEFAULT_SETTINGS, canvas: { ...DEFAULT_SETTINGS.canvas, widthMm: 200, heightMm: 300 } };
    expect(syncToImage(custom, landscapeImg).canvas.widthMm).toBe(200);
  });
});
