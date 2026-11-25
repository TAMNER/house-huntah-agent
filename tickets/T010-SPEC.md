# Spec: Notification, review & approval workflow

**Triage:** `ready-for-agent` · **Ticket:** [T010](T010-broadcast-evidence.md) ·
**Confirmed:** 2026-07-31 (grilling session) · **Blocks:** T007 go-live

## Problem Statement

When the pipeline queues a property, Thomas gets a one-line notification with
no supporting evidence. To decide, he has to be at the machine, dig through
chat history or raw JSON for the assessment reasoning, and his three housemates
— whom the property will also house — see nothing until they think to open the
dashboard. Decisions are the slowest link in a system whose success metric is
listing-live → viewing request ≤ 3 hours.

## Solution

Every queued property broadcasts to a Telegram group all four housemates sit
in: a bounded, evidence-rich summary with the listing link and dashboard link.
Thomas reviews from his phone, then issues the decision by typing in the
Claude chat (reachable from his phone via Remote Control): "approve X" or
"reject X: reason". Approval flows straight into the enquiry: the agent
prepares the form, Thomas types "send" as the per-submission confirm, and the
call pack lands back in Telegram. Reasoning that doesn't fit the message is
one tap deep on the dashboard via expandable evidence per card. Telegram
carries information out; authority only ever travels through the Claude chat.

## User Stories

1. As the deciding tenant, I want each new candidate pushed to me with its evidence summary, so that I can decide from my phone without hunting for reasoning
2. As the deciding tenant, I want the listing link embedded in the notification, so that I can review photos and description in one tap
3. As the deciding tenant, I want the candidate's score and its confirm-at-viewing flags in the message, so that I know what the pipeline could and couldn't verify
4. As the deciding tenant, I want to approve or reject by typing a short message from my phone, so that decisions happen wherever I am
5. As the deciding tenant, I want my rejection reasons stored verbatim, so that scoring calibration learns my actual taste
6. As the deciding tenant, I want approval to trigger form preparation immediately, so that the only remaining human step is my "send"
7. As the deciding tenant, I want the agent's phone number and a call script posted to Telegram after submission, so that I can ring the agent from the same screen I read the news on
8. As the deciding tenant, I want re-nudges about my pending decisions sent privately, so that I'm not publicly nagged in front of my housemates
9. As a housemate, I want new candidates to appear in our shared group the moment they queue, so that I see what we might rent without asking Thomas
10. As a housemate, I want the daily summary in the group, so that I know the hunt is alive even on quiet days
11. As a housemate, I want milestone updates (enquiry sent, viewing booked) in the group, so that I can plan to attend viewings
12. As a housemate, I want each dashboard card to unfold its assessment evidence, so that I understand why something scored well or died without interrogating Thomas
13. As the household, we want decision authority restricted to the Claude chat, so that a lost phone or leaked bot token cannot submit forms in our name
14. As the operator, I want the group feed to fall back to the private chat until the group exists, so that notifications never silently vanish mid-setup
15. As the operator, I want the legacy single-chat-id secrets shape to keep working, so that the upgrade cannot break the live channel

## Implementation Decisions

- **Telegram is broadcast-only; inline buttons are consciously dropped.** With
  no webhook server, button callbacks queue until the next hourly poll (~60
  min), while a Claude-chat reply is processed instantly and may legally carry
  the submission confirm. The entire receiving side (getUpdates polling,
  offset state, callback authentication) is cancelled scope. Do not re-propose.
- **Command channel:** the Claude chat, reachable from Thomas's phone via
  Remote Control (pairing is now an operational requirement, recorded in SPEC
  §9). Command vocabulary: "approve <property>", "reject <property>: <reason>",
  "send". Submission remains per-action confirmed; nothing submits headless.
- **Routing:** the notifier takes a target — `feed` (housemates' group:
  candidates, daily summaries, milestones) or `thomas` (private: re-nudges,
  operational warnings). Default is private. Feed falls back to private while
  no group id exists.
- **Secrets shape:** `telegram.chat_ids: {feed, thomas}`, with the legacy
  `telegram.chat_id` still honoured as the private id. Secrets stay gitignored;
  Thomas edits them himself.
- **Candidate message format** (~7 lines, composed by the run session from the
  stored record): price + address + score · hard facts (availability, beds/
  baths, size, furnishing) · top positives · confirm-at-viewing flags · listing
  and dashboard links · "→ Thomas decides in Claude" footer. Full evidence
  never leaves the store record.
- **Dashboard evidence:** each card gains a collapsed details section holding
  the per-rule evidence notes and score breakdown. Rejected rows keep their
  one-line reasons.
- The run skill's notify section documents format, routing, and the in-chat
  decision flow; SPEC §5 reflects the same.

## Testing Decisions

- Tests observe **only through the established CLI seams** with scratch data
  dirs and dry-run modes — never network calls, never internal functions.
  A good test here asserts what a housemate or Thomas would observe: which
  chat id a message routes to, what a dashboard card reveals when unfolded.
- **notify seam** (routing already covered, 7 tests): feed → group id;
  thomas → private id; feed without group id → private; legacy shape intact;
  token never printed.
- **dashboard seam**: a record carrying evidence renders it inside a
  collapsible details element; records without evidence render no empty shell;
  existing section/staleness assertions stay green.
- Prior art: `scripts/*.test.mjs` — node:test, spawnSync against the CLI,
  expected values typed from SPEC literals, red-before-green per slice.

## Out of Scope

- Any Telegram receiving machinery (buttons, polling, webhooks) — cancelled by
  decision, not deferred
- Housemate decision authority (they remain read-only by SPEC §8 decision)
- Faster-than-hourly candidate latency (a T007 cadence question)
- Photo/floorplan attachments in Telegram messages (links suffice; revisit
  only if phone review proves insufficient)
- Post-viewing application workflow (future tickets)

## Further Notes

- Thomas's setup items, which gate acceptance: create the group, add the bot,
  insert the group chat id into secrets himself, pair Remote Control. The
  first phone-typed decision in the Claude chat is the proof of the whole loop.
- The routing implementation and its tests landed during the grilling
  follow-through and are green; the dashboard evidence block and skill/SPEC
  text are the remaining build.
