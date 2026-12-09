import { hexToRgb } from '../color';
import { fmt } from '../format';

/** PDF points per millimetre. */
export const PT_PER_MM = 72 / 25.4;
/** Control-point factor for approximating a quarter circle with a cubic bezier. */
const KAPPA = 0.5522847498;

/** Helvetica advance widths (1/1000 em) for the characters this app prints. */
const GLYPH_WIDTHS: Record<string, number> = {
  ' ': 278, '.': 278, ',': 278, ':': 278, '-': 333, '(': 333, ')': 333, '/': 278,
  '#': 556, '×': 584, '%': 889, '·': 278,
};

export const textWidth = (text: string, size: number): number => {
  let w = 0;
  for (const ch of text) {
    if (ch >= '0' && ch <= '9') w += 556;
    else if (GLYPH_WIDTHS[ch] !== undefined) w += GLYPH_WIDTHS[ch];
    else if (ch >= 'A' && ch <= 'Z') w += 667;
    else w += 520;
  }
  return (w / 1000) * size;
};

/** Escape a string for a PDF literal, mapping a few symbols to WinAnsi octal codes. */
export const pdfString = (s: string): string =>
  s
    .replace(/[^\x20-\x7e×·–—]/g, '?')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/×/g, '\\327')
    .replace(/·/g, '\\267')
    .replace(/–/g, '\\226')
    .replace(/—/g, '\\227');

const colorOp = (hex: string, op: 'rg' | 'RG') => {
  const { r, g, b } = hexToRgb(hex);
  return `${fmt(r / 255)} ${fmt(g / 255)} ${fmt(b / 255)} ${op}`;
};

/** Content-stream builder in millimetres with a top-left origin (y grows down). */
export class PdfPage {
  readonly widthMm: number;
  readonly heightMm: number;
  private readonly ops: string[] = [];

  constructor(widthMm: number, heightMm: number) {
    this.widthMm = widthMm;
    this.heightMm = heightMm;
    const k = fmt(PT_PER_MM);
    this.ops.push(`${k} 0 0 -${k} 0 ${fmt(heightMm * PT_PER_MM)} cm`);
  }

  raw(op: string): this {
    this.ops.push(op);
    return this;
  }
  save() { return this.raw('q'); }
  restore() { return this.raw('Q'); }
  translate(x: number, y: number, scale = 1) {
    return this.raw(`${fmt(scale)} 0 0 ${fmt(scale)} ${fmt(x)} ${fmt(y)} cm`);
  }
  clipRect(x: number, y: number, w: number, h: number) {
    return this.raw(`${fmt(x)} ${fmt(y)} ${fmt(w)} ${fmt(h)} re W n`);
  }
  fillColor(hex: string) { return this.raw(colorOp(hex, 'rg')); }
  strokeColor(hex: string) { return this.raw(colorOp(hex, 'RG')); }
  lineWidth(w: number) { return this.raw(`${fmt(w)} w`); }
  dash(on: number, off: number) {
    return this.raw(on > 0 ? `[${fmt(on)} ${fmt(off)}] 0 d` : '[] 0 d');
  }
  rect(x: number, y: number, w: number, h: number) {
    return this.raw(`${fmt(x)} ${fmt(y)} ${fmt(w)} ${fmt(h)} re`);
  }
  line(x0: number, y0: number, x1: number, y1: number) {
    return this.raw(`${fmt(x0)} ${fmt(y0)} m ${fmt(x1)} ${fmt(y1)} l S`);
  }
  circle(cx: number, cy: number, r: number) {
    const k = r * KAPPA;
    const f = fmt;
    return this.raw(
      `${f(cx + r)} ${f(cy)} m ` +
        `${f(cx + r)} ${f(cy + k)} ${f(cx + k)} ${f(cy + r)} ${f(cx)} ${f(cy + r)} c ` +
        `${f(cx - k)} ${f(cy + r)} ${f(cx - r)} ${f(cy + k)} ${f(cx - r)} ${f(cy)} c ` +
        `${f(cx - r)} ${f(cy - k)} ${f(cx - k)} ${f(cy - r)} ${f(cx)} ${f(cy - r)} c ` +
        `${f(cx + k)} ${f(cy - r)} ${f(cx + r)} ${f(cy - k)} ${f(cx + r)} ${f(cy)} c`,
    );
  }
  fill() { return this.raw('f'); }
  stroke() { return this.raw('S'); }
  fillAndStroke() { return this.raw('B'); }
  /** Text with its baseline at y; the text matrix flips y back so glyphs stay upright. */
  text(s: string, x: number, y: number, size: number, align: 'left' | 'center' | 'right' = 'left', bold = false) {
    const w = textWidth(s, size);
    const dx = align === 'center' ? w / 2 : align === 'right' ? w : 0;
    return this.raw(`BT /${bold ? 'F2' : 'F1'} ${fmt(size)} Tf 1 0 0 -1 ${fmt(x - dx)} ${fmt(y)} Tm (${pdfString(s)}) Tj ET`);
  }
  /** Text centered on (x, y) both ways. */
  centeredText(s: string, x: number, y: number, size: number) {
    return this.text(s, x, y + size * 0.36, size, 'center');
  }
  toString(): string {
    return this.ops.join('\n');
  }
}

export interface PageContent {
  widthMm: number;
  heightMm: number;
  content: string;
}

const encoder = new TextEncoder();

export async function deflate(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export interface WriteOptions {
  title: string;
  compress: boolean;
  onProgress?: (fraction: number) => void;
}

/**
 * PDF 1.4 file: catalog (1), page tree (2), Helvetica (3), Helvetica-Bold (4), info (5),
 * then a page object and its content stream for each page.
 */
export async function writePdf(pages: PageContent[], o: WriteOptions): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const emit = (part: string | Uint8Array) => {
    const bytes = typeof part === 'string' ? encoder.encode(part) : part;
    chunks.push(bytes);
    length += bytes.length;
  };
  const object = (id: number, body: string | Uint8Array[]) => {
    offsets[id] = length;
    emit(`${id} 0 obj\n`);
    if (typeof body === 'string') emit(body);
    else body.forEach(emit);
    emit('\nendobj\n');
  };

  emit('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const firstPage = 6;
  const pageIds = pages.map((_, i) => firstPage + i * 2);
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] >>`);
  object(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  object(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  object(5, `<< /Title (${pdfString(o.title)}) /Producer (Photo Dot Art) >>`);

  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    const id = pageIds[i];
    object(
      id,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${fmt(page.widthMm * PT_PER_MM)} ${fmt(page.heightMm * PT_PER_MM)}] ` +
        `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${id + 1} 0 R >>`,
    );
    const raw = encoder.encode(page.content);
    const packed = o.compress ? await deflate(raw) : null;
    const data = packed ?? raw;
    object(id + 1, [
      encoder.encode(`<< /Length ${data.length}${packed ? ' /Filter /FlateDecode' : ''} >>\nstream\n`),
      data,
      encoder.encode('\nendstream'),
    ]);
    o.onProgress?.((i + 1) / pages.length);
  }

  const size = firstPage + pages.length * 2;
  const xrefAt = length;
  const xref = ['xref', `0 ${size}`, '0000000000 65535 f '];
  for (let id = 1; id < size; id++) xref.push(`${String(offsets[id]).padStart(10, '0')} 00000 n `);
  emit(`${xref.join('\n')}\n`);
  emit(`trailer\n<< /Size ${size} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}
