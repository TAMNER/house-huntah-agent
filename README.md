# House Huntah: a human-approved rental search agent

A semi-automated search for a four-bedroom London rental, run for real from
31 July to 10 August 2026. Every hour, a [Claude Code](https://docs.anthropic.com/en/docs/claude-code/overview)
session opened two property-portal saved searches in a browser, judged each
new listing against a written rulebook, and sent the survivors to the group's
Telegram chat. Nothing reached an estate agent until the lead tenant had
approved that property. After he approved, the session prepared the enquiry,
gave him a call script and, once a viewing was booked, sent everyone a
calendar invite.

This is a cleaned public copy. **All people, contact details, incomes,
addresses, areas, agents, listings and figures in this repository are
invented** (area names such as Kingsmere and Eastmarsh are fictional, and
postcodes use the non-existent `ZZ` area). The private original has 218
commits, most of them hourly run records. This copy is a single commit, so
none of that history is here.

## One run, step by step

```
 cron (hourly, 08:00-22:00 London)
   │
   ▼
 0. Guard ─── another session polled < 45-75 min ago? ──► write "skipped" heartbeat, stop
   │
 1. Poll ──── Rightmove saved search, then Zoopla (page 1 only, one after the other)
   │
 2. Diff ──── store.mjs diff: which portal ids have we never seen?
   │
 3. Assess ── for each new listing (max 8 per portal per run):
   │            detail page, floorplan, photos, map  →  hard rules H1-H6
   │            reject with an evidence note, or flag "confirm at viewing"
   │
 4. Score ─── soft weights from config/rules.json → {total, breakdown}
   │
 5. Notify ── one Telegram card per survivor to the group  →  status "notified"
   │
 6. Decide ── Thomas approves or rejects (reason kept verbatim)          ◄── human
   │
 7. Enquire ─ enquiry.mjs renders the signed-off text; Thomas confirms
   │            each form submission individually; call script handed over ◄── human
   │
 8. Book ──── viewing time recorded → ics.mjs builds the invite + checklist
   │
 9. Record ── heartbeat line, dashboard regenerated, git commit + push
```

## What is worth looking at

**The spec came first.** [SPEC.md](SPEC.md) was agreed in a question-and-answer
session before any code was written, and the rules say they must change there
first. The work was then split into twelve small tickets
([tickets/](tickets/README.md)), each with acceptance boxes. Several boxes
stay unticked, because they could only close on a live event that had not yet happened.

**The rules are config.** The hard rejects (availability window, a real
reception room, room for a table for eight, no A-road frontage, enough
bathrooms, one excluded area) and the soft scoring weights are in
[config/rules.json](config/rules.json), and every number refers back to a SPEC
line. Missing evidence never causes a rejection: if there is no floorplan, the
listing survives with a "confirm at viewing" flag, and that flag later becomes
an item on the viewing checklist. Thomas's rejection reasons were stored word
for word and used to recalibrate. Two examples: the garden weight was cut from 2 to 1,
and a price penalty was added above £4,000.

**A person approves before anything is sent.** The agent never submits a form
or makes a call on its own, and never creates an account, types a password or
solves a CAPTCHA. Each enquiry needs its own confirmation from Thomas. The
housemates can see everything but cannot decide: `decisions.mjs` ignores
button presses and replies from anyone but Thomas's Telegram user id.

**Deterministic helpers, with tests, sit beside the judgement.** The agent does
the work that needs judgement: reading floorplans, checking road types,
spotting a "4-bed" that is really a 3-bed with its lounge converted. Plain Node
scripts do everything that must be exact:

| Script | Job |
|---|---|
| [`store.mjs`](scripts/store.mjs) | Listing store. Merges duplicates across portals (by street, outcode and price) and enforces the lifecycle `seen → queued → notified → approved → enquiry_sent → viewing_booked → viewing_done → applied`, plus rejections, overrides and `offer_rejected`. An illegal transition exits non-zero, and every rejection needs a reason. |
| [`enquiry.mjs`](scripts/enquiry.mjs) | Renders the signed-off enquiry text exactly, so the agent never retypes or paraphrases it. |
| [`notify.mjs`](scripts/notify.mjs) | Sends Telegram messages using the [Bot API](https://core.telegram.org/bots/api) and routes them to the group or to Thomas alone. Has a `--dry-run` mode that never prints the token. |
| [`decisions.mjs`](scripts/decisions.mjs) | Reads approve-button presses and reply-to-reject messages, and keeps an offset so that no decision is counted twice. |
| [`ics.mjs`](scripts/ics.mjs) | Makes an [RFC 5545](https://datatracker.ietf.org/doc/html/rfc5545) viewing invite, plus a one-tap Google Calendar link (an `.ics` attachment on its own turned out to be a dead end on a phone). |
| [`dashboard.mjs`](scripts/dashboard.mjs) | Builds a self-contained HTML dashboard: approval queue, shortlist, viewings, and a rejected pile with reasons. [`house-huntah.html`](house-huntah.html) is generated from the invented data. |

The tests run each CLI as a separate process against scratch directories and
never touch the network. [`flow.test.mjs`](scripts/flow.test.mjs) takes one
invented listing through the whole lifecycle and checks the dashboard at each
stage. Several tests replay bugs found in live use, with comments describing
the real incident.

**The notification path and the data survive failures.** Telegram is the
primary channel (the harness's own push notification is only a bonus). Every
run commits and pushes its data, so a dead laptop loses at most one run. The
dashboard computes its "this page is stale" banner when it is viewed, not when
it is generated, so it still shows an outage even when no new page is being
produced.

**A run guard stopped two sessions polling twice.** On day two a second Claude
Code session, re-armed in the belief that the first schedule had died, ended
up holding its own hourly schedule on the same machine. Instead of polling the
portals twice an hour, and sending reminders twice, the sessions used a
freshness guard: before polling, a run checks how long ago the last heartbeat
was and stands down if a peer polled recently. The guard went through four
versions in the run log. Later versions added a check for a run still in
progress, an overnight rule, and a fix so that the guard measures from the
last *real* poll rather than from its own "skipped" lines (otherwise a dead
peer would have been hidden indefinitely). One more fix stopped a lone survivor
from suppressing itself every other hour. Of 175 heartbeats, 99 were real
polls and 76 were guard skips. An honest caveat: the guard lived in the
scheduled-task prompts and in the run log, not in a committed script or in
[SKILL.md](.claude/skills/run-pipeline/SKILL.md), so it is described here but
not included as code.

## What happened in the real run

According to the private original's store and run log, the pipeline found 51
listings. It rejected 38 automatically, each with a logged reason (some were
later overridden). Thirteen reached Thomas's approval queue; he approved six,
and an enquiry went out for each of those. Three led to booked viewings. No portal
ever showed a CAPTCHA or challenge page. The log's own closing verdict was
that the rules filtered well (an A-road frontage, missing receptions and a
17.9 m² kitchen sold as a lounge were all caught) but that sourcing was too narrow:
the strongest candidates of the fortnight came from outside the pipeline.

## Running the tests

No dependencies are needed. From the repo root:

```
node --test scripts/*.test.mjs
```

All 47 tests pass on Node 22 (v22.22). The original README asked for
Node 26, but nothing in the code appears to need it: the scripts use
`import.meta.dirname`, `fetch`, `FormData` and `Blob`, all of which Node 22
has. The original command `node --test scripts/` does **not** work on Node 22,
because Node 22 treats the directory as a file to run. Use the glob above or plain
`node --test`, which finds `*.test.mjs` files by itself.

To try the scripts against the invented data:

```
node scripts/store.mjs list
node scripts/enquiry.mjs l005 --standout="The through-lounge is exactly what we're after. "
node scripts/ics.mjs l006 --gcal
node scripts/dashboard.mjs --out=/tmp/dashboard.html
```

Sending real Telegram messages needs `config/secrets.json`. Copy
[`config/secrets.example.json`](config/secrets.example.json) and fill it in;
the real file is gitignored. The pipeline itself is the
[run-pipeline skill](.claude/skills/run-pipeline/SKILL.md), followed by a Claude
Code session with browser access. It is not a standalone program.

## Limitations

- **It depends on one machine and one session.** Schedules belonged to a Claude
  Code session: they died with it and expired after seven days. The machine
  had to stay awake from 08:00 to 22:00. A dead-man alert was deliberately
  ruled out (SPEC §9), and the run log shows what that cost: two real outages
  of 27 and 50 hours, which nobody noticed until someone looked.
- **Reading floorplans is judgement, not measurement.** That is why
  "confirm at viewing" flags exist. Some calls were wrong and had to be
  overridden by hand, which is why the override path exists.
- **The spec and skill contradict each other on one point.** The T010 spec
  records Telegram buttons as "consciously dropped". A day later, live use
  brought them back (`--approve` and `decisions.mjs`). SKILL.md and the code
  reflect the later decision; parts of SPEC §5 and T010 still describe the
  earlier one.
- **The guard is not in the code** (see above).
- **Portal access and the portals' terms.** The pipeline read Rightmove and
  Zoopla through an ordinary browser that the agent controlled: page 1 of one
  saved search per portal, at most hourly between 08:00 and 22:00, at most
  eight new listings per portal per run, stopping at any challenge page. Both
  portals' terms restrict automated access, and this was an eleven-day
  personal search, so get permission or use a licensed data feed before
  reusing the idea. This copy keeps the rule logic, the approval flow and the
  tests, and leaves out the real saved-search URLs.

## Licence

[MIT](LICENSE), copyright (c) 2026 Thomas Amner.
