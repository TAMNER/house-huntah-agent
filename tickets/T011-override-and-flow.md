# T011 — Reject links, human override, full-flow simulation

**Status:** done (2026-07-31) · **Depends on:** T010 · Source: Thomas's suggestions, 2026-07-31 late

## Scope

1. **Reject rows carry their portal links** — the graveyard becomes browsable;
   also what makes overrides practical (spot it, open it, resurrect it).
2. **Override:** Thomas can resurrect any rejection by typing
   `override <property>: <reason>` — store gains `rejected_auto → queued` and
   `rejected_user → queued`, both **requiring a reason note** (calibration
   data: an override tells us a rule was too strict). Direct
   `rejected_* → approved` stays illegal — overridden properties re-enter the
   normal approve flow.
3. **Full-flow simulation test:** an integration test walking a fake listing
   seen → queued → notified → approved → (enquiry render) → enquiry_sent →
   viewing_booked (+checklist) → viewing_done → applied, asserting the
   dashboard reflects each stage. Permanent regression guard for the whole
   pipeline's plumbing; the *live* drill (real form, real send) remains T008's.

## Acceptance

- [x] Rejected rows show portal links (test)
- [x] Override transitions legal with reason, refused without; `rejected_* →
      approved` still refused (tests)
- [x] flow.test.mjs walks the full lifecycle green, dashboard asserted at
      key stages
- [x] Skill §4b documents the override command
