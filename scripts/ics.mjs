#!/usr/bin/env node
// Calendar invite for a booked viewing (ticket T012). Emits RFC 5545 iCalendar
// on stdout (or --out=FILE) so all four housemates can add the slot with one
// tap. Times are floating local — everyone is in London; no TZ conversion.
// Usage: node ics.mjs [--data-dir=DIR] [--out=FILE] <id>
import { writeFileSync } from "node:fs";
import { dataDirFrom, loadListings } from "./data.mjs";

const args = process.argv.slice(2);
const dataDir = dataDirFrom(process.argv.slice(2));
let outFile = null;
let gcalMode = false;
const positional = [];
for (const a of args) {
  if (a.startsWith("--data-dir=")) { /* handled by dataDirFrom */ }
  else if (a.startsWith("--out=")) outFile = a.slice("--out=".length);
  else if (a === "--gcal") gcalMode = true;
  else positional.push(a);
}
const [id] = positional;

const listings = loadListings(dataDir);
const rec = listings.find((l) => l.id === id);
if (!rec) {
  console.error(`no listing with id ${id ?? "(none)"}`);
  process.exit(1);
}
if (rec.status !== "viewing_booked") {
  console.error(`listing ${id} is ${rec.status}, not viewing_booked — nothing to put in a calendar`);
  process.exit(1);
}

const note = [...(rec.history ?? [])].reverse().find((h) => h.status === "viewing_booked")?.note ?? "";
const m = note.match(/(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
if (!m) {
  console.error(`viewing time unparseable from "${note}" — expected YYYY-MM-DD HH:MM`);
  process.exit(1);
}
const [, y, mo, d, hh, mm] = m;

const VIEWING_MINUTES = 45;
const end = new Date(Date.UTC(+y, +mo - 1, +d, +hh, +mm + VIEWING_MINUTES));
const pad = (n) => String(n).padStart(2, "0");
const floating = (dt) =>
  `${dt.getUTCFullYear()}${pad(dt.getUTCMonth() + 1)}${pad(dt.getUTCDate())}T${pad(dt.getUTCHours())}${pad(dt.getUTCMinutes())}00`;
const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

// RFC 5545 TEXT escaping: backslash, semicolon, comma, newline.
const esc = (s) =>
  String(s ?? "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

const checklist = (rec.viewing_checklist ?? []).map((i) => `• ${i}`).join("\n");
const description = [
  `£${rec.price_pcm?.toLocaleString("en-GB") ?? "?"} pcm${rec.agent ? ` · ${rec.agent}` : ""}`,
  ...(rec.portals ?? []).map((p) => p.url).filter(Boolean),
  checklist ? `\nCheck at the viewing:\n${checklist}` : "",
].filter(Boolean).join("\n");

const lines = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "PRODID:-//Property Finder//House Huntah//EN",
  "CALSCALE:GREGORIAN",
  "METHOD:PUBLISH",
  "BEGIN:VEVENT",
  `UID:${rec.id}-viewing@house-huntah`,
  `DTSTAMP:${stamp}`,
  `DTSTART:${y}${mo}${d}T${hh}${mm}00`,
  `DTEND:${floating(end)}`,
  `SUMMARY:${esc(`🏠 Viewing: ${rec.address}`)}`,
  `LOCATION:${esc(rec.address)}`,
  `DESCRIPTION:${esc(description)}`,
  "BEGIN:VALARM",
  "TRIGGER:-PT60M",
  "ACTION:DISPLAY",
  `DESCRIPTION:${esc(`Viewing in an hour: ${rec.address}`)}`,
  "END:VALARM",
  "END:VEVENT",
  "END:VCALENDAR",
];

// A .ics file attached to a Telegram message is a dead end on a phone: tapping
// it opens Telegram's own previewer, which has no route into the OS calendar.
// --gcal emits a Google Calendar template link instead — one tap opens the
// calendar with everything pre-filled and the only action left is Save.
// (Thomas 2026-08-07: "When I press them they open, I can download and share
// them etc, but how do I get it into my calendar??")
if (gcalMode) {
  // Times are London-local; ctz tells Google that, so no UTC conversion here.
  const local = (dt) =>
    `${dt.getUTCFullYear()}${pad(dt.getUTCMonth() + 1)}${pad(dt.getUTCDate())}T${pad(dt.getUTCHours())}${pad(dt.getUTCMinutes())}00`;
  // Deliberately NOT the full .ics description. Carrying a 12-item checklist
  // through a URL produced a ~2,000-character link that swamped the Telegram
  // message (Thomas 2026-08-07: "Truncate the link so it is smaller in the
  // message"). The checklist still travels in full via the .ics and the
  // dashboard; this link only needs to get the slot into the calendar.
  const MAX_DETAILS = 300;
  const brief = [
    `£${rec.price_pcm?.toLocaleString("en-GB") ?? "?"} pcm${rec.agent ? ` · ${rec.agent}` : ""}`,
    (rec.portals ?? []).map((p) => p.url).filter(Boolean)[0] ?? "",
    "Checklist: see the .ics invite or the dashboard.",
  ].filter(Boolean).join("\n");
  const details =
    brief.length > MAX_DETAILS
      ? brief.slice(0, MAX_DETAILS - 3).replace(/\s+\S*$/, "") + "..."
      : brief;
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: `🏠 Viewing: ${rec.address}`,
    dates: `${y}${mo}${d}T${hh}${mm}00/${local(end)}`,
    ctz: "Europe/London",
    location: rec.address,
    details,
  });
  process.stdout.write(`https://calendar.google.com/calendar/render?${params}\n`);
} else {
  const out = lines.join("\r\n") + "\r\n";
  if (outFile) writeFileSync(outFile, out);
  else process.stdout.write(out);
}
