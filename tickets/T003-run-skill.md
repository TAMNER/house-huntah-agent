# T003 — Run skill: poll → diff → assess → queue

**Status:** done (2026-07-31) · **Depends on:** T002

## Goal

The heart of the system: a project skill (`.claude/skills/run-pipeline/SKILL.md`)
that an hourly session follows to poll both portals, assess new listings against
`config/rules.json`, and write outcomes to the store.

## Scope

The skill encodes, step by step:

1. **Poll:** open the Rightmove then Zoopla saved-search URLs (from SPEC §3) in
   the browser, newest-first; collect listing ids/URLs from page one
2. **Diff** via `store.mjs diff`; for zero new listings, heartbeat and stop
3. **Assess each new listing** (the judgment protocol):
   - Detail page → price, beds, baths, available-from, description, agent details
   - Floorplan → H2 (reception / ≥25 m² open-plan), H3 (3.4 × 2.4 m dining),
     reading dimensions where printed, flagging where absent
   - Street name → road classification; Street View for A/B-road judgment (H4)
   - Photos → property type, garden, basement, layout flow (soft scores)
   - Missing evidence on any rule → `confirm_at_viewing` flag, never a reject
4. **Write:** `rejected_auto` with reason, or `queued` with scores + flags;
   evidence notes on every hard-rule verdict
5. **Politeness contract** (verbatim from SPEC §5): jitter, new-listing detail
   pages only, on CAPTCHA/challenge → mark portal blocked in heartbeat, notify
   Thomas, stop that portal for the run — never solve or evade
6. **Heartbeat** every run, including failure modes

## Acceptance

- [x] Acceptance run 2026-07-31: 5 live listings processed end-to-end (39 found,
      34 deferred within politeness cap). Four rejects: one on H2 (17.9 m²
      open-plan), one on H4 (fronts an A-road trunk route), one on H1 (available
      in October), one on H1 + H4. All with evidence notes.
- [x] One listing with no published floorplan landed `queued` with H2+H3
      confirm-at-viewing flags, score 5 — not rejected
- [x] Dedupe live-proven: all four dual-listed properties merged rightmove+zoopla
      into single records despite address-format differences
- [x] CAPTCHA path in skill → notify Thomas, never solve (not triggered live;
      both portals clean anonymously). Added mid-run: Thomas authorized listing-
      image fetches from portal CDNs (recorded in skill + SPEC §5) after the
      Browser-pane screenshot dependency surfaced.

## Out of scope

Notification mechanics (T004), scheduling (T007). This ticket's sessions are
run by hand.
