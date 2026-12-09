# Latency report, October 2026

signal-api, p95 budget 250 ms. The same numbers as `latency-2026-10.html`; the chart is
`latency-2026-10-p95.svg`.

| Route | p50 | p95 | p99 |
|:---|---:|---:|---:|
| GET /signals | 38 ms | 121 ms | 240 ms |
| GET /signals/:id | 12 ms | 41 ms | 88 ms |
| POST /exports | 64 ms | **288 ms** | **610 ms** |
| GET /exports/:id | 9 ms | 30 ms | 72 ms |

POST /exports is over budget on the large-export days; see `Docs/export-pipeline.md`, stage 2.
