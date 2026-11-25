# T008 — Live shakedown & tuning

**Status:** todo · **Depends on:** T003–T007 all done

## Goal

Prove the whole system on real market data with Thomas watching, tune what's
miscalibrated, and only then call it live.

## Scope

- **Backfill run:** process everything currently live on both saved searches
  (not just page-one newest) to seed the store and give scoring a baseline
- Thomas reviews the full outcome set: every auto-reject reason spot-checked
  (hunting false rejects — the expensive failure mode), queue scores sanity-checked
  against his gut ranking
- **Calibration pass:** adjust `config/rules.json` weights/thresholds from his
  feedback; record each change and why in the ticket
- End-to-end drill on one real queued property: push → approve →
  enquiry drafted → (real submission only if Thomas actually wants that
  property) → call pack delivered
- Dashboard reviewed by at least one other housemate on their own device
- **Exit review:** 48 h of unattended hourly runs, then walk SPEC §1's metric —
  is listing-live → viewing-request ≤ 3 h achievable with observed volumes and
  Thomas's response times? Record the verdict in the ticket.

## Acceptance

- [ ] Backfill complete; store holds every currently-live matching listing
- [ ] Zero unexplained auto-rejects after Thomas's spot-check
- [ ] ≥1 full drill through the approval→enquiry path
- [ ] 48 h unattended with clean heartbeats
- [ ] Thomas declares the system live (recorded here with date)

## Out of scope

Ongoing weekly tuning — that's operations, not build.
