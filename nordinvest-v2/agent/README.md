# NordInvest Market Agent

A single, always-on local process that watches the **whole Danish for-sale
market** and keeps NordInvest's data fresh — like a full-time employee whose only
job is scraping.

- **Residential** (owner-occupied): every ownership type via Boligsiden's
  aggregator — EDC, Home, Nybolig, Danbolig, Realmæglerne and dozens more.
- **Investment / commercial**: whole rental & erhverv properties via Ejendomstorvet.

Each sweep it finds **new listings**, detects **price changes**, spots
**duplicates** (deduped by source + id), and marks **delisted** ones gone.

## Run it

```bash
npm run agent
```

That's it. Start it once and leave it running. `Ctrl-C` finishes the current
sweep and shuts down cleanly. It recovers on its own from network errors, portal
hiccups, and even a portal changing its field names.

## Modes (each step is optional)

1. **Local (default, zero setup).** Builds `agent/data/market.json` — the full,
   deduped market index with price history. Nothing else needed.

2. **Database sync.** Run `supabase/market-listings-migration.sql` once, then put
   your Supabase URL + **service-role** key in `agent/.env` (copy `.env.example`).
   The agent now write-through mirrors every change into `public.market_listings`
   and logs each sweep to `public.agent_runs`, so the live NordInvest DB stays
   current. It only pushes rows that actually changed.

3. **Self-repair.** Add `ANTHROPIC_API_KEY` to `agent/.env`. If a portal renames
   its JSON fields and the built-in aliases can't cope, the agent shows Claude a
   sample and adopts the new field path on the next sweep. It only ever re-maps
   known fields — it never writes or runs code.

## How it stays reliable

- **Public JSON APIs, not HTML** — the sources are structured feeds, so parsing
  is stable.
- **Alias-tolerant field reading** — each field is read through several known
  names, so most renames are absorbed automatically.
- **Retries + backoff + timeouts** on every request; a **circuit breaker** backs
  a portal off after repeated failure and other portals keep running.
- **Safe "gone" detection** — a listing is only marked gone after it's been unseen
  past a cutoff, so one flaky sweep never wipes the index. A source whose sweep
  failed is never marked gone at all.
- **Atomic local writes** and **change-only DB pushes**.

## It goes live on the platform immediately

When the DB sync is on, the NordInvest deal-motor **reads straight from the
`market_listings` table** the agent maintains. So the moment a sweep finishes and
syncs, everything the agent found — every residential type (ejerlejlighed, villa,
rækkehus, andel, …) and every investment/erhverv listing, deduped, with images —
is what the platform serves, filtered into the right buckets. The API falls back
to a live portal fetch automatically whenever the table is empty or unreachable,
so nothing ever breaks. Each `/api/deals/search` response reports `servedFrom:
"agent"` or `"live"` so you can see which path served it.

## Every sweep prints a summary

After each pass the agent prints a Danish summary block (scanned / new / price
changes / edited / removed / market totals / sync status / sources / warnings) and
also writes it to `agent/data/last-summary.txt`. With DB sync on, each sweep is
also logged to the `agent_runs` table.

## Adding a new source (the extension point)

Sources live in one array — `PORTALS` in `portals.mjs`. To add a site you give it
a `name` and one or more `tasks`, each with:

- `page(n)` → the URL for page *n*,
- `rows(json)` → pull the array of listings out of the response,
- `norm(row)` → map one listing into the standard shape (set `market`,
  `externalId`, `price`, `image`, `municipality`/`region`, …).

That's the whole contract — the loop, dedupe, change detection, resilience, DB
sync and self-repair all apply to it automatically. Field reads go through the
alias lists in `MAPPINGS`, so prefer those for anything that might get renamed.
(Note: Denmark's two open aggregators already cover most of the market —
Boligsiden pulls EDC/Home/Nybolig/Danbolig etc. for homes, and Ejendomstorvet
aggregates the commercial brokers like Nordicals & EDC Erhverv — so you're not
tied to a single broker.)

## Run it forever (macOS launchd)

To have it start at login and restart itself after a crash or reboot, install the
bundled service:

```bash
cp agent/com.nordinvest.agent.plist ~/Library/LaunchAgents/
launchctl load ~/Library/LaunchAgents/com.nordinvest.agent.plist
```

- Check it's running: `launchctl list | grep nordinvest`
- Watch its output: `tail -f ~/Downloads/nordinvest-v2/agent/data/agent.log`
- Latest summary only: `cat ~/Downloads/nordinvest-v2/agent/data/last-summary.txt`
- Stop it: `launchctl unload ~/Library/LaunchAgents/com.nordinvest.agent.plist`

(Simpler, non-persistent alternative: `nohup npm run agent >/tmp/agent.log 2>&1 &`.)

## Speed & how much it scrapes

Pages are fetched in **parallel waves**, so a full-market sweep is fast. By
default it scrapes **everything** (`AGENT_MAX_PAGES=0`). Knobs in `agent/.env`:

| Setting | Default | Meaning |
|---|---|---|
| `AGENT_MAX_PAGES` | `0` | `0` = scrape every listing; or cap pages per type |
| `AGENT_CONCURRENCY` | `6` | parallel page fetches — raise for more speed |
| `AGENT_MIN_LISTINGS` | `0` | minimum a sweep MUST scrape; warns loudly if it comes up short |
| `AGENT_INTERVAL_MIN` | `20` | minutes between sweeps |
| `AGENT_REQUEST_DELAY_MS` | `200` | pause between waves (politeness) |
| `AGENT_GONE_AFTER_HOURS` | `12` | how long unseen before a listing is marked gone |

Example — require at least 20 000 listings each sweep, and go faster:

```bash
AGENT_MIN_LISTINGS=20000 AGENT_CONCURRENCY=12 npm run agent
```
(or put those lines in `agent/.env` without the `#`).

## Files

| File | Role |
|------|------|
| `index.mjs`   | entry point: config, main loop, scheduling, health, shutdown |
| `portals.mjs` | the two portal adapters (fetch, paginate, normalise) + field maps |
| `store.mjs`   | dedupe, change detection, local JSON + Supabase mirror |
| `repair.mjs`  | optional Claude-assisted field re-mapping |
