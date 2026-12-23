// ============================================================================
// End-to-end regression suite. Run against a production build:
//   npm run build && npx next start -p 3100
//   node scripts/e2e/run.cjs http://localhost:3100 [--out <dir>] [--lanes 2] [--full] [--demos] [--monkey]
//
// Always: the iPad journey, the studio (clock cable, record, reload), rapid
// instrument switching, saved-settings upgrades and touch gestures (fine adjust,
// value bubble, double-tap reset, no page scroll, a momentary lesson step, the
// spectrum scope), the Producer path on iPad (a whole-studio lesson; First
// beat by touch on the Analog Rytm and Groove's pattern SWING), and the demo
// recordings (a hook's level and stop, a loudness-matched demo A/B, the cards' Listen),
// the signal path diagram on every instrument (scripts/e2e/signal-path.cjs) and the
// Elektrons' two-key moves by touch and with a mouse (a4-combos.cjs, rytm-hold.cjs).
// --full: also scripts/smoke.cjs and scripts/lesson-runner.cjs for every
// instrument in devices/index.ts.
// Exits non-zero if anything fails, so it can gate merges.
// ============================================================================
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const base = args.find(a => a.startsWith('http')) ?? 'http://localhost:3100';
const outIdx = args.indexOf('--out');
const outDir = path.resolve(outIdx >= 0 ? args[outIdx + 1] : fs.mkdtempSync('/tmp/synth-e2e-'));
const full = args.includes('--full');
const monkey = args.includes('--monkey');
fs.mkdirSync(outDir, { recursive: true });

const root = path.join(__dirname, '..', '..');
/** Outputs of scripts already run side by side (--lanes) */
const early = new Map();
/** Run a test script and parse the JSON it prints (the last JSON object in stdout) */
function run(script, scriptArgs, timeoutMs = 240_000) {
  let stdout = early.get(path.basename(script) + ' ' + scriptArgs.slice(1).filter(a => !a.startsWith(outDir)).join(' ')) ?? '';
  if (!stdout) try {
    stdout = execFileSync('node', [script, ...scriptArgs], { cwd: root, timeout: timeoutMs, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    stdout = e.stdout?.toString() ?? '';
    if (!stdout.trim()) return { __error: String(e.message).split('\n')[0] };
  }
  const start = stdout.lastIndexOf('\n{') >= 0 ? stdout.lastIndexOf('\n{') + 1 : stdout.indexOf('{');
  try { return JSON.parse(stdout.slice(start)); } catch { return { __error: 'unparseable output: ' + stdout.slice(-200) }; }
}

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== undefined ? `  (${typeof detail === 'string' ? detail : JSON.stringify(detail)})` : ''}`);
}
const loud = v => typeof v === 'number' && v > 0.02;
const quiet = v => typeof v === 'number' && v < 0.01;

// ---- --lanes N: the independent scripts first, N at a time -----------------------
// Each has its own browser and its own storage, so they do not see each other. They share the
// processor: on a small machine keep N low, and run a script that fails here again by itself.
const lanes = Number(args[args.indexOf('--lanes') + 1]) || 1;
if (args.includes('--lanes') && lanes > 1) {
  const o = n => path.join(outDir, n);
  const jobs = [
    ['producer.cjs', o('producer')], ['producer-elektron.cjs', o('producer-elektron')], ['demo-audio.cjs', o('demo-audio')], ['signal-path.cjs'], ['practice.cjs'],
    ['lesson-flow.cjs'], ['touch.cjs', o('touch')], ['journey.cjs', o('journey')], ['switching.cjs'], ['studio.cjs', o('studio')], ['upgrade.cjs'], ['a4-combos.cjs'], ['rytm-hold.cjs'],
    ['outputs.cjs', o('outputs')], ['project-assets.cjs'], ['neighbours.cjs'],
  ];
  const text = execFileSync('node', [path.join(__dirname, 'lanes.cjs'), String(lanes), base, JSON.stringify(jobs)], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
  Object.entries(JSON.parse(text)).forEach(([k, v]) => early.set(k + ' ', v));
}

// ---- iPad journey ------------------------------------------------------------
const j = run(path.join(__dirname, 'journey.cjs'), [base, path.join(outDir, 'journey')]);
const jl = j.log ?? {};
check('journey: runs without errors', !j.__error && (j.errs ?? []).length === 0, j.__error ?? j.errs);
check('journey: studio ▶ plays the on-screen instrument', loud(jl.bigPlayPeak), jl.bigPlayPeak);
check('journey: studio ■ silences it', quiet(jl.afterBigStop), jl.afterBigStop);
check('journey: DFAM TRIGGER by touch', loud(jl.dfamTrigger), jl.dfamTrigger);
check('journey: DFAM RUN by touch', loud(jl.dfamRunning), jl.dfamRunning);
check('journey: switching stops the previous instrument', quiet(jl.afterSwitchSilence), jl.afterSwitchSilence);
check('journey: a quick key tap sounds (Sub 37)', loud(jl.sub37Key), jl.sub37Key);
check('journey: lesson coach opens', jl.coach >= 1, jl.coach);
check('journey: nothing plays by itself after reload', quiet(jl.afterReloadSilence), jl.afterReloadSilence);
check('journey: header fits one row on iPad', typeof jl.headerHeight === 'number' && jl.headerHeight <= 64, jl.headerHeight);
check('journey: no horizontal page scroll', jl.overflowX === false, jl.overflowX);

// ---- Studio ------------------------------------------------------------------
const s = run(path.join(__dirname, 'studio.cjs'), [base, path.join(outDir, 'studio')]);
check('studio: runs without errors', !s.__error && (s.errs ?? []).length === 0, s.__error ?? s.errs);
check('studio: tapping two jacks makes a cable', (s.cables ?? []).length === 1, (s.cables ?? []).length);
check('studio: clocked DFAM plays on ▶', loud(s.playPeak), s.playPeak);
check('studio: recording downloads a WAV', s.wavBytes > 100_000, s.wavBytes);
check('studio: reload keeps rack and cable', s.after?.cables === 1 && (s.after?.rack ?? []).includes('studio-clock'), s.after);

// ---- Rapid switching ---------------------------------------------------------
const w = run(path.join(__dirname, 'switching.cjs'), [base]);
check('switching: no errors', !w.__error && (w.errors ?? []).length === 0, w.__error ?? w.errors);
check('switching: every tab shows its own instrument', w.mismatches === 0 && (w.tabsFound ?? []).length >= 5, { mismatches: w.mismatches, tabs: (w.tabsFound ?? []).length });
check('switching: ends on the last selected instrument', w.lastShown === w.expectedLast, w.lastShown);

// ---- Saved-settings upgrades -------------------------------------------------
const u = run(path.join(__dirname, 'upgrade.cjs'), [base]);
check('upgrade: no errors', !u.__error && (u.errs ?? []).length === 0, u.__error ?? u.errs);
check('upgrade: old DFAM TEMPO keeps its speed (120 -> 30)', u.first?.dfamTempo === 30 && u.first?.version >= 5, u.first);
check('upgrade: other values and instruments untouched', u.first?.vco1 === 220 && u.first?.m32Tempo === 120, u.first);
check('upgrade: runs only once', u.afterReload?.dfamTempo === 30, u.afterReload);
check('upgrade: an untouched Mother-32 DECAY keeps the time it had (400 ms)', u.first?.m32Decay === 400, u.first?.m32Decay);
check('upgrade: settings a rebuild cannot convert start fresh, are kept once, and the learner is told', u.first?.a4Values === 0 && u.first?.a4Kept === 1 && u.first?.notice && u.first?.saveButton && u.afterReload?.a4Kept === 1,
  { values: u.first?.a4Values, kept: [u.first?.a4Kept, u.afterReload?.a4Kept], notice: u.first?.notice, button: u.first?.saveButton });
check('upgrade: completed lessons carry over to their rebuilt successors', u.first?.lessonCarried === true, u.first?.lessonCarried);

// ---- Touch gestures (iPad) -----------------------------------------------------
const t = run(path.join(__dirname, 'touch.cjs'), [base, path.join(outDir, 'touch')]);
const tl = t.log ?? {};
/** Speed relative to a plain drag of the same distance */
const speed = (r, want, tol) => typeof r === 'number' && Math.abs(r - want) <= tol;
const tb = tl.bubble ?? {};
const sw = tl.sideways ?? {};
const tm = tl.momentary ?? {};
const sp = tl.spectrum ?? {};
check('touch: runs without errors', !t.__error && (t.errs ?? []).length === 0, t.__error ?? t.errs);
check('touch: a knob drag moves it at full speed', tl.coarse > 10, tl.coarse);
check('touch: value bubble shows name and value above the finger, then goes', !!tb.during?.label && tb.matchesKnob && tb.aboveFinger && tb.hiddenAfterRelease && !!tb.during?.hint,
  { label: tb.during?.label, value: tb.during?.value, knob: tb.knobText, above: tb.aboveFinger, hint: tb.during?.hint, hidden: tb.hiddenAfterRelease });
check('touch: second finger = fine adjust, lifting it = full speed', speed(tl.secondFinger?.ratio, 0.1, 0.05) && tl.secondFinger?.mode === 'Fine' && speed(tl.secondFinger?.afterLiftRatio, 1, 0.25), tl.secondFinger);
check('touch: long press, then drag = fine adjust', speed(tl.longPress?.ratio, 0.1, 0.05) && tl.longPress?.modeWhileHolding === 'Fine', tl.longPress);
check('touch: sliding sideways = half speed, further = fine', speed(sw.half?.ratio, 0.5, 0.12) && sw.half?.mode === 'Half speed' && speed(sw.fine?.ratio, 0.1, 0.05) && sw.fine?.mode === 'Fine' && sw.half?.sidewaysMoved === 0 && sw.fine?.sidewaysMoved === 0,
  { half: sw.half?.ratio, halfMode: sw.half?.mode, fine: sw.fine?.ratio, fineMode: sw.fine?.mode });
check('touch: double-tap resets to default, slow taps do not', tl.doubleTap?.after === 0 && tl.doubleTap?.mode === 'Reset to default' && tl.doubleTap?.slowTaps === 50, tl.doubleTap);
check('touch: no page scroll while dragging a knob (beside the panel scrolls)', tl.scroll?.duringKnobDrag === 0 && tl.scroll?.withSecondFinger === 0 && tl.scroll?.knobMoved > 10 && tl.scroll?.lockReleased === true && tl.scroll?.besidePanel > 100, tl.scroll);
check('touch: a momentary-button do-step counts taps and completes', tm.before?.presses === 0 && tm.before?.ring === 'ssc-spot-target' && tm.afterOne?.presses === 1 && !tm.afterOne?.satisfied && /1 of 2/.test(tm.afterOne?.counter ?? '')
  && tm.afterTwo?.satisfied && tm.afterTwo?.ring === 'ssc-spot-done' && tm.afterTwo?.gotIt && tm.advanced,
  { presses: [tm.before?.presses, tm.afterOne?.presses, tm.afterTwo?.presses], counter: tm.afterOne?.counter, ring: tm.afterTwo?.ring, advanced: tm.advanced });
check('touch: spectrum scope draws the output while it plays', sp.playing?.mode === 'spectrum' && sp.flippedTo === 'wave' && sp.playing?.sized && sp.quiet?.lit < 40 && sp.playing?.cols > 0.3 * (sp.playing?.W ?? 1e9),
  { quiet: sp.quiet?.lit, playingCols: sp.playing?.cols, width: sp.playing?.W, mode: sp.playing?.mode, flip: sp.flippedTo });

// ---- The learning flow: shuffled answers, "Next lesson", steps that wait for the learner ----
const lf = run(path.join(__dirname, 'lesson-flow.cjs'), [base]);
check('lessons: answers are shuffled and still count, "Next lesson" follows the open path, a small turn is not done for you, a question fits the iPad coach by touch', !lf.__error && lf.ok && (lf.errs ?? []).length === 0,
  lf.__error ?? { shownFirst: lf.options?.shownFirst, sides: lf.options?.sides, bothLast: lf.options?.bothLast, next: lf.next?.then, waits: lf.waits?.before, ipad: lf.ipad && { fits: lf.ipad.fits, nextAfterAnswer: lf.ipad.nextAfterAnswer, right: lf.ipad.right, moved: lf.ipad.moved } });

// ---- The signal path diagram on every instrument, by touch -------------------------
const spd = run(path.join(__dirname, 'signal-path.cjs'), [base], 420_000);
check('signal path: on all seven instruments a block lights its controls (an Elektron opens its page), a touched control marks its block, a lesson step keeps the panel',
  !spd.__error && spd.ok && (spd.errs ?? []).length === 0 && Object.keys(spd.report ?? {}).length === 7, spd.__error ?? { failed: spd.failed, errs: spd.errs, instruments: Object.keys(spd.report ?? {}).length });

// ---- Analog Four two-key moves, with two fingers ------------------------------------
const ac = run(path.join(__dirname, 'a4-combos.cjs'), [base]);
check('analog four: [PARAMETER] + [YES] / [NO] rolls and reloads a page, a held track key is CONTROL ALL and [NO] reverts it',
  !ac.__error && ac.ok && (ac.errs ?? []).length === 0, ac.__error ?? { failed: ac.failed, errs: ac.errs });

// ---- Analog Rytm: a key held with the mouse, and with a finger ----------------------
const rh = run(path.join(__dirname, 'rytm-hold.cjs'), [base]);
check('analog rytm: a right-click or Alt-click holds a key for the two-key moves, and two fingers do them by touch',
  !rh.__error && rh.ok && (rh.errs ?? []).length === 0, rh.__error ?? { failed: rh.failed, errs: rh.errs });

// ---- Learning that carries on; the way in to every instrument ------------------------
const pr = run(path.join(__dirname, 'practice.cjs'), [base], 420_000);
check('practice: a lesson survives a reload and gives the own patch back, Learn leads with today, and on all seven instruments Start here, Hear it, Next preset and ear practice work',
  !pr.__error && pr.ok && Object.keys(pr.log ?? {}).length === 8, pr.__error ?? { failed: pr.failed, errs: pr.errs });

// ---- Keyward and Fretward, on the same site -------------------------------------------
const nb = run(path.join(__dirname, 'neighbours.cjs'), [base], 120_000);
check("neighbours: /piano and /guitar keep their own manifest, styles and App Store pages, and Synth Studio leads to Keyward",
  !nb.__error && nb.ok, nb.__error ?? { failed: nb.failed, errs: nb.errs });

// ---- Separate outputs (DeviceModule.studio.outputs) ---------------------------
const so = run(path.join(__dirname, 'outputs.cjs'), [base, path.join(outDir, 'outputs')]);
check('separate outputs: a channel of its own that routes, mutes, shows in the mixer and goes when off', !so.__error && so.ok && (so.errs ?? []).length === 0,
  so.__error ?? { on: so.on && { strip: so.on.strip, rms: so.on.rms }, ui: so.ui, mute: so.mute, off: so.off && { strip: so.off.strip } });

for (const [device, output, what, hold] of [
  ['analog-rytm', 'bd', 'the Rytm\'s BD TRACK OUT takes the kick'],
  // the A4's demo song changes level from section to section: hold the groove (A02). TRACK 3 is
  // the bass, a quarter of the groove's level, so its leaving the main channel is well clear of the
  // measurement's spread (TRACK 1 is about a seventh, too close to call every time)
  ['analog-four', 't3', 'the A4\'s TRACK 3 output takes its voice', 'A02'],
]) {
  const sr = run(path.join(__dirname, 'outputs-device.cjs'), [base, device, output, ...(hold ? [hold] : [])]);
  check(`separate outputs: ${what} to its own channel and back`, !sr.__error && sr.ok && (sr.errs ?? []).length === 0,
    sr.__error ?? { before: sr.before, mainWithOut: sr.mainWith, out: sr.bd, after: sr.after, inherit: sr.inherit });
}

// ---- Project files carry user samples ------------------------------------------
const pa = run(path.join(__dirname, 'project-assets.cjs'), [base]);
check('projects: a Rytm user sample travels inside the project file to an empty browser', !pa.__error && pa.ok && (pa.errs ?? []).length === 0,
  pa.__error ?? { saved: pa.saved?.first?.id, before: pa.before, after: pa.after });

// ---- Producer path on iPad ---------------------------------------------------
const pp = run(path.join(__dirname, 'producer.cjs'), [base, path.join(outDir, 'producer')], 600_000);
check('producer path: iPad walkthrough of a whole-studio lesson', !pp.__error && pp.total > 0 && (pp.failed ?? []).length === 0 && (pp.errs ?? []).length === 0,
  pp.__error ?? { passed: pp.passed, total: pp.total, failed: pp.failed });
const pe = run(path.join(__dirname, 'producer-elektron.cjs'), [base, path.join(outDir, 'producer-elektron')], 600_000);
check('producer path: iPad walkthrough of First beat by touch, and Groove\'s pattern SWING', !pe.__error && pe.total > 0 && (pe.failed ?? []).length === 0 && (pe.errs ?? []).length === 0,
  pe.__error ?? { passed: pe.passed, total: pe.total, failed: pe.failed });

// ---- Demo recordings on iPad (lib/studio/demoAudio.ts) ----------------------------
const da = run(path.join(__dirname, 'demo-audio.cjs'), [base, path.join(outDir, 'demo-audio')], 300_000);
const dal = da.log ?? {};
const daOk = name => (da.failed ?? []).every(f => !f.name.startsWith(name));
check('demo recordings: runs without errors', !da.__error && da.total > 0 && (da.errs ?? []).length === 0, da.__error ?? da.errs);
check('demo recordings: a hook plays at the expected level (manifest loudness + trim, ±1 LU)', !da.__error && daOk('hook: it plays at the expected level'), dal.hook);
check('demo recordings: Next stops the hook (silent within 300 ms)', !da.__error && daOk('hook: Next stops it'), dal.afterNext);
check('demo recordings: a demo A/B plays both sides at the same loudness, near the studio\'s level', !da.__error && daOk('A/B: A and B') && daOk('A/B: it plays near'), dal.ab);
check('demo recordings: the studio keeps running underneath, held back from the speakers', !da.__error && daOk('A/B: the speakers'), dal.ab && { a: dal.ab.a, speakersA: dal.ab.speakersA, studio: dal.ab.studioPlaying });
check('demo recordings: a second press, the studio\'s ▶ and ■ stop it', !da.__error && daOk('A/B: pressing the lit side') && daOk('A/B: the studio'), { second: dal.secondPress, stop: dal.studioStop, play: dal.studioPlay });
check('demo recordings: the demo cards\' Listen plays the song without loading it', !da.__error && daOk('cards:'), dal.listen);
check('demo recordings: every check', !da.__error && (da.failed ?? []).length === 0, da.__error ?? { passed: da.passed, total: da.total, failed: da.failed });

// ---- Demo tracks (--demos, or --full) -------------------------------------------
// Each demo loaded from the studio, played from bar 1 to its end, its mix measured and bounced
// (scripts/e2e/demos.cjs; about 20 minutes, the demos play in real time)
if (full || args.includes('--demos')) {
  const dm = run(path.join(__dirname, 'demos.cjs'), [base, '--out', path.join(outDir, 'demos')], 3_600_000);
  for (const [id, d] of Object.entries(dm.demos ?? {})) {
    for (const c of d.checks ?? []) check(`demo ${id}: ${c.name}`, c.ok, c.detail);
  }
  if (dm.__error || !Object.keys(dm.demos ?? {}).length) check('demos: run', false, dm.__error ?? 'no report');
}

// ---- Every instrument (--full) -----------------------------------------------
if (full) {
  const registry = fs.readFileSync(path.join(root, 'devices', 'index.ts'), 'utf8');
  const devices = [...registry.matchAll(/^\s+id: '([^']+)'/gm)].map(m => m[1]);
  // Instruments that make no sound on their own (a clock, external gear)
  const silent = new Set(['studio-clock', 'midi-synth', 'audio-in', 'wam-plugin']);
  for (const d of devices) {
    const r = run(path.join(root, 'scripts', 'smoke.cjs'), [base, d, outDir]);
    const desk = r.sizes?.desktop ?? {};
    check(`smoke ${d}: no errors`, !r.__error && (r.errors ?? []).length === 0, r.__error ?? r.errors);
    check(`smoke ${d}: silent at rest`, quiet(desk.idlePeak ?? 0), desk.idlePeak);
    if (!silent.has(d)) check(`smoke ${d}: makes sound`, [desk.noteA, desk.transportPeak, desk.buttonPeak].some(loud), { note: desk.noteA, transport: desk.transportPeak, buttons: desk.buttonPeak });
    check(`smoke ${d}: fits without horizontal scroll`, desk.overflowX === false && r.sizes?.ipad?.overflowX === false, { desktop: desk.overflowX, ipad: r.sizes?.ipad?.overflowX });
    const l = run(path.join(root, 'scripts', 'lesson-runner.cjs'), [base, d], 900_000);
    if (l.lessons) check(`lessons ${d}: all ${l.lessons} complete`, l.failedLessons === 0 && (l.errors ?? []).length === 0, l.failedLessons ? l.details : l.errors);
  }
}

// ---- Monkey tests (--monkey): random use, no page errors allowed ---------------
if (monkey) {
  const registry = fs.readFileSync(path.join(root, 'devices', 'index.ts'), 'utf8');
  const devices = [...registry.matchAll(/^\s+id: '([^']+)'/gm)].map(m => m[1]);
  for (const d of devices) {
    const m = run(path.join(__dirname, 'monkey.cjs'), [base, d, '30', '7'], 180_000);
    check(`monkey ${d}: 30 s of random use without a page error`, !m.__error && m.errors === 0, m.__error ?? (m.errors ? m.first : { actions: m.actions }));
  }
  const sm = run(path.join(__dirname, 'studio-monkey.cjs'), [base, '120', '5'], 400_000);
  check('monkey studio: 2 min of random studio use without a page error', !sm.__error && sm.errors === 0, sm.__error ?? (sm.errors ? sm.first : { actions: sm.actions, rack: sm.end?.rack }));
}

const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed. Screenshots and files: ${outDir}`);
fs.writeFileSync(path.join(outDir, 'e2e-results.json'), JSON.stringify(results, null, 2));
process.exit(failed.length ? 1 : 0);
