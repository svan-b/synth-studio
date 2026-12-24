import { beforeEach, describe, expect, it, vi } from 'vitest';
import { allPieces, entryOf, findPiece, isBookPiece, ownEntries, pieceInfo, pieceScore } from '../content/catalog';
import type { Piece } from '../content/types';
import { MOST_OWN } from '../content/own';
import { pieceFrom } from '../import/keep';
import { openMusic } from '../import/open';
import { describeBackup, readBackup } from './backup';
import { applyResult, newPieceState, nextTask } from './coach';
import { currentSong, planDay } from './planner';
import { COURSE, exportData, usePiano } from './store';

const TODAY = '2026-03-02';

/** A tune for two hands, as a notation program would save it. */
const FILE = `<?xml version="1.0"?>
<score-partwise version="4.0">
  <work><work-title>Morning walk</work-title></work>
  <identification><creator type="composer">A. Learner</creator></identification>
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">${Array.from({ length: 8 }, (_, i) => `
    <measure number="${i + 1}">
      ${i === 0 ? '<attributes><divisions>1</divisions><key><fifths>1</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>' : ''}
      ${['G', 'A', 'B', i === 3 || i === 7 ? 'G' : 'D']
        .map((s) => `<note><pitch><step>${s}</step><octave>4</octave></pitch><duration>1</duration><type>quarter</type><staff>1</staff></note>`)
        .join('')}
      <backup><duration>4</duration></backup>
      <note><pitch><step>G</step><octave>2</octave></pitch><duration>4</duration><type>whole</type><staff>2</staff></note>
    </measure>`).join('')}
  </part>
</score-partwise>`;

async function opened(): Promise<Piece> {
  return pieceFrom(await openMusic('morning.musicxml', new TextEncoder().encode(FILE)), undefined, TODAY);
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(`${TODAY}T10:00:00`) });
  usePiano.setState({ own: [], pieces: {}, recordings: {}, cards: {}, lessons: {}, session: null, profile: { onboarded: true, experience: 'new', minutes: 20, startedOn: TODAY } });
});

describe('music of the learner', () => {
  it('becomes a piece like any other', async () => {
    const piece = await opened();
    expect(piece.title).toBe('Morning walk');
    expect(piece.composer).toBe('A. Learner');
    expect(usePiano.getState().addOwn(piece)).toBe(true);
    expect(findPiece(piece.id)).toBe(piece);
    expect(allPieces()[allPieces().length - 1].id).toBe(piece.id);
    expect(isBookPiece(piece.id)).toBe(true);
    expect(pieceScore(piece.id).key).toBe('G');
    const info = pieceInfo(piece.id);
    expect(info.sections).toEqual([
      [0, 3],
      [4, 7],
    ]);
    expect(entryOf(piece.id)?.shelf).toBe('own');
    // The coach teaches it from its first play through, as it does ours.
    const state = newPieceState(info, TODAY);
    expect(nextTask(info, state)?.scope.type).toBe('trial');
    const after = applyResult(info, { ...state, trial: 'done' }, nextTask(info, { ...state, trial: 'done' })!, null, TODAY);
    expect(after.state.sections[0].rung).toBe(1);
  });

  it('has a place in the day once it is chosen', async () => {
    const piece = await opened();
    usePiano.getState().addOwn(piece);
    usePiano.getState().setProfile({ song: piece.id });
    const s = usePiano.getState();
    expect(currentSong(s.profile.song, s.pieces)).toBe(piece.id);
    const { blocks } = planDay({ minutes: 20, lessons: s.lessons, pieces: s.pieces, cards: s.cards, song: s.profile.song, now: new Date(), again: true });
    expect(blocks.some((b) => b.kind === 'piece' && b.id === piece.id)).toBe(true);
  });

  it('can be renamed, and taken away with all that was kept about it', async () => {
    const piece = await opened();
    const { addOwn, renameOwn, removeOwn, setPiece, setProfile, keepSession, addCards, keepRecording } = usePiano.getState();
    addOwn(piece);
    renameOwn(piece.id, '  A walk ');
    expect(findPiece(piece.id)?.title).toBe('A walk');
    renameOwn(piece.id, '   ');
    expect(findPiece(piece.id)?.title).toBe('A walk');

    setPiece(piece.id, newPieceState(pieceInfo(piece.id), TODAY));
    setProfile({ song: piece.id });
    addCards([`piece:${piece.id}`, 'read:C4']);
    keepRecording(piece.id, { bpm: 60, lead: 0, notes: [[60, 0, 1, 0.5]], pedal: [], seconds: 1 });
    keepSession({ on: TODAY, index: 0, blocks: [{ kind: 'piece', id: piece.id, minutes: 5, title: 'A walk', detail: '' }] });
    removeOwn(piece.id);
    const s = usePiano.getState();
    expect(findPiece(piece.id)).toBeUndefined();
    expect(ownEntries()).toEqual([]);
    expect(s.pieces).toEqual({});
    expect(s.recordings).toEqual({});
    expect(Object.keys(s.cards)).toEqual(['read:C4']);
    expect(s.profile.song).toBeUndefined();
    expect(s.profile.minutes).toBe(20);
    expect(s.session).toBeNull();
    // Progress that names a piece no longer there is passed over, and nothing falls down.
    expect(currentSong(piece.id, { [piece.id]: newPieceState({ ...pieceInfo('moonlight'), id: piece.id }, TODAY) })).toBeNull();
  });

  it('has room for a good many, and says when it is full', async () => {
    const piece = await opened();
    const { addOwn } = usePiano.getState();
    for (let i = 0; i < MOST_OWN; i++) expect(addOwn({ ...piece, id: `own-${i}` })).toBe(true);
    expect(addOwn({ ...piece, id: 'own-over' })).toBe(false);
    expect(usePiano.getState().own).toHaveLength(MOST_OWN);
  });
});

describe('a backup with music of the learner in it', () => {
  it('brings it back with its progress', async () => {
    const piece = await opened();
    const s = usePiano.getState();
    s.addOwn(piece);
    s.setProfile({ song: piece.id });
    s.setPiece(piece.id, { ...newPieceState(pieceInfo(piece.id), TODAY), joined: 1, trial: 'done' });
    s.keepRecording(piece.id, { bpm: 60, lead: 0, notes: [[60, 0, 1, 0.5]], pedal: [], seconds: 1 });
    const text = exportData();
    s.removeOwn(piece.id);
    const backup = readBackup(text, COURSE)!;
    expect(describeBackup(backup)).toContain('one piece of your own music');
    expect(usePiano.getState().importData(text)).toBe(true);
    const back = usePiano.getState();
    expect(back.own).toEqual([piece]);
    expect(back.pieces[piece.id].joined).toBe(1);
    expect(back.recordings[piece.id]).toBeDefined();
    expect(back.profile.song).toBe(piece.id);
    expect(findPiece(piece.id)).toEqual(piece);
    // And a restore can be taken back.
    expect(back.undoImport()).toBe(true);
    expect(usePiano.getState().own).toEqual([]);
  });

  it('leaves the end keys of the piano it is brought to as they were found', () => {
    const { setSettings, importData } = usePiano.getState();
    const ends = () => [usePiano.getState().settings.highKey, usePiano.getState().settings.lowKey];
    setSettings({ highKey: 108, lowKey: 21 });
    const big = exportData();
    setSettings({ highKey: 96, lowKey: 36 });
    expect(importData(big)).toBe(true);
    expect(ends()).toEqual([96, 36]);
    // An iPad that has not been shown its piano yet takes them from the backup.
    setSettings({ highKey: undefined, lowKey: undefined });
    expect(importData(big)).toBe(true);
    expect(ends()).toEqual([108, 21]);
    setSettings({ highKey: undefined, lowKey: undefined });
  });

  it('leaves the way this iPad hears its piano, and the tuning of it, as they are', () => {
    const { setSettings, importData } = usePiano.getState();
    setSettings({ byEar: true, pianoTuning: -35, heardKeys: 61, alongByEar: false, keysOnIpad: true, metronome: false });
    const theirs = exportData();
    setSettings({ byEar: undefined, pianoTuning: undefined, heardKeys: undefined, alongByEar: true, keysOnIpad: undefined, metronome: true });
    expect(importData(theirs)).toBe(true);
    const { byEar, pianoTuning, heardKeys, alongByEar, keysOnIpad, metronome } = usePiano.getState().settings;
    expect([byEar, pianoTuning, heardKeys, alongByEar, keysOnIpad, metronome]).toEqual([undefined, undefined, undefined, true, undefined, false]);
    setSettings({ metronome: true });
  });

  it('is not trusted', async () => {
    const piece = await opened();
    const wrap = (own: unknown) => JSON.stringify({ app: 'middle-c', course: COURSE, profile: { onboarded: true, minutes: 20 }, own, lessons: {}, pieces: {} });
    const read = (own: unknown) => readBackup(wrap(own), COURSE)!.own;
    expect(read([piece])).toHaveLength(1);
    expect(read('music')).toEqual([]);
    expect(read([null, 3, { id: 'own-x' }])).toEqual([]);
    // It cannot stand in for a piece of the app's own, and one name is kept once.
    expect(read([{ ...piece, id: 'moonlight' }])).toEqual([]);
    expect(read([piece, piece])).toHaveLength(1);
    // Notes that do not add up, or a key there is none of.
    expect(read([{ ...piece, rh: 'C4q C4q' }])).toEqual([]);
    expect(read([{ ...piece, key: 'constructor' }])).toEqual([]);
    expect(read([{ ...piece, time: [0, 4] }])).toEqual([]);
    // Phrases that reach past the end are cut again.
    expect(read([{ ...piece, sections: [[1, 99]] }])[0].sections).toBeUndefined();
    // A backup from before the app opened files has none, and is as good as ever.
    expect(readBackup(JSON.stringify({ app: 'middle-c', course: COURSE, profile: { onboarded: true, minutes: 20 }, lessons: {}, pieces: {} }), COURSE)!.own).toEqual([]);
  });
});
