'use client';

/** Pages printed like a poster: one song's colours, its artwork, and very large type. */

import type { ReactNode } from 'react';
import { SleeveArt, inksOf } from './Sleeve';

/**
 * A title set as large as the room it stands in allows. The longest word has
 * to fit on a line, and a long title is set smaller so that it does not fill
 * the page. `max` is the size in rem that a short title gets.
 */
export function PosterTitle({ children, max = 7.2, as: Tag = 'h1' }: { children: string; max?: number; as?: 'h1' | 'h2' }) {
  const longest = Math.max(...children.split(/\s+/).map((w) => w.length));
  const n = children.length;
  const most = max * (n <= 16 ? 1 : n <= 26 ? 0.84 : 0.7);
  return (
    <div style={{ containerType: 'inline-size' }}>
      <Tag className="os-poster" style={{ fontSize: `min(${most.toFixed(2)}rem, ${(100 / (0.47 * Math.max(5, longest))).toFixed(1)}cqw)` }}>
        {children}
      </Tag>
    </div>
  );
}

/**
 * The words on the left and the art on the right, or the art above the words
 * where the page stands upright. The words are given as three parts, which
 * keep to the top, the middle and the bottom.
 */
export function Poster({ songId, top, children, bottom, className, art = 'portrait:h-[21rem]' }: { songId: string; top?: ReactNode; children: ReactNode; bottom?: ReactNode; className?: string; /** How tall the art is where the page stands upright. */ art?: string }) {
  const [paper, ink] = inksOf(songId);
  return (
    <section key={songId} className={`relative flex overflow-hidden portrait:flex-col ${className ?? ''}`} style={{ background: paper, color: ink }}>
      <div className={`absolute inset-y-0 right-0 aspect-square h-full max-w-[46%] portrait:relative portrait:order-first portrait:aspect-auto portrait:w-full portrait:max-w-none portrait:shrink-0 ${art}`}>
        <SleeveArt song={songId} print />
      </div>
      <div className="relative z-10 flex min-w-0 flex-1 flex-col justify-between gap-5 px-8 py-6 landscape:max-w-[54%]">
        <div className="text-[1.15rem] font-semibold">{top}</div>
        <div>{children}</div>
        <div>{bottom}</div>
      </div>
    </section>
  );
}

/** A song that is theirs from now on: its sleeve is printed in front of them. */
export function Yours({ songId, title = 'It is yours', children }: { songId: string; title?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1 items-center justify-center gap-12 px-8 portrait:flex-col portrait:gap-8">
      <div className="aspect-square h-[min(23rem,46vh)] shrink-0 overflow-hidden rounded-[1.6rem] shadow-2xl">
        <SleeveArt song={songId} print />
      </div>
      <div className="max-w-lg portrait:text-center">
        <h2 className="os-poster os-fade-up text-[4.6rem]">{title}</h2>
        <div className="os-fade-up mt-4 space-y-3 text-[1.35rem] leading-snug text-os-muted">{children}</div>
      </div>
    </div>
  );
}

/** What a page is about on a panel of colour, and the page itself beside it, or under it where the iPad stands upright. */
export function SplitPage({ songId, title, text, children }: { songId: string; title: string; text?: ReactNode; children: ReactNode }) {
  const [paper, ink] = inksOf(songId);
  return (
    <div className="flex min-h-0 flex-1 landscape:flex-row portrait:flex-col">
      <div className="flex shrink-0 flex-col justify-between overflow-hidden landscape:w-[40%] portrait:h-[27%] portrait:flex-row" style={{ background: paper, color: ink }}>
        <div className="min-w-0 p-10 portrait:flex-1 portrait:p-8">
          <PosterTitle as="h2" max={5.6}>
            {title}
          </PosterTitle>
          {text && <div className="mt-5 text-balance text-[1.25rem] font-medium leading-snug portrait:mt-3">{text}</div>}
        </div>
        <div className="shrink-0 landscape:h-[42%] portrait:w-[34%]">
          <SleeveArt song={songId} print />
        </div>
      </div>
      <div className="os-scroll min-h-0 min-w-0 flex-1">
        <div className="flex min-h-full flex-col justify-center gap-4 px-10 py-8">{children}</div>
      </div>
    </div>
  );
}
