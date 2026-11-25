# T005 — Enquiry & booking flow

**Status:** done (2026-07-31) — two boxes close on first live events · **Depends on:** T004

## Goal

From `approved` to a viewing request landing inside the 3-hour window: form
filled and submitted with per-action confirmation, call script in Thomas's hand.

## Scope

- **Enquiry draft:** render `config/profile.json` template with the property's
  address and one standout feature; show Thomas the exact final text
- **Form fill:** open the listing's enquiry form in the browser, fill fields
  (name, phone, email, message, move-in date 2026-09-01), then **stop for
  Thomas's explicit confirm before submitting** — one confirm per submission,
  no batch approvals (hard constraint, SPEC §6)
- **Call pack:** agent name, branch, direct phone from the listing + a
  20-second call script (who to ask for, property address, "we can view today,"
  the guarantor line if affordability comes up)
- **Logging:** `enquiry_sent` transition with timestamp + channel; subsequent
  updates from Thomas (agent replied, viewing offered) →
  `viewing_booked {datetime}` with the viewing checklist attached — every
  `confirm_at_viewing` flag becomes a checklist item
- Never: submit without the per-action confirm, enter credentials/IDs/payment
  data, or create portal accounts. If a form demands an account, hand it to
  Thomas with the enquiry text ready to paste.

## Acceptance

- [x] Dry run 2026-07-31 on the first queued listing's live Zoopla form: no account wall, all four
      fields filled with byte-exact enquiry.mjs text, stopped short of
      submission. Finding encoded in skill §4c.2: checkbox/submit finalization
      needs the Browser pane visible (Thomas is present at confirm anyway).
- [ ] **Closes on first real approval:** submitted enquiry logged ≤3h after
      first-seen + call pack in the same message
- [ ] **Closes on first booked viewing:** checklist auto-built from flags
      (mechanism specified, skill §4c.6)
- [x] Account-wall fallback documented (skill §4c.5); Zoopla empirically open
- [x] enquiry.mjs test-first: blurb byte-exact vs SPEC §7 literal, standout
      weaving, unknown-id failure (3 tests; suite total 16)

## Out of scope

Post-viewing application/referencing support — new tickets when we get there.
