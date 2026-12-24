'use client';

/**
 * The first thing the app does is have its owner play. One key is on the page
 * and nothing else. Each time it is pressed the app answers with the next
 * chord of a small piece, and the page draws back to show who is answering,
 * until a whole piano is there. Nothing is explained, asked or judged.
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { piano } from '@/lib/piano/audio/engine';
import { OneKey } from '@/lib/piano/audio/onekey';
import { noteBus } from '@/lib/piano/input/bus';
import { inWords } from '@/lib/piano/learn/coach';
import { clamp } from '@/lib/piano/util/emitter';
import { useInputMode, useTheme } from './hooks';
import { layoutKeys } from './Keyboard';
import { Button } from './ui';

const KEYS = layoutKeys(21, 108);
const WHITES = KEYS.filter((k) => !k.black);
const BLACKS = KEYS.filter((k) => k.black);
/** The key that is there to begin with, a G in the middle of the piano. */
const FIRST = 67;
/** The chord at which the rest of the piano comes into view, counted from zero. */
const OPENS = 10;
/** The longest the page waits for the sound of the piano before it shows the key, in milliseconds. */
const WAIT_MS = 3000;
/** After this much silence the words come back. */
const SILENT_MS = 6000;

interface KeyState {
  /** How far it has come into view, and whether it is to be there, 0 to 1. */
  shown: number;
  there: boolean;
  /** How brightly it is lit, and how far down it is, 0 to 1. */
  light: number;
  down: number;
  theirs: boolean;
}

interface Look {
  white: string;
  edge: string;
  black: string;
  theirs: string;
  ours: string;
  shadow: string;
}

/** Where the piano is drawn when the page has drawn back this far: 0 is one key, 1 is all of them. */
function place(W: number, H: number, home: number, back: number) {
  const key = KEYS.find((k) => k.midi === home) ?? KEYS[0];
  const middle = (key.x + key.w / 2) * W;
  const whole = W / WHITES.length;
  const close = clamp(W * 0.105, 78, 124);
  const near = close / whole;
  // Drawn back at an even pace to the eye, which is in proportion and not in steps of the same size.
  const scale = Math.pow(near, 1 - back);
  const left = near > 1 ? (scale - 1) / (near - 1) : 0;
  const centre = middle + (W / 2 - middle) * left;
  const tall = Math.min(whole * 6.4, H * 0.24);
  const height = tall + (Math.min(H * 0.58, close * 5) - tall) * left;
  return {
    x: (at: number) => centre + (at * W - middle) * scale,
    white: whole * scale,
    height,
    top: H - H * 0.13 * left - height,
  };
}

function box(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.closePath();
}

/** `again` is for someone who comes back to it later, from the letter in the corner. `children` is what it leads to, in place of a button to go on. */
export default function FirstMinute({ onDone, again = false, children }: { onDone: () => void; again?: boolean; children?: ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const words = useRef<HTMLParagraphElement>(null);
  const states = useRef(new Map<number, KeyState>());
  const home = useRef(FIRST);
  const back = useRef({ now: 0, goal: 0 });
  const music = useRef<OneKey | null>(null);
  const used = useRef(new Set<number>());
  const ringing = useRef<null | ((when?: number) => void)>(null);
  const [ready, setReady] = useState(false);
  const [said, setSaid] = useState<{ line: 'first' | 'again'; up: boolean }>({ line: 'first', up: true });
  const [keys, setKeys] = useState<number | null>(null);
  const silence = useRef<ReturnType<typeof setTimeout> | null>(null);
  const theme = useTheme();
  const mode = useInputMode();
  const still = useRef(false);

  const stateOf = useCallback((midi: number): KeyState => {
    let k = states.current.get(midi);
    if (!k) {
      k = { shown: 0, there: false, light: 0, down: 0, theirs: false };
      states.current.set(midi, k);
    }
    return k;
  }, []);

  /** A key sounds, theirs or the app's. It comes into view if it was not there yet. */
  const strike = useCallback(
    (midi: number, theirs: boolean) => {
      const k = stateOf(midi);
      if (theirs || !still.current) k.there = true;
      k.light = 1;
      k.down = 1;
      k.theirs = theirs;
    },
    [stateOf],
  );

  // The piano is made ready before there is a key to press, so that the first sound is already a piano.
  useEffect(() => {
    still.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let gone = false;
    const show = () => {
      if (!gone) setReady(true);
    };
    const late = setTimeout(show, WAIT_MS);
    void piano.prepare().then(show);
    return () => {
      gone = true;
      clearTimeout(late);
    };
  }, []);
  useEffect(() => {
    if (ready) stateOf(home.current).there = true;
  }, [ready, stateOf]);

  useEffect(() => {
    const one = new OneKey({
      onNote: (midi, chord, theirs) => {
        strike(midi, theirs);
        if (still.current) return;
        back.current.goal = Math.max(back.current.goal, clamp((chord - 1) / (OneKey.chords - 5), 0, 1));
        if (chord >= OPENS) KEYS.forEach((k) => (stateOf(k.midi).there = true));
      },
      onEnd: () => {
        KEYS.forEach((k) => (stateOf(k.midi).there = true));
        back.current.goal = 1;
        setSaid((was) => ({ ...was, up: false }));
        setKeys(used.current.size);
      },
    });
    music.current = one;
    return () => {
      if (silence.current) clearTimeout(silence.current);
      ringing.current?.();
      ringing.current = null;
      one.stop();
      music.current = null;
    };
  }, [stateOf, strike]);

  const played = useCallback((midi: number, velocity: number) => {
    const one = music.current;
    if (!one) return;
    if (one.done) {
      strike(midi, true);
      return;
    }
    if (one.heard === 0) {
      // The piece is built on whichever key they begin with, and that is the key the page keeps.
      stateOf(home.current).there = false;
      home.current = midi;
    }
    used.current.add(midi);
    one.key(midi, velocity);
    if (one.heard >= 2) setSaid((was) => ({ ...was, up: false }));
    if (silence.current) clearTimeout(silence.current);
    silence.current = one.done ? null : setTimeout(() => setSaid({ line: 'again', up: true }), SILENT_MS);
  }, [stateOf, strike]);

  // Their own piano plays it as well as the page does, and makes its own sound.
  useEffect(
    () =>
      noteBus.subscribe((ev) => {
        if (ev.type === 'on' && ev.source === 'midi') played(ev.midi, ev.velocity);
      }),
    [played],
  );

  /** The key under a finger. Anywhere on the page will do for the one they are playing. */
  const under = useCallback((clientX: number, clientY: number): number | null => {
    const el = canvas.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const at = place(r.width, r.height, home.current, back.current.now);
    const x = clientX - r.left;
    const y = clientY - r.top;
    if (y >= at.top) {
      const over = (k: (typeof KEYS)[number]) => stateOf(k.midi).shown > 0.4 && x >= at.x(k.x) && x < at.x(k.x + k.w);
      const black = y < at.top + at.height * 0.62 ? BLACKS.find(over) : undefined;
      const hit = black ?? WHITES.find(over);
      if (hit) return hit.midi;
    }
    return music.current?.done ? null : home.current;
  }, [stateOf]);

  const press = useCallback(
    async (midi: number, velocity: number) => {
      // A browser lets sound begin only once a finger has touched the page. The app has it already.
      if (!piano.getStatus().running) await piano.unlock();
      // A note rings until the next one, as it does with the pedal down.
      const before = ringing.current;
      ringing.current = piano.press(midi, velocity);
      before?.(piano.now() + 0.12);
      played(midi, velocity);
    },
    [played],
  );

  // The drawing. Every key is drawn afresh each frame, at its own size, so that it is sharp at any distance.
  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    const css = getComputedStyle(el);
    const colour = (name: string) => css.getPropertyValue(name).trim();
    const look: Look = {
      white: colour('--mc-key-white'),
      edge: colour('--mc-key-white-edge'),
      black: colour('--mc-key-black'),
      // As everywhere in the app: amber is the learner's key, and blue is what the app plays.
      theirs: colour('--mc-hint'),
      ours: colour('--mc-accent'),
      shadow: colour('--mc-shadow'),
    };
    let W = 0;
    let H = 0;
    const fit = () => {
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      W = el.clientWidth;
      H = el.clientHeight;
      el.width = Math.round(W * dpr);
      el.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // The words stand over the key they are about, however tall the page is.
      if (words.current) words.current.style.bottom = `${H - place(W, H, home.current, 0).top + 60}px`;
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);

    let frame = 0;
    let last = performance.now();
    const draw = (t: number) => {
      frame = requestAnimationFrame(draw);
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      const b = back.current;
      b.now = still.current ? b.goal : b.now + (b.goal - b.now) * (1 - Math.exp(-dt / 0.8));
      ctx.clearRect(0, 0, W, H);
      const at = place(W, H, home.current, b.now);
      states.current.forEach((k) => {
        const goal = k.there ? 1 : 0;
        k.shown = still.current ? goal : k.shown + (goal - k.shown) * (1 - Math.exp(-dt / 0.32));
        k.light *= Math.exp(-dt / (k.theirs ? 0.75 : 1.1));
        k.down *= Math.exp(-dt / (k.theirs ? 0.28 : 0.9));
      });
      const alone = 1 - b.now;

      for (const g of KEYS) {
        const k = states.current.get(g.midi);
        if (!k || k.shown < 0.02 || k.light < 0.02) continue;
        // A little light spreads from the head of a key that sounds, and has no edge of its own. The keys lie over its lower half.
        const x = at.x(g.x) + (at.white * (g.black ? 0.6 : 1)) / 2;
        const wide = at.white * 1.25;
        if (x + wide < 0 || x - wide > W) continue;
        const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        const c = k.theirs ? look.theirs : look.ours;
        const strength = 0.4 * k.light * k.shown;
        glow.addColorStop(0, `rgb(${c} / ${strength})`);
        glow.addColorStop(0.45, `rgb(${c} / ${strength * 0.34})`);
        glow.addColorStop(1, `rgb(${c} / 0)`);
        ctx.save();
        ctx.translate(x, at.top);
        ctx.scale(wide, 46 + at.height * 0.42);
        ctx.fillStyle = glow;
        ctx.fillRect(-1, -1, 2, 2);
        ctx.restore();
      }

      for (const g of WHITES) {
        const k = states.current.get(g.midi);
        if (!k || k.shown < 0.02) continue;
        const x = at.x(g.x);
        const w = at.white;
        if (x + w < -40 || x > W + 40) continue;
        const lip = Math.max(2.5, w * 0.1);
        const dip = lip * 0.75 * k.down;
        const r = Math.min(12, w * 0.1);
        ctx.globalAlpha = k.shown;
        // A key by itself stands on the page. Among the others it is part of a piano.
        ctx.shadowColor = `rgb(${look.shadow} / ${0.28 * alone})`;
        ctx.shadowBlur = 34 * alone;
        ctx.shadowOffsetY = 12 * alone;
        ctx.fillStyle = `rgb(${look.edge})`;
        box(ctx, x + 0.5, at.top, w - 1, at.height, r);
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.fillStyle = `rgb(${look.white})`;
        box(ctx, x + 1, at.top, w - 1.6, at.height - lip + dip, r);
        ctx.fill();
        if (k.light > 0.01) {
          ctx.fillStyle = `rgb(${k.theirs ? look.theirs : look.ours} / ${0.42 * k.light})`;
          ctx.fill();
        }
      }
      for (const g of BLACKS) {
        const k = states.current.get(g.midi);
        if (!k || k.shown < 0.02) continue;
        const x = at.x(g.x);
        const w = at.white * 0.6;
        if (x + w < -40 || x > W + 40) continue;
        const h = at.height * 0.62;
        const lip = Math.max(2, w * 0.1);
        const r = Math.min(8, w * 0.1);
        ctx.globalAlpha = k.shown;
        ctx.fillStyle = `rgb(${look.black})`;
        box(ctx, x, at.top, w, h, r);
        ctx.fill();
        ctx.fillStyle = 'rgb(255 255 255 / 0.1)';
        box(ctx, x + w * 0.12, at.top, w * 0.76, h - lip * (1.9 - k.down), r * 0.7);
        ctx.fill();
        if (k.light > 0.01) {
          ctx.fillStyle = `rgb(${k.theirs ? look.theirs : look.ours} / ${0.9 * k.light})`;
          box(ctx, x, at.top, w, h, r);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
    };
  }, [theme]);

  const line =
    said.line === 'again' ? 'Go on, press it again.' : mode === 'midi' ? 'Press any key on your piano, again and again.' : 'Press this key, again and again.';

  return (
    <div className="absolute inset-0 z-50 overflow-hidden bg-mc-bg">
      <div
        className="absolute inset-0"
        style={{ touchAction: 'none' }}
        onPointerDown={(e) => {
          if (!ready) return;
          e.preventDefault();
          const midi = under(e.clientX, e.clientY);
          // Lower on the page plays a little louder, as the weight of a finger does near the front of a key.
          if (midi !== null) void press(midi, 0.5 + 0.22 * clamp(e.clientY / window.innerHeight, 0, 1));
        }}
      >
        <canvas ref={canvas} className="h-full w-full" aria-hidden="true" />
        {/* The same key for a keyboard, a switch or a screen reader. */}
        {keys === null && (
          <button
            className="sr-only"
            onClick={(e) => {
              if (e.detail === 0) void press(home.current, 0.6);
            }}
          >
            Piano key
          </button>
        )}
      </div>
      <p
        ref={words}
        aria-live="polite"
        className={`pointer-events-none absolute inset-x-0 px-8 text-center font-mc-serif text-[2.3rem] leading-tight transition-opacity duration-1000 ${
          ready && said.up ? 'opacity-100' : 'opacity-0'
        }`}
      >
        {line}
        {/* Someone who stopped after a key or two may have heard nothing. */}
        <span className="mt-2.5 block font-sans text-[1.2rem] leading-snug text-mc-muted">{said.line === 'again' ? 'If you hear nothing, turn the sound up.' : 'It is best with the sound up.'}</span>
      </p>
      {keys === null ? (
        <button onClick={onDone} className="absolute right-6 top-6 z-10 min-h-[48px] px-4 text-[1.15rem] font-semibold text-mc-muted active:opacity-60 mc-safe-top">
          {again ? 'Close' : 'Skip'}
        </button>
      ) : (
        <div className="mc-dawn pointer-events-none absolute inset-x-0 bottom-[24%] top-0 flex flex-col items-center justify-center px-8 text-center">
          <h1 className="font-mc-serif text-[4.6rem] leading-none">Keyward</h1>
          <p className="mt-5 text-[1.45rem] leading-snug text-mc-muted">
            {/* How many keys their own piano has is not known yet. */}
            {keys === 1 ? 'That was you, on one key.' : `That was you, on ${inWords(keys)} keys.`} {mode === 'midi' ? 'Now for the others.' : `There are ${88 - keys} more.`}
          </p>
          {children ? (
            <div className="pointer-events-auto mt-9 w-full max-w-5xl">{children}</div>
          ) : (
            <Button size="lg" onClick={onDone} className="pointer-events-auto mt-9 min-w-[220px]">
              {again ? 'Done' : 'Begin'}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
