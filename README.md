# convini-mate

Mobile-first daily ordering briefing & interactive copilot for **GS25 위례중앙광장점** (경기도 성남시 수정구 위례광장동 위례중앙광장 일대).

## Language & Access Separation

| Route | Audience | Language | Purpose |
| :--- | :--- | :--- | :--- |
| `/` | Store Owner (장인어른) | **100% Pure Korean ONLY** | Morning briefing, Wirye weather/fine dust/news, interactive ordering plan, text/voice Korean copilot, and 5-point end-of-day evaluation |
| `/history` | Store Owner (장인어른) | **100% Pure Korean ONLY** | Past daily plans, ratings, memos, and pending end-of-day evaluations |
| `/admin` | Operator (Me) | **English UI** (with Korean content inspection) | History audit log, read/unread tracking, Draft-vs-Final diffs, append-only state events, Context Database manager, JSONL export, and offline Agent Swarm evaluator |

The owner navigation (`/` and `/history`) has **no link to `/admin`** and contains **zero English text**.

## Architecture

- **Framework**: Next.js 16 (App Router, TypeScript)
- **Persistence**: Local SQLite (`./data/convini-mate.db`) via Node 22 built-in `node:sqlite` (WAL mode, zero native C++ build step)
- **Modular Zero-Key Data Providers (`src/lib/providers/`)**:
  - `weather.ts`: Open-Meteo 3-day forecast (today/tomorrow/day-after) + Open-Meteo Air Quality (PM10/PM2.5, Korean grade). Ready to swap/augment with 기상청 (KMA).
  - `news.ts`: Google News RSS for 위례광장 / 위례중앙광장 / 위례신도시 / 성남 수정구. Ready to plug in Naver/KakaoTalk later.
- **Closed-Loop Context Database (`src/lib/memory-ingestor.ts`)**:
  - Automatically ingests end-of-day 5-point ratings, free-text memos, Korean copilot chat corrections, and significant Draft-vs-Final plan overrides into `context_memories`.
  - Active memories are automatically injected into every subsequent daily briefing and logged in `context_snapshot_json` for attribution.
- **Lifecycle & Append-Only Audit (`src/lib/briefing-engine.ts`)**:
  - Tracks `generated → delivered → opened → in_progress → finalized → evaluated`, open counts, Draft-vs-Final plan diffs, and append-only `state_events`.
- **Offline Agent Swarm Pipeline (`src/lib/swarm-pipeline.ts`)**:
  - Exports canonical `schema_version: "1.0.0"` JSONL episodes (`GET /api/admin/export-jsonl`).
  - Runs a 4-agent offline evaluator (`WeatherSensitivityCritic`, `WasteStockoutAuditor`, `OwnerAlignmentAnalyst`, `MemoryPolicySynthesizer`) via `POST /api/admin/swarm-run` to surface findings, prompt patches, and new Context DB memory proposals.

## Getting Started

```bash
npm install
npm run dev
```

Default port is **`5871`** (4-digit hash of `convini-mate`: `3000 + (parseInt(sha256("convini-mate").slice(0, 8), 16) % 7000)`), overridable via `PORT=...`.

- Owner app (pure Korean): `http://localhost:5871/`
- Owner history (pure Korean): `http://localhost:5871/history`
- Operator console (English): `http://localhost:5871/admin`

## Always-On Deployment (Docker Compose)

```bash
docker compose up -d --build
```

- Persists SQLite data in `./data/convini-mate.db`, loads `.env` automatically, and auto-restarts on crash/reboot.
- View logs: `docker compose logs -f`
- Stop: `docker compose down`

