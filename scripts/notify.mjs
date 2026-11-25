#!/usr/bin/env node
// Telegram notifier — primary notification channel (SPEC §5, ticket T009).
// Usage: node notify.mjs [--secrets=PATH] [--dry-run] [message]
//   message via arg or stdin. Secrets: config/secrets.json (see
//   config/secrets.example.json). --dry-run prints the would-be request
//   (token masked, no network) — the test seam.
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
let secretsPath = join(import.meta.dirname, "..", "config", "secrets.json");
let dryRun = false;
let to = "thomas";
let document = null;
let approveId = null;
const rest = [];
for (const a of args) {
  if (a.startsWith("--secrets=")) secretsPath = a.slice("--secrets=".length);
  else if (a === "--dry-run") dryRun = true;
  else if (a.startsWith("--to=")) to = a.slice("--to=".length);
  else if (a.startsWith("--document=")) document = a.slice("--document=".length);
  else if (a.startsWith("--approve=")) approveId = a.slice("--approve=".length);
  else rest.push(a);
}

// An ✅ Approve inline button carrying the listing id. Rejections are swipe-
// replies to the card instead, so the reason survives (decisions.mjs reads both).
const replyMarkup = approveId
  ? { inline_keyboard: [[{ text: "✅ Approve", callback_data: `approve:${approveId}` }]] }
  : undefined;

if (document && !existsSync(document)) {
  console.error(`no such document: ${document}`);
  process.exit(1);
}

if (!existsSync(secretsPath)) {
  console.error(`no secrets file at ${secretsPath} — copy config/secrets.example.json to config/secrets.json and fill it in`);
  process.exit(1);
}
const { telegram } = JSON.parse(readFileSync(secretsPath, "utf8"));
// Routing: feed = housemates' group (falls back to private until it exists);
// thomas = private chat. Legacy telegram.chat_id keeps working as thomas.
const ids = telegram?.chat_ids ?? {};
const chatId =
  to === "feed"
    ? ids.feed ?? ids.thomas ?? telegram?.chat_id
    : ids.thomas ?? telegram?.chat_id;
if (!telegram?.bot_token || !chatId) {
  console.error("secrets file must contain telegram.bot_token and a chat id (chat_ids.thomas or chat_id) — see config/secrets.example.json");
  process.exit(1);
}

const text = rest.length ? rest.join(" ") : readFileSync(0, "utf8").trim();
if (!text) {
  console.error("empty message");
  process.exit(1);
}

if (dryRun) {
  console.log(JSON.stringify({ dry_run: true, to, chat_id: String(chatId), text, ...(document ? { document } : {}), ...(replyMarkup ? { reply_markup: replyMarkup } : {}) }));
  process.exit(0);
}

// A document (e.g. a viewing .ics) goes as sendDocument with the text as caption,
// so every housemate can add the slot from the group chat with one tap.
if (document) {
  const form = new FormData();
  form.append("chat_id", String(chatId));
  form.append("caption", text);
  form.append(
    "document",
    new Blob([readFileSync(document)], { type: "text/calendar" }),
    document.split(/[\\/]/).pop()
  );
  const docRes = await fetch(`https://api.telegram.org/bot${telegram.bot_token}/sendDocument`, {
    method: "POST",
    body: form,
  });
  const docBody = await docRes.json().catch(() => ({}));
  if (!docRes.ok || !docBody.ok) {
    console.error(`telegram sendDocument failed: HTTP ${docRes.status} ${JSON.stringify(docBody.description ?? docBody)}`);
    process.exit(1);
  }
  console.log(JSON.stringify({ sent: true, document: true, message_id: docBody.result?.message_id }));
  process.exit(0);
}

const res = await fetch(`https://api.telegram.org/bot${telegram.bot_token}/sendMessage`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: false, ...(replyMarkup ? { reply_markup: replyMarkup } : {}) }),
});
const body = await res.json().catch(() => ({}));
if (!res.ok || !body.ok) {
  console.error(`telegram send failed: HTTP ${res.status} ${JSON.stringify(body.description ?? body)}`);
  process.exit(1);
}
console.log(JSON.stringify({ sent: true, message_id: body.result?.message_id }));
