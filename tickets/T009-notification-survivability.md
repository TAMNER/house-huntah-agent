# T009 — Notification & survivability hardening

**Status:** todo · **Depends on:** T004 · **Blocks:** T007 go-live

## Goal

The pipeline must reach Thomas's phone reliably and survive machine loss before
unattended operation is trusted. Decisions below were made by Thomas in a
sidebar session, 2026-07-31 — recorded here, not re-litigated.

## Scope

### 1. Telegram as primary notification channel

- Thomas creates a bot (BotFather) and gets the chat id; **bot token + chat id
  live in `config/secrets.json` — gitignored, never committed**.
  `config/secrets.example.json` (committed) documents the shape.
- `scripts/notify.mjs`, **built test-first at the CLI seam**: message via arg
  or stdin, secrets path overridable for tests, `--dry-run` prints the would-be
  request (token masked) with no network — tests never touch Telegram.
- Skill §4b updated: Telegram is the primary channel for queued-property
  notifications and re-nudges; **harness PushNotification kept as bonus**
  (best-effort second channel, never load-bearing).
- T004's conditional phone-delivery box closes via Telegram, not Remote Control.

### 2. Survivability

- **Private GitHub remote**; the run skill pushes after each run's data commit
  (push-per-run). A dead laptop loses at most one run's state.
- README gains a **"moving machines"** section: cold-start on a new machine —
  clone, restore `config/secrets.json`, re-register the schedule, browser/app
  requirements.

### 3. Consciously dropped: healthchecks / dead-man switch

No external healthcheck, no dead-man switch. **The dashboard staleness banner
(T006) is the only net.** Recorded as a deliberate accepted risk: if the
machine dies while nobody looks at the dashboard, nothing alerts anyone.
Do not add a healthcheck later without a SPEC change.

## Acceptance

- [x] `notify.mjs` dry-run tests green (4 tests): formatting, stdin/arg input,
      secrets handling, token never in output — no network in tests
- [x] Live Telegram delivery confirmed by Thomas on his phone, 2026-07-31
      (`message_id: 3`, incl. the first candidate notification)
- [x] `config/secrets.json` gitignored (rule predates the file — token absent
      from all history); example file committed
- [x] Private remote live on GitHub, full history pushed 2026-07-31
- [ ] **Closes during T007:** two consecutive run commits arrive on the remote
      without manual pushing
- [x] README moving-machines section walks a full cold start
- [x] Skill §4b Telegram-primary; §5b push-per-run + artifact URL
