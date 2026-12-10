# TRR DoH monitor

**[Current status](STATUS.md)**, or the viewer (`index.html`): current state,
TRR policy checks, charts of response times, failures and idle lifetimes over
time, and every run with its raw result. It loads `state/` from wherever it's
served: enable GitHub Pages for the `main` branch (root), or run
`python3 -m http.server` in the repository and open http://localhost:8000/.
Add `#24h`, `#7d`, `#30d` or `#all` to the URL to pick the time range.
`STATUS.md` is still updated for now, but the viewer is meant to replace it.

Probes Firefox's TRR partner DoH servers (Cloudflare, NextDNS, CIRA, Wikimedia,
Quad9, and the ISP steering partners Comcast and Shaw) every 2 hours from
GitHub Actions and opens an issue when a provider's behavior changes. The ISP
steering partners serve their own networks: Shaw refuses connections from
elsewhere, so it shows as failing.

Each run, per provider (about 20s in total):

- 200 DoH queries over HTTP/2, 50ms apart, one at a time; counts failures and
  how often the server closed the connection (and how: GOAWAY, close, reset).
  Failures are recorded by kind (timeout, HTTP status, DNS rcode, connection
  error), shown on the status page and in change issues.
- 50 queries over HTTP/2 using GET (`?dns=`) instead of POST, as Firefox
  sends with `network.trr.useGET`; counts failures by kind.
- EDNS(0) padding (TRR policy, privacy requirement 7): queries are padded to
  128-byte blocks as Firefox pads them, and each response is classified as
  padded to 468-byte blocks (RFC 8467's recommended server policy), padded
  otherwise, or unpadded.
- Whether the server advertises HTTP/3 through Alt-Svc.
- Whether a connection survives 20s of idle.
- Connection time (TCP and TLS for h2, QUIC handshake for h3) and per-query
  response time, shown on the status page but not used for alerts.
- For providers that advertise HTTP/3: the same query series and idle check
  over HTTP/3, using curl (Node has no HTTP/3 client) from the
  `alpine/curl-http3` image.

Checks of the [TRR policy](https://wiki.mozilla.org/Security/DOH-resolver-policy)'s
technical requirements, in their own section of the status page and
labelled `policy` in issues:

- QNAME minimisation (privacy 6), with internet.nl's `qnamemintest.internet.nl`
  test.
- No client subnet (ECS) sent to unencrypted authoritative servers (privacy
  5): `o-o.myaddr.l.google.com` TXT lists the ECS Google's authoritative
  servers received.
- Accurate NXDOMAIN (blocking & modification 3): a random name under
  mozilla.org and under `.invalid` must get NXDOMAIN with no answer.
- Dual stack (performance 1): the resolver's host must have both A and AAAA
  records. A TLS connection to each is also tried and recorded, but GitHub's
  runners have no IPv6, so IPv6 reachability isn't alerted on.
- Privacy notice online (transparency 1): the provider's privacy notice
  (from the policy's partner list) still loads. Sites that refuse automated
  clients (CIRA and Shaw answer 403) show as unverifiable.
- Performance comparable to DNS53 (performance 2): the median DoH response
  time against 20 plain DNS queries to the provider's own DNS53 address
  (Cloudflare, NextDNS, CIRA, Quad9; the others have none open to the
  runner). Shown on the status page, not alerted on, as response times vary
  between runs.
- Idle connections kept open at least 180s (performance 3), from the idle
  lifetime workflow below; changes are labelled `idle-timeout`.

The result is reduced to a coarse signature (for example reconnects
none/some/all). A change is reported only once the new signature has been seen
2 runs in a row, to ignore one-off network blips. Issues are titled and
labelled by what changed (`failures`, `idle-timeout`, `reconnects`,
`protocol`, ...), so for example all failure issues can be listed with the
`failures` label.

Every 6 hours, a second workflow measures how long each server (all but
Wikimedia and Shaw) keeps an idle
connection open (up to 600s) over HTTP/2, and over HTTP/3 with `h3_idle.py`
(aioquic) for providers that advertise it. Both use a long local idle timeout
and send no pings, so the server's own limit is what ends the connection.

Each report records where the runner was: the Azure region (from the VM's
instance metadata), and the country and Cloudflare data center (from
Cloudflare's `/cdn-cgi/trace`). It's shown on the status page and in issues,
since results such as response times and which servers answer depend on it.

- `state/state.json`, `state/lifetime.json`: current signature per provider.
- `state/history.jsonl`, `state/lifetime-history.jsonl`: raw numbers from
  every run.
- Optional: add a `SLACK_WEBHOOK_URL` repository secret to also post changes to
  Slack.

Run locally: `node probe.js [lifetime] [provider ...]`; set `CURL_H3` to a command that
runs an HTTP/3 curl (for example `docker run --rm -i alpine/curl-http3 curl`)
to include the HTTP/3 checks. Settings: `QUERIES`,
`CONCURRENCY`, `DELAY_MS`, `IDLE_SECONDS`; `CONFIRM_RUNS` for `compare.js`.
