/** Number with up to 3 decimals and no trailing zeros, for SVG/PDF output. */
export const fmt = (v: number): string => {
  const s = v.toFixed(3);
  return s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s;
};

export const escapeXml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const MM_PER_INCH = 25.4;
export const mmToPx = (mm: number, dpi: number): number => (mm / MM_PER_INCH) * dpi;
