'use client';
// ============================================================================
// Start here: the few controls that change this instrument's sound most.
//
// A Sub 37 has over sixty controls on its panel and nothing on it says which ones matter
// first. This names them, with what turning each one up does. A tap
// lights the control on the panel (on an Elektron it opens its page), moves it from low to
// high while the instrument plays, and puts it back.
// ============================================================================

import { memo } from 'react';

export interface KeyControl { id: string; label: string; say: string }

function KeyControls({ items, active, onPick, onClose }: { items: KeyControl[]; active: string | null; onPick: (id: string) => void; onClose: () => void }) {
  return (
    <div className="flex items-center gap-2 mb-2 select-none" role="group" aria-label="Start here: the controls that change the sound most" data-key-controls>
      <div className="flex-1 min-w-0 flex gap-1.5 overflow-x-auto" style={{ WebkitOverflowScrolling: 'touch' }}>
        {items.map(k => {
          const on = active === k.id;
          return (
            <button
              key={k.id}
              type="button"
              data-key-control={k.id}
              aria-pressed={on}
              onClick={() => onPick(k.id)}
              title={`${k.label}: ${k.say}. Tap to hear it`}
              className={`flex-1 basis-[132px] min-w-[132px] min-h-[44px] px-2.5 py-1 rounded-lg border text-left leading-tight ${on ? 'bg-amber-200 border-amber-200 text-black' : 'bg-[#1d2024] border-[#34383f] text-gray-100 hover:border-[#5a616b]'}`}
            >
              <span className="block text-[12px] font-bold truncate"><span aria-hidden="true" className={on ? '' : 'text-amber-200'}>▶ </span>{k.label}</span>
              <span className={`block text-[11px] ${on ? 'text-black/75' : 'text-gray-400'}`}>{k.say}</span>
            </button>
          );
        })}
      </div>
      <button type="button" onClick={onClose} className="shrink-0 min-h-[44px] min-w-[36px] text-gray-400 hover:text-white text-sm" aria-label="Hide Start here">✕</button>
    </div>
  );
}
export default memo(KeyControls);
