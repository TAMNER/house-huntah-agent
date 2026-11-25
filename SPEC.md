# Property Finder — Specification

**Status:** Confirmed 2026-07-31 after grilling session. This document is the source of truth.
Changes to rules or workflow must be reflected here first.

> **Public copy.** All people, contact details, incomes, street names, areas, agents and
> listings in this repository are invented. Area names (Kingsmere, Eastmarsh, Mill Fields,
> Parkgate, Highfield) and `ZZ` postcodes are fictional stand-ins for the real search area.
> The saved-search URLs are placeholders.

## 1. Goal

Find and secure a 4-bed rental in London for four housemates, tenancy starting
**1 September 2026**. Semi-automated pipeline: portals are polled, listings are
auto-assessed against agreed rules, survivors go to Thomas for approval, approved
properties get a viewing enquiry within the window.

**Primary metric:** listing-live → viewing request sent **≤ 3 hours** (during
polling hours), gated by Thomas's approval.

## 2. People

| Person | Role | Occupation / income |
|---|---|---|
| Thomas Marsh (operator, sole approver) | Runs the system, approves candidates, makes calls | Financial analyst on a planned career break, studying + job-searching, savings; **guarantor £150k+/yr** |
| Alex Moreno | Housemate (dashboard read-only) | Staff nurse, £35k |
| Sam Okafor | Housemate (dashboard read-only) | Graphic designer, £40k |
| Jamie Clarke | Housemate (dashboard read-only) | Chef, £30k |

- Lead contact for enquiries: **Thomas Marsh, +44 7700 900123, thomas.marsh@example.com**
- Employed income £105k ⇒ passes 30× affordability up to ~£3,500 pcm; above that
  the **guarantor is load-bearing**. Career break is disclosed up-front in every enquiry.
- References ready. No pets. All non-smokers. All lived together before; currently
  in/bordering Kingsmere.

## 3. Sources

Two saved searches, polled directly in the browser (no email ingestion):

- **Rightmove** (hand-drawn area, exactly 4 beds, £3,000–£4,500 pcm, no retirement,
  no let-agreed, sorted newest-first).
  **⚠ Highfield NOT yet added here — Thomas must redraw it himself.**
  The area is a `USERDEFINEDAREA` polygon saved server-side against his
  Rightmove account; it cannot be edited from a URL the way the Zoopla
  `polyenc` can. To match the 2026-08-07 Zoopla extension, redraw the
  western edge out to take in Highfield, keeping the northern edge south of
  Parkgate station. Until then the two portals cover different areas and
  Rightmove is the narrower of the two.
  `<RIGHTMOVE_SAVED_SEARCH_URL>` (find.html with the saved polygon id,
  `minBedrooms=4&maxBedrooms=4&minPrice=3000&maxPrice=4500`, newest-first,
  let-agreed and retirement excluded)
- **Zoopla** (Kingsmere borough polygon; Parkgate corner trimmed on
  2026-07-31 after Thomas rejected a listing as too close to Parkgate.
  **Rewritten 2026-08-01 on Thomas's instruction**: `added=7_days` removed — it
  had been limiting the pipeline to a rolling week of Zoopla stock, 13 results
  instead of 40 — and the two long-standing gaps closed with `beds_max=4` and
  `price_min=3000`):
  **Eastern edge cut on 2026-08-01** to drop Eastmarsh (Thomas: "not allowing
  houses in Eastmarsh"); Mill Fields is retained. Verified: 40 results → 28,
  no Eastmarsh addresses remaining.
  **Highfield added 2026-08-07** on Thomas's instruction after a property
  he had viewed and liked turned out to sit ~280 m *west* of the polygon's
  edge. The 2026-07-31 Parkgate trim had pulled the western boundary in at
  that latitude, which excluded Highfield as a side effect. The boundary now
  bulges west across Highfield, then snaps back east further north so the
  Parkgate exclusion still holds.
  Verified by point-in-polygon before use: the viewed property **in**,
  Highfield station **in**, the earlier Parkgate rejection **out**, Parkgate
  station **out**. Live check: 21 → 22 results, gaining the viewed property
  and losing nothing.
  `<ZOOPLA_SAVED_SEARCH_URL>` (to-rent search with
  `beds_min=4&beds_max=4&price_min=3000&price_max=4500&price_frequency=per_month`,
  `available_from=3months`, retirement homes excluded, and the boundary as
  `polyenc` parameters)
  - Returns ~40 results across 2 pages. Runs poll page 1 only (politeness);
    page 2 is T008 full-backfill work.

Duplicate listings across portals are merged by address + price.

## 4. Rules

### 4.1 Hard rejects (automatic, always logged with reason)

| # | Rule | How checked |
|---|---|---|
| H1 | Available-from date outside **15 Aug – 30 Sep 2026** | Listing details |
| H2 | No reception room beyond the 4 bedrooms; if the only communal space is open-plan, it must be **≥ 25 m²** | Floorplan |
| H3 | Dining space < **3.4 m × 2.4 m clear** (seats 8 for dinner) | Floorplan dimensions + photo layout |
| H4 | Property fronts an **A-road or TfL red route** | Street name → road classification → Street View confirm |
| H5 | **1 bathroom and no separate WC** (4 adults) | Listing bathroom count / floorplan |
| H6 | Property is in **Eastmarsh** — added 2026-08-01 after Thomas rejected a house there: "too far east. not allowing houses in Eastmarsh" | Address/description names Eastmarsh or Eastmarsh Lock. Note the ZZ3 district spans both Eastmarsh and Mill Fields — flag genuinely ambiguous ZZ3 addresses rather than guessing. **Better fix pending: trim the polygon's eastern edge, as was done for Parkgate.** |
| — | Exactly 4 bedrooms, £3,000–£4,500 pcm (backstop for portal filter gaps) | Listing details |

**Missing-evidence policy (applies to every rule):** if the evidence isn't
available (no floorplan, no dimensions, street unknown), the property **survives**
and carries a **"confirm at viewing"** flag naming the unverified rule. Never
auto-reject on absence of evidence.

### 4.2 Soft scoring (ranks survivors for the approval queue)

- **Party proxy:**
  - Property type: house > maisonette (own entrance) > conversion flat >
    purpose-built flat — purpose-built is a **mild** negative
  - Private garden / substantial terrace: **mildly** positive — downgraded
    2026-08-07 (Thomas: "garden isn't make or break. Adjust the priority
    there"), after a viewed flat with communal gardens only beat garden-
    carrying candidates on the things that actually mattered
  - Communal space beyond the 25 m² floor; rooms that flow: positive
  - Lower-ground / basement reception: positive
- **B-road frontage:** judged soft negative from Street View (bus lanes, HGV
  traffic, bedroom orientation, setback)
- 2+ bathrooms beyond the H5 floor: positive
- Council block: explicitly a **non-factor** (dropped)
- Furnishing: **non-factor** (indifferent)

User rejection reasons are logged and folded back into scoring over time.

## 5. Pipeline

Hourly scheduled run on this machine, **08:00–22:00, 7 days/week**:

1. Open both saved-search URLs (newest-first), diff against `data/listings.json`
2. For each new listing: open detail page, pull price/beds/baths/available-from/
   description, floorplan, photos; map + Street View for road checks
3. Apply hard rejects → log with reason. Apply scoring to survivors
4. Survivor → status `queued` → **Telegram broadcast to the housemates' group
   feed** (~7 lines: price/address/score, hard facts, top positives, flags,
   listing + dashboard links). Telegram is **broadcast-only — buttons
   consciously dropped** (T010 spec: callbacks would wait for the next hourly
   poll and can never carry the submission confirm). Decisions travel the
   other channel: Thomas types "approve X" / "reject X: reason" / "send" in
   the Claude chat, from his phone via Remote Control. Re-nudges go to his
   private chat, never the group. Secrets (bot token, chat ids) in gitignored
   `config/secrets.json`; harness push kept as best-effort bonus.
5. One re-nudge if unanswered after **12 h**. Never more.
6. 22:00 run writes a daily summary line (seen / rejected / queued / awaiting)
   — silence must mean "no candidates", never "pipeline broken"

**Image access:** Thomas authorized (2026-07-31) fetching listing floorplan/photo
images from the portals' public media CDNs into the session scratchpad for
assessment viewing — scope limited to listing images of properties under
assessment; nothing executable.

**Politeness & blocking:** human-scale traffic only — jittered intervals, detail
pages only for new listings, daytime polling. On any CAPTCHA/challenge: stop,
flag Thomas, never solve or evade. Temporary block on one portal → lean on the
other while it cools.

## 6. Approval & booking

**Revised 2026-08-01 after live evidence.** Decisions now happen in Telegram
(✅ Approve button; reject = swipe-reply with the reason; locked to Thomas's
user id). The **form is the front door and the phone is the chaser** — Thomas
rang four agents cold and got three no-answers plus one "fill in the form",
because agents need the lead in their CRM first. Zoopla forms accept anonymous
enquiries; Rightmove's now demand an account. Portal forms cap messages at 700
characters, so `enquiry_template_short` (466) is used, not the §7 blurb (715).
Thomas submits forms himself on his phone with autofill — Claude never
submits without an explicit per-submission confirm, and that constraint is
what makes his tap the design rather than an inconvenience.


1. Thomas approves or rejects (with one-word reason) each queued property in-session
2. On approval: fill the portal enquiry form with the standard blurb (§7),
   **each submission individually confirmed by Thomas** before sending
3. Hand Thomas the agent's name, branch, direct phone number, and a 20-second
   call script — his call is the accelerant; the form is the guaranteed shot
4. Log enquiry time, channel, agent response; track through viewing → application

Claude never: makes calls, sends anything without per-action approval, enters
IDs/bank details/credentials anywhere, or solves CAPTCHAs.

## 7. Standard enquiry blurb (signed off 2026-07-31)

> Hi — we're a group of four friends looking to rent from **1 September**. We've
> all lived together before and are currently in/around Kingsmere, so we know and
> love the area and have friends nearby. Three of us are working professionals
> (a staff nurse, a freelance graphic designer, and one working in hospitality); the
> fourth is a financial analyst returning from a planned career break, currently
> studying and interviewing, with savings and a **UK guarantor earning £150k+**
> ready to cover referencing. References available immediately, no pets, all
> non-smokers. We're considerate, house-proud, keen cooks, and looking for a
> long-term home. We can view at short notice — same day if needed.
> — Thomas Marsh, +44 7700 900123

Tailored per property (address, standout feature) but the facts above are fixed.

## 8. Data & dashboard

- **`data/listings.json`** — every property ever seen. Lifecycle:
  `seen → assessed → rejected_auto(reason) | queued → notified → approved →
  enquiry_sent → viewing_booked → viewing_done → applied` (plus
  `rejected_user(reason)`, `lost_let_agreed`, `withdrawn`). Each record: portal id(s),
  URL(s), address, price, beds/baths, available-from, scores, flags, evidence
  notes, timestamps per transition.
- **`data/runs.jsonl`** — one heartbeat line per run: timestamp, portal statuses,
  counts, errors.
- **Dashboard** — static HTML regenerated each run, published as an Artifact at a
  stable URL, shared read-only with Alex, Sam and Jamie. Shows: approval queue,
  shortlist with scores/photos, viewing schedule, pipeline stats/heartbeat, and
  the rejected pile with reasons.
- Repo is git-versioned; data changes committed by the pipeline and **pushed
  to a private GitHub remote after every run** (push-per-run) — a dead machine
  loses at most one run's state. README documents cold-start on a new machine.

## 9. Known limits (accepted)

- Machine must be on and awake 08:00–22:00 — it is the sole artery (no email channel)
- **No healthcheck / dead-man switch — consciously dropped (Thomas, 2026-07-31).**
  The dashboard staleness banner is the only detection net; if the machine dies
  while nobody checks the dashboard, nothing alerts anyone. Do not add one
  without changing this SPEC.
- Notifications: Telegram broadcast-only (group feed + private nudges, secrets
  local-only), harness push as bonus. **Remote Control pairing is an
  operational requirement** — it is how Thomas's phone reaches the Claude chat
  to decide and to confirm submissions.
- Floorplan reading is judgment, not measurement — hence the confirm-at-viewing flags
- Portal challenges are handled by backing off, never evasion

## 10. Build plan

1. ~~Spec (this document)~~
2. Repo scaffolding: `data/`, config (rules as machine-usable JSON), enquiry template
3. Pipeline skill: poll → diff → assess → notify, with heartbeat logging
4. Dashboard generator + first Artifact publish
5. Scheduled task: hourly 08:00–22:00
6. Live shakedown run against today's listings; tune with Thomas
