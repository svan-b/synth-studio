// Run e2e scripts side by side (run.cjs --lanes N):  node lanes.cjs <N> <baseUrl> <[[script, ...args], ...]>
// Prints { "<script>": "<its stdout>" }. run.cjs reads the results as if it had run each itself.
const { spawn } = require('child_process');
const path = require('path');
const [, , n, base, list] = process.argv;
const jobs = JSON.parse(list), out = {};
const one = ([script, ...rest]) => new Promise(done => {
  const c = spawn('node', [path.join(__dirname, script), base, ...rest], { stdio: ['ignore', 'pipe', 'ignore'] });
  const t = setTimeout(() => c.kill(), 600_000);
  let s = '';
  c.stdout.on('data', d => { s += d; });
  c.on('close', () => { clearTimeout(t); out[script] = s; process.stderr.write(`${script} done\n`); done(); });
});
Promise.all(Array.from({ length: Number(n) }, async () => { while (jobs.length) await one(jobs.shift()); })).then(() => console.log(JSON.stringify(out)));
