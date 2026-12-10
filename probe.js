// Probes Firefox's TRR partner DoH servers over HTTP/2, and over HTTP/3 for
// providers that advertise it, and prints a JSON report: raw numbers plus a
// normalized "signature" that only changes when a provider's behavior changes.
//
// Usage: node probe.js [lifetime] [provider ...]   (default: all providers)
// Env: QUERIES (200), GET_QUERIES (50), CONCURRENCY (1), DELAY_MS (50),
// IDLE_SECONDS (20), PADDING (128: pad queries to this block size with EDNS
// padding, as Firefox does; 0 sends no EDNS record),
// CURL_H3: command that runs an HTTP/3-capable curl; the HTTP/3 checks are
// skipped when it is unset.
//
// Failed queries are counted by kind (timeout, http-503, rcode-2, connect
// errors, ...), and the report records where the runner is.
//
// In lifetime mode it instead measures how long each server keeps an idle
// connection open, up to MAX_IDLE_SECONDS (600), over HTTP/2 and, when H3_IDLE
// (a command that runs h3_idle.py) is set, over HTTP/3.
'use strict';
const http2 = require('http2');
const tls = require('tls');
const { spawn } = require('child_process');
const dgram = require('dgram');
const dns = require('dns').promises;

const PROVIDERS = {
  cloudflare: 'https://mozilla.cloudflare-dns.com/dns-query',
  nextdns: 'https://firefox.dns.nextdns.io/',
  cira: 'https://private.canadianshield.cira.ca/dns-query',
  wikimedia: 'https://wikimedia-dns.org/dns-query',
  quad9: 'https://dns.quad9.net/dns-query',
  // ISP steering partners: meant for their own customers, so they may refuse
  // connections from elsewhere (Shaw resets the TLS handshake).
  comcast: 'https://doh.xfinity.com/dns-query',
  shaw: 'https://dns.shaw.ca/dns-query',
};

// Each provider's plain DNS (DNS53) address, for comparing response times.
// Wikimedia has no DNS53 service; Comcast's and Shaw's serve only their
// customers.
const DNS53 = {
  cloudflare: '1.1.1.1',
  nextdns: '45.90.28.0',
  cira: '149.112.121.10',
  quad9: '9.9.9.9',
};
const DNS53_QUERIES = 20;

// Each provider's privacy notice for the resolver, from the TRR policy's
// partner list where it has one.
const PRIVACY_NOTICES = {
  cloudflare: 'https://developers.cloudflare.com/1.1.1.1/privacy/firefox/',
  nextdns: 'https://nextdns.io/privacy',
  cira: 'https://www.cira.ca/cybersecurity-services/canadian-shield/privacy',
  // Not on the policy page: the service's page on Meta, which has its privacy terms.
  wikimedia: 'https://meta.wikimedia.org/wiki/Wikimedia_DNS',
  quad9: 'https://quad9.net/privacy/policy/',
  comcast: 'https://www.xfinity.com/privacy/policy/dns',
  shaw: 'https://www.shaw.ca/dns-statement',
};

const QUERIES = parseInt(process.env.QUERIES || '200', 10);
const GET_QUERIES = parseInt(process.env.GET_QUERIES || '50', 10);
const PADDING = parseInt(process.env.PADDING || '128', 10);
const CONCURRENCY = parseInt(process.env.CONCURRENCY || '1', 10);
const DELAY_MS = parseInt(process.env.DELAY_MS || '50', 10);
const IDLE_SECONDS = parseInt(process.env.IDLE_SECONDS || '20', 10);
const REQUEST_TIMEOUT_MS = 10000;
const CURL_H3 = process.env.CURL_H3 ? process.env.CURL_H3.split(' ') : null;
const MAX_IDLE_SECONDS = parseInt(process.env.MAX_IDLE_SECONDS || '600', 10);
const H3_IDLE = process.env.H3_IDLE ? process.env.H3_IDLE.split(' ') : null;

const DOMAINS = [
  'example.com', 'mozilla.org', 'google.com', 'wikipedia.org', 'cloudflare.com',
  'github.com', 'amazon.com', 'microsoft.com', 'apple.com', 'debian.org',
];

const sleep = ms => new Promise(r => setTimeout(r, ms));
const now = () => Number(process.hrtime.bigint()) / 1e6;

// Median, 90th percentile and max of a list of milliseconds, rounded.
function stats(values) {
  if (!values.length) return null;
  const v = [...values].sort((a, b) => a - b);
  const pick = q => Math.round(v[Math.min(v.length - 1, Math.floor(v.length * q))]);
  return { median: pick(0.5), p90: pick(0.9), max: Math.round(v[v.length - 1]), n: v.length };
}

const TYPES = { A: 1, TXT: 16, AAAA: 28 };

// A query for name (type A unless given). Unless PADDING is 0, it carries an
// EDNS OPT record with a padding option (RFC 7830) that brings it to a
// multiple of PADDING bytes, as Firefox does (network.trr.padding.length).
function encodeQuery(name, type = TYPES.A) {
  const bytes = [0, 0, 0x01, 0x00, 0, 1, 0, 0, 0, 0, 0, PADDING ? 1 : 0];
  for (const part of name.split('.')) {
    bytes.push(part.length, ...Buffer.from(part, 'latin1'));
  }
  bytes.push(0, type >> 8, type & 0xff, 0x00, 0x01);
  if (PADDING) {
    // Root name, type OPT, UDP payload size 4096, no extended rcode or flags.
    const opt = [0, 0, 41, 0x10, 0x00, 0, 0, 0, 0];
    const unpadded = bytes.length + opt.length + 2 + 4;
    const pad = (PADDING - (unpadded % PADDING)) % PADDING;
    const rdlen = 4 + pad;
    bytes.push(...opt, rdlen >> 8, rdlen & 0xff, 0, 12, pad >> 8, pad & 0xff);
    bytes.push(...new Array(pad).fill(0));
  }
  return Buffer.from(bytes);
}

// Reads a DNS response's rcode, its answer records ({ type, data } with the
// raw rdata), and whether its OPT record has a padding option. Returns null
// for a message too short to have a header.
function parseResponse(buf) {
  if (buf.length < 12) return null;
  const result = { rcode: buf[3] & 0x0f, answers: [], padded: false };
  const [qd, an, ns, ar] = [4, 6, 8, 10].map(o => buf.readUInt16BE(o));
  let off = 12;
  const skipName = () => {
    while (off < buf.length) {
      const len = buf[off];
      if (len == 0) return off++;
      if ((len & 0xc0) == 0xc0) return (off += 2);
      off += len + 1;
    }
  };
  try {
    for (let i = 0; i < qd; i++) {
      skipName();
      off += 4;
    }
    for (let i = 0; i < an + ns + ar; i++) {
      skipName();
      const type = buf.readUInt16BE(off);
      const rdlen = buf.readUInt16BE(off + 8);
      off += 10;
      if (i < an) result.answers.push({ type, data: buf.subarray(off, off + rdlen) });
      for (let o = off; type == 41 && o + 4 <= off + rdlen; ) {
        if (buf.readUInt16BE(o) == 12) result.padded = true;
        o += 4 + buf.readUInt16BE(o + 2);
      }
      off += rdlen;
    }
  } catch (e) {
    // Truncated record: keep what was read so far.
  }
  return result;
}

// How a response to a padded query is padded: not at all, to the 468-byte
// blocks RFC 8467 recommends for servers, or some other way.
function paddingKind(buf, parsed) {
  if (!parsed.padded) return 'none';
  return buf.length % 468 == 0 ? 'block-468' : 'other';
}

// The text of the TXT records among answers, each record's strings joined.
function txt(answers) {
  return answers
    .filter(a => a.type == TYPES.TXT)
    .map(({ data }) => {
      let s = '';
      for (let o = 0; o < data.length; o += 1 + data[o]) {
        s += data.subarray(o + 1, o + 1 + data[o]).toString('latin1');
      }
      return s;
    });
}

const count = (counts, key) => (counts[key] = (counts[key] || 0) + 1);

// A single HTTP/2 session that records how long the TCP connect and TLS
// handshake took, and how it ended.
function openSession(url) {
  return new Promise(resolve => {
    const s = { closed: false, connected: false, end: null, altSvc: '', timing: null };
    const host = new URL(url).hostname;
    const start = now();
    let lookup = start;
    let tcp = start;
    s.session = http2.connect(new URL(url).origin, {
      createConnection: () => {
        const socket = tls.connect({ host, port: 443, servername: host, ALPNProtocols: ['h2'] });
        socket.once('lookup', () => (lookup = now()));
        socket.once('connect', () => (tcp = now()));
        socket.once('secureConnect', () => {
          s.timing = { tcpMs: tcp - lookup, tlsMs: now() - tcp };
        });
        return socket;
      },
    });
    const settle = () => resolve(s);
    s.session.on('connect', () => {
      s.connected = true;
      settle();
    });
    s.session.on('goaway', code => {
      s.end = s.end || `goaway-${code}`;
    });
    s.session.on('error', e => {
      s.end = s.end || `error-${e.code || e.message}`;
      settle();
    });
    s.session.on('close', () => {
      s.closed = true;
      s.end = s.end || 'close';
      settle();
    });
    s.session.setTimeout(REQUEST_TIMEOUT_MS, () => {});
  });
}

// Sends one DoH query with method POST (Firefox's default) or GET (with
// network.trr.useGET). Resolves with { ok: true, ms, rcode, answers, padding }
// for a usable DNS answer, or with { ok: false, kind } saying why it failed.
function query(s, url, name, method = 'POST', type = TYPES.A) {
  return new Promise(resolve => {
    if (s.closed || s.session.destroyed) {
      const kind = s.connected ? 'closed' : `connect-${s.end || 'failed'}`;
      return resolve({ ok: false, kind });
    }
    const start = now();
    const body = encodeQuery(name, type);
    const path = new URL(url).pathname;
    const headers =
      method == 'GET'
        ? { ':method': 'GET', ':path': `${path}?dns=${body.toString('base64url')}` }
        : {
            ':method': 'POST',
            ':path': path,
            'content-type': 'application/dns-message',
            'content-length': body.length,
          };
    let req;
    try {
      req = s.session.request({ ...headers, accept: 'application/dns-message' });
    } catch (e) {
      return resolve({ ok: false, kind: `request-${e.code || 'error'}` });
    }
    const timer = setTimeout(() => {
      req.close();
      resolve({ ok: false, kind: 'timeout' });
    }, REQUEST_TIMEOUT_MS);
    let status = 0;
    const chunks = [];
    req.on('response', h => {
      status = h[':status'];
      if (h['alt-svc']) s.altSvc = h['alt-svc'];
    });
    req.on('data', c => chunks.push(c));
    req.on('end', () => {
      clearTimeout(timer);
      const ms = now() - start;
      const buf = Buffer.concat(chunks);
      if (!status) return resolve({ ok: false, kind: 'no-response' });
      if (status != 200) return resolve({ ok: false, kind: `http-${status}` });
      const parsed = parseResponse(buf);
      if (!parsed) return resolve({ ok: false, kind: 'short-response' });
      if (parsed.rcode != 0 && parsed.rcode != 3) {
        return resolve({ ok: false, kind: `rcode-${parsed.rcode}` });
      }
      const { rcode, answers } = parsed;
      resolve({ ok: true, ms, rcode, answers, padding: paddingKind(buf, parsed) });
    });
    req.on('error', e => {
      clearTimeout(timer);
      resolve({ ok: false, kind: `stream-${e.code || 'error'}` });
    });
    if (method == 'GET') req.end();
    else req.end(body);
  });
}

// Sends `total` queries, reopening the session whenever the server closes it.
async function series(url, method = 'POST', total = QUERIES) {
  let s = await openSession(url);
  const result = {
    alpn: '',
    altSvc: '',
    connections: 1,
    failures: 0,
    failureKinds: {},
    padding: {},
    ends: [],
  };
  const tcpMs = [];
  const tlsMs = [];
  const responseMs = [];
  const recordConnect = () => {
    if (s.timing) {
      tcpMs.push(s.timing.tcpMs);
      tlsMs.push(s.timing.tlsMs);
    }
  };
  recordConnect();
  let next = 0;
  async function worker() {
    while (next < total) {
      const i = next++;
      if (s.closed || s.session.destroyed) {
        result.ends.push(s.end);
        result.connections++;
        s = await openSession(url);
        recordConnect();
      }
      const r = await query(s, url, DOMAINS[i % DOMAINS.length], method);
      if (r.ok) {
        responseMs.push(r.ms);
        if (PADDING) count(result.padding, r.padding);
      } else {
        result.failures++;
        count(result.failureKinds, r.kind);
      }
      if (DELAY_MS) await sleep(DELAY_MS);
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  result.alpn = s.session.alpnProtocol || '';
  result.altSvc = s.altSvc;
  result.timing = { tcp: stats(tcpMs), tls: stats(tlsMs), response: stats(responseMs) };
  s.session.close();
  return result;
}

// Checks that a connection survives IDLE_SECONDS without traffic.
async function idle(url) {
  const s = await openSession(url);
  const first = await query(s, url, 'example.com');
  if (!first.ok) {
    s.session.destroy();
    return { survived: false, end: s.end || 'first-query-failed', failure: first.kind };
  }
  await sleep(IDLE_SECONDS * 1000);
  const second = s.closed ? null : await query(s, url, 'example.com');
  const survived = !!(second && second.ok);
  const end = s.end;
  s.session.close();
  return { survived, end, ...(second && !second.ok && { failure: second.kind }) };
}

// Runs curl over HTTP/3 only, one query per name, at the given rate (curl's
// --rate syntax). Resolves with the number of failed queries (and their kinds)
// and the number of connections opened.
function curlH3(url, names, rate) {
  return new Promise(resolve => {
    let config = [
      'http3-only',
      'silent',
      `rate = "${rate}"`,
      `max-time = ${REQUEST_TIMEOUT_MS / 1000}`,
      'header = "accept: application/dns-message"',
      'write-out = "%{http_code} %{http_version} %{num_connects} %{time_namelookup} %{time_appconnect} %{time_pretransfer} %{time_total} %{exitcode}\\n"',
    ];
    for (const name of names) {
      const dns = encodeQuery(name).toString('base64url');
      config.push(`url = "${url}?dns=${dns}"`, 'output = "/dev/null"');
    }
    const curl = spawn(CURL_H3[0], [...CURL_H3.slice(1), '-K', '-']);
    let out = '';
    curl.stdout.on('data', d => (out += d));
    curl.on('error', () =>
      resolve({
        failures: names.length,
        failureKinds: { 'curl-missing': names.length },
        connections: 0,
        missing: true,
      })
    );
    curl.on('close', () => {
      const lines = out.trim().split('\n').filter(Boolean);
      let failures = names.length - lines.length;
      const failureKinds = failures ? { 'no-output': failures } : {};
      let connections = 0;
      const handshakeMs = [];
      const responseMs = [];
      for (const line of lines) {
        const [code, version, connects, lookup, appconnect, pretransfer, total, exit] =
          line.split(' ');
        const ok = code == '200' && version == '3';
        if (!ok) {
          failures++;
          // curl exit code 28 is its timeout; others are listed in man curl.
          if (code == '000') count(failureKinds, exit == '28' ? 'timeout' : `curl-${exit}`);
          else if (code != '200') count(failureKinds, `http-${code}`);
          else count(failureKinds, `http-version-${version}`);
        }
        const n = parseInt(connects, 10) || 0;
        connections += n;
        if (n && ok) handshakeMs.push((appconnect - lookup) * 1000);
        if (ok) responseMs.push((total - pretransfer) * 1000);
      }
      resolve({
        failures,
        failureKinds,
        connections,
        timing: { handshake: stats(handshakeMs), response: stats(responseMs) },
      });
    });
    curl.stdin.end(config.join('\n') + '\n');
  });
}

async function h3(url) {
  const names = Array.from({ length: QUERIES }, (_, i) => DOMAINS[i % DOMAINS.length]);
  const [series, idle] = await Promise.all([
    curlH3(url, names, `${Math.round(1000 / Math.max(DELAY_MS, 1))}/s`),
    curlH3(url, ['example.com', 'example.com'], `${Math.round(60 / IDLE_SECONDS)}/m`),
  ]);
  return {
    series,
    idle: { survived: idle.failures == 0 && idle.connections == 1 },
  };
}

// One query on its own connection, for the TRR policy checks.
async function lookup(url, name, type) {
  const s = await openSession(url);
  const r = await query(s, url, name, 'POST', type);
  s.session.close();
  return r;
}

// TRR policy, privacy requirement 6: the resolver must use QNAME
// minimisation (RFC 9156). internet.nl's test zone answers this TXT query
// with a "HOORAY" text only to resolvers that minimise.
async function qnameMinimisation(url) {
  const r = await lookup(url, 'qnamemintest.internet.nl', TYPES.TXT);
  if (!r.ok) return { result: 'failed', failure: r.kind };
  const text = txt(r.answers);
  return { result: text.some(t => t.startsWith('HOORAY')) ? 'yes' : 'no', text };
}

// TRR policy, privacy requirement 5: the resolver must not send the client
// subnet (ECS, RFC 7871) to authoritative servers over unencrypted
// connections. Google's authoritative servers, which resolvers reach over
// plain DNS, answer this TXT query with the resolver's address and, if it
// sent one, "edns0-client-subnet <subnet>". Only the prefix length is kept.
async function clientSubnet(url) {
  const r = await lookup(url, 'o-o.myaddr.l.google.com', TYPES.TXT);
  if (!r.ok) return { result: 'failed', failure: r.kind };
  const ecs = txt(r.answers).find(t => t.startsWith('edns0-client-subnet'));
  if (!ecs) return { result: 'none' };
  return { result: 'sent', prefix: ecs.split('/')[1] || null };
}

// TRR policy, blocking & modification requirement 3: a name that doesn't
// exist must get an accurate NXDOMAIN, not an answer pointing elsewhere.
// Asks for a random name in a zone without a wildcard (mozilla.org) and in
// a TLD that doesn't exist (.invalid). The result is "nxdomain" when both
// are, otherwise what the first wrong answer was.
async function nxdomain(url) {
  const label = `trr-monitor-${Math.random().toString(36).slice(2, 12)}`;
  const names = [`${label}.mozilla.org`, `${label}.invalid`];
  const results = await Promise.all(names.map(n => lookup(url, n, TYPES.A)));
  const kinds = results.map(r => {
    if (!r.ok) return 'failed';
    if (r.rcode == 3 && !r.answers.length) return 'nxdomain';
    if (r.answers.some(a => a.type == TYPES.A)) return 'address';
    return `rcode-${r.rcode}`;
  });
  return {
    result: kinds.find(k => k != 'nxdomain') || 'nxdomain',
    names: Object.fromEntries(names.map((n, i) => [n.slice(label.length + 1), kinds[i]])),
  };
}

// Whether a TLS connection to address on port 443 succeeds: 'ok' or the error.
function tlsReachable(address, host) {
  return new Promise(resolve => {
    const socket = tls.connect({ host: address, port: 443, servername: host, ALPNProtocols: ['h2'] });
    const done = r => {
      socket.destroy();
      resolve(r);
    };
    socket.setTimeout(5000, () => done('timeout'));
    socket.once('secureConnect', () => done('ok'));
    socket.once('error', e => done(e.code || 'error'));
  });
}

// TRR policy, performance requirement 1: the resolver must be reachable over
// IPv4 and IPv6. Looks up the host's A and AAAA records and tries a TLS
// connection to one address of each. GitHub's runners have no IPv6, so the
// result only says which kinds of address exist; the connection results
// are kept alongside (ENETUNREACH for IPv6 means the runner has none).
async function dualStack(url) {
  const host = new URL(url).hostname;
  const [v4, v6] = await Promise.all(
    [dns.resolve4, dns.resolve6].map(f => f(host).catch(() => []))
  );
  const [ipv4, ipv6] = await Promise.all(
    [v4, v6].map(a => (a.length ? tlsReachable(a[0], host) : 'no-address'))
  );
  const result = v4.length && v6.length ? 'dual-stack' : v4.length ? 'ipv4-only' : v6.length ? 'ipv6-only' : 'failed';
  return { result, ipv4, ipv6 };
}

// Response time of one plain DNS query over UDP, or null if none came back.
function dns53Query(server, name) {
  return new Promise(resolve => {
    const socket = dgram.createSocket('udp4');
    const start = now();
    const done = ms => {
      clearTimeout(timer);
      socket.close();
      resolve(ms);
    };
    const timer = setTimeout(() => done(null), 3000);
    socket.on('message', () => done(now() - start));
    socket.on('error', () => done(null));
    socket.send(encodeQuery(name), 53, server);
  });
}

// TRR policy, performance requirement 2: DoH performance should be
// comparable to DNS53. Compares the median DoH response time over an open
// connection with the median of DNS53_QUERIES plain DNS queries for the same
// names to the provider's own DNS53 address. "comparable" allows DoH up to
// twice the DNS53 time plus 10ms.
async function dns53Comparison(name, dohTiming) {
  const server = DNS53[name];
  if (!server) return { result: 'no-dns53' };
  const ms = [];
  let failures = 0;
  for (let i = 0; i < DNS53_QUERIES; i++) {
    const t = await dns53Query(server, DOMAINS[i % DOMAINS.length]);
    if (t === null) failures++;
    else ms.push(t);
    await sleep(DELAY_MS);
  }
  const dns53 = stats(ms);
  const doh = dohTiming && dohTiming.response;
  if (!dns53 || !doh) return { result: 'failed', dns53, failures };
  const comparable = doh.median <= 2 * dns53.median + 10;
  return {
    result: comparable ? 'comparable' : 'slower',
    dohMedian: doh.median,
    dns53Median: dns53.median,
    failures,
  };
}

// TRR policy, transparency requirement 1: there must be a public privacy
// notice for the resolver. Checks that the provider's notice still loads:
// ok, http-<status>, unverifiable (the site refuses automated clients with
// 401, 403 or 429) or unreachable. Its content can't be checked this way.
async function privacyNotice(name) {
  const url = PRIVACY_NOTICES[name];
  if (!url) return { result: 'unknown' };
  try {
    const r = await fetch(url, {
      headers: { 'user-agent': 'trr-doh-monitor' },
      signal: AbortSignal.timeout(15000),
    });
    const result = r.ok ? 'ok' : [401, 403, 429].includes(r.status) ? 'unverifiable' : `http-${r.status}`;
    return { result, status: r.status, url: r.url };
  } catch (e) {
    return { result: 'unreachable', error: (e.cause && e.cause.code) || e.name };
  }
}

function bucket(n, total) {
  if (n == 0) return 'none';
  return n >= total ? 'all' : 'some';
}

async function probe(name) {
  const url = PROVIDERS[name];
  const idleDone = idle(url);
  const s = await series(url);
  const h3Advertised = /\bh3=/.test(s.altSvc);
  const [i, q, g, qmin, ecs, nx, stack, perf, notice] = await Promise.all([
    idleDone,
    h3Advertised && CURL_H3 ? h3(url) : null,
    series(url, 'GET', GET_QUERIES),
    qnameMinimisation(url),
    clientSubnet(url),
    nxdomain(url),
    dualStack(url),
    dns53Comparison(name, s.timing),
    privacyNotice(name),
  ]);
  return {
    raw: {
      series: s,
      get: g,
      idle: i,
      h3: q,
      // performance is not in the signature: response times vary too much
      // from run to run to alert on.
      policy: {
        qnameMinimisation: qmin,
        clientSubnet: ecs,
        nxdomain: nx,
        dualStack: stack,
        performance: perf,
        privacyNotice: notice,
      },
    },
    signature: {
      h2Alpn: s.alpn,
      h3Advertised,
      failures: bucket(s.failures, QUERIES),
      getFailures: bucket(g.failures, GET_QUERIES),
      // Kinds of response padding seen, e.g. ["block-468"] (RFC 8467).
      padding: Object.keys(s.padding).sort(),
      policy: {
        qnameMinimisation: qmin.result,
        clientSubnet: ecs.result,
        nxdomain: nx.result,
        dualStack: stack.result,
        privacyNotice: notice.result,
      },
      reconnects: bucket(s.connections - 1, QUERIES),
      closeKinds: [...new Set(s.ends)].sort(),
      idleSurvived: i.survived,
      h3: q && {
        failures: bucket(q.series.failures, QUERIES),
        reconnects: bucket(Math.max(q.series.connections - 1, 0), QUERIES),
        idleSurvived: q.idle.survived,
      },
    },
  };
}

// Sends one query over HTTP/2 and returns whether it worked, whether h3 is
// advertised, and a function that waits for the server to end the connection.
async function h2Lifetime(url) {
  const s = await openSession(url);
  const first = await query(s, url, 'example.com');
  const ok = first.ok;
  const h3Advertised = /\bh3=/.test(s.altSvc);
  async function wait() {
    if (!ok) {
      s.session.destroy();
      return { ok, end: s.end || 'first-query-failed', failure: first.kind };
    }
    const start = Date.now();
    const ended = new Promise(r => {
      if (s.closed) return r();
      s.session.on('goaway', r);
      s.session.on('close', r);
    });
    await Promise.race([ended, sleep(MAX_IDLE_SECONDS * 1000)]);
    const seconds = Math.min(Math.round((Date.now() - start) / 1000), MAX_IDLE_SECONDS);
    const end = s.end || 'cap';
    s.session.destroy();
    return { ok, seconds, end };
  }
  return { h3Advertised, wait };
}

function h3Lifetime(url) {
  return new Promise(resolve => {
    const p = spawn(H3_IDLE[0], [...H3_IDLE.slice(1), url, String(MAX_IDLE_SECONDS)]);
    let out = '';
    p.stdout.on('data', d => (out += d));
    p.on('error', e => resolve({ ok: false, error: e.code }));
    p.on('close', () => {
      try {
        resolve(JSON.parse(out));
      } catch (e) {
        resolve({ ok: false, error: 'bad-output' });
      }
    });
  });
}

// Coarse lifetime ranges, so a few seconds of jitter doesn't count as a change.
function lifetimeBucket(r) {
  if (!r.ok || r.seconds === undefined) return 'failed';
  if (r.seconds >= MAX_IDLE_SECONDS) return `>=${MAX_IDLE_SECONDS}s`;
  const edges = [0, 10, 20, 45, 90, 150, 240, 420, MAX_IDLE_SECONDS];
  const i = edges.findIndex(e => r.seconds < e);
  return `${edges[i - 1]}-${edges[i]}s`;
}

// TRR policy, performance requirement 3: idle DoH connections must not be
// closed sooner than after 180 seconds. Several servers close at exactly
// 180s, so allow 2s for timer and network jitter in the measurement.
const MIN_IDLE_SECONDS = 180;
function idleAtLeast180s(r) {
  if (!r.ok || r.seconds === undefined) return 'failed';
  return r.seconds >= MIN_IDLE_SECONDS - 2 ? 'yes' : 'no';
}

async function lifetime(name) {
  const url = PROVIDERS[name];
  const h2 = await h2Lifetime(url);
  // Some servers occasionally close right after a response, which the request
  // series already reports, so retry those to measure the idle lifetime.
  async function h2Wait() {
    let r = await h2.wait();
    let earlyCloses = 0;
    while (r.ok && r.seconds < 5 && earlyCloses < 3) {
      earlyCloses++;
      r = await (await h2Lifetime(url)).wait();
    }
    return { ...r, earlyCloses };
  }
  const [h2Result, h3] = await Promise.all([
    h2Wait(),
    h2.h3Advertised && H3_IDLE ? h3Lifetime(url) : null,
  ]);
  return {
    raw: { h2: h2Result, h3 },
    signature: {
      h2: {
        lifetime: lifetimeBucket(h2Result),
        end: h2Result.end,
        idleAtLeast180s: idleAtLeast180s(h2Result),
      },
      h3: h3 && {
        lifetime: lifetimeBucket(h3),
        end: h3.end || h3.error || null,
        idleAtLeast180s: idleAtLeast180s(h3),
      },
    },
  };
}

// Where the runner is: the Azure region from the instance metadata service
// (GitHub-hosted runners are Azure VMs; null elsewhere), and the country and
// Cloudflare data center from Cloudflare's trace endpoint. The IP isn't kept.
async function runnerLocation() {
  const get = (url, headers) =>
    fetch(url, { headers, signal: AbortSignal.timeout(3000) })
      .then(r => (r.ok ? r.text() : null))
      .catch(() => null);
  const [region, trace] = await Promise.all([
    get('http://169.254.169.254/metadata/instance/compute/location?api-version=2021-02-01&format=text', {
      Metadata: 'true',
    }),
    get('https://www.cloudflare.com/cdn-cgi/trace'),
  ]);
  const fields = Object.fromEntries(
    (trace || '').split('\n').map(l => l.split('=')).filter(f => f.length == 2)
  );
  return {
    region: region ? region.trim() : null,
    country: fields.loc || null,
    cloudflareColo: fields.colo || null,
  };
}

async function main() {
  const args = process.argv.slice(2);
  const lifetimeMode = args[0] == 'lifetime';
  if (lifetimeMode) args.shift();
  const names = args.length ? args : Object.keys(PROVIDERS);
  const [runner, results] = await Promise.all([
    runnerLocation(),
    Promise.all(names.map(lifetimeMode ? lifetime : probe)),
  ]);
  const report = {
    time: new Date().toISOString(),
    runner,
    settings: lifetimeMode
      ? { MAX_IDLE_SECONDS }
      : { QUERIES, GET_QUERIES, CONCURRENCY, DELAY_MS, IDLE_SECONDS, PADDING },
    providers: Object.fromEntries(names.map((n, i) => [n, results[i]])),
  };
  console.log(JSON.stringify(report, null, 2));
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});
