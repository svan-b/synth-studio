// ============================================================================
// Keyward (/piano) and Fretward (/guitar) share this site with Synth Studio and must not change with
// it:  node scripts/e2e/neighbours.cjs <baseUrl>
//   each app links its own Home Screen manifest, name and icon, and Synth Studio its own
//   Synth Studio's page-wide styles (app/studio.css) reach only its own pages
//   the addresses the App Store listings give (privacy, support) answer
//   the way from Synth Studio to Keyward works, and each app starts without errors
// Prints one JSON object; run.cjs checks `ok`.
// ============================================================================
const { chromium } = require('playwright');
(async () => {
  const base = process.argv[2] ?? 'http://localhost:3100';
  const b = await chromium.launch();
  const failed = [], errs = [], log = {};
  const check = (name, ok, detail) => { log[name] = ok ? true : detail ?? false; if (!ok) failed.push(name); };
  const visit = async (path, reduced = false) => {
    const p = await (await b.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, reducedMotion: reduced ? 'reduce' : 'no-preference' })).newPage();
    await p.addInitScript(() => localStorage.setItem('synth-studio-welcomed', '1')); // its dialog would hold the focus
    p.on('pageerror', e => errs.push(`${path}: ${e}`));
    p.on('console', m => { if (m.type() === 'error') errs.push(`${path}: console: ${m.text()}`); });
    const r = await p.goto(base + path, { waitUntil: 'networkidle' });
    return { p, status: r.status() };
  };
  const about = p => p.evaluate(async () => {
    const href = document.querySelector('link[rel=manifest]')?.getAttribute('href');
    const t = document.createElement('button'); document.body.appendChild(t); // plain: only page-wide rules reach it
    t.focus({ focusVisible: true });
    const s = getComputedStyle(t);
    const studio = { ring: s.outlineColor === 'rgb(56, 189, 248)', touch: getComputedStyle(document.documentElement).touchAction === 'manipulation' };
    t.remove();
    const text = document.body.innerText.trim().length;
    return { title: document.title, href, name: href ? (await (await fetch(href)).json()).name : null, studio, text };
  });
  await Promise.all([['/', 'Synth Studio'], ['/piano', 'Keyward'], ['/guitar', 'Fretward']].map(async ([path, name]) => {
    const { p } = await visit(path);
    await p.waitForTimeout(800);
    const a = await about(p), own = path === '/';
    check(`${path}: its own manifest and title`, a.name === name && a.title.startsWith(name) && a.text > 20, a);
    check(`${path}: ${own ? 'has' : 'does not have'} Synth Studio's page-wide styles`, own ? a.studio.ring && a.studio.touch : !a.studio.ring && !a.studio.touch, a.studio);
    await p.context().close();
  }));
  await Promise.all(['/piano/privacy', '/piano/support', '/guitar/privacy', '/guitar/support'].map(async path => {
    const { p, status } = await visit(path);
    check(`${path} answers`, status === 200 && (await p.evaluate(() => document.body.innerText.length)) > 200, status);
    await p.context().close();
  }));
  const { p } = await visit('/');
  await p.getByRole('link', { name: /Open Keyward/ }).tap();
  await p.waitForURL(/\/piano$/, { timeout: 8000 }).catch(() => {});
  check('Synth Studio leads to Keyward', /\/piano$/.test(p.url()), p.url());
  await b.close();
  console.log(JSON.stringify({ ok: !failed.length && !errs.length, failed, errs: errs.slice(0, 6), log }));
})();
