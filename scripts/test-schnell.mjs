#!/usr/bin/env node
// aufraeumen-3: `npm run test:schnell` – the quick check before a merge, at most 20 minutes (wall clock).
//   1. every unit test (golden, coupling test #78, migrations included)
//   2. Playwright in three projects (playwright.schnell.config.ts): the specs with the tag @kern plus every spec
//      the branch touches against origin/main (committed or not).
// Extra arguments go to Playwright (e.g. --project=desktop). SCHNELL_BASE sets the branch to compare with.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const t0 = Date.now();
const run = (cmd, args, env = {}) => {
  const r = spawnSync(cmd, args, { stdio: 'inherit', env: { ...process.env, ...env } });
  return r.status ?? 1;
};
const git = (...args) => {
  try {
    return execFileSync('git', args, { encoding: 'utf8' }).split('\n').filter(Boolean);
  } catch {
    return [];
  }
};

const base = process.env.SCHNELL_BASE ?? 'origin/main';
const kern = readdirSync('e2e').filter((f) => f.endsWith('.spec.ts') && readFileSync(`e2e/${f}`, 'utf8').includes('@kern')).map((f) => `e2e/${f}`);
const touched = [...git('diff', '--name-only', `${base}...HEAD`), ...git('diff', '--name-only', 'HEAD'), ...git('ls-files', '--others', '--exclude-standard', 'e2e')]
  .filter((f) => /^e2e\/.*\.spec\.ts$/.test(f))
  // perf.spec.ts measures with the Chrome DevTools protocol on an idle machine (projects perf and perf-feier of
  // test:voll): not in WebKit, not between other tests
  .filter((f) => f !== 'e2e/perf.spec.ts' && existsSync(f));
const specs = [...new Set([...kern, ...touched])].sort();
console.log(`test:schnell – Specs (${specs.length}): ${specs.join(', ')}`);

const unit = run('npx', ['vitest', 'run']);
const t1 = Date.now();
console.log(`test:schnell – Unit: ${unit === 0 ? 'grün' : 'ROT'} (${((t1 - t0) / 60000).toFixed(1)} min)`);
const e2e = run('npx', ['playwright', 'test', '-c', process.env.SCHNELL_CONFIG ?? 'playwright.schnell.config.ts', ...specs, ...process.argv.slice(2)]);
const t2 = Date.now();
console.log(`test:schnell – Playwright: ${e2e === 0 ? 'grün' : 'ROT'} (${((t2 - t1) / 60000).toFixed(1)} min)`);
console.log(`test:schnell – gesamt ${((t2 - t0) / 60000).toFixed(1)} min`);
process.exit(unit || e2e);
