# TRR DoH monitor status

Updated 2026-12-30 00:39 UTC. Last request probe: 2026-12-30 00:39 UTC from southcentralus (US, Cloudflare DFW). Last idle lifetime run: 2026-12-29 18:58 UTC from eastus2 (US, Cloudflare IAD).

✅ as expected, ⚠️ some queries affected, ❌ all queries affected or check failed. Values are from the latest run; "since" is when the confirmed state began.

Padding: how responses to queries padded to 128 bytes (as Firefox sends them) are padded: `block-468` is the RFC 8467 recommendation the TRR policy requires, `none` is unpadded, `other` is padded to other sizes.

## Request series and 20s idle

| provider | h2 failures | h2 GET failures | h2 reconnects | h2 idle | padding | h3 | h3 failures | h3 reconnects | h3 idle | since |
|---|---|---|---|---|---|---|---|---|---|---|
| cloudflare | ✅ 0 | ✅ 0 | ✅ 0 | ✅ | ✅ block-468 | advertised | ✅ 0 | ✅ 0 | ✅ | 2026-11-15 15:19 UTC → **changed 2026-12-30 00:39 UTC, not yet confirmed (1 run)** |
| nextdns | ✅ 0 | ✅ 0 | ✅ 0 | ✅ | ❌ none | no | — | — | — | 2026-11-15 15:19 UTC → **changed 2026-12-30 00:39 UTC, not yet confirmed (1 run)** |
| cira | ✅ 0 | ✅ 0 | ✅ 0 | ✅ | ❌ none | no | — | — | — | 2026-11-16 15:56 UTC → **changed 2026-12-30 00:39 UTC, not yet confirmed (1 run)** |
| wikimedia | ✅ 0 | ✅ 0 | ✅ 0 | ✅ | ⚠️ block-468, other | no | — | — | — | 2026-11-15 15:19 UTC → **changed 2026-12-30 00:39 UTC, not yet confirmed (1 run)** |
| quad9 | ✅ 0 | ✅ 0 | ✅ 0 | ✅ | ❌ none | advertised | ✅ 0 | ✅ 0 | ✅ | 2026-11-15 15:19 UTC → **changed 2026-12-30 00:39 UTC, not yet confirmed (1 run)** |
| comcast | ✅ 0 | ✅ 0 | ⚠️ 5 | ✅ | ❌ none | no | — | — | — | 2026-12-27 08:23 UTC → **changed 2026-12-30 00:39 UTC, not yet confirmed (1 run)** |
| shaw | ❌ 200 (connect-error-ECONNRESET ×200) | ❌ 50 (connect-error-ECONNRESET ×50) | ❌ 200 | ❌ | — | no | — | — | — | 2026-12-10 16:26 UTC |

## TRR policy checks

Technical requirements of the [TRR policy](https://wiki.mozilla.org/Security/DOH-resolver-policy) that can be checked from outside; P = privacy requirement, F = performance, T = transparency, B = blocking & modification.

DoH vs DNS53 (F2, shown but not alerted on): median DoH response time against plain DNS to the provider's own DNS53 address in the latest run; ✅ when DoH is within 2× + 10ms.

| provider | QNAME minimisation (P6) | ECS to unencrypted authoritative (P5) | accurate NXDOMAIN (B3) | IPv4 + IPv6 addresses (F1) | privacy notice online (T1) | DoH vs DNS53 (F2) |
|---|---|---|---|---|---|---|
| cloudflare | ⚠️ failed | ✅ none | ✅ nxdomain | ✅ dual-stack | ✅ ok | ✅ 14 / 14 ms |
| nextdns | ⚠️ failed | ✅ none | ✅ nxdomain | ✅ dual-stack | ✅ ok | ✅ 11 / 34 ms |
| cira | ⚠️ failed | ✅ none | ✅ nxdomain | ✅ dual-stack | ⚠️ unverifiable | ✅ 51 / 48 ms |
| wikimedia | ⚠️ failed | ✅ none | ✅ nxdomain | ✅ dual-stack | ✅ ok | no DNS53 service to compare |
| quad9 | ⚠️ failed | ✅ none | ✅ nxdomain | ✅ dual-stack | ✅ ok | ✅ 12 / 13 ms |
| comcast | ⚠️ failed | ✅ none | ✅ nxdomain | ✅ dual-stack | ✅ ok | no DNS53 service to compare |
| shaw | ⚠️ failed | ⚠️ failed | ⚠️ failed | ✅ dual-stack | ✅ ok | no DNS53 service to compare |

## Timing

Response time per query in the latest run: `█` up to the median, `▒` up to the 90th percentile, on one scale for all providers. Trend: each run's median h2 response time over the last 7 days, scaled per provider. Connect: per new connection (h2: TCP + TLS; h3: QUIC handshake).

| provider | h2 response | h3 response | h2 trend, 7 days | connect h2 / h3 |
|---|---|---|---|---|
| cloudflare | `█████▒░░░░░░░░░░░░░░` 14 / 16 ms | `█████░░░░░░░░░░░░░░░` 13 / 14 ms | `▁█▃▃▅▃▄▃▁▃▃▃▁▁▁▁▃▂▃▃▁▆▅▃▁▃▁▃▁█▁▃▃▃▃▆` 3–20 ms | 17 + 23 ms / 18 ms |
| nextdns | `████░░░░░░░░░░░░░░░░` 11 / 11 ms | — | `▁▂▃▃▅▇▅▂▁▇▂▇▁▁▁▁█▁▇▇▁▅▅▃▁█▁▃▁▂▁▇▃▇▇▅` 2–18 ms | 13 + 29 ms / — |
| cira | `████████████████████` 51 / 51 ms | — | `▃▄▃▃█▃▆▁▂▃▁▄▂▃▃▃▃▂▄▃▂██▃▂▃▅▄▃▄▂▃▁▃▃█` 8–51 ms | 52 + 53 ms / — |
| wikimedia | `█████▒░░░░░░░░░░░░░░` 14 / 15 ms | — | `▁▇▂▂▅▆▆█▇▅█▆▅▂▁▂▅▇▆▅▇▄▅▂▇▅▅▂▁▇▇▅█▆▅▅` 1–25 ms | 16 + 17 ms / — |
| quad9 | `█████░░░░░░░░░░░░░░░` 12 / 12 ms | `█████░░░░░░░░░░░░░░░` 13 / 13 ms | `▁▃▃▃▆█▅▃▁▆▃█▁▅▁▅▇▁▄▅▁▅▇▃▁▆█▃▁▃▁▅▃▇▆▆` 1–16 ms | 12 + 14 ms / 35 ms |
| comcast | `██████████████▒░░░░░` 36 / 39 ms | — | `▃▄▃▃▅▄█▇▁▄▇▄▁▇▃▇▃▁▂▂▁▅▅▃▁▄▃▃▃▄▁▃▇▂▂▅` 2–59 ms | 41 + 40 ms / — |
| shaw | — | — | — | — / — |

## Idle lifetime

The TRR policy (performance requirement 3) requires idle connections to stay open at least 180s: ✅ met, ❌ closed sooner, ⚠️ not measured.

| provider | h2 | h3 | since |
|---|---|---|---|
| cloudflare | ✅ 400s, GOAWAY (0) | ✅ 180s, close-256 | 2026-11-15 23:18 UTC |
| nextdns | ✅ 180s, GOAWAY (0) | — | 2026-11-15 15:42 UTC |
| cira | ✅ 400s, closed | — | 2026-11-15 23:18 UTC |
| quad9 | ✅ 180s, closed | ✅ 180s, QUIC idle timeout | 2026-11-15 15:42 UTC |
| comcast | ✅ 400s, closed | — | 2026-12-10 18:59 UTC |

## Last 7 days

Idle lifetime by run (h2 / h3, seconds):

| run | cloudflare | nextdns | cira | quad9 | comcast |
|---|---|---|---|---|---|
| 2026-12-29 18:58 UTC | 400 / 180 | 180 / — | 400 / — | 180 / 180 | 400 / — |
| 2026-12-29 12:58 UTC | 400 / 180 | 180 / — | 401 / — | 180 / 180 | fail / — |
| 2026-12-29 06:58 UTC | 400 / 180 | 180 / — | 401 / — | 181 / 180 | 400 / — |
| 2026-12-29 01:11 UTC | 400 / 180 | 180 / — | 400 / — | 180 / 180 | 400 / — |
| 2026-12-28 18:58 UTC | 400 / 180 | 180 / — | 401 / — | 181 / 180 | 401 / — |
| 2026-12-28 12:58 UTC | 400 / 180 | 180 / — | 401 / — | 181 / 180 | 400 / — |
| 2026-12-28 07:06 UTC | 400 / 180 | 180 / — | 400 / — | 181 / 180 | 401 / — |
| 2026-12-28 01:03 UTC | 400 / 180 | 180 / — | 401 / — | 180 / 180 | 401 / — |
| 2026-12-27 18:58 UTC | 400 / 180 | 180 / — | 400 / — | 180 / 180 | 400 / — |
| 2026-12-27 12:57 UTC | 276 / 180 | 180 / — | 276 / — | 181 / 180 | 326 / — |
| 2026-12-27 06:58 UTC | 400 / 180 | 180 / — | 401 / — | 181 / 180 | 400 / — |
| 2026-12-27 01:01 UTC | 400 / 180 | 180 / — | 401 / — | 181 / 180 | 401 / — |

## Recent changes

- [#8 TRR failures changed: comcast (2026-12-27)](https://github.com/mozilla-necko/trr-doh-monitor/issues/8)
- [#7 TRR failures changed: comcast (2026-12-27)](https://github.com/mozilla-necko/trr-doh-monitor/issues/7)
- [#6 TRR failures changed: comcast (2026-12-17)](https://github.com/mozilla-necko/trr-doh-monitor/issues/6)
- [#5 TRR failures changed: comcast (2026-12-17)](https://github.com/mozilla-necko/trr-doh-monitor/issues/5)
- [#4 TRR failures changed: comcast (2026-12-15)](https://github.com/mozilla-necko/trr-doh-monitor/issues/4)
