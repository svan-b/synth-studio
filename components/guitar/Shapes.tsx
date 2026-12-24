'use client';

import { useState } from 'react';
import { shapeFixed, useGuitar } from '@/lib/guitar/learn/store';
import { easyShape, fingerCount, fullShape, isSmall, sayChord } from '@/lib/guitar/music/chords';
import { LiveChord } from './ChordDiagram';
import { useShapes } from './hooks';
import { Icon, Prose, Sheet } from './ui';

/** Can this chord be held both small and full, and is it the learner's to choose now? */
export function hasChoice(chord: string): boolean {
  return easyShape(chord) !== null && !shapeFixed(chord);
}

/** What the switch says: the way of holding the chord it would go to. */
export function shapeOffer(chord: string): string {
  return isSmall(chord) ? 'Use the full chord' : 'Use the small chord';
}

/** Hold a chord small or full from now on. Nothing is shown for a chord with only one way to hold it. */
export function ShapeSwitch({ chord, className = '' }: { chord: string; className?: string }) {
  useShapes();
  const choose = useGuitar((s) => s.chooseShape);
  if (!hasChoice(chord)) return null;
  return (
    <button
      type="button"
      onClick={() => choose(chord, isSmall(chord) ? 'full' : 'small')}
      className={`inline-flex min-h-[2.75rem] items-center gap-2 rounded-full border-2 border-os-line bg-os-surface px-4 text-left text-[1.05rem] font-semibold leading-tight text-os-ink ${className}`}
    >
      <Icon.Hand size={18} />
      {shapeOffer(chord)}
    </button>
  );
}

/** One chord, large: where the fingers go, how it sounds, and which way to hold it. */
export function ChordSheet({ chord, variant, onClose }: { chord: string; variant?: string; onClose: () => void }) {
  useShapes();
  const [note, setNote] = useState<string | null>(null);
  const small = !variant && isSmall(chord);
  const other = small ? fullShape(chord) : easyShape(chord);
  const fingers = other ? fingerCount(other) : 0;
  return (
    <Sheet open onClose={onClose} title={`${sayChord(chord)}`} wide>
      <div className="flex flex-col items-center gap-5 py-2">
        <LiveChord chord={chord} variant={variant} width={260} well onNote={setNote} heading={<div className="font-os-serif text-[4rem] font-semibold leading-none">{chord}</div>} />
        <Prose text={note ?? (small ? `This is the small ${sayChord(chord)}. The finger you put down now is one the full chord keeps.` : '')} className="max-w-xl text-center text-[1.15rem] text-os-muted" />
        {!variant && hasChoice(chord) && (
          <div className="flex flex-col items-center gap-2">
            <ShapeSwitch chord={chord} />
            <p className="text-[1.05rem] text-os-muted">
              {small ? `It takes ${fingers === 1 ? 'one finger' : `${fingers} fingers`} and sounds bigger.` : `It takes ${fingers === 0 ? 'no fingers at all' : fingers === 1 ? 'one finger' : `${fingers} fingers`}. Every song then shows it that way, and you can change back at any time.`}
            </p>
          </div>
        )}
      </div>
    </Sheet>
  );
}
