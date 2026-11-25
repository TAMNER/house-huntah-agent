import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const DASHBOARD = join(import.meta.dirname, "dashboard.mjs");

const scratchDir = () => mkdtempSync(join(tmpdir(), "pf-dash-"));

function run(dataDir) {
  const res = spawnSync(process.execPath, [DASHBOARD, `--data-dir=${dataDir}`], { encoding: "utf8" });
  return { status: res.status, html: res.stdout, stderr: res.stderr };
}

function rec(id, address, status, extra = {}) {
  return {
    id,
    address,
    price_pcm: 4000,
    portals: [{ portal: "zoopla", portal_id: id, url: `https://www.zoopla.co.uk/to-rent/details/${id}/` }],
    status,
    flags: [],
    scores: null,
    history: [
      { status: "seen", timestamp: "2026-07-31T10:00:00Z" },
      { status, timestamp: "2026-07-31T11:00:00Z", ...(extra.note ? { note: extra.note } : {}) },
    ],
    ...extra,
  };
}

test("a later portal-merge note never masks the rejection reason", () => {
  const dir = scratchDir();
  // Reproduces the 2026-08-01 bug: upserting the same property from a second
  // portal appends an "also seen on ..." history note, which was then shown
  // in the rejected pile in place of the actual reason.
  const r = rec("m1", "9 Masked Road, ZZ1", "rejected_auto", { note: "H4: fronts the A-road" });
  r.history.push({ status: "rejected_auto", timestamp: "2026-08-01T12:00:00Z", note: "also seen on zoopla", kind: "portal_added" });
  writeFileSync(join(dir, "listings.json"), JSON.stringify([r]));

  const html = run(dir).html;
  const row = html.slice(html.indexOf("9 Masked Road"), html.indexOf("9 Masked Road") + 700);
  assert.match(row, /H4: fronts the A-road/, "the real rejection reason is shown");
  assert.doesNotMatch(row, /also seen on zoopla/, "the portal-merge note is not shown as the reason");
});

test("header carries a plain-English freshness stamp", () => {
  const dir = scratchDir();
  writeFileSync(
    join(dir, "runs.jsonl"),
    JSON.stringify({ timestamp: "2026-08-01T15:18:00.000Z", portals: { rightmove: "ok", zoopla: "ok" } }) + "\n"
  );
  const html = run(dir).html;
  assert.match(html, /id="asof"/, "a freshness stamp exists in the header");
  assert.match(html, /16:18/, "shown in London time, not UTC — 15:18Z is 16:18 BST");
});

test("page offers a manual refresh and re-checks itself when you return to the tab", () => {
  const html = run(scratchDir()).html;
  assert.match(html, /id="refresh"/, "a visible refresh control exists");
  assert.match(html, /location\.reload/, "refresh actually reloads");
  assert.match(html, /visibilitychange/, "re-checks when the tab regains focus");
});

test("empty store renders day-zero state with no external resource loads", () => {
  const dir = scratchDir();
  const r = run(dir);
  assert.equal(r.status, 0, `dashboard failed: ${r.stderr}`);
  assert.match(r.html, /<title>/);
  assert.match(r.html, /No listings yet/i);
  assert.doesNotMatch(r.html, /src\s*=\s*["']https?:/i, "no external scripts/images");
  assert.doesNotMatch(r.html, /<link[^>]+href\s*=\s*["']https?:/i, "no external stylesheets");
  assert.doesNotMatch(r.html, /@import\s+url\(\s*["']?https?:/i, "no CSS imports");
  assert.match(r.html, /prefers-color-scheme:\s*dark/, "dark theme tokens");
  assert.match(r.html, /:root\[data-theme=/, "theme toggle override tokens");
});

test("every lifecycle status lands in its section with reasons, flags and health", () => {
  const dir = scratchDir();
  const listings = [
    rec("q1", "1 Queue Street, ZZ1", "queued", {
      scores: { total: 5, breakdown: { garden_patio: 2, lower_ground: 2 } },
      flags: ["H2", "H3"],
      evidence: { H4: "OSM residential — quiet street, pass" },
    }),
    rec("n1", "2 Notified Road, ZZ2", "notified"),
    rec("a1", "3 Approved Lane, ZZ3", "approved"),
    rec("e1", "4 Enquiry Row, ZZ4", "enquiry_sent"),
    rec("v1", "5 Viewing Walk, ZZ5", "viewing_booked", {
      note: "2026-08-04T18:30",
      viewing_checklist: ["measure the reception — need ≥25 m²"],
    }),
    rec("r1", "6 Reject Court, ZZ6", "rejected_auto", { note: "H4: fronts an A-road" }),
    rec("r2", "7 Reject Mews, ZZ7", "rejected_user", { note: "too far from the pub" }),
  ];
  writeFileSync(join(dir, "listings.json"), JSON.stringify(listings));
  writeFileSync(
    join(dir, "runs.jsonl"),
    JSON.stringify({ timestamp: "2026-07-31T20:04:29.482Z", portals: { rightmove: "ok", zoopla: "ok" }, new: 5 }) + "\n"
  );

  const r = run(dir);
  assert.equal(r.status, 0, `dashboard failed: ${r.stderr}`);

  const awaiting = r.html.indexOf("1 Queue Street");
  const shortlist = r.html.indexOf("3 Approved Lane");
  const rejected = r.html.indexOf("6 Reject Court");
  assert.ok(awaiting > -1 && shortlist > -1 && rejected > -1, "all sections populated");
  assert.ok(r.html.indexOf("2 Notified Road") > -1, "notified sits with awaiting");
  assert.ok(awaiting < shortlist && shortlist < rejected, "awaiting before shortlist before rejected");

  assert.match(r.html, /H4: fronts an A-road/, "auto reject reason shown");
  assert.match(r.html, /too far from the pub/, "user reject reason shown");
  assert.match(r.html, /measure the reception/, "viewing checklist rendered");
  assert.match(r.html, /H2/, "confirm-at-viewing flags visible");
  assert.match(r.html, /2026-07-31T20:04:29\.482Z/, "last heartbeat timestamp embedded for view-time staleness");

  const evAt = r.html.indexOf("OSM residential — quiet street, pass");
  assert.ok(evAt > -1, "evidence note rendered");
  const detailsOpen = r.html.lastIndexOf("<details", evAt);
  const detailsClose = r.html.indexOf("</details>", evAt);
  assert.ok(detailsOpen > -1 && detailsClose > -1, "evidence sits inside a collapsible details element");
  assert.match(r.html.slice(detailsOpen, detailsClose), /garden_patio/, "score breakdown in the same details");
  const n1Card = r.html.slice(r.html.indexOf("2 Notified Road"), r.html.indexOf("3 Approved Lane"));
  assert.doesNotMatch(n1Card, /<details/, "no empty evidence shell on records without evidence");

  const r1Row = r.html.slice(r.html.indexOf("6 Reject Court"), r.html.indexOf("7 Reject Mews"));
  assert.match(r1Row, /href="https:\/\/www\.zoopla\.co\.uk\/to-rent\/details\/r1\/"/, "rejected rows carry portal links");
});
