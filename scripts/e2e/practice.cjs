// ============================================================================
// Learning that carries on, and instruments that show the way in (iPad landscape, touch):
//   node scripts/e2e/practice.cjs <baseUrl> [device ...] [--out <dir>]
//
//   once, on the DFAM
//     reload     a lesson in progress is at the same step after a reload, and the learner's own
//                patch, which the lesson replaced, still comes back
//     pause      ✕ puts the lesson down: own patch back, "Carry on" returns to the step with
//                the lesson's settings
//     chain      "Next lesson" keeps the patch from before the first lesson
//     today      Learn leads with today's plan, a finished lesson marks the day
//     header     one instrument: no song and export tools until More
//   on every instrument
//     start here each key control lights on the panel, moves, sounds and goes back, with no undo entry
//     hear it    the control last touched can be heard from the readout
//     presets    Next preset loads one and it sounds
//     ear        a practice set: every control it asks for is on the panel, five right moves the
//                level up, and the own patch comes back
// The instruments run side by side, three at a time. Prints one JSON object; run.cjs checks `ok`.
// ============================================================================
const { chromium } = require('playwright');
const DEVICES = ['dfam', 'mother32', 'subharmonicon', 'sub37', 'analog-four', 'analog-rytm', 'xone96'];

(async () => {
  const args = process.argv.slice(2);
  const oi = args.indexOf('--out');
  const out = oi >= 0 ? args.splice(oi, 2)[1] : null;
  const base = args.shift() ?? 'http://localhost:3100';
  const devices = args.length ? args : DEVICES;
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const errs = [], failed = [], log = {};
  const check = (where, name, ok, detail) => { (log[where] ??= {})[name] = ok ? true : detail ?? false; if (!ok) failed.push(`${where}: ${name}`); };
  const ready = async p => { await p.waitForFunction(() => window.__synthStudio?.hub.getModule(window.__synthStudio.store.getState().deviceOf(window.__synthStudio.store.getState().currentDevice)), null, { timeout: 30000 }); await p.waitForTimeout(900); };
  const open = async device => {
    const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true });
    const p = await ctx.newPage();
    p.on('pageerror', e => errs.push(`${device}: ${e}`));
    p.on('console', m => { if (m.type() === 'error') errs.push(`${device}: console: ${m.text()}`); });
    await p.addInitScript(d => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('synth-studio-welcomed', '1');
      localStorage.setItem('synth-studio-storage', JSON.stringify({ state: { currentDevice: d, devices: {}, completedLessons: [] }, version: 3 }));
    }, device);
    await p.goto(base, { waitUntil: 'networkidle' });
    await ready(p);
    return p;
  };
  const S = (p, fn, a) => p.evaluate(fn, a);
  const state = p => S(p, () => { const s = window.__synthStudio.store.getState(); return { teaching: s.isTeachingMode, lesson: s.currentLesson?.id, step: s.currentStep, paused: s.pausedLesson?.lesson, v: s.devices[s.currentDevice]?.controlValues ?? {}, practice: s.practice, ear: s.ear, done: s.completedLessons.length }; });
  /** Loudest sample from the master over `ms` */
  const peak = (p, ms) => S(p, async t => {
    const bus = window.__synthStudio.audio.getMasterBus(), ctx = window.__synthStudio.audio.getAudioContext();
    const an = ctx.createAnalyser(); an.fftSize = 2048; (bus.output ?? bus).connect(an);
    const buf = new Float32Array(2048); let pk = 0; const end = performance.now() + t;
    while (performance.now() < end) { an.getFloatTimeDomainData(buf); for (const x of buf) pk = Math.max(pk, Math.abs(x)); await new Promise(r => setTimeout(r, 25)); }
    an.disconnect(); return pk;
  }, ms);

  const lessons = async () => {
    const p = await open('dfam'), W = 'lessons';
    const own = { vcf_cutoff: 777, tempo: 99 };
    const mine = v => v.vcf_cutoff === 777 && v.tempo === 99;
    const begin = i => S(p, n => { const { store, hub } = window.__synthStudio; store.getState().startLesson(hub.getModule('dfam').lessons[n], 'dfam'); }, i);
    try {
      check(W, 'one instrument: Bounce waits under More', (await p.getByRole('button', { name: 'Bounce…' }).count()) === 0);
      await p.getByRole('button', { name: 'More', exact: true }).tap();
      check(W, 'More shows it', (await p.getByRole('button', { name: 'Bounce…' }).count()) === 1);
      await p.getByRole('button', { name: 'Less', exact: true }).tap();

      await S(p, v => window.__synthStudio.store.getState().setControlValues('dfam', v), own);
      await begin(2);
      await S(p, () => { const s = window.__synthStudio.store.getState(); s.nextStep(); s.nextStep(); });
      await p.waitForTimeout(900);
      const before = await state(p);
      await p.reload({ waitUntil: 'networkidle' }); await ready(p); await p.waitForTimeout(600);
      const after = await state(p);
      check(W, 'a reload comes back to the same step', after.teaching && after.lesson === before.lesson && after.step === before.step && after.v.vcf_cutoff === before.v.vcf_cutoff, { before: [before.lesson, before.step], after: [after.lesson, after.step] });
      await p.getByRole('button', { name: 'Stop lesson' }).tap(); await p.waitForTimeout(300);
      const put = await state(p);
      check(W, '✕ gives the own patch back, even after a reload', !put.teaching && mine(put.v) && put.paused === before.lesson, { cutoff: put.v.vcf_cutoff, tempo: put.v.tempo, paused: put.paused });
      await p.reload({ waitUntil: 'networkidle' }); await ready(p);
      await p.locator('[data-carry-on]').getByRole('button', { name: 'Carry on' }).tap(); await p.waitForTimeout(700);
      const on = await state(p);
      check(W, 'Carry on returns to the step with the lesson\'s settings', on.teaching && on.step === before.step && on.v.vcf_cutoff === before.v.vcf_cutoff, [on.step, on.v.vcf_cutoff]);
      // finish it, go straight on to another, and take the own patch back there
      await S(p, () => window.__synthStudio.store.getState().completeLesson());
      await begin(3);
      await S(p, () => window.__synthStudio.store.getState().restoreLessonSnapshot());
      check(W, 'the next lesson still holds the patch from before the first', mine((await state(p)).v), (await state(p)).v.vcf_cutoff);
      await S(p, () => { const s = window.__synthStudio.store.getState(); s.resetLesson(); });

      await p.getByRole('button', { name: /^Learn/ }).tap(); await p.waitForSelector('[data-today-item]');
      const t = await S(p, () => ({ items: [...document.querySelectorAll('[data-today-item]')].map(x => [x.getAttribute('data-today-item'), x.getBoundingClientRect().height]), week: document.querySelector('[data-today] [role="img"]').getAttribute('aria-label'), text: document.querySelector('[data-today-item="lesson"]').innerText }));
      check(W, 'Learn leads with today: a lesson and ear practice, 44 px tall, and the day is marked', ['ear', 'lesson'].every(k => t.items.some(i => i[0] === k)) && t.items.every(i => i[1] >= 44) && / 1 of the last 7/.test(t.week) && /done today/.test(t.text), t);
      if (out) await p.screenshot({ path: `${out}/learn.png` });
    } catch (e) { check(W, 'ran to the end', false, String(e).split('\n')[0]); }
    await p.context().close();
  };

  const instrument = async d => {
    const p = await open(d);
    try {
      if (out) await p.screenshot({ path: `${out}/${d}.png` });
      const keys = await S(p, dev => window.__synthStudio.hub.getModule(dev).keyControls.map(k => k.id), d);
      const own = (await state(p)).v;
      const undo = () => p.getByRole('button', { name: /^Undo/ }).first().isEnabled();
      const undoBefore = await undo();
      const wrong = [];
      for (const [i, id] of keys.entries()) {
        await p.locator(`[data-key-control="${id}"]`).tap();
        await p.waitForTimeout(500);
        const seen = await S(p, async cid => {
          const el = document.querySelector(`[data-control="${cid}"]`), st = window.__synthStudio.store.getState();
          const r = el?.getBoundingClientRect();
          const ring = !!el && !!(el.querySelector('.ssc-spot-focus') || el.parentElement?.querySelector('.ssc-spot-focus'));
          const own = window.__synthStudio.hub.getModule(st.deviceOf(st.currentDevice)).spec.controls[cid].type === 'switch' ? 1 : 0, vals = new Set();
          for (let k = 0; k < 40 && vals.size < 4; k++) { vals.add(window.__synthStudio.store.getState().devices[st.currentDevice].controlValues[cid]); await new Promise(x => setTimeout(x, 50)); }
          return { there: !!el, ring, inView: !!r && r.width > 0 && r.top >= 0 && r.bottom <= innerHeight, moved: vals.size + own };
        }, id);
        const loud = i === 0 ? await peak(p, 1500) : 1;
        await p.locator(`[data-key-control="${id}"]`).tap(); // stop
        await p.waitForTimeout(120);
        const now = (await state(p)).v[id], def = await S(p, ([dev, c]) => window.__synthStudio.hub.getModule(dev).spec.controls[c].default, [d, id]);
        if (!seen.there || !seen.ring || seen.moved < 3 || loud < 0.01 || Math.abs(now - (own[id] ?? def)) > 1e-6) wrong.push({ id, ...seen, loud, now, was: own[id] ?? def });
      }
      check(d, 'Start here: each control lights, moves, sounds and goes back', !wrong.length, wrong);
      check(d, 'and leaves nothing to undo', (await undo()) === undoBefore);

      await p.getByRole('button', { name: 'Next preset' }).tap();
      const pk = await peak(p, 1800);
      check(d, 'Next preset loads one and it sounds', pk > 0.01 && (await p.getByRole('combobox', { name: 'Load preset' }).inputValue()) !== '', pk);
      await p.waitForTimeout(1500);

      // the level up: every round right
      const mine = (await state(p)).v;
      await p.getByRole('button', { name: /^Learn/ }).tap();
      await p.locator('[data-today-item="ear"]').tap();
      await p.waitForTimeout(700);
      const answers = await S(p, () => {
        const c = document.querySelector('aside[aria-label="Lesson coach"]'), next = [...c.querySelectorAll('button')].find(b => /^(Next|Skip)/.test(b.innerText)).getBoundingClientRect();
        return [...c.querySelectorAll('[role="group"][aria-label="Your answer"] button')].map(b => b.getBoundingClientRect()).map(r => ({ h: r.height, seen: r.top >= 0 && r.bottom <= next.top }));
      });
      check(d, 'ear practice: every answer is on screen without scrolling', answers.length >= 3 && answers.every(a => a.seen && a.h >= 44), answers);
      const rounds = [];
      for (let i = 0; i < 5; i++) {
        const r = await S(p, () => {
          const s = window.__synthStudio.store.getState(), st = s.currentLesson.steps[s.currentStep];
          return { kind: st.kind, missing: (st.match?.controls ?? []).filter(c => { const e = document.querySelector(`[data-control="${c}"]`); return !e || e.getBoundingClientRect().width === 0; }), controls: st.match?.controls, options: st.listen?.question.options };
        });
        if (out && i === 2) await p.waitForTimeout(700);
        if (out && i === 2) await p.screenshot({ path: `${out}/${d}-ear.png` });
        rounds.push(r);
        await S(p, () => {
          const s = window.__synthStudio.store.getState(), st = s.currentLesson.steps[s.currentStep];
          if (st.match) { s.setControlValues(s.lessonInstance, st.match.target); s.checkMatch(); } else s.answerStep(0);
          window.__synthStudio.store.getState().nextStep();
        });
        await p.waitForTimeout(250);
      }
      check(d, 'ear practice: every control it asks for is on the panel', rounds.every(r => !r.missing.length), rounds.filter(r => r.missing.length));
      await p.locator('[data-ear-summary]').getByRole('button', { name: 'Finish' }).tap(); await p.waitForTimeout(300);
      const end = await state(p);
      check(d, 'five right moves the level up, and the own patch comes back', end.ear[d]?.level === 2 && !end.teaching && JSON.stringify(end.v) === JSON.stringify(mine), { ear: end.ear[d], same: JSON.stringify(end.v) === JSON.stringify(mine) });

      // the readout: touch a control, hear it
      const first = keys.find(k => k) ;
      const el = p.locator(`[data-control="${first}"]`).first();
      if (await el.count()) {
        await el.tap(); await p.waitForTimeout(150);
        const btn = p.locator('[data-control-status="inline"]').getByRole('button', { name: /^Hear what/ });
        const has = (await btn.count()) === 1;
        const h = has ? (await btn.boundingBox()).height : 0;
        if (has) { await btn.tap(); await p.waitForTimeout(700); await p.locator('[data-control-status="inline"]').getByRole('button', { name: 'Stop' }).tap(); }
        check(d, 'Hear it is on the readout of a touched control', has && h >= 30, { has, h });
      }
      const wide = await S(p, () => document.documentElement.scrollWidth > innerWidth + 1);
      check(d, 'no sideways scroll', !wide);
    } catch (e) { check(d, 'ran to the end', false, String(e).split('\n').slice(0, 2).join(' ')); }
    await p.context().close();
  };

  const jobs = [...(args.length ? [] : [lessons]), ...devices.map(d => () => instrument(d))];
  await Promise.all(Array.from({ length: 3 }, async () => { while (jobs.length) await jobs.shift()(); }));
  await b.close();
  console.log(JSON.stringify({ ok: !failed.length && !errs.length, failed, errs: errs.slice(0, 6), log }));
})();
