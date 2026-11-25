#!/usr/bin/env node
// Read Thomas's decisions out of Telegram (ticket T013).
//   ✅ Approve  -> inline-button press, callback_data "approve:<listing_id>"
//   ❌ Reject   -> swipe-reply to the property card; the reply text IS the reason
// Only presses/replies from Thomas's own user id count — housemates can read the
// feed and lobby, but they cannot decide (SPEC §8).
//
// Usage: node decisions.mjs [--secrets=P] [--data-dir=D] [--updates-file=P]
//   --updates-file injects a getUpdates payload instead of calling the API (the
//   test seam). Prints {decisions, next_offset, ignored}; applying them to the
//   store is the caller's job.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { dataDirFrom, loadListings } from "./data.mjs";

const args = process.argv.slice(2);
let secretsPath = join(import.meta.dirname, "..", "config", "secrets.json");
const dataDir = dataDirFrom(process.argv.slice(2));
let updatesFile = null;
for (const a of args) {
  if (a.startsWith("--secrets=")) secretsPath = a.slice("--secrets=".length);
  else if (a.startsWith("--data-dir=")) { /* handled by dataDirFrom */ }
  else if (a.startsWith("--updates-file=")) updatesFile = a.slice("--updates-file=".length);
}

const { telegram } = JSON.parse(readFileSync(secretsPath, "utf8"));
const thomasId = String(telegram?.chat_ids?.thomas ?? telegram?.chat_id ?? "");
if (!thomasId) {
  console.error("no telegram.chat_ids.thomas in secrets - cannot tell who is allowed to decide");
  process.exit(1);
}

const statePath = join(dataDir, "telegram-offset.json");
const offset = existsSync(statePath) ? JSON.parse(readFileSync(statePath, "utf8")).offset ?? 0 : 0;

const listings = loadListings(dataDir);
const byCardMessage = new Map(
  listings.filter((l) => l.telegram_message_id).map((l) => [l.telegram_message_id, l.id])
);

let payload;
if (updatesFile) {
  payload = JSON.parse(readFileSync(updatesFile, "utf8"));
} else {
  const url = `https://api.telegram.org/bot${telegram.bot_token}/getUpdates?timeout=0${offset ? `&offset=${offset}` : ""}`;
  payload = await (await fetch(url)).json();
  if (!payload.ok) {
    console.error(`getUpdates failed: ${JSON.stringify(payload.description ?? payload)}`);
    process.exit(1);
  }
}

const decisions = [];
const acks = [];
let ignored = 0;
let maxUpdateId = offset - 1;
const cardMessageOf = (listingId) =>
  listings.find((l) => l.id === listingId)?.telegram_message_id ?? null;

for (const u of payload.result ?? []) {
  if (u.update_id < offset) continue; // already handled in an earlier read
  maxUpdateId = Math.max(maxUpdateId, u.update_id);

  const cb = u.callback_query;
  if (cb) {
    if (String(cb.from?.id) !== thomasId) { ignored++; continue; }
    const m = /^approve:(.+)$/.exec(cb.data ?? "");
    if (m) {
      decisions.push({ listing_id: m[1], action: "approve" });
      acks.push({
        callback_query_id: cb.id,
        toast: "✅ Approved — enquiry pack coming",
        edit: {
          message_id: cardMessageOf(m[1]) ?? cb.message?.message_id ?? null,
          append: "\n\n✅ APPROVED by Thomas",
          remove_keyboard: true,
        },
      });
    }
    continue;
  }

  const msg = u.message;
  if (msg?.reply_to_message && (msg.text ?? "").trim()) {
    if (String(msg.from?.id) !== thomasId) { ignored++; continue; }
    const listingId = byCardMessage.get(msg.reply_to_message.message_id);
    if (listingId) {
      decisions.push({ listing_id: listingId, action: "reject", reason: msg.text.trim() });
      acks.push({
        callback_query_id: null,
        toast: null,
        edit: {
          message_id: msg.reply_to_message.message_id,
          append: `\n\n❌ REJECTED by Thomas — ${msg.text.trim()}`,
          remove_keyboard: true,
        },
      });
    }
  }
}

const nextOffset = maxUpdateId + 1;
writeFileSync(statePath, JSON.stringify({ offset: nextOffset }, null, 2) + "\n");

// Live mode: answer each callback (Telegram spins forever otherwise) and edit
// the card so it visibly carries the decision. Skipped under --updates-file
// so tests never touch the network.
if (!updatesFile) {
  const api = (m, body) =>
    fetch(`https://api.telegram.org/bot${telegram.bot_token}/${m}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }).then((r) => r.json()).catch((e) => ({ ok: false, description: e.message }));

  for (const a of acks) {
    if (a.callback_query_id) {
      await api("answerCallbackQuery", { callback_query_id: a.callback_query_id, text: a.toast });
    }
    if (a.edit.message_id) {
      const chatId = telegram.chat_ids?.feed ?? telegram.chat_id;
      const original = a.original_text ?? null;
      // Editing text requires resending the whole body, which we don't hold;
      // removing the keyboard and appending via a threaded reply is reliable.
      await api("editMessageReplyMarkup", { chat_id: chatId, message_id: a.edit.message_id, reply_markup: { inline_keyboard: [] } });
      await api("sendMessage", {
        chat_id: chatId,
        text: a.edit.append.trim(),
        reply_to_message_id: a.edit.message_id,
      });
      void original;
    }
  }
}

console.log(JSON.stringify({ decisions, acks, next_offset: nextOffset, ignored }, null, 2));
