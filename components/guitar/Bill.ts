/**
 * The poster for a concert, drawn as a picture that can be sent to people.
 *
 * It is printed in the colours and the artwork of the song that opens the
 * evening, with the name of whoever plays set as large as the paper allows.
 */

import { getSong } from '@/lib/guitar/content/catalog';
import { drawSleeve, inksOf, lettersOn } from './Sleeve';

export const BILL_W = 1080;
export const BILL_H = 1440;
/** The artwork takes the top of the sheet, and the words stand under it. */
const ART_H = 690;
const EDGE = 72;

const FACE = "'Bricolage Grotesque', -apple-system, system-ui, 'Helvetica Neue', Arial, sans-serif";

export interface BillWords {
  name: string;
  /** The day and the time, as they are read. */
  when: string;
  songs: string[];
  /** What stands over the name. */
  over?: string;
}

export function dayWords(on: string, at: string | null, long = true): string {
  const d = new Date(on + 'T12:00:00');
  const day = d.toLocaleDateString(undefined, long ? { weekday: 'long', month: 'long', day: 'numeric' } : { month: 'long', day: 'numeric' });
  if (!at) return day;
  const [h, m] = at.split(':').map(Number);
  const time = new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, m ? { hour: 'numeric', minute: '2-digit' } : { hour: 'numeric' });
  return `${day}, ${time}`;
}

function type(ctx: CanvasRenderingContext2D, size: number, weight = 780): void {
  ctx.font = `${weight} ${size}px ${FACE}`;
  // Newer systems can set the narrow cut that the app's titles use. Elsewhere it is set as wide as it comes.
  const c = ctx as CanvasRenderingContext2D & { fontStretch?: string };
  if ('fontStretch' in c) c.fontStretch = 'condensed';
}

/** Lines a text falls into at a size, breaking between words. */
function lines(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > width) {
      out.push(line);
      line = word;
    } else line = next;
  }
  if (line) out.push(line);
  return out;
}

/** The largest size at which a text fits a width in so many lines and a height. */
function fitted(ctx: CanvasRenderingContext2D, text: string, width: number, height: number, most: number, rows: number): { size: number; rows: string[] } {
  for (let size = most; size > 30; size -= 4) {
    type(ctx, size);
    const broken = lines(ctx, text, width);
    if (broken.length <= rows && broken.every((l) => ctx.measureText(l).width <= width) && broken.length * size * 0.9 <= height) return { size, rows: broken };
  }
  type(ctx, 30);
  return { size: 30, rows: lines(ctx, text, width).slice(0, rows) };
}

/** Have the poster's letters ready. Without them it is drawn in the system's own. */
export async function billType(): Promise<void> {
  try {
    await Promise.all([document.fonts.load("780 100px 'Bricolage Grotesque'"), document.fonts.load("600 40px 'Bricolage Grotesque'")]);
  } catch {
    /* the system's letters will do */
  }
}

export function drawBill(canvas: HTMLCanvasElement, words: BillWords): void {
  canvas.width = BILL_W;
  canvas.height = BILL_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const first = words.songs[0] ?? 'first-light';
  const art = drawSleeve(getSong(first));
  const [paper] = inksOf(first);
  const ink = lettersOn(paper) === '#1b1b19' ? darkest(first) : lightest(first);
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, BILL_W, BILL_H);

  // The artwork, as wide as the sheet, cut to a band across the top.
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, BILL_W, ART_H);
  ctx.clip();
  const scale = BILL_W / 100;
  ctx.translate(0, (ART_H - BILL_W) / 2);
  ctx.scale(scale, scale);
  for (const p of art.shapes) {
    ctx.fillStyle = p.fill;
    ctx.fill(new Path2D(p.d), (art.rule as CanvasFillRule) ?? 'nonzero');
  }
  ctx.restore();

  ctx.fillStyle = ink;
  ctx.textBaseline = 'alphabetic';
  const width = BILL_W - 2 * EDGE;
  let y = ART_H + 74;
  type(ctx, 40, 600);
  ctx.fillText(words.over ?? 'In concert, with a band', EDGE, y);

  const name = words.name.trim() || 'One night only';
  const big = fitted(ctx, name, width, 260, 230, 2);
  type(ctx, big.size);
  for (const row of big.rows) {
    y += big.size * 0.88;
    ctx.fillText(row, EDGE - big.size * 0.04, y);
  }

  // The songs, one to a line, and the day at the foot of the sheet.
  const songs = words.songs.map((id) => getSong(id).title);
  y += 84;
  for (const title of songs) {
    let size = 46;
    type(ctx, size, 640);
    while (size > 28 && ctx.measureText(title).width > width) type(ctx, (size -= 2), 640);
    ctx.fillText(title, EDGE, y);
    y += 56;
  }
  const day = fitted(ctx, words.when, width, 80, 62, 1);
  type(ctx, day.size);
  ctx.fillText(day.rows.join(' '), EDGE, BILL_H - 62);
}

const light = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
};
const darkest = (id: string) => inksOf(id).slice().sort((a, b) => light(a) - light(b))[0];
const lightest = (id: string) => inksOf(id).slice().sort((a, b) => light(b) - light(a))[0];
