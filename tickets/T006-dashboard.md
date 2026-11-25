# T006 — Dashboard generator & Artifact publish

**Status:** done (2026-07-31) — housemate-access box closes on Thomas's confirm · **Depends on:** T002

## Goal

The housemates' window: one static HTML page regenerated from the store each
run, published to a **stable Artifact URL**, shared read-only with Alex,
Sam and Jamie.

## Scope

- `scripts/dashboard.mjs` — reads `data/listings.json` + `data/runs.jsonl`,
  writes `dashboard.html` (self-contained: inline CSS/JS, no external requests —
  Artifact CSP blocks them; light + dark theme)
- Sections (SPEC §8):
  1. **Awaiting Thomas** — the approval queue with age-on-queue clocks
  2. **Shortlist** — approved/enquired/viewing-booked with scores, key facts,
     flags, portal links
  3. **Viewing schedule** — upcoming viewings + their checklists
  4. **Pipeline health** — last-run heartbeat, runs today, seen/new counts,
     portal block status (visibly stale heartbeat = visibly broken pipeline)
  5. **Rejected pile** — every rejection with its reason, auto and human
- Publish flow in the run skill: regenerate → republish to the **same** artifact
  URL every run (same file path; never fork the URL)
- Thomas shares the URL with the housemates once; access stays read-only

## Acceptance

- [x] Generator runs from store data alone (no browser, no network)
- [x] Renders empty store day-zero and every lifecycle status into the right
      section (2 tests; suite total 18). Staleness banner computes at VIEW time
      from the embedded heartbeat — the only correct design given the banner is
      the sole net when the machine dies (T009 decision).
- [x] Published 2026-07-31 and republished — same URL both times
      (URL removed from the public copy). Skill §5b records the URL: scheduled sessions MUST pass it as `url`.
- [x] Housemate opened the shared URL, confirmed 2026-07-31
- [x] No external resource requests — asserted by test (no external src/link/@import)

## Out of scope

Housemate write-access or voting — SPEC §8 makes them read-only by decision.
