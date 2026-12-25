'use client';

import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';

// ------------------------------------------------------------------ icons

type IconProps = { size?: number; className?: string };

function Svg({ size = 22, className, children }: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const Icon = {
  Today: (p: IconProps) => (
    <Svg {...p}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4" />
    </Svg>
  ),
  Learn: (p: IconProps) => (
    <Svg {...p}>
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z" />
      <path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5" transform="translate(0 -2)" />
    </Svg>
  ),
  Pieces: (p: IconProps) => (
    <Svg {...p}>
      <path d="M9 18V5l11-2v13" />
      <circle cx="6.5" cy="18" r="2.5" />
      <circle cx="17.5" cy="16" r="2.5" />
    </Svg>
  ),
  Train: (p: IconProps) => (
    <Svg {...p}>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" />
    </Svg>
  ),
  Progress: (p: IconProps) => (
    <Svg {...p}>
      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
    </Svg>
  ),
  Settings: (p: IconProps) => (
    <Svg {...p}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.9 2.9l-.1-.1a1.7 1.7 0 0 0-2.8 1.2V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-2.8-1.2l-.1.1a2 2 0 1 1-2.9-2.9l.1-.1a1.7 1.7 0 0 0-1.2-2.8H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.8l-.1-.1a2 2 0 1 1 2.9-2.9l.1.1a1.7 1.7 0 0 0 2.8-1.2V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 2.8 1.2l.1-.1a2 2 0 1 1 2.9 2.9l-.1.1a1.7 1.7 0 0 0 1.2 2.8h.1a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </Svg>
  ),
  Close: (p: IconProps) => (
    <Svg {...p}>
      <path d="M6 6l12 12M18 6L6 18" />
    </Svg>
  ),
  Check: (p: IconProps) => (
    <Svg {...p}>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </Svg>
  ),
  Play: (p: IconProps) => (
    <Svg {...p}>
      <path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke="none" />
    </Svg>
  ),
  Stop: (p: IconProps) => (
    <Svg {...p}>
      <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none" />
    </Svg>
  ),
  Repeat: (p: IconProps) => (
    <Svg {...p}>
      <path d="M4 12a8 8 0 0 1 13.7-5.7L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.7 5.7L4 15.5M4 20v-4.5h4.5" />
    </Svg>
  ),
  Right: (p: IconProps) => (
    <Svg {...p}>
      <path d="M9 5l7 7-7 7" />
    </Svg>
  ),
  Down: (p: IconProps) => (
    <Svg {...p}>
      <path d="M6 9.5l6 6 6-6" />
    </Svg>
  ),
  Left: (p: IconProps) => (
    <Svg {...p}>
      <path d="M15 5l-7 7 7 7" />
    </Svg>
  ),
  Ear: (p: IconProps) => (
    <Svg {...p}>
      <path d="M7 14a6 6 0 1 1 11-3c0 3-3 3.5-3 6a3 3 0 0 1-5.5 1.6" />
      <path d="M10.5 12a2.5 2.5 0 1 1 4-2" />
    </Svg>
  ),
  Pulse: (p: IconProps) => (
    <Svg {...p}>
      <path d="M3 12h4l2-6 4 12 2-6h6" />
    </Svg>
  ),
  Eye: (p: IconProps) => (
    <Svg {...p}>
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </Svg>
  ),
  Piano: (p: IconProps) => (
    <Svg {...p}>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M8 5v8M12 5v8M16 5v8M7 13h2v6M11 13h2v6M15 13h2v6" />
    </Svg>
  ),
  Cable: (p: IconProps) => (
    <Svg {...p}>
      <path d="M7 7V3M11 7V3M5 7h8v4a4 4 0 0 1-8 0zM9 15v2a3 3 0 0 0 3 3h3a3 3 0 0 0 3-3v-3" />
      <rect x="16" y="9" width="4" height="5" rx="1" />
    </Svg>
  ),
  Bluetooth: (p: IconProps) => (
    <Svg {...p}>
      <path d="M7 7l10 10-5 4V3l5 4L7 17" />
    </Svg>
  ),
  Mic: (p: IconProps) => (
    <Svg {...p}>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
    </Svg>
  ),
  Lock: (p: IconProps) => (
    <Svg {...p}>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </Svg>
  ),
  Info: (p: IconProps) => (
    <Svg {...p}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v6M12 7.5v.5" />
    </Svg>
  ),
  Chord: (p: IconProps) => (
    <Svg {...p}>
      <rect x="4.500" y="4" width="15" height="4" rx="2" />
      <rect x="4.500" y="10" width="15" height="4" rx="2" />
      <rect x="4.500" y="16" width="15" height="4" rx="2" />
    </Svg>
  ),
  Steps: (p: IconProps) => (
    <Svg {...p}>
      <path d="M3.500 19.500h4.500v-4.500h4.500v-4.500h4.500V6h3.500" />
    </Svg>
  ),
  Clock: (p: IconProps) => (
    <Svg {...p}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.5 2" />
    </Svg>
  ),
  Strings: (p: IconProps) => (
    <Svg {...p}>
      <path d="M7 3v18M12 3v18M17 3v18" />
      <path d="M3 17L21 7" />
    </Svg>
  ),
  Hand: (p: IconProps) => (
    <Svg {...p}>
      <path d="M8 13V5.500a1.500 1.500 0 0 1 3 0V11M11 11V4a1.500 1.500 0 0 1 3 0v7M14 11V5.500a1.500 1.500 0 0 1 3 0V14M17 9.500a1.500 1.500 0 0 1 3 0V15a6 6 0 0 1-6 6h-1.500a6 6 0 0 1-5-2.700L4.300 13.800a1.500 1.500 0 0 1 2.500-1.600L8 13.500" />
    </Svg>
  ),
};

// ---------------------------------------------------------------- buttons

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'soft' | 'line' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  /** Small note under the label, such as the piano key that does the same thing. */
  hint?: string;
  icon?: ReactNode;
};

export function Button({ variant = 'primary', size = 'md', hint, icon, className, children, ...rest }: ButtonProps) {
  const base =
    'inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-[transform,opacity,background-color] duration-150 active:scale-[0.97] disabled:opacity-40 disabled:active:scale-100 select-none';
  // The smallest is still a full finger tall: the iPad is at arm's length on the stand.
  const sizes = { sm: 'min-h-[2.75rem] px-4 text-[1.1rem]', md: 'min-h-[3.5rem] px-6 text-[1.15rem]', lg: 'min-h-[4rem] px-8 text-[1.3rem]' };
  const variants = {
    primary: 'bg-mc-ink text-mc-bg',
    soft: 'bg-mc-raised text-mc-ink',
    line: 'border border-mc-line text-mc-ink/75',
    ghost: 'text-mc-ink/75 hover:text-mc-ink',
    danger: 'bg-mc-bad/10 text-mc-bad',
  };
  return (
    <button className={`${base} ${sizes[size]} ${variants[variant]} ${className ?? ''}`} {...rest}>
      {icon}
      {/* Which key of the piano does the same, beside the words and lighter than they are, so that the two are not read as one phrase. */}
      <span className={hint ? 'flex flex-wrap items-baseline justify-center gap-x-2 leading-tight' : undefined}>
        <span>{children}</span>
        {hint && <span className="whitespace-nowrap text-[1.15rem] font-normal opacity-80">{hint}</span>}
      </span>
    </button>
  );
}

export function IconButton({
  label,
  children,
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      aria-label={label}
      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-mc-muted transition-colors active:bg-mc-raised ${className ?? ''}`}
      {...rest}
    >
      {children}
    </button>
  );
}

// ----------------------------------------------------- the page at the piano

/**
 * The one place for buttons at the piano: a bar at the foot of the page, right
 * above the keys where there are any. The button that the bottom key of the
 * piano presses is at its left end and the one for the top key at its right,
 * so each is on the side where its key is. What stands between them says how
 * the run is going.
 */
export function Foot({ left, right, slim, children }: { left?: ReactNode; right?: ReactNode; /** Less tall, where the music needs the room. */ slim?: boolean; children?: ReactNode }) {
  return (
    <div className={`grid shrink-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2.5 px-6 portrait:grid-cols-[auto_auto] portrait:justify-between ${slim ? 'py-2' : 'pb-4 pt-2.5'}`}>
      <div className={`flex flex-wrap items-center gap-2.5 ${slim ? 'min-h-[2.75rem]' : 'min-h-[3.5rem]'}`}>{left}</div>
      {/* Upright there is no room for it between the buttons, so it stands above them. */}
      <div className={`flex min-h-[3rem] min-w-0 items-center justify-center gap-4 text-[1.15rem] text-mc-muted portrait:order-first portrait:col-span-2 ${children ? '' : 'portrait:hidden'}`}>{children}</div>
      <div className="flex flex-wrap items-center justify-end gap-2.5">{right}</div>
    </div>
  );
}

/**
 * What to do, over the full width at the head of the page, and in the same
 * place the reply to what was played. It has room for two lines from the
 * start, so that the music does not move when the words change.
 */
export function Say({ text, tone, children }: { text: string; tone?: 'ok' | 'hint'; children?: ReactNode }) {
  return (
    <div className="flex min-h-[5.5rem] shrink-0 items-start gap-4 px-8 pt-2">
      {tone && (
        <span className={`mc-pop -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-mc-bg ${tone === 'ok' ? 'bg-mc-ok' : 'bg-mc-hint'}`} aria-hidden="true">
          {tone === 'ok' ? <Icon.Check size={24} /> : <Icon.Repeat size={22} />}
        </span>
      )}
      <div role={tone ? 'status' : undefined} className={`min-w-0 flex-1 text-[1.6rem] leading-snug ${tone === 'ok' ? 'text-mc-ok-ink' : tone === 'hint' ? 'text-mc-hint-ink' : 'text-mc-ink/85'}`}>
        <Prose text={text} />
      </div>
      {children && <div className="flex min-h-[2.25rem] shrink-0 items-center gap-4">{children}</div>}
    </div>
  );
}

/** Time running out, as a line inside the button that cuts it short. The button has to be `relative`. */
export function Lead({ ms, dark }: { ms: number; /** On a dark button. */ dark?: boolean }) {
  return (
    <span className="absolute inset-x-6 bottom-1.5" aria-hidden="true">
      <span className={`mc-lead block h-[3px] rounded-full ${dark ? 'bg-mc-bg/60' : 'bg-mc-accent'}`} style={{ animationDuration: `${ms}ms` }} />
    </span>
  );
}

/** How many of a few are done, as dots. */
export function Dots({ have, of, label }: { have: number; of: number; label: string }) {
  return (
    <span className="flex items-center gap-2" role="img" aria-label={label}>
      {Array.from({ length: of }, (_, i) => (
        <span key={i} className={`h-3.5 w-3.5 rounded-full transition-colors ${i < have ? 'bg-mc-ok' : 'bg-mc-line'}`} />
      ))}
    </span>
  );
}

/** One mark for each step of what is open: what is behind, where the learner is, what is ahead. With `onGo` each is a way to its step. */
export function Marks({ at, done, of, onGo }: { at: number; /** How many are behind the learner. */ done: number; of: number; onGo?: (step: number) => void }) {
  const Tag = onGo ? 'nav' : 'div';
  return (
    <Tag className="flex min-w-0 flex-1 items-center gap-1.5" aria-label={onGo ? 'Steps of this lesson' : undefined} aria-hidden={onGo ? undefined : true}>
      {Array.from({ length: of }, (_, i) => {
        const now = i === at;
        const mark = <span className={`block w-full rounded-full transition-all ${now ? 'h-2.5 bg-mc-ink' : i < done ? 'h-1.5 bg-mc-ok' : 'h-1.5 bg-mc-line'}`} />;
        const shape = 'flex h-11 min-w-0 max-w-[3.25rem] flex-1 items-center';
        return onGo ? (
          <button key={i} onClick={() => onGo(i)} aria-label={`Step ${i + 1} of ${of}${now ? ', this one' : ''}`} aria-current={now ? 'step' : undefined} className={shape}>
            {mark}
          </button>
        ) : (
          <span key={i} className={shape}>
            {mark}
          </span>
        );
      })}
    </Tag>
  );
}

/** A screen between two things: what is done or what comes next in the middle of the page, and the ways on at its foot. */
export function Moment({ tick, over, title, left, right, children }: { tick?: boolean; over?: string; title: string; left?: ReactNode; right?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="mc-scroll min-h-0 flex-1">
        <div className="flex min-h-full flex-col items-center justify-center gap-6 px-8 py-6 text-center">
          {tick && (
            <div className="mc-pop flex h-20 w-20 items-center justify-center rounded-full bg-mc-ok text-white">
              <Icon.Check size={44} />
            </div>
          )}
          <div className="mc-fade-up">
            {over && <div className="mb-2 text-[1.1rem] font-semibold uppercase tracking-widest text-mc-muted">{over}</div>}
            <h2 className="font-mc-serif text-5xl leading-tight">{title}</h2>
          </div>
          {children}
        </div>
      </div>
      <Foot left={left} right={right} />
    </div>
  );
}

// ----------------------------------------------------------------- pieces

export function Card({ className, children, onClick }: { className?: string; children: ReactNode; onClick?: () => void }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      onClick={onClick}
      className={`rounded-2xl border border-mc-line bg-mc-surface text-left ${onClick ? 'transition-transform active:scale-[0.99]' : ''} ${className ?? ''}`}
    >
      {children}
    </Tag>
  );
}

/** The round mark at the head of a row or a tile: an icon, a number or a tick. */
export function Mark({ children, tone = 'soft', className }: { children: ReactNode; tone?: 'soft' | 'plain' | 'ink' | 'ok' | 'line'; className?: string }) {
  const tones = {
    soft: 'bg-mc-raised text-mc-ink',
    plain: 'bg-mc-surface text-mc-ink',
    ink: 'bg-mc-ink text-mc-bg',
    ok: 'bg-mc-ok text-mc-bg',
    line: 'border-2 border-mc-line text-mc-muted',
  };
  return <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-[1.15rem] font-semibold tabular-nums ${tones[tone]} ${className ?? ''}`}>{children}</span>;
}

/**
 * One thing to open: its mark, its name, a few words and one small fact at the
 * right. Every list of the app is made of these, on the page or inside a card.
 */
export function Tile({
  mark,
  title,
  text,
  right,
  onClick,
  current,
  inside,
  quiet,
}: {
  mark: ReactNode;
  title: ReactNode;
  text?: ReactNode;
  right?: ReactNode;
  onClick: () => void;
  /** The one that comes next. */
  current?: boolean;
  /** Within a card, where it is set apart by its colour and has no edge. */
  inside?: boolean;
  /** Behind the learner already. */
  quiet?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      aria-current={current ? 'step' : undefined}
      className={`flex w-full min-w-0 items-center gap-4 rounded-2xl text-left transition-transform active:scale-[0.99] ${
        inside ? 'min-h-[4.25rem] bg-mc-bg px-4 py-2.5' : `min-h-[5.5rem] border bg-mc-surface px-5 py-4 ${current ? 'border-mc-ink ring-1 ring-mc-ink' : 'border-mc-line'}`
      }`}
    >
      {mark}
      <span className="min-w-0 flex-1">
        <span className={`block text-[1.25rem] font-semibold leading-snug ${quiet ? 'text-mc-muted' : ''}`}>{title}</span>
        {text && <span className="mt-0.5 block text-[1.1rem] leading-snug text-mc-muted">{text}</span>}
      </span>
      {right && <span className="shrink-0 text-[1.1rem] tabular-nums text-mc-muted">{right}</span>}
    </button>
  );
}

/** Rows that belong together, under a heading. */
export function Group({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section>
      {title && <h2 className="mb-3 font-mc-serif text-[1.75rem] leading-tight">{title}</h2>}
      <Card className="divide-y divide-mc-line px-6">{children}</Card>
    </section>
  );
}

/**
 * One line of a list: what it is, a few words about it, and its control at
 * the right. With `onClick` the whole of it is a button that opens something.
 */
export function Row({
  title,
  text,
  icon,
  tone,
  children,
  onClick,
}: {
  title: string;
  text?: ReactNode;
  icon?: ReactNode;
  tone?: 'bad';
  children?: ReactNode;
  onClick?: () => void;
}) {
  const inside = (
    <>
      {icon && <Mark>{icon}</Mark>}
      <span className="min-w-0 flex-1">
        <span className={`block text-[1.25rem] font-semibold leading-snug ${tone === 'bad' ? 'text-mc-bad' : ''}`}>{title}</span>
        {text && <span className="mt-0.5 block text-[1.1rem] leading-snug text-mc-muted">{text}</span>}
      </span>
      {children && <span className="flex shrink-0 items-center gap-4">{children}</span>}
      {onClick && <Icon.Right size={22} className="shrink-0 text-mc-muted" />}
    </>
  );
  const shape = 'flex min-h-[4.5rem] w-full items-center gap-4 py-3.5 text-left';
  return onClick ? (
    <button onClick={onClick} className={`${shape} active:opacity-60`}>
      {inside}
    </button>
  ) : (
    <div className={shape}>{inside}</div>
  );
}

/** A heading that opens what is under it with a touch, and closes it again. */
export function Fold({ title, right, children }: { title: string; /** One small thing beside the arrow. */ right?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex min-h-[4rem] w-full items-center gap-4 py-3 text-left active:opacity-60">
        <span className="min-w-0 flex-1 text-[1.25rem] font-semibold leading-snug">{title}</span>
        {right}
        <Icon.Down size={22} className={`shrink-0 text-mc-muted transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="mc-fade-up pb-5">{children}</div>}
    </div>
  );
}

export function ProgressBar({ value, className, tone = 'ink' }: { value: number; className?: string; tone?: 'ink' | 'ok' | 'accent' }) {
  const color = tone === 'ok' ? 'bg-mc-ok' : tone === 'accent' ? 'bg-mc-accent' : 'bg-mc-ink';
  return (
    <div className={`h-1.5 w-full overflow-hidden rounded-full bg-mc-line ${className ?? ''}`}>
      <div className={`h-full rounded-full ${color} transition-[width] duration-500`} style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} />
    </div>
  );
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  className,
}: {
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div className={`inline-flex rounded-full bg-mc-raised p-1 ${className ?? ''}`} role="tablist">
      {options.map((o) => (
        <button
          key={String(o.value)}
          role="tab"
          aria-selected={o.value === value}
          onClick={() => onChange(o.value)}
          className={`h-11 min-w-[3.5rem] rounded-full px-4 text-[1.1rem] font-semibold transition-colors ${
            o.value === value ? 'bg-mc-surface text-mc-ink shadow-sm' : 'text-mc-muted'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      role="switch"
      aria-checked={value}
      aria-label={label}
      onClick={() => onChange(!value)}
      className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${value ? 'bg-mc-ok' : 'bg-mc-line'}`}
    >
      <span
        className="absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-[left] duration-200"
        style={{ left: value ? 28 : 4 }}
      />
    </button>
  );
}

export function Sheet({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title?: string; children: ReactNode; wide?: boolean }) {
  const [shown, setShown] = useState(open);
  useEffect(() => {
    if (open) setShown(true);
    else {
      const t = setTimeout(() => setShown(false), 200);
      return () => clearTimeout(t);
    }
  }, [open]);
  if (!shown) return null;
  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center p-6">
      <div
        className={`absolute inset-0 bg-black/40 transition-opacity duration-200 ${open ? 'opacity-100' : 'opacity-0'}`}
        onClick={onClose}
      />
      <div
        className={`relative flex max-h-full w-full ${wide ? 'max-w-3xl' : 'max-w-xl'} flex-col rounded-3xl bg-mc-surface shadow-2xl transition-[opacity,transform] duration-200 ${
          open ? 'translate-y-0 opacity-100' : 'translate-y-3 opacity-0'
        }`}
      >
        <div className="flex items-center justify-between px-7 pt-6">
          <h2 className="font-mc-serif text-2xl">{title}</h2>
          <IconButton label="Close" onClick={onClose}>
            <Icon.Close />
          </IconButton>
        </div>
        <div className="mc-scroll min-h-0 flex-1 px-7 pb-7 pt-3">{children}</div>
      </div>
    </div>
  );
}

export function Pill({ children, tone = 'muted' }: { children: ReactNode; tone?: 'muted' | 'ok' | 'accent' | 'hint' | 'bad' }) {
  const tones = {
    muted: 'bg-mc-raised text-mc-muted',
    ok: 'bg-mc-ok/15 text-mc-ok-ink',
    accent: 'bg-mc-accent/10 text-mc-accent',
    hint: 'bg-mc-hint/15 text-mc-hint-ink',
    bad: 'bg-mc-bad/10 text-mc-bad',
  };
  return <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-3 py-1 text-[0.9rem] font-semibold ${tones[tone]}`}>{children}</span>;
}

/** Text with **bold** spans and blank lines as paragraph breaks. */
export function Prose({ text, className }: { text: string; className?: string }) {
  const paragraphs = text.split(/\n\s*\n/);
  return (
    <div className={`space-y-3 ${className ?? ''}`}>
      {paragraphs.map((p, i) => (
        <p key={i}>
          {p.split(/(\*\*[^*]+\*\*)/).map((part, j) =>
            part.startsWith('**') && part.endsWith('**') ? (
              <strong key={j} className="font-semibold text-mc-ink">
                {part.slice(2, -2)}
              </strong>
            ) : (
              <span key={j}>{part}</span>
            ),
          )}
        </p>
      ))}
    </div>
  );
}
