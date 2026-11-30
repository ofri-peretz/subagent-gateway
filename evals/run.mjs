#!/usr/bin/env node
// Stage 4 eval + Stage 6 control band for subagent-gateway: measures plugin agents that declare name, description and cannot Edit/Write, fails when a violation
// appears or the count drops below the baseline in .sdlc/bands/control-bands.json.
//   node evals/run.mjs                 # exit 1 on a violation or a breached band
//   node evals/run.mjs --write-intent  # also write the breach as a Stage 1 intent
//   node evals/run.mjs --root <dir>    # measure another tree (how the check is proven to fail)
import { writeFileSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

export async function measure(root) {
  const violations = [];const front = (t) => { const m = /^---\n([\s\S]*?)\n---/.exec(t); const o = {}; for (const l of (m?.[1] ?? '').split('\n')) { const k = /^([A-Za-z_]+):\s*(.*)$/.exec(l); if (k) o[k[1]] = k[2].replace(/^["']|["']$/g, ''); } return o; };
  const dir = join(root, 'agents'); let n = 0;
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.md') && ![].includes(f))) {
    const t = readFileSync(join(dir, f), 'utf8'), h = front(t);
    const ok = h.name && h.description && (h.tools ? !/Edit|Write/.test(h.tools) : /Edit/.test(h.disallowedTools ?? '') && /Write/.test(h.disallowedTools ?? ''));
    ok ? n++ : violations.push(`agents/${f}: needs name, description and no Edit/Write (a tools list without them, or disallowedTools naming both)`);
  }
  return { values: { 'agents-read-only': n }, violations };
}

const arg = (k) => { const i = process.argv.indexOf(k); return i < 0 ? null : process.argv[i + 1] ?? true; };
const root = resolve(arg('--root') ?? '.');
const { values, violations } = await measure(root);
const bands = JSON.parse(readFileSync(new URL('../.sdlc/bands/control-bands.json', import.meta.url), 'utf8')).bands;
const breached = bands.filter((b) => (b.worse === 'lower' ? values[b.id] < b.baseline : values[b.id] > b.baseline));
for (const b of bands) console.log(`${breached.includes(b) ? 'BREACH' : 'ok    '} ${b.id}: ${values[b.id]} (baseline ${b.baseline}, worse when ${b.worse})`);
for (const v of violations.slice(0, 20)) console.log(`FAIL   ${v}`);
if (violations.length > 20) console.log(`FAIL   …and ${violations.length - 20} more`);
if (breached.length && arg('--write-intent')) {
  const stamp = new Date().toISOString().slice(0, 10), b = breached[0];
  mkdirSync('.sdlc/intents', { recursive: true });
  writeFileSync(`.sdlc/intents/${stamp}-band-${b.id}.md`, `# Intent: restore the ${b.id} band\n\nStage 6 found ${b.id} = ${values[b.id]}, baseline ${b.baseline} (worse when ${b.worse}).\n\nDiagnose the regression; do not lower the baseline to make the breach go away.\n`);
}
process.exit(breached.length || violations.length ? 1 : 0);
