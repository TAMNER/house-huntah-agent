import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ICS = join(import.meta.dirname, "ics.mjs");
const STORE = join(import.meta.dirname, "store.mjs");

function bookedListing() {
  const dir = mkdtempSync(join(tmpdir(), "pf-ics-"));
  const store = (args, stdin) =>
    spawnSync(process.execPath, [STORE, `--data-dir=${dir}`, ...args], {
      input: stdin === undefined ? undefined : JSON.stringify(stdin),
      encoding: "utf8",
    });
  const { id } = JSON.parse(
    store(["upsert"], {
      portal: "zoopla",
      portal_id: "1234",
      url: "https://www.zoopla.co.uk/to-rent/details/1234/",
      address: "9 Dream House Lane, London ZZ1",
      price_pcm: 3900,
      agent: "Example & Sons, Kingsmere",
    }).stdout
  );
  for (const s of ["queued", "notified", "approved", "enquiry_sent"]) store(["transition", id, s]);
  store(["transition", id, "viewing_booked", "2026-08-04 18:30"]);
  store(["update", id], { viewing_checklist: ["measure the reception — need ≥25 m²", "water pressure at peak"] });
  return { dir, id };
}

const run = (dir, args) =>
  spawnSync(process.execPath, [ICS, `--data-dir=${dir}`, ...args], { encoding: "utf8" });

test("renders a valid calendar event for a booked viewing", () => {
  const { dir, id } = bookedListing();
  const r = run(dir, [id]);
  assert.equal(r.status, 0, `ics failed: ${r.stderr}`);
  const ics = r.stdout;

  assert.match(ics, /^BEGIN:VCALENDAR/);
  assert.match(ics, /END:VCALENDAR\s*$/);
  assert.match(ics, /BEGIN:VEVENT/);
  // Floating local time — every housemate is in London, no TZ conversion traps
  assert.match(ics, /DTSTART:20260804T183000/);
  assert.match(ics, /DTEND:20260804T191500/, "45-minute default viewing slot");
  assert.match(ics, /SUMMARY:.*9 Dream House Lane/);
  assert.match(ics, /LOCATION:9 Dream House Lane\\, London ZZ1/, "commas escaped per RFC 5545");
  assert.match(ics, /measure the reception/, "checklist travels in the description");
  assert.ok(ics.includes("\r\n"), "CRLF line endings per RFC 5545");
});

test("--gcal emits a one-tap Google Calendar link instead of a file", () => {
  const { dir, id } = bookedListing();
  const r = run(dir, [id, "--gcal"]);
  assert.equal(r.status, 0, `ics --gcal failed: ${r.stderr}`);
  const url = new URL(r.stdout.trim());

  assert.equal(url.origin + url.pathname, "https://calendar.google.com/calendar/render");
  assert.equal(url.searchParams.get("action"), "TEMPLATE");
  // ctz carries the timezone so Google reads the times as London-local, which
  // is what the .ics floating times already mean. Without it Google would
  // interpret them in the viewer's own zone.
  assert.equal(url.searchParams.get("ctz"), "Europe/London");
  assert.equal(url.searchParams.get("dates"), "20260804T183000/20260804T191500");
  assert.match(url.searchParams.get("text"), /9 Dream House Lane/);
  assert.equal(url.searchParams.get("location"), "9 Dream House Lane, London ZZ1");
  const details = url.searchParams.get("details");
  assert.match(details, /£3,900 pcm · Example & Sons/, "price and agent");
  assert.match(details, /zoopla\.co\.uk/, "listing link");
  assert.ok(!r.stdout.includes("BEGIN:VCALENDAR"), "--gcal replaces the ics body, not appends to it");
});

test("--gcal stays short even when the checklist is long", () => {
  const { dir, id } = bookedListing();
  const store = spawnSync(
    process.execPath,
    [join(import.meta.dirname, "store.mjs"), `--data-dir=${dir}`, "update", id],
    { input: JSON.stringify({ viewing_checklist: Array.from({ length: 40 }, (_, i) => `check item number ${i} with a deliberately long tail of words`) }), encoding: "utf8" }
  );
  assert.equal(store.status, 0);

  const link = run(dir, [id, "--gcal"]).stdout.trim();
  const ics = run(dir, [id]).stdout;

  // The whole point: the checklist must NOT ride in the URL. A 40-item list
  // would otherwise produce a link that swamps the chat message.
  assert.ok(!link.includes("check+item+number+39"), "checklist stays out of the link");
  assert.match(ics, /check item number 39/, "...but is still carried in full by the .ics");
  assert.ok(link.length < 600, `link stays chat-sized, got ${link.length} chars`);
});

test("refuses a listing with no booked viewing", () => {
  const { dir } = bookedListing();
  const other = spawnSync(process.execPath, [STORE, `--data-dir=${dir}`, "upsert"], {
    input: JSON.stringify({ portal: "zoopla", portal_id: "9999", address: "1 Nowhere St", price_pcm: 3000 }),
    encoding: "utf8",
  });
  const id2 = JSON.parse(other.stdout).id;
  const r = run(dir, [id2]);
  assert.notEqual(r.status, 0, "only viewing_booked records produce invites");
});
