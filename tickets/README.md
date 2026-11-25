# Tickets

Decomposition of [SPEC.md](../SPEC.md) §10. One ticket = one working session's
worth of buildable, verifiable scope. Statuses: `todo · in-progress · done`.
Update the ticket file's status line and this table together.

| # | Ticket | Depends on | Status |
|---|--------|-----------|--------|
| T001 | [Scaffolding & machine-readable config](T001-scaffolding-config.md) | — | done |
| T002 | [Listing store & lifecycle helpers](T002-listing-store.md) | T001 | done |
| T003 | [Run skill: poll → diff → assess → queue](T003-run-skill.md) | T002 | done |
| T004 | [Notification & approval flow](T004-approval-flow.md) | T003 | done* |
| T005 | [Enquiry & booking flow](T005-enquiry-booking.md) | T004 | done* |
| T006 | [Dashboard generator & Artifact publish](T006-dashboard.md) | T002 | done* |
| T007 | [Scheduling & heartbeat](T007-scheduling.md) | T003 | armed — overnight runs prove it |
| T008 | [Live shakedown & tuning](T008-shakedown.md) | T003–T007, T009 | todo |
| T009 | [Notification & survivability hardening](T009-notification-survivability.md) | T004 | done* — auto-push box closes in T007 |
| T010 | [Broadcast & evidence surfacing](T010-broadcast-evidence.md) ([spec](T010-SPEC.md)) | T009 | done |
| T011 | [Reject links, override, full-flow simulation](T011-override-and-flow.md) | T010 | done |
| T012 | [Calendar invites for booked viewings](T012-calendar-invites.md) | T011 | done* |

Dependency shape: T001 → T002 → T003 → T004 → T005, with T006 branching off
T002 and T007 off T003. **T009 (Telegram-primary notifications, GitHub remote,
push-per-run) must land before T007 goes live.** T008 is the integration gate —
nothing is "live" until it passes.
