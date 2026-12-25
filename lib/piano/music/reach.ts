/**
 * Music for a keyboard that is too short for it.
 *
 * A note beyond either end is moved by octaves to the nearest key of its name.
 * Where the hand has that key down already, as in the octaves a left hand
 * plays low in the bass, the note is left out, which is what a player does at
 * a short keyboard. It is done while the music is read, so that the page, the
 * keys that are shown, the app's own playing and what it listens for agree.
 */

import type { MidiRange, NoteEvent, StaffEvent } from './score';
import { pitchToMidi } from './theory';

/**
 * Move one line of a hand to where there are keys. The events are changed as
 * they stand, and the notes that are left are given back. Fingers that were
 * written for other keys are taken away with them.
 */
export function bringWithin(events: StaffEvent[], notes: NoteEvent[], reach: MidiRange): NoteEvent[] {
  const inside = (midi: number) => midi >= reach.low && midi <= reach.high;
  const byId = new Map(notes.map((n) => [n.id, n]));
  const left = new Set<string>();
  for (const ev of events) {
    const heads = ev.pitches.map((pitch, i) => ({
      id: ev.noteIds[i],
      pitch,
      midi: pitchToMidi(pitch),
      tie: ev.tieToNext && (ev.ties ? ev.ties[i] === true : true),
    }));
    if (heads.every((h) => inside(h.midi))) continue;
    const kept = new Map(heads.filter((h) => inside(h.midi)).map((h) => [h.midi, h]));
    for (const h of heads) {
      if (inside(h.midi)) continue;
      const octaves = h.midi < reach.low ? Math.ceil((reach.low - h.midi) / 12) : -Math.ceil((h.midi - reach.high) / 12);
      const midi = h.midi + 12 * octaves;
      if (kept.has(midi) || !inside(midi)) {
        left.add(h.id);
        continue;
      }
      kept.set(midi, { ...h, midi, pitch: { ...h.pitch, octave: h.pitch.octave + octaves } });
    }
    const now = Array.from(kept.values()).sort((a, b) => a.midi - b.midi);
    const some = now.some((h) => h.tie);
    ev.pitches = now.map((h) => h.pitch);
    ev.noteIds = now.map((h) => h.id);
    ev.tieToNext = some;
    ev.ties = some && !now.every((h) => h.tie) ? now.map((h) => h.tie) : undefined;
    ev.fingers = undefined;
    for (const h of now) {
      const note = byId.get(h.id);
      if (note) Object.assign(note, { midi: h.midi, pitch: h.pitch, finger: undefined });
    }
  }
  return left.size > 0 ? notes.filter((n) => !left.has(n.id)) : notes;
}
