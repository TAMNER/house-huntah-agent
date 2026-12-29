#!/usr/bin/env node
// Dashboard generator (ticket T006) — reads the store, writes self-contained
// HTML to stdout (or --out=FILE). Keep the live fragment for the Artifact
// pipeline. The archive is a stand-alone document with explicit UTF-8.
// No external resource loads — Artifact CSP blocks them.
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { dataDirFrom, loadListings, loadRuns } from "./data.mjs";

export function renderDashboard({ listings, runs, archiveDemo = false }) {
const lastRun = runs.at(-1) ?? null;

const esc = (s) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const gbp = (n) => (typeof n === "number" ? `£${n.toLocaleString("en-GB")}` : "£—");
// Everyone reading this is in London; show their clock, not UTC.
const londonStamp = (iso) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(new Date(iso));
const when = (iso) => (iso ? iso.replace("T", " ").slice(0, 16) : "—");
const lastStatusAt = (r, status) =>
  [...(r.history ?? [])].reverse().find((h) => h.status === status)?.timestamp ?? null;
// The last MEANINGFUL note: portal-merge entries ("also seen on zoopla") are
// bookkeeping, not decisions, and must never stand in for a rejection reason.
// Matched by kind for new entries and by prefix for ones written before the
// kind tag existed (bug found live 2026-08-01).
const isBookkeeping = (h) => h.kind === "portal_added" || /^also seen on /.test(h.note ?? "");
const lastNote = (r) =>
  [...(r.history ?? [])].reverse().find((h) => h.note && !isBookkeeping(h))?.note ?? "";

const AWAITING = ["queued", "notified"];
const SHORTLIST = ["approved", "enquiry_sent", "viewing_booked", "viewing_done", "applied"];
const REJECTED = ["rejected_auto", "rejected_user", "lost_let_agreed", "withdrawn", "offer_rejected"];
const STATUS_LABEL = {
  seen: "Seen", queued: "Awaiting decision", notified: "Awaiting decision",
  approved: "Approved", enquiry_sent: "Enquiry sent", viewing_booked: "Viewing booked",
  viewing_done: "Viewed", applied: "Applied", rejected_auto: "Auto-rejected",
  rejected_user: "Rejected by Thomas", lost_let_agreed: "Lost — let agreed", withdrawn: "Withdrawn",
  offer_rejected: "Offer rejected",
};

const awaiting = listings.filter((l) => AWAITING.includes(l.status));
const shortlist = listings.filter((l) => SHORTLIST.includes(l.status));
const viewings = listings.filter((l) => l.status === "viewing_booked");
const rejected = listings.filter((l) => REJECTED.includes(l.status));

const links = (r) =>
  (r.portals ?? [])
    .filter((p) => p.url)
    .map((p) => `<a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.portal)}</a>`)
    .join(" · ");
const portalLinks = (r) => archiveDemo ? "" : `<span class="links">${links(r)}</span>`;

const flagChips = (r) =>
  (r.flags ?? []).map((f) => `<span class="chip warn">⚠ confirm ${esc(f)}</span>`).join("");

const evidenceBlock = (r) => {
  const ev = Object.entries(r.evidence ?? {});
  const br = Object.entries(r.scores?.breakdown ?? {});
  if (!ev.length && !br.length) return "";
  return `
    <details class="ev"><summary>evidence</summary>
      <ul>
        ${ev.map(([k, v]) => `<li><strong>${esc(k)}:</strong> ${esc(v)}</li>`).join("")}
        ${br.length ? `<li><strong>score:</strong> ${br.map(([k, v]) => `${esc(k)} ${v > 0 ? "+" : ""}${esc(v)}`).join(" · ")}</li>` : ""}
      </ul>
    </details>`;
};

const card = (r, extra = "") => `
  <article class="card" ${demoRecordAttrs(r)}>
    <div class="card-top">
      <span class="price">${gbp(r.price_pcm)}</span>
      <span class="addr">${esc(r.address)}</span>
      ${r.scores?.total != null ? `<span class="chip score">score ${esc(r.scores.total)}</span>` : ""}
      <span class="chip state">${esc(STATUS_LABEL[r.status] ?? r.status)}</span>
    </div>
    <div class="card-meta">
      ${r.available_from ? `<span>avail ${esc(r.available_from)}</span>` : ""}
      ${r.beds ? `<span>${esc(r.beds)} bed · ${esc(r.baths ?? "?")} bath</span>` : ""}
      ${portalLinks(r)}
      ${flagChips(r)}
    </div>
    ${evidenceBlock(r)}
    ${extra}
  </article>`;

const rejectedRow = (r) => `
  <li class="reject-row" ${demoRecordAttrs(r)}>
    <span class="addr">${esc(r.address)}</span>
    <span class="price">${gbp(r.price_pcm)}</span>
    <span class="chip muted">${esc(STATUS_LABEL[r.status] ?? r.status)}</span>
    ${portalLinks(r)}
    <span class="reason">${esc(lastNote(r))}</span>
  </li>`;

const viewingBlock = (r) => {
  const items = (r.viewing_checklist ?? []).map((i) => `<li>${esc(i)}</li>`).join("");
  return card(r, `
    <div class="viewing">
      <span class="chip good">📅 ${esc(lastNote(r) || "time tbc")}</span>
      ${items ? `<ul class="checklist">${items}</ul>` : ""}
    </div>`);
};

const tiles = [
  { n: awaiting.length, label: "awaiting Thomas" },
  { n: shortlist.length, label: "on the shortlist" },
  { n: rejected.length, label: "rejected" },
  { n: listings.length, label: "seen total" },
];
const demoStatuses = [...new Set(listings.map((listing) => listing.status))];
const demoRecordAttrs = (r) => archiveDemo
  ? `data-demo-record data-demo-status="${esc(r.status)}" data-demo-search="${esc(`${r.address ?? ""} ${STATUS_LABEL[r.status] ?? r.status} ${lastNote(r)}`.toLowerCase())}"`
  : "";

const html = `<title>House Huntah</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  :root {
    --bg: #f6f5f2; --surface: #fdfcfa; --ink: #23282b; --ink-2: #5b6367; --line: #e3e1da;
    --accent: #1e6e78; --accent-ink: #ffffff;
    --good: #2e7d45; --warn: #8a6106; --crit: #c03a2b;
    --chip-warn-bg: #f7ecd2; --chip-good-bg: #e2efe4; --chip-bg: #eceae4; --crit-bg: #f9e3df;
  }
  @media (prefers-color-scheme: dark) { :root {
    --bg: #1d2225; --surface: #262c30; --ink: #e8e6e1; --ink-2: #a2a8ab; --line: #3a4145;
    --accent: #58aab4; --accent-ink: #10171a;
    --good: #7cc38f; --warn: #d9b25e; --crit: #e58273;
    --chip-warn-bg: #3d3521; --chip-good-bg: #24382a; --chip-bg: #333a3f; --crit-bg: #452a26;
  } }
  :root[data-theme="dark"] {
    --bg: #1d2225; --surface: #262c30; --ink: #e8e6e1; --ink-2: #a2a8ab; --line: #3a4145;
    --accent: #58aab4; --accent-ink: #10171a;
    --good: #7cc38f; --warn: #d9b25e; --crit: #e58273;
    --chip-warn-bg: #3d3521; --chip-good-bg: #24382a; --chip-bg: #333a3f; --crit-bg: #452a26;
  }
  :root[data-theme="light"] {
    --bg: #f6f5f2; --surface: #fdfcfa; --ink: #23282b; --ink-2: #5b6367; --line: #e3e1da;
    --accent: #1e6e78; --accent-ink: #ffffff;
    --good: #2e7d45; --warn: #8a6106; --crit: #c03a2b;
    --chip-warn-bg: #f7ecd2; --chip-good-bg: #e2efe4; --chip-bg: #eceae4; --crit-bg: #f9e3df;
  }
  body { background: var(--bg); color: var(--ink); font: 16px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; margin: 0; }
  .wrap { max-width: 1080px; margin: 0 auto; padding: 24px 20px 64px; display: flex; flex-direction: column; gap: 28px; }
  header h1 { font-size: 1.7rem; font-weight: 800; letter-spacing: -0.02em; margin: 0; }
  header .sub { color: var(--ink-2); font-size: 0.9rem; }
  #asof { margin-top: 8px; display: inline-block; background: var(--chip-good-bg); color: var(--good);
    border-radius: 999px; padding: 4px 14px; font-size: 0.8rem; font-weight: 700; }
  #stale { display: none; background: var(--crit-bg); color: var(--crit); border: 1px solid var(--crit);
    border-radius: 6px; padding: 10px 14px; font-weight: 600; }
  .tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 12px; }
  .tile { background: var(--surface); border: 1px solid var(--line); border-radius: 8px; padding: 14px 16px; }
  .tile .n { font-size: 1.9rem; font-weight: 800; font-variant-numeric: tabular-nums; }
  .tile .l { color: var(--ink-2); font-size: 0.78rem; text-transform: uppercase; letter-spacing: 0.06em; }
  section h2 { font-size: 0.85rem; text-transform: uppercase; letter-spacing: 0.08em; color: var(--ink-2); margin: 0 0 10px; }
  .cards { display: flex; flex-direction: column; gap: 10px; }
  .card { background: var(--surface); border: 1px solid var(--line); border-radius: 8px; padding: 12px 16px; }
  .card-top { display: flex; flex-wrap: wrap; align-items: baseline; gap: 10px; }
  .price { font-weight: 800; font-variant-numeric: tabular-nums; }
  .addr { font-weight: 600; }
  .card-meta { display: flex; flex-wrap: wrap; gap: 10px; color: var(--ink-2); font-size: 0.85rem; margin-top: 6px; align-items: center; }
  .chip { border-radius: 999px; padding: 2px 10px; font-size: 0.75rem; font-weight: 600; background: var(--chip-bg); }
  .chip.state { background: var(--accent); color: var(--accent-ink); }
  .chip.score { background: var(--chip-good-bg); color: var(--good); }
  .chip.warn { background: var(--chip-warn-bg); color: var(--warn); }
  .chip.good { background: var(--chip-good-bg); color: var(--good); }
  .chip.muted { background: var(--chip-bg); color: var(--ink-2); }
  .links a { color: var(--accent); }
  .checklist { margin: 8px 0 0; padding-left: 20px; font-size: 0.88rem; }
  .ev { margin-top: 8px; font-size: 0.85rem; }
  .ev summary { cursor: pointer; color: var(--accent); font-weight: 600; }
  .ev ul { margin: 6px 0 0; padding-left: 20px; color: var(--ink-2); }
  .reject-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
  .reject-row { display: flex; flex-wrap: wrap; gap: 10px; align-items: baseline; background: var(--surface);
    border: 1px solid var(--line); border-radius: 6px; padding: 8px 12px; font-size: 0.88rem; }
  .reject-row .reason { color: var(--ink-2); flex-basis: 100%; }
  .empty { color: var(--ink-2); font-style: italic; }
  .demo-tools { display: grid; grid-template-columns: minmax(220px, 2fr) minmax(180px, 1fr); gap: 14px; align-items: end;
    background: var(--surface); border: 1px solid var(--line); border-radius: 8px; padding: 16px; }
  .demo-field { display: flex; flex-direction: column; gap: 5px; font-size: 0.85rem; font-weight: 600; }
  .demo-field input, .demo-field select { min-width: 0; background: var(--bg); color: var(--ink); border: 1px solid var(--line);
    border-radius: 6px; padding: 9px 10px; font: inherit; }
  .demo-count { grid-column: 1 / -1; margin: 0; color: var(--ink-2); font-size: 0.82rem; }
  @media (max-width: 560px) { .demo-tools { grid-template-columns: 1fr; } .demo-count { grid-column: auto; } }
  [hidden] { display: none !important; }
  footer { color: var(--ink-2); font-size: 0.8rem; border-top: 1px solid var(--line); padding-top: 12px; }
  a:focus-visible, button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  #refresh { align-self: flex-start; background: var(--accent); color: var(--accent-ink); border: 0;
    border-radius: 999px; padding: 8px 18px; font: inherit; font-size: 0.85rem; font-weight: 700; cursor: pointer; }
  #refresh:hover { filter: brightness(1.08); }
</style>
<div class="wrap">
  <header>
    <h1>${archiveDemo ? "House Huntah" : "🏠 The 4-Bed Hunt"}</h1>
    ${archiveDemo
      ? `<div class="sub">Fictional demo · Eight listings from a four-bedroom rental search. Open a listing to review the evidence.</div>`
      : `<div class="sub">Thomas · Alex · Sam · Jamie — target: 4 beds, £3,000–£4,500, 1 Sep 2026</div>
    <div id="asof">Updated ${lastRun ? esc(londonStamp(lastRun.timestamp)) : "never"} · the pipeline sweeps hourly, 08:00–22:00</div>`}
  </header>
  ${archiveDemo ? `<div class="demo-tools" aria-label="Filter fictional sample listings">
    <label class="demo-field" for="demo-search">Search sample listings
      <input id="demo-search" type="search" placeholder="Address, status, or note" autocomplete="off">
    </label>
    <label class="demo-field" for="demo-status">Show status
      <select id="demo-status">
        <option value="all">All statuses</option>
        ${demoStatuses.map((status) => `<option value="${esc(status)}">${esc(STATUS_LABEL[status] ?? status)}</option>`).join("")}
      </select>
    </label>
    <p id="demo-count" class="demo-count" aria-live="polite"></p>
  </div>` : ""}
  ${archiveDemo ? "" : `<div id="stale" role="alert">🔄 This page was generated <span id="stale-when"></span> — <strong>reload for the latest</strong>. If it still says this after reloading, the pipeline really is down.</div>
  <button id="refresh" type="button">↻ Refresh</button>`}
  <div class="tiles">
    ${tiles.map((t) => `<div class="tile"><div class="n">${t.n}</div><div class="l">${t.label}</div></div>`).join("")}
  </div>
  <section ${archiveDemo ? 'data-demo-section="awaiting"' : ""}>
    <h2>Awaiting Thomas — ${awaiting.length}</h2>
    <div class="cards">${awaiting.map((r) => card(r)).join("") || `<p class="empty">${archiveDemo ? "No sample decisions are pending." : "Nothing waiting. The pipeline decides; Thomas approves."}</p>`}</div>
  </section>
  <section ${archiveDemo ? 'data-demo-section="shortlist"' : ""}>
    <h2>Shortlist — ${shortlist.length}</h2>
    <div class="cards">${shortlist.filter((r) => r.status !== "viewing_booked").map((r) => card(r)).join("") || (viewings.length ? "" : `<p class="empty">No approved properties yet.</p>`)}</div>
  </section>
  <section ${archiveDemo ? 'data-demo-section="viewings"' : ""}>
    <h2>Viewings — ${viewings.length}</h2>
    <div class="cards">${viewings.map(viewingBlock).join("") || `<p class="empty">No viewings booked.</p>`}</div>
  </section>
  <section ${archiveDemo ? 'data-demo-section="rejected"' : ""}>
    <h2>Rejected — ${rejected.length}</h2>
    <ul class="reject-list">${rejected.map(rejectedRow).join("") || `<li class="empty">Nothing rejected yet.</li>`}</ul>
  </section>
  ${listings.length === 0 ? `<p class="empty">${archiveDemo ? "This sample has no listings yet." : "No listings yet — the store is empty. First hourly run will change that."}</p>` : ""}
  ${archiveDemo ? `<footer>Fictional example generated from the repository's sample records.</footer>` : `<footer>
    Last run: <span id="last-run">${lastRun ? esc(lastRun.timestamp) : "never"}</span>
    ${lastRun?.portals ? ` · rightmove: ${esc(lastRun.portals.rightmove)} · zoopla: ${esc(lastRun.portals.zoopla)}` : ""}
    · generated ${new Date().toISOString().slice(0, 16).replace("T", " ")}Z
  </footer>`}
</div>
${archiveDemo ? `<script>
  (function () {
    var status = document.getElementById("demo-status");
    var search = document.getElementById("demo-search");
    var count = document.getElementById("demo-count");
    var records = Array.from(document.querySelectorAll("[data-demo-record]"));
    var sections = Array.from(document.querySelectorAll("[data-demo-section]"));

    function applyFilters() {
      var query = search.value.trim().toLowerCase();
      var visible = 0;
      records.forEach(function (record) {
        var matchesStatus = status.value === "all" || record.dataset.demoStatus === status.value;
        var matchesQuery = !query || record.dataset.demoSearch.includes(query);
        record.hidden = !(matchesStatus && matchesQuery);
        if (!record.hidden) visible += 1;
      });

      sections.forEach(function (section) {
        var sectionRecords = Array.from(section.querySelectorAll("[data-demo-record]"));
        section.hidden = sectionRecords.length > 0 && sectionRecords.every(function (record) { return record.hidden; });
      });
      count.textContent = visible + " of " + records.length + " sample listings shown";
    }

    status.addEventListener("change", applyFilters);
    search.addEventListener("input", applyFilters);
    applyFilters();
  })();
</script>` : `<script>
  (function () {
    var last = ${JSON.stringify(lastRun?.timestamp ?? null)};
    if (!last) return;
    var ageH = (Date.now() - Date.parse(last)) / 3600000;
    // Polling hours are defined in London time regardless of the viewer's TZ.
    var hour = parseInt(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "numeric", hourCycle: "h23" }).format(new Date()), 10);
    if (ageH > 2 && hour >= 8 && hour < 22) {
      // A static page cannot know the pipeline's current state - only when IT
      // was made. Left open or served from cache it goes stale on its own, so
      // the copy asks for a reload rather than declaring an outage.
      document.getElementById("stale-when").textContent =
        Math.round(ageH) + "h ago (" + last.slice(0, 16).replace("T", " ") + "Z)";
      document.getElementById("stale").style.display = "block";
    }

    // This page is a snapshot, so a viewer's browser will happily serve a
    // cached copy for hours. Manual refresh, plus an automatic re-fetch when
    // the tab regains focus and the copy is over 10 minutes old - which never
    // yanks the page out from under someone mid-read.
    document.getElementById("refresh").addEventListener("click", function () { location.reload(); });
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState !== "visible") return;
      if ((Date.now() - Date.parse(last)) / 60000 > 10) location.reload();
    });
  })();
</script>
`}`;

  const content = html.replace(/[ \t]+$/gm, "").trimEnd() + "\n";
  if (!archiveDemo) return content;
  const head = '<!doctype html>\n<html lang="en-GB">\n<head>\n<meta charset="utf-8">\n';
  return head + content.replace("</style>", "</style>\n</head>\n<body>") + "</body>\n</html>\n";
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const dataDir = dataDirFrom(args);
  const outFile = args.find((arg) => arg.startsWith("--out="))?.slice("--out=".length) ?? null;
  const html = renderDashboard({
    listings: loadListings(dataDir),
    runs: loadRuns(dataDir),
    archiveDemo: args.includes("--demo"),
  });

  if (outFile) writeFileSync(outFile, html);
  else process.stdout.write(html);
}
