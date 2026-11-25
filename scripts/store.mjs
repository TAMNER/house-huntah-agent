#!/usr/bin/env node
// Listing store CLI — the deterministic data layer (SPEC §8, ticket T002).
// Usage: node store.mjs [--data-dir=DIR] <upsert|list|diff|transition|heartbeat>
//   upsert      stdin: listing JSON {portal, portal_id, url, address, price_pcm, ...}
//   diff        stdin: [{portal, portal_id}, ...] → prints refs not in store
//   transition  args: <id> <status> [note] — enforces the SPEC §8 lifecycle
//   list        [--status is filtered by callers with jq-style tools; prints all]
//   heartbeat   stdin: run summary JSON → appends line to runs.jsonl
//
// Record schema (listings.json, array of):
//   { id, address, price_pcm, beds, baths, available_from,
//     portals: [{portal, portal_id, url}],   // merged across portals (dedupe:
//                                            // normalised address + price)
//     status,                                // SPEC §8 lifecycle
//     flags: [],                             // confirm_at_viewing rule ids etc.
//     scores,                                // written by assessing sessions
//     history: [{status, timestamp, note?}] }
import { readFileSync } from "node:fs";
import * as data from "./data.mjs";

const args = process.argv.slice(2);
const dataDir = data.dataDirFrom(args);
const positional = args.filter((a) => !a.startsWith("--data-dir="));
const [command] = positional;

// data.mjs owns the file layout and record shape; this module owns the
// lifecycle rules and the dedupe key.
const loadListings = () => data.loadListings(dataDir);
const saveListings = (listings) => data.saveListings(dataDir, listings);
const readStdinJson = () => JSON.parse(readFileSync(0, "utf8"));

// Dedupe key: street (first address segment) + outcode + price. Portals write
// the middle of an address differently — Rightmove repeats the district and
// outcode where Zoopla doesn't — so keying on the whole string split the same
// property in two (found live 2026-08-01 on a dual-listed flat). Price and
// outcode keep genuinely different properties apart.
const dedupeKey = (address, price_pcm) => {
  const norm = (s) => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  const street = norm(String(address).split(",")[0]);
  const outcodes = String(address).toUpperCase().match(/\b[A-Z]{1,2}\d{1,2}[A-Z]?\b/g) ?? [];
  const outcode = outcodes.length ? outcodes[outcodes.length - 1] : "?";
  return `${street}|${outcode}|${price_pcm}`;
};

function upsert() {
  const input = readStdinJson();
  const listings = loadListings();
  const now = new Date().toISOString();
  const { portal, portal_id, url, ...fields } = input;

  const existing = listings.find(
    (l) => dedupeKey(l.address, l.price_pcm) === dedupeKey(input.address, input.price_pcm)
  );
  if (existing) {
    if (!existing.portals.some((p) => p.portal === portal && p.portal_id === portal_id)) {
      existing.portals.push({ portal, portal_id, url });
      // Tagged as bookkeeping so consumers never mistake it for a decision note.
      existing.history.push({ status: existing.status, timestamp: now, note: `also seen on ${portal}`, kind: "portal_added" });
    }
    saveListings(listings);
    console.log(JSON.stringify({ id: existing.id, action: "merged" }));
    return;
  }

  const record = {
    id: `l${String(listings.length + 1).padStart(3, "0")}`,
    ...fields,
    portals: [{ portal, portal_id, url }],
    status: "seen",
    flags: [],
    scores: null,
    history: [{ status: "seen", timestamp: now, note: `first seen on ${portal}` }],
  };
  listings.push(record);
  saveListings(listings);
  console.log(JSON.stringify({ id: record.id, action: "inserted" }));
}

// SPEC §8 lifecycle. Any non-terminal status may also exit to lost_let_agreed
// or withdrawn; rejections always require a reason (SPEC §4.1).
const LIFECYCLE = {
  seen: ["queued", "rejected_auto"],
  // A Telegram decision can land before the run marks the card notified, so
  // queued accepts decisions directly (race found live 2026-08-01).
  queued: ["notified", "approved", "rejected_user"],
  notified: ["approved", "rejected_user"],
  // Every stage from approval onward can also end in rejected_user: new facts
  // (availability, condition, a faster applicant) can kill a candidate at any
  // point, not just before a viewing exists. Found live 2026-08-03 twice in
  // one day - one house viewed then rejected, and two others rejected on an
  // adverse availability date before any viewing -
  // the old lifecycle only let approved/enquiry_sent move forward, so "no"
  // had nowhere to go but `withdrawn` or `lost_let_agreed`, both lies about
  // what actually happened. The reason stays mandatory throughout.
  approved: ["enquiry_sent", "rejected_user"],
  enquiry_sent: ["viewing_booked", "rejected_user"],
  viewing_booked: ["viewing_done", "rejected_user"],
  // offer_rejected is THEM saying no to US, which none of the other terminals
  // express: rejected_user is Thomas saying no, lost_let_agreed asserts it
  // went to another tenant, withdrawn means the listing was pulled. Found
  // live 2026-08-06. An application can fail the same way,
  // so `applied` reaches it too.
  viewing_done: ["applied", "rejected_user", "offer_rejected"],
  applied: ["offer_rejected"],
  // Thomas can override any rejection back into the queue (T011); it then
  // re-walks the normal approve path — never straight to approved.
  rejected_auto: ["queued"],
  rejected_user: ["queued"],
};
const TERMINAL = new Set(["rejected_auto", "rejected_user", "applied", "lost_let_agreed", "withdrawn", "offer_rejected"]);
// Why an offer failed is the most valuable calibration data in the hunt, so
// offer_rejected demands a reason like the other rejections do.
const REASON_REQUIRED = new Set(["rejected_auto", "rejected_user", "offer_rejected"]);
// Overrides carry calibration data — a reason is mandatory leaving a rejection.
const REASON_REQUIRED_FROM = new Set(["rejected_auto", "rejected_user"]);

function transition() {
  const [, id, next, note] = positional;
  const listings = loadListings();
  const rec = listings.find((l) => l.id === id);
  if (!rec) {
    console.error(`no listing with id ${id}`);
    process.exit(1);
  }
  const allowed = [
    ...(LIFECYCLE[rec.status] ?? []),
    ...(TERMINAL.has(rec.status) ? [] : ["lost_let_agreed", "withdrawn"]),
  ];
  if (!allowed.includes(next)) {
    console.error(`illegal transition ${rec.status} → ${next} (allowed: ${allowed.join(", ") || "none"})`);
    process.exit(1);
  }
  if (REASON_REQUIRED.has(next) && !note) {
    console.error(`${next} requires a reason note`);
    process.exit(1);
  }
  if (REASON_REQUIRED_FROM.has(rec.status) && !note) {
    console.error(`overriding ${rec.status} requires a reason note`);
    process.exit(1);
  }
  rec.status = next;
  rec.history.push({ status: next, timestamp: new Date().toISOString(), ...(note ? { note } : {}) });
  saveListings(listings);
  console.log(JSON.stringify({ id, status: next }));
}

function diff() {
  const refs = readStdinJson();
  const seen = new Set(
    loadListings().flatMap((l) => l.portals.map((p) => `${p.portal}:${p.portal_id}`))
  );
  const unseen = refs.filter((r) => !seen.has(`${r.portal}:${r.portal_id}`));
  console.log(JSON.stringify(unseen, null, 2));
}

function list() {
  console.log(JSON.stringify(loadListings(), null, 2));
}

// Lifecycle-owned fields only transition/upsert may touch.
const PROTECTED_FIELDS = new Set(["id", "status", "history", "portals"]);

function update() {
  const [, id] = positional;
  const patch = readStdinJson();
  const listings = loadListings();
  const rec = listings.find((l) => l.id === id);
  if (!rec) {
    console.error(`no listing with id ${id}`);
    process.exit(1);
  }
  const blocked = Object.keys(patch).filter((k) => PROTECTED_FIELDS.has(k));
  if (blocked.length) {
    console.error(`update may not touch lifecycle-owned fields: ${blocked.join(", ")}`);
    process.exit(1);
  }
  Object.assign(rec, patch);
  saveListings(listings);
  console.log(JSON.stringify({ id, action: "updated", fields: Object.keys(patch) }));
}

function pending() {
  const hoursArg = positional.find((a) => a.startsWith("--hours="));
  const hours = hoursArg ? Number(hoursArg.slice("--hours=".length)) : 12;
  const cutoff = Date.now() - hours * 3600 * 1000;
  const due = loadListings().filter((l) => {
    if (l.status !== "notified" || l.renudged) return false;
    const notifiedAt = [...l.history].reverse().find((h) => h.status === "notified");
    return notifiedAt && Date.parse(notifiedAt.timestamp) <= cutoff;
  });
  console.log(JSON.stringify(due, null, 2));
}

function heartbeat() {
  const entry = readStdinJson();
  if (!entry.timestamp) entry.timestamp = new Date().toISOString();
  data.appendRun(dataDir, entry);
  console.log(JSON.stringify({ action: "heartbeat", timestamp: entry.timestamp }));
}

const commands = { upsert, list, diff, transition, update, pending, heartbeat };
if (!commands[command]) {
  console.error(`unknown command: ${command ?? "(none)"}`);
  process.exit(2);
}
commands[command]();
