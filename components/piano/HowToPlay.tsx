'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { isKept, isSecure, type PieceInfo, type PieceState } from '@/lib/piano/learn/coach';
import { aimCopy, aimsOf, type Aim } from '@/lib/piano/learn/music';
import type { Part, PartId } from '@/lib/piano/learn/parts';
import { usePiano } from '@/lib/piano/learn/store';
import { phrasesAre } from '@/lib/piano/learn/together';
import type { Piece } from '@/lib/piano/content/types';
import { Button, Segmented, Sheet, Toggle } from './ui';

/** What a learner on their own has chosen to play. */
export interface Own {
  /** A phrase, counted from zero, or -1 for all of it. */
  section: number;
  hands: 'both' | 'R' | 'L';
  mode: 'listen' | 'wait' | 'tempo';
  tempoPct: number;
}

/** All of the piece in both hands, with nothing left to the app and no beat to keep. */
export const EVERY_NOTE: Own = { section: -1, hands: 'both', mode: 'wait', tempoPct: 70 };

export function isEveryNote(own: Own | null): boolean {
  return own !== null && own.section === EVERY_NOTE.section && own.hands === EVERY_NOTE.hands && own.mode === EVERY_NOTE.mode;
}

/** Who decides what is on the stand: the coach, the learner by way of a part or an aim, or the learner in full. */
export type Way = { kind: 'coach' } | { kind: 'part'; id: PartId } | { kind: 'aim'; id: Aim } | { kind: 'own' };

const PART_TEXT: Record<PartId, [string, string]> = {
  bass: ['The bass', 'One low key at a time'],
  tune: ['The tune', 'The top line, every note of it'],
  R: ['The right hand', 'All that it plays'],
  L: ['The left hand', 'All that it plays'],
  all: ['All of it', 'Both hands'],
};

function Choice({ title, detail, on, done, onClick }: { title: string; detail?: string; on: boolean; done?: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={`flex min-h-[4.25rem] flex-col justify-center rounded-2xl px-5 py-3 text-left transition-transform active:scale-[0.98] ${on ? 'bg-mc-ink text-mc-bg' : 'bg-mc-raised text-mc-ink'}`}
    >
      <span className="text-[1.2rem] font-semibold leading-tight">{title}</span>
      {(detail || done) && <span className={`mt-0.5 text-[1.05rem] leading-snug ${on ? 'opacity-80' : 'text-mc-muted'}`}>{done ? 'Done, and there to do again' : detail}</span>}
    </button>
  );
}

function Heading({ children }: { children: ReactNode }) {
  return <h3 className="mb-2.5 mt-6 text-[1.05rem] font-semibold text-mc-muted first:mt-1">{children}</h3>;
}

/** For music opened from a file: what was made simpler on the way in, its name, and the way to take it out again. */
export function OwnMusic({ piece, onRemove }: { piece: Piece; onRemove?: () => void }) {
  const renameOwn = usePiano((s) => s.renameOwn);
  const [name, setName] = useState(piece.title);
  const [sure, setSure] = useState(false);
  const said = piece.own?.said ?? [];
  return (
    <div className="space-y-5">
      {said.length > 0 && (
        <div>
          <div className="text-[1.05rem] font-semibold text-mc-muted">Simpler here than in your file</div>
          <ul className="mt-1.5 space-y-1 text-[1.1rem] leading-snug">
            {said.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      )}
      <label className="flex items-center justify-between gap-4">
        <span className="text-[1.15rem] font-medium">Name</span>
        <input
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => renameOwn(piece.id, name)}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          className="mc-selectable h-12 min-w-0 flex-1 rounded-xl bg-mc-raised px-4 text-[1.15rem] text-mc-ink"
        />
      </label>
      {onRemove && (
        <div className="flex items-center justify-between gap-4">
          <span className="text-[1.15rem] font-medium">{sure ? 'Your place in it and your recordings of it go too.' : 'Take it out of the app'}</span>
          <span className="flex shrink-0 gap-2">
            {sure && (
              <Button variant="soft" size="sm" onClick={() => setSure(false)}>
                Keep it
              </Button>
            )}
            <Button variant="danger" size="sm" onClick={() => (sure ? onRemove() : setSure(true))}>
              Remove
            </Button>
          </span>
        </div>
      )}
    </div>
  );
}

/** Two choices to a row, and one left over has a row to itself. */
const CHOICES = 'grid grid-cols-2 gap-2.5 [&>:last-child:nth-child(odd)]:col-span-2';

/**
 * The one place where the learner says how they want to play a piece. What is
 * theirs already is shown in it, phrase by phrase, and a touch on a phrase
 * takes it out to practise.
 */
export default function HowToPlay({
  open,
  onClose,
  info,
  state,
  way,
  parts,
  byEar,
  touchTaught,
  own,
  note,
  strings,
  onCoach,
  onPart,
  onAim,
  onOwn,
  children,
}: {
  open: boolean;
  onClose: () => void;
  info: PieceInfo;
  state: PieceState;
  way: Way;
  /** The parts that leave something for the app to play. None where the music is for one hand. */
  parts: Part[];
  /** The microphone is the ear, so the app cannot play along: it would hear itself. */
  byEar: boolean;
  /** A connected piano, and the lesson on touch taken: what the aims about sound need. */
  touchTaught: boolean;
  own: Own | null;
  note?: string;
  /** The strings and bass, where the piece has a part for them. */
  strings: { on: boolean; set: (on: boolean) => void } | null;
  onCoach: () => void;
  onPart: (id: PartId) => void;
  onAim: (aim: Aim) => void;
  onOwn: (choice: Own) => void;
  children?: ReactNode;
}) {
  // What is being chosen on their own, until they say play. Null while the sheet shows the ways alone.
  const [draft, setDraft] = useState<Own | null>(null);
  const whole = parts.length > 0 && !state.learned;
  const everyNote = whole && isEveryNote(own);
  useEffect(() => {
    if (open) setDraft(everyNote ? null : own);
  }, [everyNote, open, own]);
  const theirs = info.sections.map((_, i) => i).filter((i) => isSecure(info, state, i));
  const kept = isKept(state);
  const many = info.sections.length > 1;
  const pick = (section: number) => setDraft((d) => ({ ...(d ?? { section, hands: 'both', mode: 'wait', tempoPct: 70 }), section }));

  return (
    <Sheet open={open} onClose={onClose} title="How do you want to play it?" wide>
      {whole && (
        <>
          <Heading>{byEar ? 'The whole piece' : 'The whole piece. Take a part, and the app plays the rest'}</Heading>
          <div className={CHOICES}>
            {!byEar &&
              parts.map((p) => (
                <Choice key={p.id} title={PART_TEXT[p.id][0]} detail={PART_TEXT[p.id][1]} on={!draft && way.kind === 'part' && way.id === p.id} onClick={() => onPart(p.id)} />
              ))}
            <Choice title="Both hands" detail="Every note, and the music waits for you" on={!draft && everyNote} onClick={() => onOwn(EVERY_NOTE)} />
          </div>
          {byEar && (
            <p className="mt-2.5 text-[1.05rem] leading-snug text-mc-muted">
              To take one part while the app plays the rest, connect the piano or use the keys on the screen. Through the microphone the app would take its own playing for yours.
            </p>
          )}
        </>
      )}

      {kept && (
        <>
          <Heading>Make it music</Heading>
          <div className={CHOICES}>
            {aimsOf(info)
              .filter((a) => a === 'heart' || touchTaught)
              .map((a) => (
                <Choice key={a} title={aimCopy(a, info).name} detail="In your own time" done={Boolean(state.music?.[a])} on={!draft && way.kind === 'aim' && way.id === a} onClick={() => onAim(a)} />
              ))}
          </div>
          {!touchTaught && aimsOf(info).length > 1 && (
            <p className="mt-2.5 text-[1.05rem] leading-snug text-mc-muted">Bringing out a tune and shaping a phrase come with a connected piano, after the lesson on touch.</p>
          )}
        </>
      )}

      <Heading>{state.learned ? 'Or' : 'A phrase at a time'}</Heading>
      <div className={CHOICES}>
        <Choice
          title="With the coach"
          detail={kept ? 'Play it through, to keep it' : 'It picks what comes next, until all of it is yours'}
          // By microphone the parts are not for choosing here, and the one being played is the coach's choice.
          on={!draft && (way.kind === 'coach' || (byEar && way.kind === 'part'))}
          onClick={onCoach}
        />
        <Choice title="On my own" detail="You choose the phrase, the hands and the speed" on={draft !== null} onClick={() => pick(draft?.section ?? -1)} />
      </div>

      {many && (
        <div className="mt-4">
          <div className="flex flex-wrap gap-1.5">
            {info.sections.map(([from, to], i) => (
              <button
                key={i}
                onClick={() => pick(i)}
                aria-pressed={draft?.section === i}
                aria-label={`Phrase ${i + 1}, measures ${from + 1} to ${to + 1}${theirs.includes(i) ? ', yours' : ''}`}
                className={`h-11 min-w-[2.75rem] flex-1 rounded-xl text-[1.05rem] font-semibold ${
                  draft?.section === i ? 'bg-mc-ink text-mc-bg' : theirs.includes(i) ? 'bg-mc-ok/20 text-mc-ok-ink' : 'bg-mc-raised text-mc-muted'
                }`}
              >
                {i + 1}
              </button>
            ))}
          </div>
          <p className="mt-2 text-[1.05rem] leading-snug text-mc-muted">
            {theirs.length === info.sections.length ? 'Every phrase is yours.' : theirs.length > 0 ? `${phrasesAre(theirs)} yours.` : 'Each phrase turns green once it is yours.'} Touch one to practise it.
          </p>
        </div>
      )}

      {draft && (
        <div className="mt-4 space-y-4 rounded-2xl border border-mc-line p-5">
          {info.hands.length === 2 && (
            <div className="flex items-center justify-between gap-4">
              <span className="font-medium">Hands</span>
              <Segmented
                value={draft.hands}
                onChange={(v) => setDraft({ ...draft, hands: v })}
                options={[
                  { value: 'both', label: 'Both' },
                  { value: 'R', label: 'Right' },
                  { value: 'L', label: 'Left' },
                ]}
              />
            </div>
          )}
          <div className="flex items-center justify-between gap-4">
            <span className="font-medium">How</span>
            <Segmented
              value={draft.mode}
              onChange={(v) => setDraft({ ...draft, mode: v })}
              options={[
                { value: 'listen', label: 'Listen' },
                { value: 'wait', label: 'No beat' },
                { value: 'tempo', label: 'With beat' },
              ]}
            />
          </div>
          {/* Without a beat the music goes at the learner's own speed, so there is nothing to set. */}
          {draft.mode !== 'wait' && (
            <div className="flex items-center justify-between gap-4">
              <span className="font-medium">Speed, {draft.tempoPct} percent</span>
              <input
                type="range"
                className="mc-range w-64"
                aria-label="Speed"
                min={40}
                max={110}
                step={5}
                value={draft.tempoPct}
                onChange={(e) => setDraft({ ...draft, tempoPct: Number(e.target.value) })}
              />
            </div>
          )}
          <Button className="w-full" onClick={() => onOwn(draft)}>
            {draft.section < 0 ? 'Play all of it' : `Play phrase ${draft.section + 1}`}
          </Button>
          <p className="text-center text-[1.05rem] text-mc-muted">Your own practice is not judged and not kept.</p>
        </div>
      )}

      {(note || strings || children) && (
        <div className="mt-7 space-y-5 border-t border-mc-line pt-5">
          {note && <p className="text-[1.15rem] leading-relaxed text-mc-ink/85">{note}</p>}
          {strings && (
            <div className="flex items-center justify-between gap-4">
              <span className="text-[1.15rem] font-medium">Strings and bass play with you</span>
              <Toggle label="Strings and bass play with you" value={strings.on} onChange={strings.set} />
            </div>
          )}
          {children}
        </div>
      )}
    </Sheet>
  );
}
