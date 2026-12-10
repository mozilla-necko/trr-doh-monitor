// Prints STATUS.md: the current state of each provider, charts of recent runs,
// and recent change issues.
//
// Usage: node status.js [issues.json] > STATUS.md
// issues.json is the output of `gh issue list --json number,title,createdAt,url`.
'use strict';
const fs = require('fs');

const DAYS = 7;
const read = p => (fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : {});
const readHistory = p =>
  fs.existsSync(p)
    ? fs
        .readFileSync(p, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map(l => JSON.parse(l))
        .filter(r => Date.now() - Date.parse(r.time) < DAYS * 86400e3)
    : [];

const probe = read('state/state.json');
const lifetime = read('state/lifetime.json');
const probeHistory = readHistory('state/history.jsonl');
const lifetimeHistory = readHistory('state/lifetime-history.jsonl');
const issues = process.argv[2] ? read(process.argv[2]) : [];

const day = t => t.slice(0, 16).replace('T', ' ') + ' UTC';
const mark = v =>
  v === true || v == 'none' ? '✅' : v === false || v == 'all' || v == 'failed' ? '❌' : '⚠️';
const END_LABELS = {
  cap: 'still open at cap',
  close: 'closed',
  'idle-timeout': 'QUIC idle timeout',
};
const endLabel = e =>
  END_LABELS[e] || (e && e.startsWith('goaway-') ? `GOAWAY (${e.slice(7)})` : e);
// Rows show the latest run's values; a value not yet seen CONFIRM_RUNS times in
// a row is marked as changed but not yet confirmed (no alert sent yet).
const latest = p => (p.pending ? p.pending.signature : p.current);
const pending = p =>
  p.pending ? ` → **changed ${day(p.pending.first)}, not yet confirmed (${p.pending.runs} run)**` : '';

// Why queries failed, most common first, e.g. " (timeout ×3, http-503 ×1)".
function kinds(series) {
  const k = Object.entries((series && series.failureKinds) || {}).sort((a, b) => b[1] - a[1]);
  return k.length ? ` (${k.map(([kind, n]) => `${kind} ×${n}`).join(', ')})` : '';
}

// Response padding to padded queries (RFC 8467 recommends 468-byte blocks):
// ✅ always block-468, ❌ never padded, ⚠️ anything else.
function padding(kinds) {
  if (!kinds || !kinds.length) return '—';
  const m = kinds.join() == 'block-468' ? '✅' : kinds.join() == 'none' ? '❌' : '⚠️';
  return `${m} ${kinds.join(', ')}`;
}

// Old history lines stored a summary instead of the raw results.
function reconnects(p) {
  return p.series ? p.series.connections - 1 : p.reconnects;
}
function h3Reconnects(p) {
  if (!p.h3) return null;
  return p.h3.series ? Math.max(p.h3.series.connections - 1, 0) : p.h3.reconnects;
}

let out = `# TRR DoH monitor status\n\n`;
const last = probeHistory.at(-1);
out += `Updated ${day(new Date().toISOString())}. `;
// Where a run's GitHub runner was, e.g. " from eastus (US, Cloudflare IAD)".
function where(run) {
  const r = run && run.runner;
  if (!r) return '';
  const extra = [r.country, r.cloudflareColo && `Cloudflare ${r.cloudflareColo}`].filter(Boolean);
  return ` from ${r.region || 'unknown region'}${extra.length ? ` (${extra.join(', ')})` : ''}`;
}
const lastLifetime = lifetimeHistory.at(-1);
out += `Last request probe: ${last ? day(last.time) + where(last) : 'none'}. `;
out += `Last idle lifetime run: ${lastLifetime ? day(lastLifetime.time) + where(lastLifetime) : 'none'}.\n\n`;
out += `✅ as expected, ⚠️ some queries affected, ❌ all queries affected or check failed. Values are from the latest run; "since" is when the confirmed state began.\n\n`;
out += `Padding: how responses to queries padded to 128 bytes (as Firefox sends them) are padded: \`block-468\` is the RFC 8467 recommendation the TRR policy requires, \`none\` is unpadded, \`other\` is padded to other sizes.\n\n`;

out += `## Request series and 20s idle\n\n`;
out += `| provider | h2 failures | h2 GET failures | h2 reconnects | h2 idle | padding | h3 | h3 failures | h3 reconnects | h3 idle | since |\n`;
out += `|---|---|---|---|---|---|---|---|---|---|---|\n`;
for (const [name, p] of Object.entries(probe)) {
  const c = latest(p);
  const raw = last && last.providers[name];
  const n = raw ? ` ${reconnects(raw)}` : '';
  const h3n = raw && h3Reconnects(raw) !== null ? ` ${h3Reconnects(raw)}` : '';
  const f = raw ? ` ${raw.series ? raw.series.failures : raw.failures}${kinds(raw.series)}` : '';
  const h3f =
    raw && raw.h3
      ? ` ${raw.h3.series ? raw.h3.series.failures : raw.h3.failures}${kinds(raw.h3.series)}`
      : '';
  const h3 = c.h3
    ? [mark(c.h3.failures) + h3f, mark(c.h3.reconnects) + h3n, mark(c.h3.idleSurvived)]
    : ['—', '—', '—'];
  const get = c.getFailures
    ? mark(c.getFailures) + (raw && raw.get ? ` ${raw.get.failures}${kinds(raw.get)}` : '')
    : '—';
  out += `| ${name} | ${mark(c.failures)}${f} | ${get} | ${mark(c.reconnects)}${n} | ${mark(c.idleSurvived)} | `;
  out += `${padding(c.padding)} | `;
  out += `${c.h3Advertised ? 'advertised' : 'no'} | ${h3.join(' | ')} | ${day(p.since)}${pending(p)} |\n`;
}

// Checks of the TRR policy's technical requirements
// (https://wiki.mozilla.org/Security/DOH-resolver-policy): signature field,
// column title, and the value that passes.
const POLICY_CHECKS = [
  { key: 'qnameMinimisation', title: 'QNAME minimisation (P6)', pass: 'yes' },
  { key: 'clientSubnet', title: 'ECS to unencrypted authoritative (P5)', pass: 'none' },
  { key: 'nxdomain', title: 'accurate NXDOMAIN (B3)', pass: 'nxdomain' },
  { key: 'dualStack', title: 'IPv4 + IPv6 addresses (F1)', pass: 'dual-stack' },
  { key: 'privacyNotice', title: 'privacy notice online (T1)', pass: 'ok' },
];
out += `\n## TRR policy checks\n\n`;
out += `Technical requirements of the [TRR policy](https://wiki.mozilla.org/Security/DOH-resolver-policy) `;
out += `that can be checked from outside; P = privacy requirement, F = performance, T = transparency, B = blocking & modification.\n\n`;
out += `DoH vs DNS53 (F2, shown but not alerted on): median DoH response time against plain DNS to the provider's own DNS53 address in the latest run; ✅ when DoH is within 2× + 10ms.\n\n`;
out += `| provider | ${POLICY_CHECKS.map(c => c.title).join(' | ')} | DoH vs DNS53 (F2) |\n`;
out += `|---|${POLICY_CHECKS.map(() => '---').join('|')}|---|\n`;
// DoH vs DNS53 median response time from a raw result.
function performance(raw) {
  const perf = raw && raw.policy && raw.policy.performance;
  if (!perf) return '—';
  if (perf.result == 'no-dns53') return 'no DNS53 service to compare';
  if (perf.result == 'failed') return '⚠️ failed';
  const m = perf.result == 'comparable' ? '✅' : '❌';
  return `${m} ${perf.dohMedian} / ${perf.dns53Median} ms`;
}
for (const [name, p] of Object.entries(probe)) {
  const policy = latest(p).policy || {};
  const cell = c => {
    const v = policy[c.key];
    if (v === undefined) return '—';
    const unknown = ['failed', 'unverifiable', 'unknown'].includes(v);
    return `${v === c.pass ? '✅' : unknown ? '⚠️' : '❌'} ${v}`;
  };
  const perf = performance(last && last.providers[name]);
  out += `| ${name} | ${POLICY_CHECKS.map(cell).join(' | ')} | ${perf} |\n`;
}

out += `\n## Timing\n\n`;
out += `Response time per query in the latest run: \`█\` up to the median, \`▒\` up to the 90th percentile, on one scale for all providers. `;
out += `Trend: each run's median h2 response time over the last ${DAYS} days, scaled per provider. `;
out += `Connect: per new connection (h2: TCP + TLS; h3: QUIC handshake).\n\n`;
out += `| provider | h2 response | h3 response | h2 trend, ${DAYS} days | connect h2 / h3 |\n`;
out += `|---|---|---|---|---|\n`;
const timingOf = raw => ({
  h2: raw && raw.series && raw.series.timing,
  h3: raw && raw.h3 && raw.h3.series && raw.h3.series.timing,
});
const BAR = 20;
let scale = 1;
for (const name of Object.keys(probe)) {
  const t = timingOf(last && last.providers[name]);
  for (const r of [t.h2 && t.h2.response, t.h3 && t.h3.response]) {
    if (r) scale = Math.max(scale, r.p90);
  }
}
function bar(r) {
  if (!r) return '—';
  const m = Math.max(1, Math.round((r.median / scale) * BAR));
  const p = Math.max(m, Math.round((r.p90 / scale) * BAR));
  return `\`${'█'.repeat(m)}${'▒'.repeat(p - m)}${'░'.repeat(BAR - p)}\` ${r.median} / ${r.p90} ms`;
}
function sparkline(values) {
  if (values.length < 2) return '—';
  const ticks = '▁▂▃▄▅▆▇█';
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const line = values
    .map(v => ticks[hi == lo ? 0 : Math.round(((v - lo) / (hi - lo)) * (ticks.length - 1))])
    .join('');
  return `\`${line}\` ${lo}–${hi} ms`;
}
for (const name of Object.keys(probe)) {
  const t = timingOf(last && last.providers[name]);
  const trend = probeHistory
    .map(r => timingOf(r.providers[name]).h2)
    .filter(x => x && x.response)
    .map(x => x.response.median)
    .slice(-36);
  const h2c = t.h2 && t.h2.tcp && t.h2.tls ? `${t.h2.tcp.median} + ${t.h2.tls.median} ms` : '—';
  const h3c = t.h3 && t.h3.handshake ? `${t.h3.handshake.median} ms` : '—';
  out += `| ${name} | ${bar(t.h2 && t.h2.response)} | ${bar(t.h3 && t.h3.response)} | ${sparkline(trend)} | ${h2c} / ${h3c} |\n`;
}

out += `\n## Idle lifetime\n\n`;
out += `The TRR policy (performance requirement 3) requires idle connections to stay open at least 180s: ✅ met, ❌ closed sooner, ⚠️ not measured.\n\n`;
out += `| provider | h2 | h3 | since |\n|---|---|---|---|\n`;
const lastLife = lifetimeHistory.at(-1);
for (const [name, p] of Object.entries(lifetime)) {
  const raw = lastLife && lastLife.providers[name];
  const policyMark = v => (v === undefined ? '' : v == 'yes' ? '✅ ' : v == 'no' ? '❌ ' : '⚠️ ');
  const fmt = (sig, r) =>
    sig
      ? `${policyMark(sig.idleAtLeast180s)}${r && r.seconds !== undefined ? r.seconds + 's' : sig.lifetime}, ${endLabel(sig.end)}`
      : '—';
  out += `| ${name} | ${fmt(latest(p).h2, raw && raw.h2)} | ${fmt(latest(p).h3, raw && raw.h3)} | ${day(p.since)}${pending(p)} |\n`;
}

out += `\n## Last ${DAYS} days\n\n`;
if (lifetimeHistory.length) {
  const names = Object.keys(lifetime);
  out += `Idle lifetime by run (h2 / h3, seconds):\n\n`;
  out += `| run | ${names.join(' | ')} |\n|---|${names.map(() => '---').join('|')}|\n`;
  for (const r of lifetimeHistory.slice(-12).reverse()) {
    const cell = n => {
      const p = r.providers[n];
      if (!p) return '';
      const s = x => (x && x.seconds !== undefined ? x.seconds : x ? 'fail' : '—');
      return `${s(p.h2)} / ${s(p.h3)}`;
    };
    out += `| ${day(r.time)} | ${names.map(cell).join(' | ')} |\n`;
  }
  out += '\n';
}

out += `## Recent changes\n\n`;
if (issues.length) {
  for (const i of issues) out += `- [#${i.number} ${i.title}](${i.url})\n`;
} else {
  out += `None yet.\n`;
}

process.stdout.write(out);
