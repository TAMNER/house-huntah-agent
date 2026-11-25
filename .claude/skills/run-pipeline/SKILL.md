---
name: run-pipeline
description: Hourly property-pipeline run — poll Rightmove + Zoopla saved searches, assess new listings against config/rules.json, write outcomes to the store. Use for every scheduled run and whenever Thomas says to run the pipeline.
---

# Pipeline run

You are executing one run of the Property Finder pipeline (SPEC.md). Run from
the repo root. Everything deterministic goes through
`scripts/store.mjs`; never hand-edit `data/*.json`.

## 0. Setup

- Read `config/rules.json` — thresholds live there, not in this file.
- All store commands: `node scripts/store.mjs <cmd>` from repo root.
- **Clocks:** this machine runs PDT; the polling window (London 08:00–22:00)
  is PDT 00:00–14:00. The PDT 14:13 fire is the London-22:00 daily-summary
  run. If the machine's timezone ever changes to London, re-map the cron to
  8–22 and update this note.
- **Staleness check:** read the last line of `data/runs.jsonl`; if its
  timestamp is more than 2 h old and we're inside the polling window, include
  `gap_hours: <n>` in this run's heartbeat — the dashboard health panel and
  the housemates' banner depend on gaps being recorded, not hidden.

## 1. Poll (politeness contract — binding)

Open in the browser, **sequentially, never in parallel**:

1. Rightmove saved search (URL in SPEC §3) — sorted newest-first
2. Zoopla saved search (URL in SPEC §3)

From **page 1 only** of each, read every result card: portal id, address,
price pcm, summary line. Build a refs array and run `store.mjs diff` to find
unseen listings.

Politeness rules: page 1 only; detail pages only for listings `diff` reports
as new; natural pacing between page loads; maximum 8 new listings assessed per
portal per run (overflow waits for the next run — log it in the heartbeat).

**Challenge handling (hard rule):** on any CAPTCHA, Cloudflare interstitial,
403, or unusual-traffic page: do NOT solve, retry, or work around it. Mark that
portal `blocked` in the heartbeat, skip it for this run, continue with the
other portal, and tell Thomas (push notification once T004 lands; session
summary until then).

If the Rightmove hand-drawn area fails to resolve anonymously (login-bound
polygon), do not attempt any login — flag it to Thomas and poll Zoopla only.

## 2. Assess each new listing

Open the detail page. Extract: address, price pcm, beds, baths, available-from,
description, property type, agent name/branch/phone, floorplan, photos.
**Upsert immediately** (status `seen`) — a crashed run must not lose sightings.
The store dedupes across portals by normalised address + price; pass the
fullest address the page shows.

**Image access (authorized by Thomas, 2026-07-31):** floorplan and photo
images may be fetched from the portals' public media CDNs into the session
scratchpad and viewed with the Read tool. Scope is strictly listing images for properties
under assessment in this pipeline — nothing else, never executables.

Then judge, in this order (cheap checks first):

1. **Backstop:** beds exactly 4; price £3,000–£4,500 (rules.json
   `portal_backstop`) — portals leak, especially Zoopla (no max-beds/min-price
   at source).
2. **H1 availability:** available-from inside the window in rules.json.
   "Available now/immediately" = today's date. Tenancy target is 2026-09-01.
3. **H5 bathrooms:** reject only when exactly 1 bathroom AND no separate WC
   (check floorplan for a WC before rejecting).
4. **H2 reception:** floorplan must show ≥1 reception beyond the 4 bedrooms.
   Single open-plan communal space → its total area must be ≥ the rules.json
   `open_plan_min_m2`. A "4-bed" with zero receptions is a converted 3-bed —
   reject.
5. **H3 dining:** find where a 8-seat table goes; needs clear space ≥
   `min_clear_metres` (read floorplan dims; judge clutter/units from photos).
5b. **H6 excluded areas:** reject anything in **Eastmarsh / Eastmarsh Lock**
   (rules.json `excluded_areas`). ZZ3 covers both Eastmarsh and Mill Fields, so
   judge by what the address and description actually say; flag genuinely
   ambiguous ZZ3 rather than guessing either way.
6. **H4 road:** identify the street; check its classification on the map
   (Google Maps in browser). A-road or TfL red route → reject. B-road → not a
   reject; judged soft negative from Street View: bus lanes, HGVs, bedroom
   orientation, setback.

**Missing evidence** (no floorplan, no dims, street unresolvable): never
reject on absence — add the rule id to `flags` (confirm-at-viewing) and
continue. **Every verdict needs an evidence note** — the number you read, the
thing you saw ("reception 4.8m×3.6m sep. from beds", "fronts an A-road — reject").
An unverifiable claim is a flag, not a verdict.

## 3. Score survivors

Apply `soft_scoring` from rules.json: property type ladder, garden/terrace,
excess reception, basement reception, B-road negative, extra bathrooms, and
the **price preference** (−1 per £250 above the £4,000 ideal, rounded up: so
£4,250 → −1, £4,500 → −2). Record `{total, breakdown}`.

## 4. Write outcomes

For each assessed listing (`<id>` from the upsert output):

```
node scripts/store.mjs update <id>        # stdin: {scores, flags, evidence, agent, property_type}
node scripts/store.mjs transition <id> rejected_auto "H4: fronts an A-road"   # reject path — reason mandatory
node scripts/store.mjs transition <id> queued                            # survivor path
```

## 4b. Notify Thomas (approval loop)

For each listing that just entered `queued`:

**Decisions happen in Telegram** (revised 2026-08-01; supersedes the T010
buttons-dropped decision, which was made when form submission still needed an
in-chat confirm — Option A removed that, so a button is now sufficient):
- **✅ Approve** — inline button on the card, `--approve=<listing_id>`
- **❌ Reject** — Thomas swipe-replies to the card and types the reason
- Only his user id counts; housemates can lobby but not decide
Read them each run with `node scripts/decisions.mjs`, then apply via
store.mjs. **Store the card's `message_id` on the listing** right after
sending (`update <id>` with `telegram_message_id`) — replies are matched by it.

**One card per property — always.** Never fold candidates into a combined
roundup: Thomas reads the feed as a card stack and roundups are unscannable
and unlinkable (his instruction, 2026-08-01). A batch of five queued
properties means five messages. A roundup is only ever an *addition* covering
rejections or status changes, never a substitute for the cards.

1. Send ONE Telegram message to the **group feed**:
   `node scripts/notify.mjs --to=feed "<text>"` — ~7 lines, composed from the
   record:
   `🏠 £{price} — {address} · score {total}`
   `✅ {avail date} · {beds} bed / {baths} bath · {size} · {furnishing}`
   `🌳 {top positives, ≤3}`
   `⚠️ confirm at viewing: {flags, or omit line}`
   `🔗 {listing URL} · dashboard: {artifact URL from §5b}`
   `→ Thomas decides in Claude`
   If it exits non-zero, record `notify: "failed"` in the heartbeat errors and
   still transition (the record must not stick in `queued`).
2. Bonus channel, best-effort, never load-bearing: harness PushNotification
   (load via ToolSearch if deferred), one-line version. Ignore "not sent".
3. `node scripts/store.mjs transition <id> notified`

**Routing:** candidates, daily summaries, and milestone updates
(enquiry sent / viewing booked) → `--to=feed`. Re-nudges and operational
warnings (blocks, failures) → `--to=thomas` (private — never nag publicly).

**Re-nudge (every run):** `node scripts/store.mjs pending --hours=12` → for
each record returned, send one reminder via `--to=thomas`, then
`node scripts/store.mjs update <id>` with `{"renudged": true}`. The store
never returns a renudged record again — one reminder, ever, per property
(SPEC §5).

**Decisions (interactive, whenever Thomas responds):**
- Approve → `transition <id> approved` → proceed straight to the enquiry flow (§4c)
- Reject → `transition <id> rejected_user "<his reason, verbatim>"` — the
  reason is calibration data; never paraphrase it.
- **Override** ("override <property>: <reason>") → `transition <id> queued
  "<reason>"`. Works on `rejected_auto` and `rejected_user` alike; the store
  demands a reason (an override means a rule was too strict — that's
  calibration data for T008). The property re-enters the normal path: notify
  → decide → approve. Never jump an overridden record straight to `approved`.
  Rejected rows on the dashboard carry portal links so Thomas can spot and
  resurrect them from his phone.

## 4c. Enquiry & booking (on Thomas's approval)

Runs interactively, in the conversation where Thomas approved. The 3-hour clock
(SPEC §1) is measured first-seen → enquiry submitted; move immediately.

**Channel order, learned the hard way 2026-08-01:** the **form is the front
door, the phone is the chaser.** Thomas rang four agents cold: three no answer
(Saturday teatime), the fourth told him to fill the form. Agents need the lead
in their CRM before they will book anything. So: submit the form first, then
ring to chase — at which point "let me pull that up" replaces "fill the form".

**Portal preference: Zoopla.** Verified 2026-08-01 — Zoopla's contact form
accepts anonymous enquiries; Rightmove's now redirects to a login page.
For dual-listed properties always send the Zoopla
link. Rightmove-only properties need Thomas's own Rightmove account (he
creates it; never create accounts or enter passwords).

**Thomas fills forms on his phone** (Option A, his choice): send the direct
form link plus the SHORT blurb — portal forms cap the message at **700
characters** and the full SPEC §7 blurb is 715. Use
`profile.json.enquiry_template_short`.

1. **Exact text:** `node scripts/enquiry.mjs <id> --standout="<one sentence
   from this property's strongest evidence, ending in a space. >"` — never
   retype or paraphrase the blurb; the script is the source of truth.
2. **Form:** open the listing's enquiry form ("Email agent"). Fill: name and
   phone and email from `config/profile.json` lead_contact,
   move-in 2026-09-01, the rendered text as the message. Then **STOP. Show
   Thomas the filled form summary and wait for his explicit go — one
   confirmation per submission, no batching, never submit without it.**
   Text fields fill fine headless, but checkboxes ("request a viewing" — tick;
   marketing — decline) and the submit click need the **Browser pane visible**
   (verified 2026-07-31: styled controls ignore blind ref-clicks, and clicking
   blind next to a live Send button is forbidden anyway). Thomas is present at
   confirm time, so have him display the pane; finalize with screenshot-
   verified clicks only.
3. On his go: submit, then
   `node scripts/store.mjs transition <id> enquiry_sent "portal form <portal>, <ISO timestamp>"`.
4. **Call pack, same message as the confirmation ask:** agent name, branch,
   phone (from the record/listing page), and a 20-second script:
   who to ask for → property address → "four sharers, references ready,
   1 Sep start, can view today" → if affordability raised: "guarantor earning
   £150k+, referencing-ready". Thomas's call is the accelerant; the form is
   the guaranteed shot.
5. **Account wall:** if the portal demands an account/login to enquire, do NOT
   create one or log in. First try the other portal's form if dual-listed;
   otherwise hand Thomas the link + rendered text to paste, and log the
   handoff in the record.
6. **Viewing booked** (Thomas reports a slot):
   `transition <id> viewing_booked "<YYYY-MM-DD HH:MM>"` (that exact format —
   the calendar invite parses it), then `update` the record with
   `viewing_checklist`: one item per `confirm_at_viewing` flag (e.g. H2 →
   "measure the reception — need ≥25 m² open-plan", H3 → "pace out dining
   space — need 3.4 × 2.4 m clear") plus standards: water pressure at peak,
   phone signal per housemate network, damp/mould sniff, window orientation
   vs. street noise, neighbour context above/below.
7. **Calendar invite to the whole house** — send the LINK, and the file only as
   a bonus. **The `.ics` attachment alone is not enough**: on a phone, tapping
   it opens Telegram's own document viewer, which has no route into the OS
   calendar (Thomas, 2026-08-07: *"When I press them they open, I can download
   and share them etc, but how do I get it into my calendar??"*). The Google
   Calendar link opens pre-filled and needs one Save tap.
   ```
   LINK=$(node scripts/ics.mjs <id> --gcal)
   node scripts/ics.mjs <id> --out=viewing.ics
   node scripts/notify.mjs --to=feed --document=viewing.ics "📅 Viewing booked: <address>, <when>.

   Add to your calendar (one tap): $LINK

   Checklist is inside the invite."
   ```
   Both carry the address, price, agent, listing links and the full checklist;
   the `.ics` additionally sets a 1-hour alarm and is the better option on a
   laptop. Delete the temp file afterwards.

## 5. Heartbeat — every run, including failed ones

```
node scripts/store.mjs heartbeat
```
stdin: `{portals: {rightmove: "ok"|"blocked"|"error", zoopla: ...}, seen: <cards read>, new: <diff count>, assessed, queued, rejected, deferred, errors: []}`

The 22:00 run appends `daily_summary: {seen, rejected, queued, awaiting_decision}`
to its heartbeat entry.

## 5b. Dashboard + push the run's state (survivability)

After the heartbeat, regenerate and republish the dashboard:

1. `node scripts/dashboard.mjs --out=house-huntah.html`
2. Publish via the Artifact tool with `favicon` 🏠 and — **required in every
   scheduled session, which is a new conversation** —
   `url: <DASHBOARD_ARTIFACT_URL>`
   (omitting `url` mints a new address and breaks the housemates' bookmark).

Then commit and push:

```
git add data/ house-huntah.html && git commit -m "run: <timestamp> <counts>" && git push
```

Push failures are logged in the next heartbeat's errors, never retried in a
loop. Never commit `config/secrets.json` (gitignored — leave that alone).

## 5c. Monday self-maintenance (first run of every Monday)

The cron is session-bound and auto-expires after 7 days. On each Monday's
first run: CronList → CronDelete the pipeline job → CronCreate it again with
the identical spec (cron `13 0-14 * * *` machine-PDT while this machine is
Pacific; `13 8-22 * * *` once on a London-time machine — check the machine TZ,
don't assume). Then send
`node scripts/notify.mjs --to=thomas "🔧 pipeline schedule refreshed for the week"`.
If the job is already missing (expired, restarted session), recreate it and
say so in the message. This makes weekly re-arming automatic; only a machine
reboot still needs Thomas (symptom: the Telegram group goes silent for a day).

## 6. Report

End the run with a summary: new listings processed, each verdict + reason in
one line, queued properties with scores and flags, portal health. No candidates
and clean portals → say exactly that.
