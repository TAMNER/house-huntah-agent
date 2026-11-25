import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const DECISIONS = join(import.meta.dirname, "decisions.mjs");
const THOMAS = 111222333;
const IMPOSTOR = 999888777;

function scratch() {
  const dir = mkdtempSync(join(tmpdir(), "pf-dec-"));
  writeFileSync(
    join(dir, "secrets.json"),
    JSON.stringify({ telegram: { bot_token: "T:tok", chat_ids: { thomas: String(THOMAS), feed: "-100999" } } })
  );
  // Card message ids previously sent, mapped to listings.
  writeFileSync(
    join(dir, "listings.json"),
    JSON.stringify([
      { id: "l011", address: "1 Example Road", status: "notified", telegram_message_id: 501, history: [] },
      { id: "l013", address: "2 Sample Close", status: "notified", telegram_message_id: 502, history: [] },
    ])
  );
  return dir;
}

function run(dir, updates) {
  writeFileSync(join(dir, "updates.json"), JSON.stringify({ ok: true, result: updates }));
  const res = spawnSync(
    process.execPath,
    [DECISIONS, `--secrets=${join(dir, "secrets.json")}`, `--data-dir=${dir}`, `--updates-file=${join(dir, "updates.json")}`],
    { encoding: "utf8" }
  );
  return { status: res.status, out: res.stdout, err: res.stderr };
}

const approvePress = (id, listing, from = THOMAS) => ({
  update_id: id,
  callback_query: { id: "cb" + id, from: { id: from }, data: `approve:${listing}`, message: { message_id: 500 } },
});
const replyReject = (id, cardMsgId, text, from = THOMAS) => ({
  update_id: id,
  message: { message_id: 900 + id, from: { id: from }, text, reply_to_message: { message_id: cardMsgId } },
});

test("approve button press from Thomas becomes an approve decision", () => {
  const dir = scratch();
  const r = run(dir, [approvePress(10, "l011")]);
  assert.equal(r.status, 0, r.err);
  const out = JSON.parse(r.out);
  assert.deepEqual(out.decisions, [{ listing_id: "l011", action: "approve" }]);
  assert.equal(out.next_offset, 11, "offset advances past the handled update");
});

test("button press from anyone but Thomas is ignored", () => {
  const dir = scratch();
  const r = run(dir, [approvePress(10, "l011", IMPOSTOR)]);
  assert.equal(r.status, 0, r.err);
  const out = JSON.parse(r.out);
  assert.deepEqual(out.decisions, [], "a housemate cannot approve");
  assert.equal(out.ignored, 1);
  assert.equal(out.next_offset, 11, "offset still advances so we don't re-read it forever");
});

test("swipe-reply to a card becomes a rejection carrying the typed reason", () => {
  const dir = scratch();
  const r = run(dir, [replyReject(20, 502, "too far from the pub")]);
  assert.equal(r.status, 0, r.err);
  const out = JSON.parse(r.out);
  assert.deepEqual(out.decisions, [
    { listing_id: "l013", action: "reject", reason: "too far from the pub" },
  ]);
});

test("an approve press produces an ack: stop the spinner and restyle the card", () => {
  const dir = scratch();
  const r = run(dir, [approvePress(50, "l011")]);
  const acks = JSON.parse(r.out).acks;
  assert.equal(acks.length, 1);
  assert.equal(acks[0].callback_query_id, "cb50", "answers the callback so Telegram stops spinning");
  assert.match(acks[0].toast, /approved/i, "confirmation toast on the button itself");
  assert.equal(acks[0].edit.message_id, 501, "edits the card for l011");
  assert.match(acks[0].edit.append, /✅/, "card gains a visible approved marker");
  assert.equal(acks[0].edit.remove_keyboard, true, "button removed so it cannot be pressed twice");
});

test("a swipe-reply rejection also restyles the card", () => {
  const dir = scratch();
  const r = run(dir, [replyReject(60, 502, "feels like a corridor")]);
  const acks = JSON.parse(r.out).acks;
  assert.equal(acks.length, 1);
  assert.equal(acks[0].callback_query_id, null, "no callback to answer for a reply");
  assert.equal(acks[0].edit.message_id, 502);
  assert.match(acks[0].edit.append, /❌/);
  assert.match(acks[0].edit.append, /feels like a corridor/, "the reason is shown on the card");
});

test("a reply to an unknown message is not a decision", () => {
  const dir = scratch();
  const r = run(dir, [replyReject(30, 4242, "what is this")]);
  assert.equal(r.status, 0, r.err);
  assert.deepEqual(JSON.parse(r.out).decisions, []);
});

test("offset persists so the same press is never counted twice", () => {
  const dir = scratch();
  run(dir, [approvePress(40, "l011")]);
  const statePath = join(dir, "telegram-offset.json");
  assert.ok(existsSync(statePath), "offset state written");
  assert.equal(JSON.parse(readFileSync(statePath, "utf8")).offset, 41);

  const again = run(dir, [approvePress(40, "l011")]);
  assert.deepEqual(JSON.parse(again.out).decisions, [], "already-seen update is skipped");
});
