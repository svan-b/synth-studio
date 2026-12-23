# Synth Studio: status and next actions (updated 2026-12-23, everything merged)

Working branch: `claude/dfam-documentation-review-iYhxN` (PR #54). Everything below
marked **merged** is on this branch, built and verified. Everything marked **in progress** is on
its own `wip/*` branch on GitHub, committed but **not yet merged**.

## 1. Merged and verified on the working branch

| What | Notes |
|---|---|
| Studio v2 | Rack, cables, routing, sync, arranger, recorder, projects, Review, lesson coach v2 |
| Producer-grade studio | Clean unity master, −1 dBTP true-peak limiter, BS.1770 LUFS meters, mixer strips with sends to a tempo delay and Reverb2, undo/redo, stems, bounce, count-in, loop |
| All seven instruments rebuilt to their manuals | DFAM, Xone:96, Sub 37, Analog Four MKII, Mother-32, Subharmonicon, Analog Rytm MKII. Each passes audio QA at −18 LUFS with 0 flagged presets and plays all its lessons |
| Independent expert reviews | A second agent re-checked each instrument against its manual and fixed what it found. All seven are merged: DFAM, Subharmonicon, Xone:96, Analog Four, Mother-32, Sub 37, Analog Rytm. Each writes `devices/<id>/REVIEW.md` |
| Producer path | Lesson API v3 studio state (whole-studio starts, saved learner studios, loudness-matched A/B, master/channel meters, bounces, mixer and arranger checks, pattern SWING) and all 15 Producer path lessons, from a first beat to a mastered, bounced track. See "Lesson API v3" in `docs/PEDAGOGY.md` |
| Clock chip | Every instrument that can follow the studio clock shows **Clock: studio / own tempo** above its panel. One tap lets a patch sheet play at its drawn TEMPO |
| Stale-module fix | `useDeviceModule` reads the hub cache on every render, so switching never pairs one instrument's layout with another's data |
| 60 ms minimum note gate | A quick tap on an on-screen key always sounds |
| Play starts clocked gear | The studio ▶ presses RUN on every unsynced instrument, cable-clocked ones included, before the clock starts |
| Saved-settings upgrades | `lib/studio/upgrades.ts`: store v13 / project v10. Untouched controls keep their old defaults; completed lessons carry over to rebuilt successors; settings no conversion can carry are kept and offered as a file. Table in section 3 |
| DSP core v2 | Band-limited VCO, 2× ladder, DAHDSR env, SVF, Reverb2 (FDN), Chorus. `/bench` page; see `docs/DSP.md` |
| Elektron sequencer library + UI kit | `docs/ELEKTRON_SEQUENCER.md` (233 tests) |
| Bring your own gear | Web MIDI, Practice synth (works on iPad without hardware), audio input, Web Audio plugins, 16 lessons, Safari guidance. See `docs/EXTERNAL_GEAR.md` |
| Audio QA tool | `scripts/audio-qa.cjs`, see `docs/AUDIO_QA.md`: LUFS, true peak, DC, clicks, stuck tails per preset. Baseline regenerated at aa0a41a: 271 presets on 7 instruments, medians −18.0 to −19.1 LUFS, 2 intermittent click flags (each clean in 4 of 4 re-runs) |
| E2E regression suite | `npm run test:e2e` (scripts/e2e/run.cjs): the core checks, both iPad Producer walkthroughs and the demo recordings. `--demos` adds the three demo tracks in real time; `--full` adds those plus smoke and lessons for every instrument: **138/138** at the final run |
| Signal path | Each instrument's own flow chart above its panel, from its manual: a block lights its controls (an Elektron opens its page), a touched control marks its block. Validated and in the core e2e |
| iPad | Home-screen install, floating lesson coach, 44 px touch targets, fine-adjust gestures, value bubble. Fit may shrink a panel up to 20 % so it ends above the bottom of the screen (the whole Xone:96 at 87 %, the A4 at 90 %), and the control readout shares the toolbar row. First-load JS 198 kB (MIDI, studio view and coach load on demand) |
| Research notes | `docs/research/<device>/` (sources, signal-flow, presets, lessons) from the official manuals, in our own words. See `docs/research/COPYRIGHT-RULES.md` |

## Live log (session 3, 2026-10-29, after a usage-limit pause)

- **`main` merged into the working branch**, so PR #54 has no conflicts left. `main` had gained two other apps, **Keyward** (piano, `/piano`, `ios/`) and **Fretward** (guitar, `/guitar`, `ios-guitar/`), 71 commits since the branches split. `main` itself is unchanged.
  - Text conflicts in six files (`.gitignore`, `README.md`, `app/page.tsx`, `package.json`, the lock file, `tailwind.config.ts`): both sides kept. The lock file starts from `main`'s, so every package the two apps ship keeps its exact version. The link to Keyward is in the home page's footer.
  - **The iPad app packages stay free of Synth Studio.** Merged as it was, `ios/build-web.sh` packed 45 extra code files into Keyward, 15 of them naming the instruments. Synth Studio's pages are now called `page.web.tsx`, an ending that the app build (`MC_APP=1`) leaves out (`next.config.mjs`), and both build scripts stop if any of it gets in. The packages hold the same files as `main`'s and are slightly smaller.
  - **Their Home Screen install is still their own.** `app/manifest.ts` overrode the manifests of `/piano` and `/guitar`, so adding Keyward to the Home Screen would have installed Synth Studio. It is now `public/manifest.webmanifest`, named in the root layout.
  - **Our page-wide styles stay ours.** They moved from `app/globals.css` to `app/studio.css`, which only our pages import.
  - Checked against a build of `main`: `/piano`, `/guitar` and their privacy and support pages, light, dark and with reduced motion, are the same to the pixel, with the same page heads and no errors. `scripts/e2e/neighbours.cjs` keeps it so, in the core e2e (it fails on the plain merge).
  - Gate: tsc, lint, validate (0 errors, 0 findings), the piano and guitar unit tests (338 passed), the piano licence notices check, build; core e2e 56/56; both iPad app packages build. First-load JS 212 kB. No device, sound, preset or lesson changed, so the lesson runner and audio QA were not run again.
- All agents stopped at a usage limit. Their worktrees were checkpointed as `WIP (checkpoint by coordinator …)` commits, pushed to their `wip/*` branches, and the agents resumed from there after the reset.
- f671920: merged the **producer path** engine and its first 8 lessons (lesson runner 13 studio lessons, 0 failed; iPad walkthrough 24/24).
- 8bb8143: merged the **Subharmonicon review**: the EG-off behaviour is explained, the panel is legible on iPad, and the output has a DC servo.
- 4e0a2cb: the iPad producer walkthrough is part of the e2e gate (35/35).
- ac26e30: merged the **Xone:96 review**.
  - Meters behave like LED ladders, so the decks read as the guide says: average 0 to +3, peaks +4 to +6.
  - The compact view works by touch, PHONES 2 is fed straight after the EQ as in the block diagram, and the mid EQ follows the p.10 graph.
  - Audio QA 0/21; lessons 18, 0 failed.
- 9874026: merged the **Analog Four review**.
  - The panel looks like the black unit.
  - BND, FDB self-oscillation and the accent filter depth now work as in the manual.
  - Portamento applies to played notes only, and a studio stop fades the delay and reverb tails.
  - Transport audio QA went from 8/47 flagged to 0/47; lessons 20, 0 failed.
- d067af2: merged the **Mother-32 review**.
  - HI PASS no longer rings, and RESONANCE brings the bass back (p.14).
  - DECAY spans 10 ms – 7 s, so the patch sheets play as drawn.
  - The output and VCF jack are capped near the manual's levels.
  - Audition audio QA went from 3/43 flagged to 0/43; lessons 19, 0 failed, 0 manual.
- 76d4c40: upgrade store v12 / project v9 keeps an untouched Mother-32 DECAY at 60 ms (the default became 180 ms) and is checked in e2e (36 checks).
- c5abb5a: the Clock chip. The Subharmonicon's patch sheets played 1.5–6× slow while it followed the studio clock.
  - Sync stays on by default, so ▶ keeps everything in time, as hardware would on MIDI clock.
  - Each syncable instrument now has a **Clock** chip above its panel to switch to its own tempo in one tap.
- 42081a0: `scripts/checks/xone96.cjs` works again (it loaded its test file onto the wrong channel).
- 553c565: iPad fold. On touch screens, Fit may shrink a panel by up to 20 % so it ends above the bottom of the screen, and the control readout moves into the toolbar row (34 px back).
  - The whole Xone:96 now fits at 87 %, crossfader included; the A4 fits at 90 %.
  - Desktop is unchanged.
- Settings that a rebuild can't convert (the old Analog Four and Rytm) are no longer lost silently.
  - A copy stays in the browser (`synth-studio-old-settings`), and a one-time notice offers it as a file.
  - Old project files get a notice too; the file itself is the copy.
  - Checked in e2e (37 checks).
- Moog knobs turn 300°, as drawn: `PanelLayout.knobTravel` (default 270) is set to 300 on the DFAM, Mother-32 and Subharmonicon, whose manuals' clock positions and preset readings use the 7-to-5 o'clock sweep. Values are unchanged; the pointers and scale marks now line up with the printed legends. The Sub 37 uses the 280° measured on its manual's drawing.
- New-user walkthrough on iPad (welcome → first lesson → both studio sets playing):
  - 66fe408: "Start the first lesson" now starts it.
  - 6ebf36d: the add-instrument button is pinned in a full tab row, the map names each instrument's mixer channel in its box (labels overlapped on converging arrows), and the silent Studio Clock has no mixer strip. Cable names are drawn on top with a halo.
  - Measured with ▶: the Elektron set at −17.1 LUFS / −1.0 dBTP and the Moog trio at −16.3 LUFS / −2.2 dBTP, with no limiting and no console errors.
- d6fc40e: merged the **Sub 37 review**.
  - Mixer levels up to 5 are clean, as the manual says (1.2 % THD at 5, was 2.8 %).
  - MULTIDRIVE grows even, then odd harmonics, and the filter self-oscillates above 7.
  - The small buttons have their own touch areas on iPad, and KB TRANSPOSE is in.
  - Audio QA 0/64 in both modes; lessons 20, 0 failed, 0 manual. No ids or defaults changed.
  - 22b412c: its knobs turn 280°, as measured on the p.28 drawing, with the legends and CUTOFF marks at their measured angles.
- 2603002: on iPad the lesson coach moves off the control a step points at (checked on six lessons: no step leaves its target covered).
- 80c283a: an instrument's own studio lessons are headed "<name> in the studio", no longer a second "Studio & full tracks".
- Full suite on 22b412c (`run.cjs --full`): **87/87**, covering smoke for every instrument, every lesson of every instrument and the 37 core checks.
  - Lessons: DFAM 20, Mother-32 19, Subharmonicon 20, Sub 37 20, A4 20, Rytm 20, Xone 18, Your synth 7, Audio input 5, Web Audio plugin 4.
- 620e02a: merged the **Analog Rytm review**.
  - Closed hats sat 20–27 LU under the mix in 17 of 20 kits. They now have per-machine trims, and every kit is rebalanced.
  - Retriggers no longer dip, one-shot samples fade over their last 3 ms, and the output saturates softly at full scale (was +31.3 dBFS).
  - Lesson s3's comparisons are now audible, and the iPad legends are 9 px.
  - Audio QA 0/20 in both modes (median −18.8 / −18.9 LUFS); lessons 20, 0 failed, 1 manual (t2, the arranger; the producer-path agent is adding its solution).
  - No ids or defaults changed. Saved projects keep their old copies of the factory kits, which the user can reload from the kit menu.
  - **All seven independent reviews are now merged.**
- a7e1e07: merged the **complete Producer path** (15 lessons).
  - New: First beat, Groove, Bass locked to the kick, Chords and pads, A hook, Movement and the Capstone, on the Rytm, Analog Four and Sub 37 into the Xone:96.
  - Listen and match steps can set Elektron pattern SWING.
  - Lesson solutions can set routes, the arranger and rack counts. Manual steps left: Xone 0 (was 4), A4 0 (2), Rytm 0 (1), audio input 0 (3), Your synth 1 (MIDI learn needs a real controller), and studio-5 2.
  - In Producer lessons the app follows the step's instrument. The iPad coach picks the corner that hides least of the step's highlight, replacing the left/right version.
  - A second iPad walkthrough (First beat by touch, Groove's SWING) joins the gate: **e2e 38/38**.
  - 2c697b7: merged the **three demo tracks**: Low Tide Lights, Three Clocks and Copper Wire.
  - Each is a one-tap studio: rack, cables, routes, sync, sounds, patterns, mix, master and arrangement.
  - The studio view's Demo tracks section has Play and Load and a live caption with the section, bar and teaching note; Welcome offers "Play a demo track".
  - Bounces: −10.9 / −13.4 / −10.7 LUFS, each at −1.0 dBTP. No instrument or Xone channel clips.
  - Gate: e2e with `--demos` **80/80** (38 core + 42 demo checks).
  - Its agent is now lining up the Elektron sets and "The whole studio" (the Rytm runs about +6 into the Xone; that set's LR MIX lit PK! half the time).
- b27e315: merged the **Analog Four performance pass**: 8.3× → 13.9× realtime on /bench (1.68×), bit-identical output in 163 of 163 null-test renders.
  - The idle-voice FREE-LFO bug it found (the LFOs of a silent voice stood still) is fixed in its own commit.
- d09fdd6: merged the **studio set line-up**.
  - Since its review, the Rytm arrived at the Xone about +6 average / +10 peak, so every Elektron set lit the LR MIX PK! nearly all the time.
  - Measured per-instrument `LINE_UP` levels plus a per-set `SET_TRIM` keep it dark: 0 lit polls in about 1000 over 64 s, for every set.
- Xone make-up (`XONE_MAKEUP` in `lib/studio/sets.ts`).
  - The line-up cost the studio master 1–7 dB: the welcome's "Build a full track" fell to −25.2 LUFS.
  - Each mixer set now sets the Xone's own studio strip, which sits after the LR MIX meters like its MASTER. Measured, all nine sets play at −17.8 to −19.2 LUFS, like an instrument on its own.
  - The limiter touches only the Rytm's sharpest transients in Elektron stages 3–4 (at most 2.2 dB).
- 04019ab: merged **shared FX idling**.
  - The shared chorus skips its work on silence and stays bit-identical (756/756 lockstep runs, 163/163 A4 renders).
  - With no send it idles in every quantum of the A4's /bench demo: 0.57 % → 0.15 % of a core.
  - The FDN reverb already idled below about −131 dBFS. Idling it earlier would shift its modulation phase audibly, so it is unchanged.
- d050c81: merged **demo excerpts**.
  - The Producer path's `info.play` (L1, L3, L4, L5, L6, L8, L12, L15) and `listen.demo` (L2, L7, L9, L11, L13, L14) play pre-rendered recordings of the demos: 16 excerpts and 3 full songs, AAC in `public/demos` (8.85 MB, with a manifest).
  - The studio is never swapped mid-lesson. It keeps running and metering, held back from the speakers only while a recording plays. Every way playback can end unmutes it.
  - Demo cards have Listen, which plays the recording without loading the studio.
  - `scripts/render-demos.cjs` re-renders the recordings after an instrument changes (see `docs/AUDIO_QA.md`).
  - Not tested here: AAC decoding in Safari and Chrome. Playwright's Chromium can't decode AAC, so the tests decode the same files to WAV.
- **Final gate on d050c81** (everything merged): `run.cjs --full` **138/138**.
  - Covers smoke and every lesson for every instrument, the three real-time demo tracks, the demo recordings, both iPad Producer walkthroughs and the core checks.
  - Studio lessons: 20, 0 failed (2 manual steps in studio-5).
  - Audio-QA baseline at aa0a41a: 271 presets, medians −18.0 to −19.1 LUFS.
- 40d0857: **separate outputs**, studio side.
  - An instrument declares `studio.outputs` and implements `connectOutput(id, dest | null)`; the learner turns them on in the instrument strip's Outs menu.
  - Each output becomes its own channel `<instance>/<id>`: fader, pan, sends, mute, solo, meter, route, stem and a map arrow. Arranger mutes follow the instrument.
  - Checked with a stand-in output (`scripts/e2e/outputs.cjs`; e2e 47/47).
  - The Rytm's eight TRACK OUTs and the A4's four stereo track outputs come after their feature branches merge. Each will act as "cable in the TRACK OUT, route-to-main off" (manuals: Rytm ROUTE TO MAIN, A4 VOICE ROUTING).
- 01401e3: merged the **Analog Four full-track features**.
  - POLY with chord trigs and the PLY arp mode; live recording of knob moves; step recording; copy, clear and paste of pages, trigs and Sounds; TRANSPOSABLE; and kits per pattern.
  - Two new lessons. With the new features off the output is bit-identical (163/163).
  - Gate: A4 lessons 22, 0 failed, 0 manual; Rytm lessons still 22, 0 failed; sequencer tests 237; e2e 49/49 for the checks that apply; touch monkey test 536 actions, 0 errors.
  - Audio QA flags 1 of 47 in each mode (Arp Garden, Bubble Cycle), the intermittent onset detection the agent also saw on the base build. A follow-up task was suggested to investigate.
  - The A4's TRACK 1-4 outputs came after, in their own change (below).
- **A4 TRACK 1-4 separate outputs** (`t1`-`t4` in the mixer's Outs menu).
  - A voice with its output on plays there in stereo, after its level and pan, and leaves the main mix and the output stage; its chorus, delay and reverb sends stay (VOICE ROUTING TO MAIN off, TO FX on, p.29).
  - The outputs sit at the main output's level for the default MAIN VOLUME, so turning one on keeps the balance. MAIN VOLUME does not reach them.
  - No output on: the audio graph is as before, so the main output is unchanged.
  - Why the first attempt looked broken: the reroute was right, but the demo song opens on an intro where TRACK 1 is silent, and its sections change level between the test's windows. `outputs-device.cjs` now takes a pattern to hold (PATTERN mode), and the A4 check holds the groove, A02, and measures TRACK 3 (the bass: TRACK 1 is too small a part of the groove to measure reliably).
  - Gate: e2e 50/50 (both instrument output checks); A4 lessons 22, 0 failed, 0 manual; A4 audio QA exit 0 (Arp Garden's intermittent click flag showed once, then 0 of 47 on a re-run).
- **Learning flow pass** (every lesson against `docs/PEDAGOGY.md`; no instrument, engine or default changed).
  - New `scripts/lesson-audit.ts`, now the last part of `npm run validate`: it walks each lesson as a learner would and checks flow, shape, wording, sequence and answer order. It covers all 177 lessons (157 on the instruments and own-gear devices, 5 studio, 15 Producer path). Everything it found is fixed, and it reports 0.
  - **Answers were always "A".** The right option was first in 77 % of quiz, prediction and A/B questions (every one on the DFAM, Sub 37, Analog Four and Xone:96) and in all 563 Daily Review questions outside the Producer path. The coach and Daily Review now show options in a shuffled order, new each session (`components/teaching/optionOrder.ts`); A/B side labels keep their order and "Both" / "Neither" stay last. Answers are still stored by the lesson's own index, so review scheduling and the lesson runner are unchanged.
  - **One recommended sequence** (`lib/studio/lessonSequence.ts`). The Subharmonicon and the Rytm numbered their lessons per path, so "Next lesson" after the first foundations lesson opened a sound-design lesson whose prerequisites were five lessons away. Both now use one order across the instrument, and the Xone:96's ear training comes before performance, as the spec has it. "Next lesson", "Recommended next" and "Start the first lesson" share one rule: the next lesson not done whose prerequisites are.
  - **17 steps finished themselves.** 13 closing challenges already passed on arrival, because the guided steps had built exactly what they ask for. Each now takes the defining controls away again or asks for more. 4 `do` / `predict` steps were on target before the learner moved (DFAM "+3 st", Sub 37 FILTER EG DECAY, the Xone channel fader, the MIDI program).
  - **To spec:** the five shared studio lessons gained the "your turn" step or the prediction they lacked; the Producer path's ear lab alternates naming a change and fixing it; four lessons get hands-on sooner; 27 instructions and principles are within their word limits.
  - **iPad coach:** buttons at least 44 px tall; Back / Next are a footer outside the part that scrolls; a quiz, a reflect, a prediction not yet made and the summary hide the scope and let the coach grow, so the whole question and Next are on screen without scrolling. An ear challenge gets room for its Check button.
  - Gate: audit 0 findings; lesson runner 0 failed on all ten devices and the studio (studio manual steps 2 → 1); core e2e 51/51, with a new `lesson-flow.cjs` check (shuffled answers, "Next lesson", a step that waits, and a question by touch on an iPad-sized screen) and both iPad Producer walkthroughs.
  - The A4 output check now measures TRACK 3 and accepts a smaller drop when the energy shows up on the new channel: TRACK 1 was too close to the threshold and failed one run in three.
- **Answer length no longer gives the answer away.** The right option was the longest in 72 % of the 1,137 questions, and far longer than every wrong one in 461 of them, so "pick the longest" scored about 72 %.
  - The wrong options of 729 questions are rewritten with the same length and detail as the right one: each keeps its wrong claim and gains its own false reason ("Yes: the meter follows the fader").
  - Now the right answer is the longest option in 32 % of questions and the shortest in 21 %, per instrument between 30 and 35 % (the five studio lessons: 12 %), and it is nowhere far longer. It averages 1.05 times the wrong options' length, down from about 2.
  - Right answers keep their wording, so Daily Review progress carries over: it recognises a question by its text and its right answer. The two exceptions are A/B questions in one Subharmonicon ear lesson, which Daily Review never asks.
  - Options are longer to read: 79 characters per question on average, up from 55. The longest three still fit the iPad coach with Next on screen (checked in `lesson-flow.cjs`).
  - The lesson audit enforces it (`--lengths` prints the shares), and `docs/PEDAGOGY.md` has the writing rule.
  - Gate: audit 0 findings; core e2e 51/51; lesson runner 0 failed on the Subharmonicon and the studio lessons (the runner answers by index, so option wording cannot change its result).
- **Cross-check against the manufacturers' PDFs** (panel, screen, signal flow, defaults and presets of all seven instruments). The manuals were fetched again (Elektron OS 1.56 and 1.74, the Moog manuals and patch books, the Xone:96 guide), kept outside the repository, and this time read as drawings too: panels and patch sheets rendered at 300-400 dpi and measured.
  - **Analog Four.** The delay follows p.95: X 0 places the echo with WID, X 1 alternates it by WID, WID rests at 0 (measured left, centre, right and both ping-pong directions). SPH slews the RND LFO (p.92). The screen draws the hardware's parameter graphics (dial, switch, level column, waveform, filter curves, envelopes, words, hatched squares) with the values under them, shows the page name with (P 1/2), and reads BPM:120.0, SNH, FREE ... HALF.
  - **Analog Rytm.** The panel had been measured from a photo and was 14 % too shallow (193 mm for 224), with columns up to 12 mm off; it is now laid out from the manual's drawing, to about 1 mm, with square pads and keys and the rear legends over their connectors. The screen uses the same graphics kit (`components/sequencer/OledGraphics.tsx`).
  - **DFAM.** The manual's Default settings (p.8) and its ten patch sheets (pp.33-37) are drawings: every knob was measured. Reset and a new DFAM are now the Default settings, and the ten presets are the sheets knob for knob, with their switches and cables (eight had been recreated from the notes; "Insane Toms" patched the wrong jack). The WAVE switches print wave symbols, on the Mother-32 too. Lessons, the other presets and the studio's DFAM patches are written against the old neutral patch and did not change; the sets start the DFAM's channel 6 dB higher, measured on the Xone's meter, and less by the difference for a DFAM that keeps another VOLUME (a saved one at the old 75).
  - **Checked and unchanged:** the Mother-32's panel, defaults and jacks (p.9), the Subharmonicon's panel and patch bay (p.12), the Sub 37's signal path (p.11), the Xone:96's top panel (p.7). OS 1.56 and 1.74 add Outbox 8 only.
  - Upgrades at store 13 / project 10: the A4's delay WID (and the kits saved in A4 projects, converted by the device), the DFAM's old defaults.
  - Audio QA rules can now be per device and per preset, with their own click count (`docs/AUDIO_QA.md`): three DFAM patch sheets need one each, with the reason in `config.cjs`.
  - Each instrument's `REVIEW.md` has the details under "Cross-check".
- **Practice that carries on, and a way in to every instrument** (learning and use; no sound, preset or default changed).
  - **Fixed: a reload in a lesson lost the lesson and the learner's own patch.** The lesson lived in memory only, and so did the copy of the patch it had replaced; an iPad drops background tabs by itself. Both are saved now, and the lesson returns at the same step. Closing a lesson keeps the place ("Carry on") and gives the patch back, and "Next lesson" keeps the patch from before the first.
  - **Learn** replaces Lessons and Review. It opens on **Today**: carry on, recall what is due, ear practice, one new lesson; then the week and the progress on all seven instruments; then the lesson list.
  - **Ear practice**, endless, on every instrument (`lib/studio/earPractice.ts`): built from the authored ear challenges, six levels that follow the learner. How and why in `docs/PEDAGOGY.md`.
  - **Start here**: five to seven key controls above each panel, with what each does. A tap plays the instrument while the control moves. **Hear it** on the readout does it for any control.
  - **Presets** have previous and next buttons, and sound when loaded (unless something is playing).
  - **Header**: with one instrument and no song, Tap, Swing, Click, Count-in, Loop, Stems and Bounce wait under More. Clear cables shows only when there are cables.
  - `scripts/practice-check.ts` (in `npm run validate`) and `scripts/e2e/practice.cjs` (in the core e2e) cover it. `run.cjs --lanes 2` runs the independent scripts side by side.
  - First-load JS 211 kB (205 before). No saved-settings upgrade is needed: the new fields start empty.
  - The coach's comparison questions had their answers below the fold on an iPad; it now grows for them, as it does for a quiz.
  - Gate: tsc, lint, validate (0 errors, 0 findings), build; core e2e 54/55, the one failure being a new check (the answers below the fold) run against the build before its fix. On the final build: practice 62/62 checks, both iPad Producer walkthroughs (24/24, 20/20), lesson flow, journey and touch; lesson runner 0 failed on all seven instruments (142 lessons). No sound changed; audio QA run on ten DFAM presets only, 0 flagged, because its preset loading changed.
- **Signal path, clock positions and a few things the manuals have that the twins lacked** (learning and use; no sound changed).
  - **Signal path.** Every manual opens with a flow chart and then leaves the learner to map it on to the panel alone. Each instrument's toolbar now has **Signal path**: its signal path above its panel, our own drawing of the facts in the manual's chart (DFAM p.7, Mother-32 p.10, Subharmonicon p.55, Sub 37 p.11, Analog Four p.15 and p.110, Analog Rytm p.13, Xone:96 p.34), solid lines for sound and dashed for control. Choosing a block lights its controls and jacks on the panel with the lesson spotlight and says what it does, what feeds it and what moves it. On the Elektrons a block opens its parameter page (the effects select the FX track). Touching a control marks its block, and in a lesson the diagram marks the block the step is about while the panel keeps the lesson's own spotlight. It is a preference, kept between visits, and closed until asked for.
  - The data is `spec.signalFlow`, which every instrument already had and nothing showed; it now holds each manual's blocks and connections, placed on a grid (`lib/signalPath.ts` lays it out, `components/panel/SignalPath.tsx` draws it, loaded on first use). `npm run validate` checks every id, that no blocks share a cell, that no audio wire runs through a block, that the chart fits an iPad held upright (780 px) and that every control and jack on a panel belongs to a block. `scripts/e2e/signal-path.cjs` checks all seven by touch at 1180 x 820 and is in the core e2e. `docs/ADDING_A_DEVICE.md` has the how-to.
  - The printed scale rings round a knob (DFAM, Mother-32) now dim with it in focus mode, in lessons too.
  - **Clock positions.** The Moog manuals and patch sheets give settings by the clock. The readout above a Moog panel shows where the touched knob points, to the nearest half hour, and the lesson coach shows it for a step's target. The DFAM's small knobs are drawn with the 270 degree sweep measured on its patch sheets (the large ones keep 300), so the default panel reads as the manual draws it.
  - **A DFAM lesson that follows the manual's own tour** (`dfam-sd0-manual-tour`, "The manual's first patch", after the foundations): from the Default settings through pp.8-12, each setting by the clock. The DFAM now has 21 lessons.
  - **Analog Four:** page randomise and reload ([PARAMETER] + [YES] / [NO], p.17) and control all ([T1-4] held + a knob, [NO] reverts, p.18), by two-key holds as on the hardware (two fingers on a touch screen; `scripts/e2e/a4-combos.cjs` checks them and is in the core e2e). The LFO trig modes read FREE, TRIG, HOLD, ONE, HALF everywhere, as on the screen; the Rytm's too, as its manual lists them.
  - **Holding a key with a mouse** (both Elektrons): a right-click or Alt-click on a key keeps it down, ringed in blue, until it is clicked again (or 15 s pass). A mouse has no second finger, so the two-key moves of the hardware, the new ones and the older ones ([NO] + [KIT], [YES] or [NO] + a PARAMETER key on the Rytm), were touch only.
  - **Mother-32:** the sawtooth printed under VCO WAVE was mirrored; it now falls from left to right as on the panel.
  - First-load JS 205 kB (204 before): the diagram's code loads when it is first opened.
  - Gate: tsc, lint, validate (0 errors; lesson audit 0 findings), build; core e2e 53/53 (51 from before, the signal path check and the Analog Four two-key check; the Rytm hold check, added to the suite after that run, passes 4/4 on its own); lesson runner 0 failed, 0 manual and 0 auto on all seven instruments (142 lessons; the Elektrons again after the mouse hold). No DSP, preset or default changed, so audio QA was not rerun and no saved-settings upgrade is needed.
- **Project files carry user samples.** An instrument can declare `assets` (`has`, `collect`, `restore`); project files embed them as mono 16-bit PCM, base64.
  - Opening a project restores them before the studio loads.
  - The Rytm's user samples now travel to another browser or the iPad Home Screen app, which keeps its own storage.
  - A save with no samples still goes straight from the tap, so the iPad share sheet can open.
  - Checked with `project-assets.cjs`: save in one browser, open in an empty one. e2e 49/49.
- **Rytm separate outputs**: the eight TRACK OUTs (BD, SD, RS/CP, BT, LT, MT/HT, CH/OH, CY/CB) in the mixer's Outs menu.
  - A voice with its own output plays there (mono, after its level) and leaves the main mix and the master effects; its delay and reverb sends stay.
  - Its channel starts at the Rytm's fader and route, so turning it on changes nothing until you move it.
  - The main output is bit-identical with no output on (21/21). `outputs-rytm.cjs` checks that the kick leaves the main channel and comes back. e2e 48/48.
- c3f2f9e: merged the **Rytm full-track features**.
  - Live recording of parameter locks (pp.40-41), and the sound pool and sound locks (p.48).
  - The Euclidean sequencer (p.44), chromatic play from keys and studio MIDI (pp.19, 22-23), and step recording.
  - User samples: WAV or AIFF from the file picker, stored in IndexedDB, falling back to the built-in one-shot when missing.
  - Two new lessons; `scripts/test-rytm.ts` has 47 checks. With the features off the output is bit-identical (21/21), and CPU is unchanged.
  - Gate: lessons 22, 0 failed, 0 manual; QA 0/20 in both modes; e2e 47/47; touch monkey test 578 actions, 0 errors.
  - User samples now travel inside project files (below).
- Panel fidelity, Moog toggles. A new opt-in `legends: 'ends'` on the shared switch puts the first position above the lever and the last below, as Moog prints them.
  - 3223ae2: on the Mother-32 (p.9).
  - 819f38c: on the DFAM (p.7), including the three-way SEQ PITCH MOD with OFF beside.
  - The Subharmonicon keeps its own glyph layout: its VCO WAVE middle legends are mirrored, left on VCO 1 and right on VCO 2.
- baa7ed1: the Mother-32's TEMPO stays TEMPO when a SINGLE CLOCK ADVANCE clock ignores it (p.55); only an ANALOG CLOCK or the studio's MIDI clock make it the clock division.
- **Monkey tests** (`scripts/e2e/monkey.cjs`, `studio-monkey.cjs`, `run.cjs --monkey`): seeded random use.
  - Every instrument, mouse and touch: about 6,700 actions, 0 page errors.
  - The studio (tabs, instruments, sets, transport, mixer, routes, undo, lessons): about 900 actions, 0 page errors.
- **Vercel build rate limit.** Previews from 49f3469 on failed with `build-rate-limit`, not a code error (local builds pass), because every push to any branch, the agents' `wip/*` included, started a preview build. Fixed: `vercel.json` now skips `wip/*` branches.
- A4 performance pass delegated (`wip/perf-analog-four`). In /bench the A4 runs at 5.1× realtime, about 20 % of a core; the other instruments run at 11–45×. All seven together use about 50 % of one core before the master chain.

## Live log (session 2, 2026-10-29)

- 19c9d56: merged `wip/elektron-sequencer` (library: 225/225 tests). A finisher is adding the UI kit and docs.
- 89ed17f: merged `wip/studio`: clean master, −1 dBTP limiter, LUFS meters, mixer, undo, stems. The iPad audio-input capture-count contract is now complete on both sides.
- 01a09bc: merged `wip/panel-teaching`. The `store/studio.ts` import conflict was resolved by keeping both sides. tsc, lint and validate are clean; build OK; **e2e 23/23**. First-load JS is now **242 kB**: lazy-loading is a priority follow-up.
- Full run on 01a09bc: **73/73**, covering every instrument's smoke test and lessons plus the 23 core checks.
- 6fca612: the studio view, coach, lesson browser, review and welcome now load on demand; first-load JS **242 → 215 kB**; e2e 23/23.
- 20480ee: README rewritten for the studio, your own gear, learning, tests and the iPad install.
- 32abdc4: merged the sequencer **UI kit** and manual-cited docs (233 tests; e2e 23/23). It adds trig-mute, swing and solo modes, `stampDefaults`, PLAY→pause `TransportKeys`, SAVE/RELOAD/undo, TEMP JUMP arm, chain rows in songs and the lock budget. The A4 and Rytm finishers are told to adopt them.
- 7818e6c: merged the panel/teaching finish (the same tree as tested: full suite 83/83). Adds 10 touch e2e tests; knob drags are faster than the baseline (A4 script 333 → 293 ms, long frames 2.5 → 1.5).
- 58e78bb: merged **Xone:96**. Audio QA 0/21 flagged (median −18.6 LUFS); lessons 18/18; e2e 33/33; unity within 0.011 dB.
  - Upgrade store v6 / project v3 (MASTER/BOOTH law, crossfader curve, per-channel PRE, sends ×0.707).
  - Studio sends are now off for instruments routed into a mixer, which fixes a −45 dBFS leak when the Xone was muted.
- 679f8db: iPad polish.
  - The lesson coach floats on touch screens, so the panel keeps the full width (Sub 37 at 86%, was about 58%).
  - Toolbar buttons are 44 px on touch.
  - MIDI loads after first paint (`lib/midi/lite.ts`): first-load JS 216 → **195 kB**.
  - Idle prefetch of the studio view, coach and lesson browser.
  - Meters no longer use `will-change`.
  - Audio input lists the Xone channels.
  - Verified: gear e2e 31/31, e2e 33/33.
- 0474376: saved-settings upgrades now restore the **old defaults** of controls a save never touched, before converting. Saves keep only touched controls, so default changes used to leak in: an untouched DFAM VCO 2 went silent and TEMPO ran 4× fast.
- 8035392: merged **Sub 37** (QA 0/64, lessons 20/20, check 14/14). Upgrade store v7 covers the arp, KB CTRL and drones, the key-tracking re-pivot, the mod-bus mapping and glide.
- 33acba0: merged **Analog Four MKII** (QA 0/47, lessons 20/20). Every A4 parameter was redefined (about 500 ids), so **old A4 settings start fresh** on the new defaults and demo song, by design.
- 7289210: completed lessons carry over to their rebuilt successors (Sub 37, then Mother-32 and Subharmonicon). Checked in e2e.
- 2a41240: merged **Mother-32** (QA 0/43 for keys and transport, lessons 19/19, check 18/18). Upgrade store v8 covers the flipped switches, VCF MOD amount and polarity, ranges, per-step gates and the old default sequence.
- 9e75bfa: merged the **DFAM review** (QA 0/40, lessons 20/20, 0 manual). Upgrade store v9: untouched SEQ PITCH MOD keeps VCO 1&2. The audio-QA click threshold for the DFAM is 2, for its lo-fi crackle.
- 7a606eb: merged **Subharmonicon** (QA 0/36 for audition and transport, lessons 20/20, in-app check passing). Upgrade store v10 covers TEMPO 240, EG AMT ×0.625 and the 5 ms decay floor.
- c05786b: merged **Analog Rytm MKII** (QA 0/20 for audition and transport, lessons 20/20, in-app check 29/29). 391 of 421 ids were replaced, so **old Rytm settings start fresh** by design; completed rytm-* lessons carry over. Upgrade store v11. **All seven instrument rebuilds are now merged.**
- Smoke test fix: buttons that a paged panel removed are skipped after 1 s; the Rytm smoke went from 498 s to 34 s (the app was never slow, at 67–125 ms per press).
## 2. In progress

No branch work is in progress. All 24 `wip/*` branches are fully merged into the working branch, checked with `git merge-base --is-ancestor`, so their work lives on in this branch's history.

The user approved deleting them, but the session's GitHub proxy refused the delete with a 403, so the owner deletes them:

```sh
git push origin --delete $(git ls-remote --heads origin 'wip/*' | awk '{print $2}' | sed 's#refs/heads/##')
```

**Next up, in order:**
1. **Intermittent A4 click flags in audio QA** (Arp Garden, Bubble Cycle, Metallic AM). Each is clean in most re-runs, so it is likely a voice-steal or envelope-retrigger edge case.

`vercel.json` no longer builds previews for `wip/*` branches. `git.deploymentEnabled` turns them off, and an `ignoreCommand` cancels any that start anyway. The working branch and `main` build as before.

Before merging a future instrument change, compare `specDefaults(<device>)` at both commits to find changed defaults and removed ids, then add an upgrade entry.

## 3. Merge gate (run for every merge)

1. `git merge --no-ff wip/<name>`, then `npx tsc --noEmit -p .`, `npm run lint` and `npm run validate`, which must give 0 errors.
2. Build: `flock /tmp/synth-studio-build.lock env NODE_OPTIONS=--max-old-space-size=1536 npm run build`.
3. Start the server with `npx next start -p 3100`, then run:
   - `node scripts/e2e/run.cjs http://localhost:3100` (all pass; add `--full` at milestones)
   - `node scripts/lesson-runner.cjs http://localhost:3100 <device>` (0 failed)
   - `node scripts/audio-qa.cjs http://localhost:3100 <device> --target -18 --suggest` (exit 0)
4. Read the desktop and iPad screenshots against `devices/<id>/REFERENCE.md` and `docs/research/<id>/`.
5. Push. Vercel builds a preview per push.

### Saved-settings upgrades so far (`lib/studio/upgrades.ts`)

| Store / project | Instrument | What it converts |
|---|---|---|
| 5 / 2 | DFAM | TEMPO ÷ 4 (it became 16th-note BPM) |
| 6 / 3 | Xone:96 | MASTER/BOOTH law, crossfader curve, per-channel PRE, sends × 0.707 |
| 7 / 4 | Sub 37 | Arp, KB CTRL and duo, key-tracking pivot, mod-bus mapping, glide |
| 7 / 4 | Analog Four | Clean reset (about 500 ids redefined) |
| 8 / 5 | Mother-32 | Flipped switches, VCF MOD amount and polarity, ranges, per-step gate |
| 9 / 6 | DFAM | Untouched SEQ PITCH MOD keeps VCO 1&2 |
| 10 / 7 | Subharmonicon | TEMPO default, EG AMT × 0.625, 5 ms decay floor |
| 11 / 8 | Analog Rytm | Clean reset (391 of 421 ids replaced) |
| 12 / 9 | Mother-32 | Untouched DECAY keeps 60 ms; times under 10 ms clamp |
| 13 / 10 | Analog Four | Delay WID: 0 for an echo that did not ping-pong, 63 for one that did. Kits saved in an A4 project are converted by the device (`migrateKits`) |
| 13 / 10 | DFAM | Untouched knobs keep the old defaults (the defaults became the manual's Default settings) |

Lesson renames carry completions over at store 7 (Sub 37), 8 (Mother-32), 10 (Subharmonicon) and 11 (Analog Rytm). **Next free versions: store 14, project 11.**

## 4. Follow-ups (owner: integrator)

- **Shared controls**: a cap variant in `components/controls/Knob.tsx` (the A4 restyles its caps with a scoped stylesheet).
- StudioView: hide "Output" for Your synth when it has no audio. `hub.push()` should apply data before values.
- Optional "Hardware synth" studio set (Your synth + Audio input + Xone:96).
- **To confirm on real hardware** (each review lists its own; the main ones):
  - A4: the FRQ-to-Hz law, envelope times, BND and DET scales, accent depth and FDB loop gain
  - Mother-32: DECAY at noon and 11 o'clock, the HI PASS slope, LIN FM depth and the mixer's AC-coupling corner
  - Xone:96: the filter's FREQ range (the guide's text and graph disagree)

## 5. Safari / iPad audit

The full report is `docs/research/safari-audit/report.md`. On iPad, test over HTTPS (the Vercel preview): on plain `http://` there is no AudioWorklet, so no sound.

## 6. Resuming in a new session

1. Re-upload the manuals. They were only in the old container's scratch space, never committed (copyright).
   - Elektron: A4 MKII OS 1.55; Rytm MKII OS 1.72.
   - Allen & Heath: Xone:96 guide, block diagram, spec sheet.
   - Moog: Sub 37 / Subsequent 37 manuals and preset lists; Mother-32, Subharmonicon (+ Patching with Intention, Exploration Patchbook), DFAM (+ Electronicus).
   - Extract them outside the repo.
2. Check out the working branch and start from "Next up" in section 2. `CLAUDE.md` has the rules and the test commands.
3. Follow `docs/research/COPYRIGHT-RULES.md` for anything drawn from the manuals.
