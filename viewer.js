// Renders the monitor's state and history (state/*.json, state/*.jsonl) as a
// page: current state, TRR policy checks, charts of runs over time, and the
// list of runs. Served from the repository root, e.g. by GitHub Pages, or
// locally with `python3 -m http.server`.
'use strict';

const REPO = 'mozilla-necko/trr-doh-monitor';
// Each provider keeps one color slot, whatever is shown or hidden.
const PROVIDER_ORDER = ['cloudflare', 'nextdns', 'cira', 'wikimedia', 'quad9', 'comcast', 'shaw'];
// Label, days, and the URL hash that selects it.
const RANGES = [
  ['24h', 1, '24h'],
  ['7 days', 7, '7d'],
  ['30 days', 30, '30d'],
  ['All', Infinity, 'all'],
];
const MIN_IDLE_SECONDS = 180;
const DAY = 86400e3;

const view = { days: 7, data: null };

// ---------------------------------------------------------------- DOM helpers

// Creates an element. Children are nodes or text (inserted as text, never as
// HTML, since names and failure kinds come from the data).
function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  setAttrs(e, attrs);
  for (const c of children.flat(Infinity)) {
    if (c !== null && c !== undefined && c !== false) e.append(c instanceof Node ? c : String(c));
  }
  return e;
}
function svgEl(tag, attrs = {}, text) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  setAttrs(e, attrs);
  if (text !== undefined) e.textContent = text;
  return e;
}
function setAttrs(e, attrs) {
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
}

// ---------------------------------------------------------------- formatting

const fmtTime = iso => `${iso.slice(0, 16).replace('T', ' ')} UTC`;
const fmtNum = v => (Math.abs(v) >= 1000 ? `${Math.round(v / 100) / 10}k` : String(Math.round(v * 10) / 10));
function fmtTick(t, step) {
  const d = new Date(t);
  if (step >= DAY) return d.toISOString().slice(5, 10);
  return d.toISOString().slice(11, 16);
}
function where(run) {
  const r = run && run.runner;
  if (!r) return 'runner location not recorded';
  const extra = [r.country, r.cloudflareColo && `Cloudflare ${r.cloudflareColo}`].filter(Boolean);
  return `${r.region || 'unknown region'}${extra.length ? ` (${extra.join(', ')})` : ''}`;
}
function kindsText(kinds) {
  return Object.entries(kinds || {})
    .sort((a, b) => b[1] - a[1])
    .map(([k, n]) => `${k} ×${n}`)
    .join(', ');
}
const END_LABELS = { cap: 'still open at cap', close: 'closed', 'idle-timeout': 'QUIC idle timeout' };
const endLabel = e => END_LABELS[e] || (e && e.startsWith('goaway-') ? `GOAWAY (${e.slice(7)})` : e || '');

// ---------------------------------------------------------------- providers

function slot(name) {
  const i = PROVIDER_ORDER.indexOf(name);
  return i >= 0 ? i + 1 : 8;
}
const colorOf = name => `var(--series-${slot(name)})`;
function sortProviders(names) {
  return [...new Set(names)].sort((a, b) => slot(a) - slot(b) || a.localeCompare(b));
}
function providerLabel(name) {
  return el('span', { class: 'provider' }, el('span', { class: 'key', style: `background:${colorOf(name)}` }), name);
}

// ---------------------------------------------------------------- data

async function fetchText(path) {
  const r = await fetch(path, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  return r.text();
}
const parseLines = text =>
  text
    .split('\n')
    .filter(Boolean)
    .map(l => JSON.parse(l));

async function load() {
  const [probe, lifetime, probeHistory, lifetimeHistory] = await Promise.all([
    fetchText('state/state.json').then(JSON.parse),
    fetchText('state/lifetime.json').then(JSON.parse).catch(() => ({})),
    fetchText('state/history.jsonl').then(parseLines),
    fetchText('state/lifetime-history.jsonl').then(parseLines).catch(() => []),
  ]);
  for (const r of [...probeHistory, ...lifetimeHistory]) r.t = Date.parse(r.time);
  return { probe, lifetime, probeHistory, lifetimeHistory };
}

// The latest run's signature: the pending one if it differs from the
// confirmed state.
const latest = p => (p.pending ? p.pending.signature : p.current);

// One provider's result in a request probe run, in one shape for both the
// current format and the older summary format.
function probeResult(p) {
  if (!p) return null;
  const s = p.series;
  let h3 = null;
  if (p.h3 && p.h3.series) {
    const q = p.h3.series;
    h3 = {
      failures: q.failures,
      failureKinds: q.failureKinds || {},
      reconnects: Math.max(q.connections - 1, 0),
      response: q.timing && q.timing.response,
      idle: p.h3.idle && p.h3.idle.survived,
    };
  } else if (p.h3) {
    h3 = { failures: p.h3.failures, failureKinds: {}, reconnects: p.h3.reconnects, idle: p.h3.idleSurvived };
  }
  return {
    failures: s ? s.failures : p.failures,
    failureKinds: (s && s.failureKinds) || {},
    reconnects: s ? s.connections - 1 : p.reconnects,
    ends: (s ? s.ends : p.ends) || [],
    idle: p.idle ? p.idle.survived : p.idleSurvived,
    idleFailure: p.idle && p.idle.failure,
    response: s && s.timing && s.timing.response,
    get: p.get ? { failures: p.get.failures, failureKinds: p.get.failureKinds || {}, response: p.get.timing && p.get.timing.response } : null,
    padding: (s && s.padding) || null,
    h3,
    policy: p.policy || null,
  };
}

const inRange = runs => runs.filter(r => view.days == Infinity || Date.now() - r.t < view.days * DAY);

// ---------------------------------------------------------------- status cells

const ICONS = { good: '✓', warn: '!', bad: '✕', na: '–' };
function badge(level, text, detail) {
  return el(
    'span',
    { class: `badge lv-${level}` },
    el('span', { class: 'icon', 'aria-hidden': 'true' }, ICONS[level]),
    el('span', {}, text),
    detail ? el('span', { class: 'detail' }, detail) : null
  );
}
const bucketLevel = v => (v == 'none' ? 'good' : v == 'all' ? 'bad' : v == 'some' ? 'warn' : 'na');
const boolLevel = v => (v === true ? 'good' : v === false ? 'bad' : 'na');

// ---------------------------------------------------------------- sections

function card(title, note, ...content) {
  return el(
    'section',
    { class: 'card' },
    el('div', { class: 'card-head' }, el('h2', {}, title), content.find(c => c && c.classList && c.classList.contains('controls')) || null),
    note ? el('p', { class: 'note' }, note) : null,
    content.filter(c => !(c && c.classList && c.classList.contains('controls')))
  );
}

function table(headers, rows) {
  return el(
    'div',
    { class: 'table-wrap' },
    el(
      'table',
      {},
      el('thead', {}, el('tr', {}, headers.map(h => el('th', { scope: 'col' }, h)))),
      el('tbody', {}, rows.map(r => el('tr', {}, r.map((c, i) => (i == 0 ? el('th', { scope: 'row' }, c) : el('td', {}, c))))))
    )
  );
}

function sinceCell(p) {
  return el(
    'span',
    { class: 'since' },
    fmtTime(p.since),
    p.pending
      ? el('span', { class: 'pending' }, `changed ${fmtTime(p.pending.first)}, not yet confirmed (${p.pending.runs} run${p.pending.runs == 1 ? '' : 's'})`)
      : null
  );
}

function currentSection(d) {
  const last = d.probeHistory.at(-1);
  const rows = sortProviders(Object.keys(d.probe)).map(name => {
    const p = d.probe[name];
    const c = latest(p);
    const r = last && probeResult(last.providers[name]);
    const count = (n, kinds) => [n === undefined || n === null ? '' : String(n), kindsText(kinds)];
    const h3 = c.h3;
    return [
      providerLabel(name),
      badge(bucketLevel(c.failures), ...count(r && r.failures, r && r.failureKinds)),
      c.getFailures ? badge(bucketLevel(c.getFailures), ...count(r && r.get && r.get.failures, r && r.get && r.get.failureKinds)) : '—',
      badge(bucketLevel(c.reconnects), r ? String(r.reconnects) : '', r && r.ends.length ? [...new Set(r.ends)].join(', ') : ''),
      badge(boolLevel(c.idleSurvived), c.idleSurvived ? 'survived' : 'closed', r && r.idleFailure),
      c.h3Advertised ? 'advertised' : 'no',
      h3 ? badge(bucketLevel(h3.failures), ...count(r && r.h3 && r.h3.failures, r && r.h3 && r.h3.failureKinds)) : '—',
      h3 ? badge(bucketLevel(h3.reconnects), r && r.h3 ? String(r.h3.reconnects) : '') : '—',
      h3 ? badge(boolLevel(h3.idleSurvived), h3.idleSurvived ? 'survived' : 'closed') : '—',
      sinceCell(p),
    ];
  });
  return card(
    'Current state',
    `Latest request probe ${last ? `${fmtTime(last.time)}, from ${where(last)}` : 'not run yet'}. ` +
      'Each run sends 200 POST and 50 GET queries over HTTP/2 (and the POST series over HTTP/3 where advertised), and checks that a connection survives 20s idle. ' +
      '✓ none affected, ! some, ✕ all. A change is confirmed, and an issue opened, once seen 2 runs in a row.',
    table(
      ['provider', 'h2 POST failures', 'h2 GET failures', 'h2 reconnects', 'h2 20s idle', 'h3', 'h3 failures', 'h3 reconnects', 'h3 20s idle', 'since'],
      rows
    )
  );
}

const POLICY_CHECKS = [
  ['padding', 'EDNS padding (P7)'],
  ['qnameMinimisation', 'QNAME minimisation (P6)', 'yes'],
  ['clientSubnet', 'no ECS to plain-DNS authoritative (P5)', 'none'],
  ['nxdomain', 'accurate NXDOMAIN (B3)', 'nxdomain'],
  ['dualStack', 'IPv4 + IPv6 (F1)', 'dual-stack'],
  ['privacyNotice', 'privacy notice online (T1)', 'ok'],
];
const UNKNOWN = ['failed', 'unverifiable', 'unknown'];

function policySection(d) {
  const last = d.probeHistory.at(-1);
  const names = sortProviders([...Object.keys(d.probe), ...Object.keys(d.lifetime)]);
  const rows = names.map(name => {
    const c = d.probe[name] ? latest(d.probe[name]) : {};
    const policy = c.policy || {};
    const cells = POLICY_CHECKS.map(([key, , pass]) => {
      if (key == 'padding') {
        const kinds = c.padding;
        if (!kinds || !kinds.length) return '—';
        const level = kinds.join() == 'block-468' ? 'good' : kinds.join() == 'none' ? 'bad' : 'warn';
        return badge(level, kinds.join(', '));
      }
      const v = policy[key];
      if (v === undefined) return '—';
      return badge(v === pass ? 'good' : UNKNOWN.includes(v) ? 'warn' : 'bad', v);
    });
    const r = last && probeResult(last.providers[name]);
    const perf = r && r.policy && r.policy.performance;
    let perfCell = '—';
    if (perf && perf.result == 'no-dns53') perfCell = badge('na', 'no DNS53 to compare');
    else if (perf && perf.result == 'failed') perfCell = badge('warn', 'failed');
    else if (perf) perfCell = badge(perf.result == 'comparable' ? 'good' : 'bad', `${perf.dohMedian} / ${perf.dns53Median} ms`);
    const life = d.lifetime[name] ? latest(d.lifetime[name]) : null;
    const lastLife = d.lifetimeHistory.at(-1);
    const lifeRaw = lastLife && lastLife.providers[name];
    const idleCell = proto => {
      const sig = life && life[proto];
      if (!sig) return '—';
      const raw = lifeRaw && lifeRaw[proto];
      const secs = raw && raw.seconds !== undefined ? `${raw.seconds}s` : sig.lifetime;
      // Runs from before the check was added have only the seconds; judge
      // those the same way, with the same 2s of jitter allowed.
      const v =
        sig.idleAtLeast180s ||
        (raw && raw.seconds !== undefined ? (raw.seconds >= MIN_IDLE_SECONDS - 2 ? 'yes' : 'no') : undefined);
      const level = v == 'yes' ? 'good' : v == 'no' ? 'bad' : v ? 'warn' : 'na';
      return badge(level, secs, endLabel(sig.end));
    };
    return [providerLabel(name), ...cells, perfCell, idleCell('h2'), idleCell('h3')];
  });
  return card(
    'TRR policy checks',
    'Technical requirements of the TRR policy (wiki.mozilla.org/Security/DOH-resolver-policy) that can be checked from outside. ' +
      'P = privacy, F = performance, T = transparency, B = blocking & modification requirement. ' +
      'Padding: responses to queries padded as Firefox pads them must be padded to 468-byte blocks (RFC 8467). ' +
      'DoH vs DNS53 (F2): median DoH / DNS53 response time to the same provider, ✓ within 2× + 10ms; shown, not alerted on. ' +
      'Idle lifetime (F3): how long an idle connection stayed open, ✓ at least 180s, from the idle lifetime run every 6 hours.',
    table(
      ['provider', ...POLICY_CHECKS.map(c => c[1]), 'DoH vs DNS53 (F2)', 'h2 idle lifetime (F3)', 'h3 idle lifetime (F3)'],
      rows
    )
  );
}

// ---------------------------------------------------------------- line chart

function niceStep(max, count = 5) {
  const raw = max / count;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const m = raw / pow;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * pow;
}
const TIME_STEPS = [1, 3, 6, 12, 24, 48, 168, 336, 720].map(h => h * 3600e3);

// A multi-series line chart over time with a legend that toggles series, a
// crosshair tooltip listing every series at the nearest run, and a table view.
// series: [{ name, points: [{ t, v, note }] }]; v is null for no value. Lines
// break where runs are more than maxGap apart, so a stretch without runs
// isn't drawn as data.
function lineChart({ series, unit, label, refLine, minTop = 0, maxGap = Infinity }) {
  const hidden = new Set();
  const fig = el('figure', { class: 'chart' });
  if (!series.some(s => s.points.length)) {
    fig.append(el('p', { class: 'empty' }, 'No runs in this time range.'));
    return fig;
  }
  const legend = el('div', { class: 'legend', role: 'group', 'aria-label': 'Show or hide providers' });
  const plot = el('div', { class: 'plot' });
  const tip = el('div', { class: 'tooltip', hidden: true });
  plot.append(tip);
  for (const s of series) {
    const b = el(
      'button',
      { type: 'button', class: 'legend-item', 'aria-pressed': 'true' },
      el('span', { class: 'key', style: `background:${colorOf(s.name)}` }),
      s.name
    );
    b.addEventListener('click', () => {
      if (hidden.has(s.name)) hidden.delete(s.name);
      else hidden.add(s.name);
      b.setAttribute('aria-pressed', String(!hidden.has(s.name)));
      draw();
    });
    legend.append(b);
  }
  fig.append(legend, plot, tableView(series, unit));

  const byTime = series.map(s => new Map(s.points.map(p => [p.t, p])));
  const times = [...new Set(series.flatMap(s => s.points.map(p => p.t)))].sort((a, b) => a - b);
  let svg = null;

  function draw() {
    const width = plot.clientWidth;
    if (!width) return;
    const height = 260;
    const m = { l: 44, r: 16, t: 14, b: 28 };
    const visible = series.map((s, i) => [s, i]).filter(([s]) => !hidden.has(s.name));
    const t0 = times[0];
    const t1 = times.length > 1 ? times.at(-1) : t0 + 3600e3;
    const values = visible.flatMap(([s]) => s.points.map(p => p.v)).filter(v => v !== null && v !== undefined);
    const vmax = Math.max(minTop, refLine ? refLine.value : 0, ...values, 1);
    const step = niceStep(vmax);
    const top = Math.ceil(vmax / step) * step;
    const x = t => m.l + ((t - t0) / (t1 - t0)) * (width - m.l - m.r);
    const y = v => m.t + (1 - v / top) * (height - m.t - m.b);

    if (svg) svg.remove();
    svg = svgEl('svg', { width, height, role: 'img', 'aria-label': label });
    for (let v = 0; v <= top + 1e-9; v += step) {
      svg.append(svgEl('line', { x1: m.l, x2: width - m.r, y1: y(v), y2: y(v), class: v == 0 ? 'axis' : 'grid' }));
      svg.append(svgEl('text', { x: m.l - 6, y: y(v), class: 'tick', 'text-anchor': 'end', 'dominant-baseline': 'middle' }, fmtNum(v)));
    }
    svg.append(svgEl('text', { x: 0, y: 4, class: 'tick' }, unit));
    const maxTicks = Math.max(2, Math.floor((width - m.l - m.r) / 70));
    const tstep = TIME_STEPS.find(s => (t1 - t0) / s <= maxTicks) || TIME_STEPS.at(-1);
    for (let t = Math.ceil(t0 / tstep) * tstep; t <= t1; t += tstep) {
      svg.append(svgEl('text', { x: x(t), y: height - 8, class: 'tick', 'text-anchor': 'middle' }, fmtTick(t, tstep)));
    }
    if (refLine) {
      svg.append(svgEl('line', { x1: m.l, x2: width - m.r, y1: y(refLine.value), y2: y(refLine.value), class: 'ref' }));
      svg.append(svgEl('text', { x: width - m.r, y: y(refLine.value) - 5, class: 'ref-label', 'text-anchor': 'end' }, refLine.label));
    }
    // Markers when there are few runs, and always for a run with no
    // neighbour within maxGap, which would otherwise not show.
    const markers = times.length <= 40;
    const isolated = (s, i) => {
      const near = j => s.points[j] && s.points[j].v !== null && s.points[j].v !== undefined && Math.abs(s.points[j].t - s.points[i].t) <= maxGap;
      return !near(i - 1) && !near(i + 1);
    };
    for (const [s] of visible) {
      let d = '';
      let prev = null;
      for (const p of s.points) {
        if (p.v === null || p.v === undefined) {
          prev = null;
          continue;
        }
        const pen = prev !== null && p.t - prev <= maxGap;
        d += `${pen ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`;
        prev = p.t;
      }
      svg.append(svgEl('path', { d, class: 'series', style: `stroke:${colorOf(s.name)}` }));
      for (const [i, p] of s.points.entries()) {
        if (p.v === null || p.v === undefined) continue;
        if (markers || isolated(s, i)) svg.append(svgEl('circle', { cx: x(p.t), cy: y(p.v), r: 3, style: `fill:${colorOf(s.name)};stroke:var(--surface-1);stroke-width:2` }));
      }
    }

    const cross = svgEl('line', { class: 'cross', y1: m.t, y2: height - m.b, visibility: 'hidden' });
    const dots = svgEl('g', {});
    const overlay = svgEl('rect', {
      x: m.l,
      y: m.t,
      width: Math.max(width - m.l - m.r, 1),
      height: height - m.t - m.b,
      class: 'overlay',
      tabindex: 0,
      'aria-label': `${label}: use the arrow keys to step through runs`,
    });
    svg.append(cross, dots, overlay);
    plot.prepend(svg);

    let index = -1;
    function show(i) {
      index = Math.max(0, Math.min(times.length - 1, i));
      const t = times[index];
      const cx = x(t);
      cross.setAttribute('x1', cx);
      cross.setAttribute('x2', cx);
      cross.setAttribute('visibility', 'visible');
      dots.replaceChildren();
      const rows = [];
      for (const [s, si] of visible) {
        const p = byTime[si].get(t);
        if (!p || p.v === null || p.v === undefined) continue;
        dots.append(svgEl('circle', { cx, cy: y(p.v), r: 4, style: `fill:${colorOf(s.name)};stroke:var(--surface-1);stroke-width:2` }));
        rows.push([s, p]);
      }
      rows.sort((a, b) => b[1].v - a[1].v);
      tip.replaceChildren(
        el('div', { class: 'when' }, fmtTime(new Date(t).toISOString())),
        ...(rows.length
          ? rows.map(([s, p]) =>
              el(
                'div',
                { class: 'row' },
                el('span', { class: 'key', style: `background:${colorOf(s.name)}` }),
                el('strong', {}, `${fmtNum(p.v)} ${unit}`),
                el('span', {}, p.note ? `${s.name}, ${p.note}` : s.name)
              )
            )
          : [el('div', { class: 'wrap' }, 'No values at this run.')])
      );
      tip.hidden = false;
      const tw = tip.offsetWidth;
      tip.style.left = `${cx + 12 + tw > width ? Math.max(0, cx - 12 - tw) : cx + 12}px`;
      tip.style.top = `${m.t}px`;
    }
    function hide() {
      cross.setAttribute('visibility', 'hidden');
      dots.replaceChildren();
      tip.hidden = true;
    }
    overlay.addEventListener('pointermove', e => {
      const box = svg.getBoundingClientRect();
      const px = e.clientX - box.left;
      let best = 0;
      for (let i = 1; i < times.length; i++) {
        if (Math.abs(x(times[i]) - px) < Math.abs(x(times[best]) - px)) best = i;
      }
      show(best);
    });
    overlay.addEventListener('pointerleave', hide);
    overlay.addEventListener('blur', hide);
    overlay.addEventListener('focus', () => show(index < 0 ? times.length - 1 : index));
    overlay.addEventListener('keydown', e => {
      if (e.key == 'ArrowLeft') show(index - 1);
      else if (e.key == 'ArrowRight') show(index + 1);
      else if (e.key == 'Home') show(0);
      else if (e.key == 'End') show(times.length - 1);
      else if (e.key == 'Escape') hide();
      else return;
      e.preventDefault();
    });
  }
  new ResizeObserver(draw).observe(plot);
  return fig;
}

function tableView(series, unit) {
  const times = [...new Set(series.flatMap(s => s.points.map(p => p.t)))].sort((a, b) => b - a);
  const maps = series.map(s => new Map(s.points.map(p => [p.t, p])));
  return el(
    'details',
    { class: 'table-view' },
    el('summary', {}, 'Show as table'),
    table(
      ['run', ...series.map(s => `${s.name} (${unit})`)],
      times.map(t => [
        fmtTime(new Date(t).toISOString()),
        ...maps.map(mp => {
          const p = mp.get(t);
          return p && p.v !== null && p.v !== undefined ? fmtNum(p.v) : '—';
        }),
      ])
    )
  );
}

// ---------------------------------------------------------------- charts

const RESPONSE_METRICS = {
  'h2 POST median': r => r.response && r.response.median,
  'h2 POST 90th percentile': r => r.response && r.response.p90,
  'h2 GET median': r => r.get && r.get.response && r.get.response.median,
  'h3 median': r => r.h3 && r.h3.response && r.h3.response.median,
};

function selectControl(label, options, value, onChange) {
  const select = el('select', { 'aria-label': label }, options.map(o => el('option', { value: o, selected: o == value }, o)));
  select.addEventListener('change', () => onChange(select.value));
  return el('div', { class: 'controls' }, select);
}

function responseSection(d) {
  const runs = inRange(d.probeHistory);
  const names = sortProviders(runs.flatMap(r => Object.keys(r.providers)));
  let metric = Object.keys(RESPONSE_METRICS)[0];
  const holder = el('div', {});
  const render = () => {
    const pick = RESPONSE_METRICS[metric];
    const series = names.map(name => ({
      name,
      points: runs.map(r => {
        const p = probeResult(r.providers[name]);
        const v = p ? pick(p) : null;
        return { t: r.t, v: v === undefined ? null : v };
      }),
    }));
    // Probes run every 2 hours: break lines over gaps of more than 3 runs.
    holder.replaceChildren(lineChart({ series, unit: 'ms', label: `${metric} DoH response time per run`, maxGap: 7 * 3600e3 }));
  };
  render();
  return card(
    'Response time per run',
    'Per-query DoH response time on an open connection, one point per run. Click a provider to hide or show it.',
    selectControl('Metric', Object.keys(RESPONSE_METRICS), metric, v => {
      metric = v;
      render();
    }),
    holder
  );
}

function lifetimeSection(d) {
  const runs = inRange(d.lifetimeHistory);
  const names = sortProviders(runs.flatMap(r => Object.keys(r.providers)));
  let proto = 'h2';
  const holder = el('div', {});
  const max = Math.max(600, ...runs.map(r => (r.settings && r.settings.MAX_IDLE_SECONDS) || 0));
  const render = () => {
    const series = names.map(name => ({
      name,
      points: runs.map(r => {
        const p = r.providers[name] && r.providers[name][proto];
        const ok = p && p.seconds !== undefined;
        return { t: r.t, v: ok ? p.seconds : null, note: ok ? endLabel(p.end) : null };
      }),
    }));
    holder.replaceChildren(
      lineChart({
        series,
        unit: 's',
        label: `${proto} idle connection lifetime per run`,
        refLine: { value: MIN_IDLE_SECONDS, label: 'TRR policy minimum, 180s' },
        minTop: max,
        // Lifetime runs are every 6 hours.
        maxGap: 19 * 3600e3,
      })
    );
  };
  render();
  return card(
    'Idle connection lifetime per run',
    `How long the server kept an idle connection open, measured every 6 hours up to a ${max}s cap. The policy requires at least 180s.`,
    selectControl('Protocol', ['h2', 'h3'], proto, v => {
      proto = v;
      render();
    }),
    holder
  );
}

// Runs × providers grid of one per-run measure, colored by state.
const MATRIX_METRICS = {
  'h2 POST failures': (p, run) => counted(p.failures, (run.settings && run.settings.QUERIES) || 200, p.failureKinds, 'failed'),
  'h2 GET failures': (p, run) => p.get && counted(p.get.failures, (run.settings && run.settings.GET_QUERIES) || 50, p.get.failureKinds, 'failed'),
  'h3 failures': (p, run) => p.h3 && counted(p.h3.failures, (run.settings && run.settings.QUERIES) || 200, p.h3.failureKinds, 'failed'),
  'h2 reconnects': (p, run) => {
    const ends = {};
    for (const e of p.ends) ends[endLabel(e)] = (ends[endLabel(e)] || 0) + 1;
    return counted(p.reconnects, (run.settings && run.settings.QUERIES) || 200, ends, 'reconnects');
  },
  'h2 20s idle': p =>
    p.idle === undefined
      ? null
      : { level: p.idle ? 'ok' : 'bad', text: p.idle ? '' : '✕', tip: p.idle ? 'connection survived' : `closed${p.idleFailure ? `: ${p.idleFailure}` : ''}` },
};
function counted(n, total, kinds, what) {
  if (n === undefined || n === null) return null;
  const k = kindsText(kinds);
  return {
    level: n == 0 ? 'ok' : n >= total ? 'bad' : 'warn',
    text: n ? String(n) : '',
    tip: `${n} of ${total} ${what}${k ? `: ${k}` : ''}`,
  };
}

function matrixSection(d) {
  const runs = inRange(d.probeHistory);
  const names = sortProviders(runs.flatMap(r => Object.keys(r.providers)));
  let metric = Object.keys(MATRIX_METRICS)[0];
  const holder = el('div', {});
  const render = () => {
    if (!runs.length) {
      holder.replaceChildren(el('p', { class: 'empty' }, 'No runs in this time range.'));
      return;
    }
    const pick = MATRIX_METRICS[metric];
    const showText = runs.length <= 36;
    const grid = el('div', {
      class: 'matrix',
      style: `grid-template-columns: 7rem repeat(${runs.length}, minmax(3px, 1fr))`,
      role: 'img',
      'aria-label': `${metric} per run and provider; the table view below lists the values`,
    });
    const tip = el('div', { class: 'tooltip', hidden: true });
    for (const name of names) {
      grid.append(el('div', { class: 'row-label' }, providerLabel(name)));
      for (const run of runs) {
        const p = probeResult(run.providers[name]);
        const c = p ? pick(p, run) : null;
        const cell = el('div', { class: `cell lv-${c ? c.level : 'none'}` }, c && showText ? c.text : '');
        cell.dataset.when = fmtTime(run.time);
        cell.dataset.name = name;
        cell.dataset.tip = c ? c.tip : 'not measured';
        grid.append(cell);
      }
    }
    grid.append(el('div', {}), el('div', { class: 'axis-label', style: `grid-column: 2 / span ${Math.ceil(runs.length / 2)}` }, fmtTime(runs[0].time)));
    grid.append(el('div', { class: 'axis-label', style: `grid-column: span ${Math.floor(runs.length / 2)}; text-align: right` }, runs.length > 1 ? fmtTime(runs.at(-1).time) : ''));
    grid.append(tip);
    grid.addEventListener('pointerover', e => {
      const cell = e.target.closest('.cell');
      if (!cell) return;
      tip.replaceChildren(
        el('div', { class: 'when' }, cell.dataset.when),
        el('div', { class: 'row' }, el('strong', {}, cell.dataset.name)),
        el('div', { class: 'wrap' }, cell.dataset.tip)
      );
      tip.hidden = false;
      const gb = grid.getBoundingClientRect();
      const cb = cell.getBoundingClientRect();
      const left = cb.left - gb.left + cb.width + 8;
      tip.style.left = `${left + tip.offsetWidth > gb.width ? Math.max(0, cb.left - gb.left - tip.offsetWidth - 8) : left}px`;
      tip.style.top = `${cb.top - gb.top}px`;
    });
    grid.addEventListener('pointerleave', () => (tip.hidden = true));
    const legend = el(
      'div',
      { class: 'matrix-legend' },
      el('span', {}, el('span', { class: 'swatch' }), 'none'),
      el('span', {}, el('span', { class: 'swatch lv-warn' }), 'some (count shown)'),
      el('span', {}, el('span', { class: 'swatch lv-bad' }), 'all'),
      el('span', {}, el('span', { class: 'swatch lv-none' }), 'not measured')
    );
    const tableRows = [...runs].reverse().map(run => [
      fmtTime(run.time),
      ...names.map(name => {
        const p = probeResult(run.providers[name]);
        const c = p ? pick(p, run) : null;
        return c ? c.tip : '—';
      }),
    ]);
    holder.replaceChildren(
      grid,
      legend,
      el('details', { class: 'table-view' }, el('summary', {}, 'Show as table'), table(['run', ...names], tableRows))
    );
  };
  render();
  return card(
    'Runs by provider',
    'One column per request probe run, oldest on the left. Hover a cell for the details, including why queries failed.',
    selectControl('Measure', Object.keys(MATRIX_METRICS), metric, v => {
      metric = v;
      render();
    }),
    holder
  );
}

// ---------------------------------------------------------------- runs list

const RUNS_PAGE = 30;

function probeSummary(run) {
  const bad = [];
  for (const name of sortProviders(Object.keys(run.providers))) {
    const p = probeResult(run.providers[name]);
    if (!p) continue;
    const n = p.failures + ((p.get && p.get.failures) || 0) + ((p.h3 && p.h3.failures) || 0);
    if (n) bad.push(`${name} ${n}`);
  }
  return bad.length ? `failures: ${bad.join(', ')}` : 'no failures';
}
function lifetimeSummary(run) {
  return sortProviders(Object.keys(run.providers))
    .map(name => {
      const p = run.providers[name];
      const s = x => (x && x.seconds !== undefined ? `${x.seconds}s` : x ? 'failed' : '—');
      return `${name} ${s(p.h2)}${p.h3 ? ` / ${s(p.h3)}` : ''}`;
    })
    .join(', ');
}

function probeDetails(run) {
  const rows = sortProviders(Object.keys(run.providers)).map(name => {
    const p = probeResult(run.providers[name]);
    const f = (n, k) => (n === undefined || n === null ? '—' : `${n}${kindsText(k) ? ` (${kindsText(k)})` : ''}`);
    return [
      providerLabel(name),
      f(p.failures, p.failureKinds),
      p.get ? f(p.get.failures, p.get.failureKinds) : '—',
      String(p.reconnects),
      p.idle === undefined ? '—' : p.idle ? 'survived' : 'closed',
      p.response ? `${p.response.median} / ${p.response.p90} ms` : '—',
      p.h3 ? f(p.h3.failures, p.h3.failureKinds) : '—',
      p.h3 && p.h3.response ? `${p.h3.response.median} / ${p.h3.response.p90} ms` : '—',
    ];
  });
  return table(['provider', 'h2 POST failures', 'h2 GET failures', 'h2 reconnects', '20s idle', 'h2 median / p90', 'h3 failures', 'h3 median / p90'], rows);
}
function lifetimeDetails(run) {
  const rows = sortProviders(Object.keys(run.providers)).map(name => {
    const p = run.providers[name];
    const f = x => (!x ? '—' : x.seconds !== undefined ? `${x.seconds}s, ${endLabel(x.end)}` : `failed${x.error ? ` (${x.error})` : ''}`);
    return [providerLabel(name), f(p.h2), f(p.h3)];
  });
  return table(['provider', 'h2', 'h3'], rows);
}

function runsSection(d) {
  const runs = [
    ...inRange(d.probeHistory).map(r => ({ run: r, kind: 'Request probe' })),
    ...inRange(d.lifetimeHistory).map(r => ({ run: r, kind: 'Idle lifetime' })),
  ].sort((a, b) => b.run.t - a.run.t);
  const list = el('div', { class: 'runs' });
  let shown = 0;
  const more = el('button', { type: 'button', class: 'more' });
  function showMore() {
    for (const { run, kind } of runs.slice(shown, shown + RUNS_PAGE)) {
      const probe = kind == 'Request probe';
      const item = el(
        'details',
        { class: 'run' },
        el(
          'summary',
          {},
          el('span', {}, fmtTime(run.time)),
          el('span', { class: 'secondary' }, kind),
          el('span', {}, probe ? probeSummary(run) : lifetimeSummary(run))
        )
      );
      // Built when first opened, to keep long lists quick.
      item.addEventListener(
        'toggle',
        () => {
          if (item.children.length > 1) return;
          item.append(
            el('p', { class: 'note' }, `From ${where(run)}. Settings: ${JSON.stringify(run.settings || {})}`),
            probe ? probeDetails(run) : lifetimeDetails(run),
            el('details', { class: 'raw' }, el('summary', {}, 'Raw JSON'), el('pre', {}, JSON.stringify(run, (k, v) => (k == 't' ? undefined : v), 2)))
          );
        },
        { once: false }
      );
      list.append(item);
    }
    shown = Math.min(runs.length, shown + RUNS_PAGE);
    more.textContent = `Show ${Math.min(RUNS_PAGE, runs.length - shown)} more of ${runs.length - shown}`;
    more.hidden = shown >= runs.length;
  }
  more.addEventListener('click', showMore);
  showMore();
  return card(
    'Runs',
    'Newest first. Open a run for its numbers per provider, where the runner was, and the raw result.',
    runs.length ? [list, more] : el('p', { class: 'empty' }, 'No runs in this time range.')
  );
}

// ---------------------------------------------------------------- issues

// Fetched once per page load: the unauthenticated GitHub API allows only 60
// requests an hour.
let issuesRequest = null;

function issuesSection() {
  const body = el('div', {}, el('p', { class: 'secondary' }, 'Loading…'));
  const all = `https://github.com/${REPO}/issues?q=is%3Aissue`;
  issuesRequest =
    issuesRequest ||
    fetch(`https://api.github.com/repos/${REPO}/issues?state=all&per_page=15`).then(r =>
      r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))
    );
  issuesRequest
    .then(issues => {
      issues = issues.filter(i => !i.pull_request).slice(0, 10);
      body.replaceChildren(
        issues.length
          ? el(
              'ul',
              { class: 'issues' },
              issues.map(i =>
                el(
                  'li',
                  {},
                  el('a', { href: i.html_url }, `#${i.number} ${i.title}`),
                  i.labels.map(l => el('span', { class: 'label' }, l.name)),
                  i.state == 'closed' ? el('span', { class: 'secondary' }, ' (closed)') : null
                )
              )
            )
          : el('p', { class: 'secondary' }, 'None yet.'),
        el('p', {}, el('a', { href: all }, 'All issues'))
      );
    })
    .catch(() => body.replaceChildren(el('p', {}, el('a', { href: all }, 'Change issues on GitHub'))));
  return card('Recent changes', 'Issues opened when a change is confirmed, labelled by what changed (failures, idle-timeout, padding, policy, …).', body);
}

// ---------------------------------------------------------------- page

function renderRange() {
  const group = document.getElementById('range');
  group.replaceChildren(
    ...RANGES.map(([label, days, hash]) => {
      const b = el('button', { type: 'button', 'aria-pressed': String(view.days == days) }, label);
      b.addEventListener('click', () => {
        view.days = days;
        history.replaceState(null, '', `#${hash}`);
        renderRange();
        render();
      });
      return b;
    })
  );
}

// The range named by the URL hash (#24h, #7d, #30d, #all), or 7 days.
function rangeFromHash() {
  const r = RANGES.find(([, , hash]) => `#${hash}` == location.hash);
  return r ? r[1] : 7;
}

function render() {
  const d = view.data;
  const app = document.getElementById('app');
  const lastProbe = d.probeHistory.at(-1);
  const lastLife = d.lifetimeHistory.at(-1);
  document.getElementById('updated').textContent =
    `Last request probe: ${lastProbe ? `${fmtTime(lastProbe.time)} from ${where(lastProbe)}` : 'none'}. ` +
    `Last idle lifetime run: ${lastLife ? `${fmtTime(lastLife.time)} from ${where(lastLife)}` : 'none'}.`;
  app.replaceChildren(
    currentSection(d),
    policySection(d),
    responseSection(d),
    matrixSection(d),
    lifetimeSection(d),
    runsSection(d),
    issuesSection()
  );
}

async function main() {
  view.days = rangeFromHash();
  renderRange();
  try {
    view.data = await load();
  } catch (e) {
    document.getElementById('updated').textContent = '';
    document.getElementById('app').replaceChildren(
      el(
        'div',
        { class: 'error' },
        el('p', {}, `Couldn't load the monitor's data: ${e.message}.`),
        el('p', { class: 'secondary' }, 'This page reads state/*.json from the same place it is served from; open it over HTTP (for example python3 -m http.server in the repository), not as a file.')
      )
    );
    return;
  }
  render();
}

main();
