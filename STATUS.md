# TRR DoH monitor status

Updated 2026-12-14 00:53 UTC. Last request probe: 2026-12-14 00:53 UTC from CanadaEast (CA, Cloudflare YUL). Last idle lifetime run: 2026-12-13 18:59 UTC from centralus (US, Cloudflare MSP).

✅ as expected, ⚠️ some queries affected, ❌ all queries affected or check failed. Values are from the latest run; "since" is when the confirmed state began.

Padding: how responses to queries padded to 128 bytes (as Firefox sends them) are padded: `block-468` is the RFC 8467 recommendation the TRR policy requires, `none` is unpadded, `other` is padded to other sizes.

## Request series and 20s idle

| provider | h2 failures | h2 GET failures | h2 reconnects | h2 idle | padding | h3 | h3 failures | h3 reconnects | h3 idle | since |
|---|---|---|---|---|---|---|---|---|---|---|
| cloudflare | ✅ 0 | ✅ 0 | ✅ 0 | ✅ | ✅ block-468 | advertised | ✅ 0 | ✅ 0 | ✅ | 2026-11-15 15:19 UTC |
| nextdns | ✅ 0 | ✅ 0 | ✅ 0 | ✅ | ❌ none | no | — | — | — | 2026-11-15 15:19 UTC |
| cira | ✅ 0 | ✅ 0 | ✅ 0 | ✅ | ❌ none | no | — | — | — | 2026-11-16 15:56 UTC |
| wikimedia | ✅ 0 | ✅ 0 | ✅ 0 | ✅ | ⚠️ block-468, other | no | — | — | — | 2026-11-15 15:19 UTC |
| quad9 | ✅ 0 | ✅ 0 | ✅ 0 | ✅ | ❌ none | advertised | ✅ 0 | ✅ 0 | ✅ | 2026-11-15 15:19 UTC |
| comcast | ✅ 0 | ✅ 0 | ⚠️ 5 | ✅ | ❌ none | no | — | — | — | 2026-12-10 16:26 UTC → **changed 2026-12-14 00:53 UTC, not yet confirmed (1 run)** |
| shaw | ❌ 200 (connect-error-ECONNRESET ×200) | ❌ 50 (connect-error-ECONNRESET ×50) | ❌ 200 | ❌ | — | no | — | — | — | 2026-12-10 16:26 UTC |

## TRR policy checks

Technical requirements of the [TRR policy](https://wiki.mozilla.org/Security/DOH-resolver-policy) that can be checked from outside; P = privacy requirement, F = performance, T = transparency, B = blocking & modification.

DoH vs DNS53 (F2, shown but not alerted on): median DoH response time against plain DNS to the provider's own DNS53 address in the latest run; ✅ when DoH is within 2× + 10ms.

| provider | QNAME minimisation (P6) | ECS to unencrypted authoritative (P5) | accurate NXDOMAIN (B3) | IPv4 + IPv6 addresses (F1) | privacy notice online (T1) | DoH vs DNS53 (F2) |
|---|---|---|---|---|---|---|
| cloudflare | ✅ yes | ✅ none | ✅ nxdomain | ✅ dual-stack | ✅ ok | ✅ 6 / 6 ms |
| nextdns | ✅ yes | ✅ none | ✅ nxdomain | ✅ dual-stack | ✅ ok | ✅ 27 / 23 ms |
| cira | ✅ yes | ✅ none | ✅ nxdomain | ✅ dual-stack | ⚠️ unverifiable | ✅ 5 / 5 ms |
| wikimedia | ✅ yes | ✅ none | ✅ nxdomain | ✅ dual-stack | ✅ ok | no DNS53 service to compare |
| quad9 | ✅ yes | ✅ none | ✅ nxdomain | ✅ dual-stack | ✅ ok | ✅ 5 / 5 ms |
| comcast | ❌ no | ✅ none | ✅ nxdomain | ✅ dual-stack | ⚠️ unverifiable | no DNS53 service to compare |
| shaw | ⚠️ failed | ⚠️ failed | ⚠️ failed | ✅ dual-stack | ✅ ok | no DNS53 service to compare |

## Timing

Response time per query in the latest run: `█` up to the median, `▒` up to the 90th percentile, on one scale for all providers. Trend: each run's median h2 response time over the last 7 days, scaled per provider. Connect: per new connection (h2: TCP + TLS; h3: QUIC handshake).

| provider | h2 response | h3 response | h2 trend, 7 days | connect h2 / h3 |
|---|---|---|---|---|
| cloudflare | `████▒░░░░░░░░░░░░░░░` 6 / 8 ms | `█████▒▒░░░░░░░░░░░░░` 8 / 11 ms | `▃▄▃█▂▃▄▃▄█▄▁▃▂▃▁▄▃▁▃▃▃▃█▂▃▂▁▃▃▂` 3–20 ms | 5 + 7 ms / 8 ms |
| nextdns | `████████████████░░░░` 27 / 27 ms | — | `▂▃▂▆█▄▅▂▆▂▆█▃▁▂▁▅▃▁▂▂▃▂▆▅▂▅▁▃▂▅` 2–43 ms | 27 + 55 ms / — |
| cira | `███▒▒▒▒▒░░░░░░░░░░░░` 5 / 13 ms | — | `▅▅▅▆▄▅█▅█▆█▃▅▄▅▄█▅▅▁▅▆▂▆▁▆▁▅▁▂▁` 4–37 ms | 4 + 7 ms / — |
| wikimedia | `███████████████░░░░░` 24 / 24 ms | — | `▂▆▃▆▅▅▆▂▆▇▆▅▅▁▂▂▆▆▁█▂▅█▇█▂▇▁▇██` 1–25 ms | 24 + 30 ms / — |
| quad9 | `███░░░░░░░░░░░░░░░░░` 5 / 5 ms | `██░░░░░░░░░░░░░░░░░░` 4 / 4 ms | `▃▆▃▂▁█▄▃▄▂▅▁▅▁▃▁▄▆▁▂▃▆▃▂▂▃▂▁▃▃▃` 1–16 ms | 5 + 10 ms / 23 ms |
| comcast | `████████████████████` 33 / 33 ms | — | `▄▄▁▄█▃█▄█▁▂▃▃▃█▄▃▅▃▂▇▄▅▃▅▃▅▇▅` 2–59 ms | 32 + 34 ms / — |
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
| 2026-12-13 18:59 UTC | 400 / 180 | 180 / — | 401 / — | 181 / 180 | 401 / — |
| 2026-12-13 13:00 UTC | 400 / 180 | 180 / — | 401 / — | 180 / 180 | 401 / — |
| 2026-12-13 07:03 UTC | 400 / 180 | 180 / — | 400 / — | 180 / 180 | 400 / — |
| 2026-12-13 01:13 UTC | 400 / 180 | 180 / — | 400 / — | 181 / 180 | 401 / — |
| 2026-12-12 18:59 UTC | 400 / 180 | 180 / — | 400 / — | 180 / 180 | 401 / — |
| 2026-12-12 13:00 UTC | 400 / 180 | 180 / — | 401 / — | 181 / 180 | 400 / — |
| 2026-12-12 07:03 UTC | 400 / 180 | 180 / — | 401 / — | 181 / 180 | 401 / — |
| 2026-12-12 01:11 UTC | 400 / 180 | 180 / — | 400 / — | 180 / 180 | 400 / — |
| 2026-12-11 18:58 UTC | 400 / 180 | 180 / — | 401 / — | 180 / 180 | 400 / — |
| 2026-12-11 13:01 UTC | 400 / 180 | 180 / — | 401 / — | 180 / 180 | 401 / — |
| 2026-12-11 07:07 UTC | 400 / 180 | 180 / — | 401 / — | 180 / 180 | 400 / — |
| 2026-12-11 01:11 UTC | 400 / 180 | 180 / — | 400 / — | 181 / 180 | 400 / — |

## Recent changes

- [#2 TRR provider behavior changed 2026-12-10](https://github.com/mozilla-necko/trr-doh-monitor/issues/2)
- [#1 TRR idle lifetime changed 2026-11-16](https://github.com/mozilla-necko/trr-doh-monitor/issues/1)
