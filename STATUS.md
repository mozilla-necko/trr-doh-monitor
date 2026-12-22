# TRR DoH monitor status

Updated 2026-12-22 10:23 UTC. Last request probe: 2026-12-22 10:23 UTC from WestUS3 (US, Cloudflare LAX). Last idle lifetime run: 2026-12-22 06:58 UTC from WestUS3 (US, Cloudflare LAX).

✅ as expected, ⚠️ some queries affected, ❌ all queries affected or check failed. Values are from the latest run; "since" is when the confirmed state began.

Padding: how responses to queries padded to 128 bytes (as Firefox sends them) are padded: `block-468` is the RFC 8467 recommendation the TRR policy requires, `none` is unpadded, `other` is padded to other sizes.

## Request series and 20s idle

| provider | h2 failures | h2 GET failures | h2 reconnects | h2 idle | padding | h3 | h3 failures | h3 reconnects | h3 idle | since |
|---|---|---|---|---|---|---|---|---|---|---|
| cloudflare | ✅ 0 | ✅ 0 | ✅ 0 | ✅ | ✅ block-468 | advertised | ✅ 0 | ✅ 0 | ✅ | 2026-11-15 15:19 UTC |
| nextdns | ✅ 0 | ✅ 0 | ✅ 0 | ✅ | ❌ none | no | — | — | — | 2026-11-15 15:19 UTC |
| cira | ✅ 0 | ✅ 0 | ✅ 0 | ✅ | ❌ none | no | — | — | — | 2026-11-16 15:56 UTC |
| wikimedia | ✅ 0 | ✅ 0 | ✅ 0 | ✅ | ⚠️ block-468, other | no | — | — | — | 2026-11-15 15:19 UTC |
| quad9 | ✅ 0 | ⚠️ 4 (http-502 ×4) | ✅ 0 | ✅ | ❌ none | advertised | ✅ 0 | ✅ 0 | ✅ | 2026-11-15 15:19 UTC → **changed 2026-12-22 10:23 UTC, not yet confirmed (1 run)** |
| comcast | ⚠️ 1 (no-response ×1) | ✅ 0 | ⚠️ 5 | ✅ | ❌ none | no | — | — | — | 2026-12-17 10:22 UTC → **changed 2026-12-22 10:23 UTC, not yet confirmed (1 run)** |
| shaw | ❌ 200 (connect-error-ECONNRESET ×200) | ❌ 50 (connect-error-ECONNRESET ×50) | ❌ 200 | ❌ | — | no | — | — | — | 2026-12-10 16:26 UTC |

## TRR policy checks

Technical requirements of the [TRR policy](https://wiki.mozilla.org/Security/DOH-resolver-policy) that can be checked from outside; P = privacy requirement, F = performance, T = transparency, B = blocking & modification.

DoH vs DNS53 (F2, shown but not alerted on): median DoH response time against plain DNS to the provider's own DNS53 address in the latest run; ✅ when DoH is within 2× + 10ms.

| provider | QNAME minimisation (P6) | ECS to unencrypted authoritative (P5) | accurate NXDOMAIN (B3) | IPv4 + IPv6 addresses (F1) | privacy notice online (T1) | DoH vs DNS53 (F2) |
|---|---|---|---|---|---|---|
| cloudflare | ✅ yes | ✅ none | ✅ nxdomain | ✅ dual-stack | ✅ ok | ✅ 10 / 9 ms |
| nextdns | ✅ yes | ✅ none | ✅ nxdomain | ✅ dual-stack | ✅ ok | ✅ 9 / 50 ms |
| cira | ✅ yes | ✅ none | ✅ nxdomain | ✅ dual-stack | ⚠️ unverifiable | ✅ 38 / 38 ms |
| wikimedia | ✅ yes | ✅ none | ✅ nxdomain | ✅ dual-stack | ✅ ok | no DNS53 service to compare |
| quad9 | ✅ yes | ✅ none | ✅ nxdomain | ✅ dual-stack | ✅ ok | ✅ 8 / 9 ms |
| comcast | ❌ no | ✅ none | ✅ nxdomain | ✅ dual-stack | ✅ ok | no DNS53 service to compare |
| shaw | ⚠️ failed | ⚠️ failed | ⚠️ failed | ✅ dual-stack | ✅ ok | no DNS53 service to compare |

## Timing

Response time per query in the latest run: `█` up to the median, `▒` up to the 90th percentile, on one scale for all providers. Trend: each run's median h2 response time over the last 7 days, scaled per provider. Connect: per new connection (h2: TCP + TLS; h3: QUIC handshake).

| provider | h2 response | h3 response | h2 trend, 7 days | connect h2 / h3 |
|---|---|---|---|---|
| cloudflare | `███▒░░░░░░░░░░░░░░░░` 10 / 11 ms | `███▒░░░░░░░░░░░░░░░░` 10 / 11 ms | `▃▅▃▅▄▃▄▅▃▁▃▃▃▄▂▅▂▁▄▃▁▄█▃▁▅▁▃▃▃▆▄▆▂▅▄` 3–19 ms | 20 + 39 ms / 16 ms |
| nextdns | `███░░░░░░░░░░░░░░░░░` 9 / 9 ms | — | `▂▃▅▄▄▂▃▃▄▁▄▄▂▄▁▃▂▁▃▄▁▃█▂▁▃▁▂▂▂▃▄▃▁▃▃` 2–30 ms | 10 + 27 ms / — |
| cira | `█████████████░░░░░░░` 38 / 38 ms | — | `▁▅▄▇▄▃▅▇▃▂▃▃▁▃▂▆▁▃▆▃▃▆▄▃▃▆▃▃▃▃█▄▇▃▆▆` 8–53 ms | 38 + 39 ms / — |
| wikimedia | `██████░░░░░░░░░░░░░░` 18 / 18 ms | — | `█▆▆▅▆▂▆▄▆▅▅▅█▅▅▆█▁▆▅▁▆▆▂▁▆▁▂▂▂▃▆▅▁▆▆` 2–25 ms | 18 + 25 ms / — |
| quad9 | `███░░░░░░░░░░░░░░░░░` 8 / 9 ms | `███░░░░░░░░░░░░░░░░░` 8 / 9 ms | `▂▃▃▄▄▂▃█▃▁▃▃▂▄▁▃▂▁▃▅▁▃▂▂▁▃▁▂▂▂▄▄▅▃▃▃` 2–26 ms | 8 + 11 ms / 25 ms |
| comcast | `████████████████████` 59 / 59 ms | — | `▇█▄▅▄▃█▅▄▁▃▄▇▂▁█▇▃█▂▃█▄▃▃█▃▃▃▃▅▄▅▇██` 3–59 ms | 59 + 61 ms / — |
| shaw | — | — | — | — / — |

## Idle lifetime

The TRR policy (performance requirement 3) requires idle connections to stay open at least 180s: ✅ met, ❌ closed sooner, ⚠️ not measured.

| provider | h2 | h3 | since |
|---|---|---|---|
| cloudflare | ✅ 400s, GOAWAY (0) | ✅ 180s, close-256 | 2026-11-15 23:18 UTC |
| nextdns | ✅ 180s, GOAWAY (0) | — | 2026-11-15 15:42 UTC |
| cira | ✅ 400s, closed | — | 2026-11-15 23:18 UTC |
| quad9 | ✅ 180s, closed | ✅ 180s, QUIC idle timeout | 2026-11-15 15:42 UTC |
| comcast | ✅ 401s, closed | — | 2026-12-10 18:59 UTC |

## Last 7 days

Idle lifetime by run (h2 / h3, seconds):

| run | cloudflare | nextdns | cira | quad9 | comcast |
|---|---|---|---|---|---|
| 2026-12-22 06:58 UTC | 400 / 180 | 180 / — | 400 / — | 180 / 180 | 401 / — |
| 2026-12-22 00:59 UTC | 400 / 180 | 180 / — | 401 / — | 181 / 180 | 401 / — |
| 2026-12-21 18:56 UTC | 270 / 180 | 180 / — | 270 / — | 180 / 180 | 270 / — |
| 2026-12-21 12:58 UTC | 400 / 180 | 180 / — | 401 / — | 181 / 180 | 401 / — |
| 2026-12-21 07:03 UTC | 400 / 180 | 180 / — | 400 / — | 180 / 180 | 401 / — |
| 2026-12-21 01:10 UTC | 400 / 180 | 180 / — | 401 / — | 180 / 180 | 400 / — |
| 2026-12-20 18:59 UTC | 400 / 180 | 180 / — | 400 / — | 180 / 180 | 401 / — |
| 2026-12-20 12:58 UTC | 400 / 180 | 180 / — | 401 / — | 181 / 180 | 400 / — |
| 2026-12-20 06:57 UTC | 400 / 180 | 180 / — | 400 / — | 180 / 180 | 400 / — |
| 2026-12-20 00:58 UTC | 400 / 180 | 180 / — | 400 / — | 180 / 180 | 400 / — |
| 2026-12-19 18:57 UTC | 400 / 180 | 180 / — | 400 / — | 180 / 180 | 400 / — |
| 2026-12-19 12:57 UTC | 400 / 180 | 180 / — | 401 / — | 181 / 180 | 401 / — |

## Recent changes

- [#6 TRR failures changed: comcast (2026-12-17)](https://github.com/mozilla-necko/trr-doh-monitor/issues/6)
- [#5 TRR failures changed: comcast (2026-12-17)](https://github.com/mozilla-necko/trr-doh-monitor/issues/5)
- [#4 TRR failures changed: comcast (2026-12-15)](https://github.com/mozilla-necko/trr-doh-monitor/issues/4)
- [#3 TRR failures changed: comcast (2026-12-15)](https://github.com/mozilla-necko/trr-doh-monitor/issues/3)
- [#2 TRR provider behavior changed 2026-12-10](https://github.com/mozilla-necko/trr-doh-monitor/issues/2)
