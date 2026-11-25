# T002 — Listing store & lifecycle helpers

**Status:** done (2026-07-31) · **Depends on:** T001

## Goal

The deterministic data layer: reading, diffing, and mutating
`data/listings.json` and `data/runs.jsonl` via small Node scripts, so run
sessions never hand-edit JSON.

## Scope

Plain Node (v26, no npm dependencies), `scripts/` directory:

- **Record schema** (documented in the script header): portal id(s), URL(s),
  address, price, beds/baths, available-from, status, scores, flags
  (`confirm_at_viewing[]`), evidence notes, `history[]` of
  `{status, timestamp, note}` transitions
- `scripts/store.mjs` with subcommands:
  - `upsert` — add/merge a listing; **dedupe by normalised address + price**
    across portals (SPEC §3), merging portal ids/URLs into one record
  - `diff` — given a list of portal ids/URLs seen on a search page, print which
    are new (not in store)
  - `transition <id> <status> [note]` — enforce the SPEC §8 lifecycle; illegal
    transitions (e.g. `rejected_auto → approved`) exit non-zero
  - `list [--status=...]` — query records as JSON
  - `heartbeat` — append a run line to `data/runs.jsonl`
    (timestamp, per-portal ok/blocked, counts, errors)

## Acceptance

- [x] Round-trip test: upsert same property from both portals → one record, two portal refs
- [x] `diff` on a mixed seen/new list returns only the new ones (incl. merged
      records' second-portal ids)
- [x] Illegal transition rejected with non-zero exit; legal path
      `seen → … → enquiry_sent` walks clean; rejections require a reason note
- [x] Heartbeat line appended and parseable; timestamp auto-stamped
- [x] Built TDD (red→green per slice) against the CLI seam confirmed 2026-07-31;
      suite: `node --test scripts/store.test.mjs` — 6 tests, all passing

## Out of scope

Anything that touches a browser or makes a judgment. Scoring values are
*written* by the run session, only *stored* here.
