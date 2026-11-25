import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const NOTIFY = join(import.meta.dirname, "notify.mjs");
const TOKEN = "999000111:AAtestTokenNotRealButSecretShaped";

function secretsFile() {
  const dir = mkdtempSync(join(tmpdir(), "pf-notify-"));
  const path = join(dir, "secrets.json");
  writeFileSync(path, JSON.stringify({ telegram: { bot_token: TOKEN, chat_id: "12345678" } }));
  return path;
}

function run(args, stdin) {
  const res = spawnSync(process.execPath, [NOTIFY, ...args], { input: stdin, encoding: "utf8" });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

test("dry-run prints chat id and text, never the token", () => {
  const r = run([`--secrets=${secretsFile()}`, "--dry-run", "🏠 £4,250 — 14 Larkspur Road ZZ4 · score 5"]);
  assert.equal(r.status, 0, `dry-run failed: ${r.stderr}`);
  const out = JSON.parse(r.stdout);
  assert.equal(out.dry_run, true);
  assert.equal(out.chat_id, "12345678");
  assert.equal(out.text, "🏠 £4,250 — 14 Larkspur Road ZZ4 · score 5");
  assert.ok(!r.stdout.includes(TOKEN), "token must never appear in output");
  assert.ok(!r.stderr.includes(TOKEN), "token must never appear in stderr");
});

test("message can arrive on stdin", () => {
  const r = run([`--secrets=${secretsFile()}`, "--dry-run"], "multi\nline message");
  assert.equal(r.status, 0, `stdin dry-run failed: ${r.stderr}`);
  assert.equal(JSON.parse(r.stdout).text, "multi\nline message");
});

function secretsWithFeed() {
  const dir = mkdtempSync(join(tmpdir(), "pf-notify-"));
  const path = join(dir, "secrets.json");
  writeFileSync(
    path,
    JSON.stringify({ telegram: { bot_token: TOKEN, chat_ids: { feed: "-100999", thomas: "12345678" } } })
  );
  return path;
}

test("--to=feed routes to the group chat id", () => {
  const r = run([`--secrets=${secretsWithFeed()}`, "--dry-run", "--to=feed", "new candidate"]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).chat_id, "-100999");
});

test("--to=thomas routes to the private chat id under the new shape", () => {
  const r = run([`--secrets=${secretsWithFeed()}`, "--dry-run", "--to=thomas", "re-nudge"]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).chat_id, "12345678");
});

test("--to=feed falls back to the private chat when no feed id exists (legacy shape)", () => {
  const r = run([`--secrets=${secretsFile()}`, "--dry-run", "--to=feed", "new candidate"]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).chat_id, "12345678");
});

test("--approve=<id> attaches an approve button carrying the listing id", () => {
  const r = run([`--secrets=${secretsFile()}`, "--dry-run", "--to=feed", "--approve=l011", "card text"]);
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  const button = out.reply_markup.inline_keyboard[0][0];
  assert.equal(button.callback_data, "approve:l011");
  assert.match(button.text, /Approve/i);
});

test("no button unless asked for", () => {
  const r = run([`--secrets=${secretsFile()}`, "--dry-run", "plain text"]);
  assert.equal(JSON.parse(r.stdout).reply_markup, undefined);
});

test("--document dry-run reports the attachment without sending", () => {
  const dir = mkdtempSync(join(tmpdir(), "pf-notify-doc-"));
  const doc = join(dir, "viewing.ics");
  writeFileSync(doc, "BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n");
  const r = run([`--secrets=${secretsWithFeed()}`, "--dry-run", "--to=feed", `--document=${doc}`, "Viewing booked"]);
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.chat_id, "-100999");
  assert.equal(out.text, "Viewing booked");
  assert.match(out.document, /viewing\.ics$/, "attachment reported");
});

test("--document with a missing file fails non-zero", () => {
  const r = run([`--secrets=${secretsFile()}`, "--dry-run", "--document=C:/nope/absent.ics", "hi"]);
  assert.notEqual(r.status, 0);
});

test("missing secrets file fails non-zero with a pointer to the example", () => {
  const r = run(["--secrets=C:/nope/absent.json", "--dry-run", "hi"]);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /secrets\.example\.json/);
});

test("empty message fails non-zero", () => {
  const r = run([`--secrets=${secretsFile()}`, "--dry-run"], "");
  assert.notEqual(r.status, 0);
});
