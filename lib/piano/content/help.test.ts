import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PIANO_HELP } from './help';

/** What is named in bold and found on the piano, not in the app. */
const ON_THE_PIANO = ['USB TO HOST', 'Generic', 'Local Control', 'Transpose', 'Octave', 'Touch', 'Touch Response'];

describe('help with a piano', () => {
  it('names buttons and settings the way the app does', () => {
    const panel = fs.readFileSync('components/piano/Connection.tsx', 'utf8');
    const named = PIANO_HELP.flatMap((s) => (s.text.match(/\*\*[^*]+\*\*/g) ?? []).map((m) => m.slice(2, -2)));
    expect(named.length).toBeGreaterThan(8);
    for (const name of named) if (!ON_THE_PIANO.includes(name)) expect(panel, name).toContain(name);
  });

  it('covers every kind of piano, in plain words', () => {
    const all = PIANO_HELP.map((s) => `${s.heading} ${s.text}`).join(' ');
    for (const word of ['acoustic', 'digital', 'electric', 'silent system', 'plays its own keys', 'Sixty one', 'Bluetooth', 'cable']) expect(all).toContain(word);
    expect(all).not.toMatch(/[—–]|--/);
  });
});
