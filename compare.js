// Compares a probe report with the saved per-provider state and reports a
// change once a provider's new signature has been seen CONFIRM_RUNS runs in a
// row, so one-off network blips don't alert.
//
// Usage: node compare.js <report.json> <state.json> <history.jsonl> <change.md> <change.json>
// Writes the updated state, appends a history line, and writes change.md (the
// issue body) and change.json ({ title, labels } for the issue) only when
// there is a confirmed change.
'use strict';
const fs = require('fs');

const CONFIRM_RUNS = parseInt(process.env.CONFIRM_RUNS || '2', 10);
const [reportPath, statePath, historyPath, changePath, changeMetaPath] = process.argv.slice(2);

// Flattens nested signature objects into dotted fields, e.g. h3.failures.
function flatten(o, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(o || {})) {
    if (v && typeof v == 'object' && !Array.isArray(v)) flatten(v, `${prefix}${k}.`, out);
    else out[prefix + k] = v;
  }
  return out;
}

// Fields of `from` whose value differs in `to`. Fields only in `to` come from
// newly added checks and don't count as changes.
function changedFields(from, to) {
  const a = flatten(from);
  const b = flatten(to);
  return Object.keys(a).filter(k => JSON.stringify(a[k]) != JSON.stringify(b[k]));
}

// The issue label for a changed signature field.
function category(field) {
  if (field.startsWith('policy.')) return 'policy';
  if (/failures/i.test(field)) return 'failures';
  if (/idle|lifetime|^h[23]\.end$/.test(field)) return 'idle-timeout';
  if (/reconnects|closeKinds/.test(field)) return 'reconnects';
  if (/padding/.test(field)) return 'padding';
  return 'protocol';
}

const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
const state = fs.existsSync(statePath)
  ? JSON.parse(fs.readFileSync(statePath, 'utf8'))
  : {};
const same = (a, b) => JSON.stringify(a) == JSON.stringify(b);

const changes = [];
for (const [name, { signature }] of Object.entries(report.providers)) {
  const p = state[name];
  if (!p) {
    state[name] = { current: signature, since: report.time, pending: null };
    continue;
  }
  if (!changedFields(p.current, signature).length) {
    // Same, or only fields for checks added since were new: adopt silently.
    p.current = signature;
    p.pending = null;
    continue;
  }
  if (p.pending && same(signature, p.pending.signature)) {
    p.pending.runs++;
  } else {
    p.pending = { signature, runs: 1, first: report.time };
  }
  if (p.pending.runs >= CONFIRM_RUNS) {
    changes.push({ name, from: p.current, to: signature, since: p.pending.first });
    state[name] = { current: signature, since: p.pending.first, pending: null };
  }
}

fs.writeFileSync(statePath, JSON.stringify(state, null, 2) + '\n');

const summary = Object.fromEntries(
  Object.entries(report.providers).map(([n, { raw }]) => [n, raw])
);
fs.appendFileSync(
  historyPath,
  JSON.stringify({
    time: report.time,
    runner: report.runner,
    settings: report.settings,
    providers: summary,
  }) + '\n'
);
const r = report.runner || {};
const runnerText = [r.region || 'unknown region', r.country, r.cloudflareColo && `Cloudflare ${r.cloudflareColo}`]
  .filter(Boolean)
  .join(', ');

if (changes.length) {
  let md = '';
  const labels = new Set();
  for (const c of changes) {
    md += `### ${c.name}\n\nSeen since ${c.since} (${CONFIRM_RUNS} runs in a row). `;
    md += `Latest run from ${runnerText}.\n\n`;
    md += '| field | check | before | now |\n|---|---|---|---|\n';
    const from = flatten(c.from);
    const to = flatten(c.to);
    for (const k of changedFields(c.from, c.to)) {
      const a = JSON.stringify(from[k]);
      const b = JSON.stringify(to[k]);
      labels.add(category(k));
      md += `| ${k} | ${category(k)} | \`${a}\` | \`${b}\` |\n`;
    }
    md += `\nLatest raw result:\n\n\`\`\`json\n${JSON.stringify(summary[c.name], null, 2)}\n\`\`\`\n\n`;
  }
  const what = [...labels].sort().map(l => l.replace('-', ' ')).join(', ');
  const title = `TRR ${what} changed: ${changes.map(c => c.name).join(', ')} (${report.time.slice(0, 10)})`;
  fs.writeFileSync(changePath, md);
  fs.writeFileSync(changeMetaPath, JSON.stringify({ title, labels: [...labels].sort() }) + '\n');
  console.log(title + '\n\n' + md);
} else {
  console.log('No confirmed changes.');
}
