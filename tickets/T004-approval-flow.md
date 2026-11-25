# T004 — Notification & approval flow

**Status:** done (2026-07-31) — one item conditional, see acceptance · **Depends on:** T003

## Goal

The wire from `queued` to a decision: push to Thomas's phone, capture his
approve/reject, re-nudge once at 12 h, never nag twice.

## Scope

- Extend the run skill: after assessment, for each newly `queued` property send
  **one push notification** — address, price, score, top positives,
  `confirm_at_viewing` flags — and transition to `notified`
- **Re-nudge rule:** each run checks for `notified` records older than 12 h
  without a decision and without a prior re-nudge → send exactly one reminder,
  record it on the listing (`renudged: true`)
- **Decision handling** (interactive, whenever Thomas responds):
  - Approve → `approved`, proceeds to T005 flow in the same conversation
  - Reject → `rejected_user` with his one-word reason logged; reasons
    accumulate in the record for future scoring calibration (SPEC §4.2)
- Daily summary: the 22:00 run writes the summary line (seen / rejected /
  queued / awaiting decision) to the heartbeat log

## Acceptance

- [ ] **CONDITIONAL — superseded by T009:** phone delivery now closes via
      Telegram (Thomas's sidebar decision 2026-07-31), not Remote Control.
      Harness push demoted to bonus channel. Box closes with T009's live
      Telegram confirmation.
- [x] Notification content matches SPEC §5.4 field list (format encoded in
      skill §4b; sent live for the first queued listing)
- [x] 12 h re-nudge fires once and only once — enforced by `store.mjs pending`
      (test-first: renudged records never return)
- [x] Rejection reason round-trips verbatim into history (test)
- [ ] 22:00 summary line — verified at first scheduled evening run (T007)

## Out of scope

Enquiry drafting/sending (T005). Dashboard surfacing of the queue (T006).
