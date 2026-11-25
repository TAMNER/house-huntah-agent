// Full-flow simulation (ticket T011): a fake listing walks the entire
// lifecycle through the real CLIs, with the dashboard asserted at each stage.
// The live drill (real form, real send) is T008's job — this guards plumbing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const S = (name) => join(import.meta.dirname, name);

function cli(script, dataDir, args, stdinObj) {
  const res = spawnSync(process.execPath, [S(script), `--data-dir=${dataDir}`, ...args], {
    input: stdinObj === undefined ? undefined : JSON.stringify(stdinObj),
    encoding: "utf8",
  });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

test("a house Thomas accepts travels the whole pipeline and the dashboard follows", () => {
  const dir = mkdtempSync(join(tmpdir(), "pf-flow-"));
  const dash = () => cli("dashboard.mjs", dir, []).stdout;

  // Hourly run finds it
  const { id } = JSON.parse(
    cli("store.mjs", dir, ["upsert"], {
      portal: "rightmove",
      portal_id: "77777777",
      url: "https://www.rightmove.co.uk/properties/77777777",
      address: "9 Dream House Lane, London ZZ1",
      price_pcm: 3900,
      beds: 4,
      baths: 2,
      available_from: "2026-09-01",
      agent: "Example & Sons, Kingsmere",
    }).stdout
  );
  cli("store.mjs", dir, ["update", id], {
    scores: { total: 6, breakdown: { house: 3, garden: 2, reception: 1 } },
    flags: ["H3"],
    evidence: { H4: "residential street - pass" },
  });
  cli("store.mjs", dir, ["transition", id, "queued"]);
  cli("store.mjs", dir, ["transition", id, "notified"]);
  assert.match(dash(), /Awaiting Thomas — 1/, "sits in the approval queue");

  // Thomas (from his phone): "approve dream house"
  assert.equal(cli("store.mjs", dir, ["transition", id, "approved"]).status, 0);
  assert.match(dash(), /Shortlist — 1/, "approval moves it to the shortlist");

  // Enquiry rendered byte-exact, form filled, Thomas: "send"
  const enq = JSON.parse(cli("enquiry.mjs", dir, [id, "--standout=The garden is exactly what we're after. "]).stdout);
  assert.match(enq.text, /regarding 9 Dream House Lane, London ZZ1/);
  assert.match(enq.text, /Thomas Marsh, \+44 7700 900123/);
  assert.equal(cli("store.mjs", dir, ["transition", id, "enquiry_sent", "portal form rightmove, 2026-08-01T10:05Z"]).status, 0);
  assert.match(dash(), /Enquiry sent/, "shortlist shows the enquiry state");

  // Agent offers a slot; Thomas: "viewing booked Tue 18:30 for dream house"
  cli("store.mjs", dir, ["transition", id, "viewing_booked", "2026-08-04 18:30"]);
  cli("store.mjs", dir, ["update", id], {
    viewing_checklist: ["pace out dining space — need 3.4 × 2.4 m clear (H3 flag)", "water pressure at peak", "phone signal all four networks"],
  });
  let html = dash();
  assert.match(html, /Viewings — 1/, "booking populates the viewings section");
  assert.match(html, /2026-08-04 18:30/, "viewing time shown");
  assert.match(html, /pace out dining space/, "flag-derived checklist item shown");

  // Viewing happens; they want it
  cli("store.mjs", dir, ["transition", id, "viewing_done"]);
  assert.equal(cli("store.mjs", dir, ["transition", id, "applied"]).status, 0);
  html = dash();
  assert.match(html, /Applied/, "application state visible");
  assert.match(html, /Shortlist — 1/, "stays on the shortlist through to application");

  // The full journey is in the record
  const rec = JSON.parse(cli("store.mjs", dir, ["list"]).stdout)[0];
  assert.deepEqual(
    rec.history.map((h) => h.status),
    ["seen", "queued", "notified", "approved", "enquiry_sent", "viewing_booked", "viewing_done", "applied"],
    "history holds every step in order"
  );
});
