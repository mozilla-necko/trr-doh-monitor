# TRR DoH monitor status

Updated 2026-12-31 16:23 UTC. Last request probe: 2026-12-31 16:23 UTC from centralus (US, Cloudflare MSP). Last idle lifetime run: 2026-12-31 12:57 UTC from centralus (US, Cloudflare MSP).

✅ as expected, ⚠️ some queries affected, ❌ all queries affected or check failed. Values are from the latest run; "since" is when the confirmed state began.

Padding: how responses to queries padded to 128 bytes (as Firefox sends them) are padded: `block-468` is the RFC 8467 recommendation the TRR policy requires, `none` is unpadded, `other` is padded to other sizes.

## Request series and 20s idle

| provider | h2 failures | h2 GET failures | h2 reconnects | h2 idle | padding | h3 | h3 failures | h3 reconnects | h3 idle | since |
|---|---|---|---|---|---|---|---|---|---|---|
| cloudflare | ✅ 0 | ✅ 0 | ✅ 0 | ✅ | ✅ block-468 | advertised | ✅ 0 | ✅ 0 | ✅ | 2026-12-30 12:27 UTC |
| nextdns | ✅ 0 | ✅ 0 | ✅ 0 | ✅ | ❌ none | no | — | — | — | 2026-12-30 12:27 UTC |
| cira | ✅ 0 | ✅ 0 | ✅ 0 | ✅ | ❌ none | no | — | — | — | 2026-12-30 12:27 UTC |
| wikimedia | ✅ 0 | ✅ 0 | ✅ 0 | ✅ | ⚠️ block-468, other | no | — | — | — | 2026-12-30 12:27 UTC |
| quad9 | ✅ 0 | ✅ 0 | ✅ 0 | ✅ | ❌ none | advertised | ✅ 0 | ✅ 0 | ✅ | 2026-12-30 10:22 UTC |
| comcast | ✅ 0 | ✅ 0 | ⚠️ 2 | ✅ | ❌ none | no | — | — | — | 2026-12-27 08:23 UTC → **changed 2026-12-31 16:23 UTC, not yet confirmed (1 run)** |
| shaw | ❌ 200 (connect-error-ECONNRESET ×200) | ❌ 50 (connect-error-ECONNRESET ×50) | ❌ 200 | ❌ | — | no | — | — | — | 2026-12-10 16:26 UTC |

## TRR policy checks

Technical requirements of the [TRR policy](https://wiki.mozilla.org/Security/DOH-resolver-policy) that can be checked from outside; P = privacy requirement, F = performance, T = transparency, B = blocking & modification.

DoH vs DNS53 (F2, shown but not alerted on): median DoH response time against plain DNS to the provider's own DNS53 address in the latest run; ✅ when DoH is within 2× + 10ms.

| provider | QNAME minimisation (P6) | ECS to unencrypted authoritative (P5) | accurate NXDOMAIN (B3) | IPv4 + IPv6 addresses (F1) | privacy notice online (T1) | DoH vs DNS53 (F2) |
|---|---|---|---|---|---|---|
| cloudflare | ✅ yes | ✅ none | ✅ nxdomain | ✅ dual-stack | ✅ ok | ✅ 8 / 17 ms |
| nextdns | ✅ yes | ✅ none | ✅ nxdomain | ✅ dual-stack | ✅ ok | ✅ 15 / 28 ms |
| cira | ✅ yes | ✅ none | ✅ nxdomain | ✅ dual-stack | ⚠️ unverifiable | ✅ 24 / 27 ms |
| wikimedia | ✅ yes | ✅ none | ✅ nxdomain | ✅ dual-stack | ✅ ok | no DNS53 service to compare |
| quad9 | ✅ yes | ✅ none | ✅ nxdomain | ✅ dual-stack | ✅ ok | ✅ 11 / 16 ms |
| comcast | ⚠️ failed | ✅ none | ✅ nxdomain | ✅ dual-stack | ✅ ok | no DNS53 service to compare |
| shaw | ⚠️ failed | ⚠️ failed | ⚠️ failed | ✅ dual-stack | ✅ ok | no DNS53 service to compare |

## Timing

Response time per query in the latest run: `█` up to the median, `▒` up to the 90th percentile, on one scale for all providers. Trend: each run's median h2 response time over the last 7 days, scaled per provider. Connect: per new connection (h2: TCP + TLS; h3: QUIC handshake).

| provider | h2 response | h3 response | h2 trend, 7 days | connect h2 / h3 |
|---|---|---|---|---|
| cloudflare | `██████▒▒░░░░░░░░░░░░` 8 / 10 ms | `███████▒▒▒░░░░░░░░░░` 9 / 12 ms | `▁▁▃▂▃▃▁▆▅▃▁▄▁▃▁█▁▄▃▃▄▆▂▃▃▄▃▆▁▁▅█▃▃▁▃` 3–19 ms | 18 + 36 ms / 19 ms |
| nextdns | `████████████░░░░░░░░` 15 / 15 ms | — | `▁▁▃▁▃▃▁▂▃▂▁▃▁▂▁▁▁▃▂▃▃▂▁▃▃▂▃▂█▁▂▁▃▂▁▃` 2–47 ms | 15 + 36 ms / — |
| cira | `███████████████████░` 24 / 24 ms | — | `▃▃▄▃▄▄▃▇▇▄▃▃▅▄▃▅▃▄▁▄▄█▁▄▄▆▃█▂▂▆▅▄▄▃▄` 5–53 ms | 28 + 25 ms / — |
| wikimedia | `█████████████░░░░░░░` 16 / 16 ms | — | `▁▂▆▇▆▆▇▄▅▃▇▅▅▃▁▇▇▆█▆▆▅█▆▅▆▆▄▆▆▆▆▆▃▂▆` 1–24 ms | 16 + 18 ms / — |
| quad9 | `█████████▒░░░░░░░░░░` 11 / 12 ms | `███████████▒░░░░░░░░` 14 / 15 ms | `▁▅▇▁▄▅▁▅▇▃▁▆█▃▁▃▁▅▃▇▆▆▂▆▅▄█▇▁▁▅▃█▃▅▆` 1–16 ms | 16 + 14 ms / 44 ms |
| comcast | `███████████████████▒` 24 / 25 ms | — | `▃▇▃▁▂▂▁▅▅▄▁▄▃▄▃▄▁▃▇▂▂▅▅▂▄█▄▅▁▁█▄▂▄▇▄` 2–58 ms | 25 + 26 ms / — |
| shaw | — | — | — | — / — |

## Idle lifetime

The TRR policy (performance requirement 3) requires idle connections to stay open at least 180s: ✅ met, ❌ closed sooner, ⚠️ not measured.

| provider | h2 | h3 | since |
|---|---|---|---|
| cloudflare | ✅ 400s, GOAWAY (0) | ✅ 180s, close-256 | 2026-11-15 23:18 UTC |
| nextdns | ✅ 180s, GOAWAY (0) | — | 2026-11-15 15:42 UTC |
| cira | ✅ 401s, closed | — | 2026-11-15 23:18 UTC |
| quad9 | ✅ 181s, closed | ✅ 180s, QUIC idle timeout | 2026-11-15 15:42 UTC |
| comcast | ✅ 401s, closed | — | 2026-12-10 18:59 UTC |

## Last 7 days

Idle lifetime by run (h2 / h3, seconds):

| run | cloudflare | nextdns | cira | quad9 | comcast |
|---|---|---|---|---|---|
| 2026-12-31 12:57 UTC | 400 / 180 | 180 / — | 401 / — | 181 / 180 | 401 / — |
| 2026-12-31 06:59 UTC | 400 / 180 | 180 / — | 400 / — | 180 / 180 | 400 / — |
| 2026-12-31 00:59 UTC | 400 / 180 | 180 / — | 401 / — | 181 / 180 | 401 / — |
| 2026-12-30 18:58 UTC | 400 / 180 | 180 / — | 400 / — | 180 / 180 | 400 / — |
| 2026-12-30 12:58 UTC | 400 / 180 | 180 / — | 401 / — | 181 / 180 | 401 / — |
| 2026-12-30 06:59 UTC | 400 / 180 | 180 / — | 400 / — | 180 / 180 | 400 / — |
| 2026-12-30 01:01 UTC | 400 / 180 | 180 / — | 400 / — | 180 / 180 | 400 / — |
| 2026-12-29 18:58 UTC | 400 / 180 | 180 / — | 400 / — | 180 / 180 | 400 / — |
| 2026-12-29 12:58 UTC | 400 / 180 | 180 / — | 401 / — | 180 / 180 | fail / — |
| 2026-12-29 06:58 UTC | 400 / 180 | 180 / — | 401 / — | 181 / 180 | 400 / — |
| 2026-12-29 01:11 UTC | 400 / 180 | 180 / — | 400 / — | 180 / 180 | 400 / — |
| 2026-12-28 18:58 UTC | 400 / 180 | 180 / — | 401 / — | 181 / 180 | 401 / — |

## Recent changes

- [#11 TRR policy changed: cloudflare, nextdns, cira, wikimedia (2026-12-30)](https://github.com/mozilla-necko/trr-doh-monitor/issues/11)
- [#10 TRR policy changed: quad9 (2026-12-30)](https://github.com/mozilla-necko/trr-doh-monitor/issues/10)
- [#9 TRR policy changed: cloudflare, nextdns, cira, wikimedia, quad9 (2026-12-30)](https://github.com/mozilla-necko/trr-doh-monitor/issues/9)
- [#8 TRR failures changed: comcast (2026-12-27)](https://github.com/mozilla-necko/trr-doh-monitor/issues/8)
- [#7 TRR failures changed: comcast (2026-12-27)](https://github.com/mozilla-necko/trr-doh-monitor/issues/7)
