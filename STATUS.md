# TRR DoH monitor status

Updated 2026-12-10 14:28 UTC. Last request probe: 2026-12-10 14:28 UTC. Last idle lifetime run: 2026-12-10 13:17 UTC.

✅ as expected, ⚠️ some queries affected, ❌ all queries affected or check failed. Values are from the latest run; "since" is when the confirmed state began.

## Request series and 20s idle

| provider | h2 failures | h2 reconnects | h2 idle | h3 | h3 failures | h3 reconnects | h3 idle | since |
|---|---|---|---|---|---|---|---|---|
| cloudflare | ✅ 0 | ✅ 0 | ✅ | advertised | ✅ 0 | ✅ 0 | ✅ | 2026-11-15 15:19 UTC |
| nextdns | ✅ 0 | ✅ 0 | ✅ | no | — | — | — | 2026-11-15 15:19 UTC |
| cira | ✅ 0 | ✅ 0 | ✅ | no | — | — | — | 2026-11-16 15:56 UTC |
| wikimedia | ✅ 0 | ✅ 0 | ✅ | no | — | — | — | 2026-11-15 15:19 UTC |
| quad9 | ✅ 0 | ✅ 0 | ✅ | advertised | ✅ 0 | ✅ 0 | ✅ | 2026-11-15 15:19 UTC |

## Timing

Response time per query in the latest run: `█` up to the median, `▒` up to the 90th percentile, on one scale for all providers. Trend: each run's median h2 response time over the last 7 days, scaled per provider. Connect: per new connection (h2: TCP + TLS; h3: QUIC handshake).

| provider | h2 response | h3 response | h2 trend, 7 days | connect h2 / h3 |
|---|---|---|---|---|
| cloudflare | `██████████▒▒▒▒▒▒▒░░░` 10 / 18 ms | `██████████▒▒▒▒▒▒░░░░` 10 / 17 ms | `▁█` 8–10 ms | 16 + 34 ms / 8 ms |
| nextdns | `██████████████░░░░░░` 15 / 15 ms | — | `▁█` 7–15 ms | 19 + 38 ms / — |
| cira | `████████████████████` 21 / 21 ms | — | `█▁` 21–24 ms | 28 + 23 ms / — |
| wikimedia | `████████████████░░░░` 17 / 17 ms | — | `▁█` 6–17 ms | 20 + 19 ms / — |
| quad9 | `██████████▒░░░░░░░░░` 11 / 12 ms | `███████████░░░░░░░░░` 12 / 12 ms | `▁█` 5–11 ms | 12 + 15 ms / 36 ms |

## Idle lifetime

| provider | h2 | h3 | since |
|---|---|---|---|
| cloudflare | 400s, GOAWAY (0) | 180s, close-256 | 2026-11-15 23:18 UTC |
| nextdns | 180s, GOAWAY (0) | — | 2026-11-15 15:42 UTC |
| cira | 400s, closed | — | 2026-11-15 23:18 UTC |
| quad9 | 180s, closed | 180s, QUIC idle timeout | 2026-11-15 15:42 UTC |

## Last 7 days

Idle lifetime by run (h2 / h3, seconds):

| run | cloudflare | nextdns | cira | quad9 |
|---|---|---|---|---|
| 2026-12-10 13:17 UTC | 400 / 180 | 180 / — | 400 / — | 180 / 180 |

## Recent changes

- [#2 TRR provider behavior changed 2026-12-10](https://github.com/mozilla-necko/trr-doh-monitor/issues/2)
- [#1 TRR idle lifetime changed 2026-11-16](https://github.com/mozilla-necko/trr-doh-monitor/issues/1)
