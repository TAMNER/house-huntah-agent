# T012 — Calendar invites for booked viewings

**Status:** done (2026-07-31) · **Depends on:** T011 · Source: Thomas's question, 2026-07-31 late

## Decision

Booked viewings broadcast an **iCalendar (.ics) attachment to the group feed**,
not a Google Calendar API integration. Reasoning: the .ics is self-contained
(no OAuth, no Google Cloud project, no token refresh, nothing to break at
23:00 on a Sunday), and — the deciding factor — a file in the group chat means
**all four housemates add the viewing with one tap**, each into whatever
calendar they use. A Google Calendar integration would have served Thomas's
calendar alone, which is the wrong shape for a household of four.

## Implementation

- `scripts/ics.mjs <id>`: RFC 5545 output for a `viewing_booked` record —
  floating local time (everyone's in London, so no timezone conversion traps),
  45-minute default slot, 1-hour VALARM, address as LOCATION, and a
  DESCRIPTION carrying price, agent, listing links and the viewing checklist.
  Refuses any record not in `viewing_booked`.
- `notify.mjs --document=PATH`: Telegram `sendDocument` with the message as
  caption (Node 26 FormData/Blob — no dependencies).
- Skill §4c.6–7: the booked-viewing flow now records the time in
  `YYYY-MM-DD HH:MM` (the format ics.mjs parses) and broadcasts the invite.

## Acceptance

- [x] ics.mjs renders a valid event: DTSTART/DTEND, escaped commas, CRLF
      endings, checklist in the description (2 tests)
- [x] Non-booked records refused (test)
- [x] notify --document dry-run reports the attachment; missing file fails
      non-zero (2 tests). Suite total 27.
- [ ] **Closes on the first real viewing:** invite lands in the group and a
      housemate confirms it added to their calendar
