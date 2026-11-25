# T010 — Broadcast & evidence surfacing

**Status:** done (2026-07-31) · **Depends on:** T009 ·
**Blocked go-live:** cleared · **Spec:** [T010-SPEC.md](T010-SPEC.md)

## Decisions (grilled and confirmed 2026-07-31 — do not re-litigate)

- **Telegram is broadcast-only. Inline buttons consciously dropped**: with no
  webhook, button callbacks wait for the next hourly poll (~60 min), while a
  reply in the Claude chat is processed instantly and can legally carry the
  submission confirm. The buttons' entire receiving side (getUpdates polling,
  offset state, callback auth) is cancelled scope.
- **Command channel = the Claude chat via Remote Control** (Thomas pairs it):
  "approve X" / "reject X: reason" / "send" typed from his phone.
- **Group feed**: candidates, daily summaries, milestones → housemates' group;
  **re-nudges stay private to Thomas** (a public nagging machine gets muted).
- **Evidence surfaces twice**: bounded ~7-line Telegram candidate message;
  expandable evidence details on dashboard cards. Full notes stay in the store.

## Scope

- `notify.mjs`: `--to=feed|thomas` flag (default thomas); secrets shape
  `telegram.chat_ids: {feed, thomas}` with fallback to legacy
  `telegram.chat_id`; missing feed id falls back to private — nothing breaks
  before the group exists. Test-first.
- `dashboard.mjs`: `<details>` evidence block per card (H-rule notes + score
  breakdown), one tap deep. Test-first.
- Skill §4b: candidate message format (price/score · facts · positives ·
  flags · links · "→ Thomas decides in Claude"), routing rules, in-chat
  decision flow.
- SPEC: §5 notification rewrite, §9 Remote Control as operational requirement.
- Thomas: create the group, add the bot, put the group id in
  `config/secrets.json` himself; pair Remote Control.

## Acceptance

- [x] notify tests green: feed routing, feed→private fallback, legacy shape (7 tests)
- [x] Dashboard renders evidence in a collapsible details block, no empty
      shells; label bug (notified ≠ nudged) caught and fixed; republished to
      the stable artifact URL
- [x] Group live: feed id in secrets, first broadcast landed in the group,
      Thomas confirmed 2026-07-31 (message_id 6)
- [x] SPEC §5/§9 + skill §4b updated; buttons-dropped decision recorded in
      T010-SPEC.md
- [x] Remote Control proven 2026-07-31: Thomas's phone-typed message arrived
      in the Claude chat — the full loop (feed broadcast → phone review →
      in-chat decision) is live end to end
