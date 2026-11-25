# T007 — Scheduling & heartbeat

**Status:** armed (2026-07-31) — unattended-run boxes close overnight · **Depends on:** T003–T006, T009, T010

## Goal

Hands-off cadence: the run skill fires **hourly, 08:00–22:00, 7 days/week** on
this machine, with jitter, and failure is visible rather than silent.

## Scope

- Scheduled task via the harness scheduler invoking the T003 run skill; add
  ±5–10 min jitter to the hour so polling doesn't tick like a bot
- The 22:00 run additionally writes the daily summary (T004)
- **Staleness alarm:** if a run starts and the previous heartbeat is > 2 h old
  during polling hours, the run notes the gap in the heartbeat and the dashboard
  health panel shows it red
- Machine-config note in README: keep-awake requirement (lid/sleep settings) —
  Thomas confirmed the machine stays on (SPEC §9); document what "on" must mean
- Verify polling-hours boundaries: no runs fire before 08:00 or after ~22:15

## Acceptance

- [x] Schedule created (harness cron job), cron `13 0-14 * * *` machine-PDT
      (= 08:13–22:13 London; machine clock discovered to run PDT — mapping
      holds until late-Oct DST, after the move date). Visible via CronList.
      **Caveats documented in README:** session-bound (dies with the Claude
      session) and auto-expires after 7 days — weekly "re-arm the pipeline
      schedule" is an operational habit.
- [ ] **Closes overnight:** two consecutive unattended runs with clean
      heartbeats (also closes T009's auto-push box)
- [x] Jitter: scheduler adds up to 10%-of-period deterministic lateness on
      top of the :13 off-minute — engineered sleep unnecessary
- [ ] **Closes on first gap:** staleness path (skill §0 now records
      `gap_hours` in the heartbeat after any >2 h silence)

## Out of scope

Off-machine redundancy (cloud runners have no local browser/store — accepted
single-artery limit, SPEC §9).
