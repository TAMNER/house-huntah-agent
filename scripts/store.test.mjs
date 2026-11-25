import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const STORE = join(import.meta.dirname, "store.mjs");

const scratchDir = () => mkdtempSync(join(tmpdir(), "pf-store-"));

function run(dataDir, args, stdinObj) {
  const res = spawnSync(process.execPath, [STORE, `--data-dir=${dataDir}`, ...args], {
    input: stdinObj === undefined ? undefined : JSON.stringify(stdinObj),
    encoding: "utf8",
  });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

const thistle = {
  portal: "rightmove",
  portal_id: "100000001",
  url: "https://www.rightmove.co.uk/properties/100000001",
  address: "12 Thistle Road, London, ZZ5 5DH",
  price_pcm: 3800,
  beds: 4,
  baths: 2,
  available_from: "2026-09-01",
};

test("same property from a second portal merges into one record with two portal refs", () => {
  const dir = scratchDir();

  run(dir, ["upsert"], thistle);
  const up2 = run(dir, ["upsert"], {
    portal: "zoopla",
    portal_id: "70000002",
    url: "https://www.zoopla.co.uk/to-rent/details/70000002/",
    address: "12 thistle road, London ZZ5 5DH",
    price_pcm: 3800,
    beds: 4,
    baths: 2,
    available_from: "2026-09-01",
  });
  assert.equal(up2.status, 0, `second upsert failed: ${up2.stderr}`);
  assert.equal(JSON.parse(up2.stdout).action, "merged");

  const listings = JSON.parse(run(dir, ["list"]).stdout);
  assert.equal(listings.length, 1);
  const portals = listings[0].portals.map((p) => p.portal).sort();
  assert.deepEqual(portals, ["rightmove", "zoopla"]);
});

test("merges the same property when portals write the address differently", () => {
  const dir = scratchDir();
  // Shape of a real case from the 2026-08-01 run (address invented here):
  // Rightmove repeats the outcode and district, Zoopla doesn't. Same
  // building, same price.
  run(dir, ["upsert"], {
    portal: "rightmove",
    portal_id: "100000002",
    address: "Fenwick Road, ZZ2, Mill Fields, London, ZZ2",
    price_pcm: 4400,
  });
  const second = run(dir, ["upsert"], {
    portal: "zoopla",
    portal_id: "70000003",
    address: "Fenwick Road, London ZZ2",
    price_pcm: 4400,
  });
  assert.equal(JSON.parse(second.stdout).action, "merged");
  assert.equal(JSON.parse(run(dir, ["list"]).stdout).length, 1);
});

test("does not merge different properties that share a street", () => {
  const dir = scratchDir();
  // Seen live on 2026-08-01: two lets on one street at different prices.
  run(dir, ["upsert"], {
    portal: "rightmove",
    portal_id: "100000003",
    address: "Osier Road, Mill Fields, Kingsmere, London, ZZ3",
    price_pcm: 3800,
  });
  run(dir, ["upsert"], {
    portal: "rightmove",
    portal_id: "100000004",
    address: "Osier Road, Mill Fields, Kingsmere, London, ZZ3",
    price_pcm: 3850,
  });
  assert.equal(JSON.parse(run(dir, ["list"]).stdout).length, 2, "different prices stay separate");

  run(dir, ["upsert"], { portal: "zoopla", portal_id: "x1", address: "Wren Road, London ZZ1", price_pcm: 3800 });
  assert.equal(JSON.parse(run(dir, ["list"]).stdout).length, 3, "different streets stay separate");
});

test("diff returns only unseen refs, recognising merged records' portal ids", () => {
  const dir = scratchDir();
  run(dir, ["upsert"], thistle);
  run(dir, ["upsert"], {
    portal: "zoopla",
    portal_id: "70000002",
    url: "https://www.zoopla.co.uk/to-rent/details/70000002/",
    address: "12 thistle road, London ZZ5 5DH",
    price_pcm: 3800,
  });

  const d = run(dir, ["diff"], [
    { portal: "rightmove", portal_id: "100000001" },
    { portal: "zoopla", portal_id: "70000002" },
    { portal: "rightmove", portal_id: "99999999", url: "https://www.rightmove.co.uk/properties/99999999" },
  ]);
  assert.equal(d.status, 0, `diff failed: ${d.stderr}`);
  const unseen = JSON.parse(d.stdout);
  assert.equal(unseen.length, 1);
  assert.equal(unseen[0].portal_id, "99999999");
});

test("legal lifecycle path walks clean; illegal transition refused and record unchanged", () => {
  const dir = scratchDir();
  const { id } = JSON.parse(run(dir, ["upsert"], thistle).stdout);

  for (const status of ["queued", "notified", "approved", "enquiry_sent"]) {
    const t = run(dir, ["transition", id, status]);
    assert.equal(t.status, 0, `transition to ${status} failed: ${t.stderr}`);
  }
  assert.equal(JSON.parse(run(dir, ["list"]).stdout)[0].status, "enquiry_sent");

  const rejected = JSON.parse(run(dir, ["upsert"], {
    ...thistle,
    portal_id: "55555555",
    address: "99 Other Street, London, ZZ1 1AA",
    price_pcm: 3200,
  }).stdout);
  const rej = run(dir, ["transition", rejected.id, "rejected_auto", "fronts an A-road, H4"]);
  assert.equal(rej.status, 0, `reject failed: ${rej.stderr}`);

  const illegal = run(dir, ["transition", rejected.id, "approved"]);
  assert.notEqual(illegal.status, 0, "rejected_auto → approved must be refused");
  const recs = JSON.parse(run(dir, ["list"]).stdout);
  assert.equal(recs.find((r) => r.id === rejected.id).status, "rejected_auto");
});

test("rejection without a reason is refused", () => {
  const dir = scratchDir();
  const { id } = JSON.parse(run(dir, ["upsert"], thistle).stdout);
  const t = run(dir, ["transition", id, "rejected_auto"]);
  assert.notEqual(t.status, 0, "rejected_auto without a reason must be refused");
  assert.equal(JSON.parse(run(dir, ["list"]).stdout)[0].status, "seen");
});

test("override resurrects a rejection to queued, reason mandatory, approve still illegal", () => {
  const dir = scratchDir();
  const { id } = JSON.parse(run(dir, ["upsert"], thistle).stdout);
  run(dir, ["transition", id, "rejected_auto", "H4: fronts an A-road"]);

  const noReason = run(dir, ["transition", id, "queued"]);
  assert.notEqual(noReason.status, 0, "override without a reason must be refused");

  const direct = run(dir, ["transition", id, "approved", "looks fine actually"]);
  assert.notEqual(direct.status, 0, "rejected_auto → approved stays illegal");

  const override = run(dir, ["transition", id, "queued", "A-road setback is fine here, rule too strict"]);
  assert.equal(override.status, 0, `override failed: ${override.stderr}`);
  const rec = JSON.parse(run(dir, ["list"]).stdout)[0];
  assert.equal(rec.status, "queued");
  assert.equal(rec.history.at(-1).note, "A-road setback is fine here, rule too strict");

  run(dir, ["transition", id, "notified"]);
  run(dir, ["transition", id, "rejected_user", "changed my mind"]);
  const userOverride = run(dir, ["transition", id, "queued", "actually let's view it"]);
  assert.equal(userOverride.status, 0, "rejected_user must also be overridable");
});

test("a decision can beat the notified transition (Telegram button race)", () => {
  // The card is sent, then the run marks the record notified. Thomas can press
  // the button in between - his decision must not be refused for arriving
  // fast. Found live 2026-08-01.
  const dir = scratchDir();
  const { id } = JSON.parse(run(dir, ["upsert"], thistle).stdout);
  run(dir, ["transition", id, "queued"]);
  const rejected = run(dir, ["transition", id, "rejected_user", "feels like a corridor"]);
  assert.equal(rejected.status, 0, `queued → rejected_user must be allowed: ${rejected.stderr}`);

  const dir2 = scratchDir();
  const { id: id2 } = JSON.parse(run(dir2, ["upsert"], thistle).stdout);
  run(dir2, ["transition", id2, "queued"]);
  assert.equal(run(dir2, ["transition", id2, "approved"]).status, 0, "queued → approved likewise");
});

test("user rejection reason round-trips verbatim into history", () => {
  const dir = scratchDir();
  const { id } = JSON.parse(run(dir, ["upsert"], thistle).stdout);
  run(dir, ["transition", id, "queued"]);
  run(dir, ["transition", id, "notified"]);
  run(dir, ["transition", id, "rejected_user", "too far from the pub"]);
  const rec = JSON.parse(run(dir, ["list"]).stdout)[0];
  assert.equal(rec.status, "rejected_user");
  assert.equal(rec.history.at(-1).note, "too far from the pub");
});

test("offer_rejected records a landlord saying no to us, distinct from losing to another tenant", () => {
  // Found live 2026-08-06: Thomas offered, the landlord
  // turned it down. None of the existing terminals say that. rejected_user
  // means WE said no; lost_let_agreed asserts it was let to someone else,
  // which we had not verified; withdrawn means the listing was pulled.
  // Filing a rejected offer under any of them would put a false statement on
  // the shared dashboard. The reason is mandatory - why our offers fail is
  // the most valuable calibration data in the whole hunt.
  const dir = scratchDir();
  const { id } = JSON.parse(run(dir, ["upsert"], thistle).stdout);
  for (const s of ["queued", "notified", "approved", "enquiry_sent", "viewing_booked", "viewing_done"]) {
    run(dir, ["transition", id, s]);
  }
  const noReason = run(dir, ["transition", id, "offer_rejected"]);
  assert.notEqual(noReason.status, 0, "offer_rejected without a reason must be refused");

  const ok = run(dir, ["transition", id, "offer_rejected", "landlord took a higher offer"]);
  assert.equal(ok.status, 0, `viewing_done → offer_rejected must be allowed: ${ok.stderr}`);
  const rec = JSON.parse(run(dir, ["list"]).stdout)[0];
  assert.equal(rec.status, "offer_rejected");
  assert.equal(rec.history.at(-1).note, "landlord took a higher offer");

  // An application can also fail, so applied must reach it too.
  const dir2 = scratchDir();
  const { id: id2 } = JSON.parse(run(dir2, ["upsert"], thistle).stdout);
  for (const s of ["queued", "notified", "approved", "enquiry_sent", "viewing_booked", "viewing_done", "applied"]) {
    run(dir2, ["transition", id2, s]);
  }
  const afterApply = run(dir2, ["transition", id2, "offer_rejected", "referencing failed"]);
  assert.equal(afterApply.status, 0, `applied → offer_rejected must be allowed: ${afterApply.stderr}`);
});

test("approved and enquiry_sent can reject directly — new facts can kill a candidate before any viewing", () => {
  // Found live 2026-08-03: a listing's published availability turned out
  // to be "now" (as another's had before), and Thomas rejected it while
  // it was still enquiry_sent, no viewing ever booked. The lifecycle only let
  // enquiry_sent go to viewing_booked, and approved only to enquiry_sent —
  // both dead ends for "no" arriving before a viewing exists. Same class of
  // bug as viewing_booked/viewing_done; the fix generalises the same way.
  const dir = scratchDir();
  const { id } = JSON.parse(run(dir, ["upsert"], thistle).stdout);
  for (const s of ["queued", "notified", "approved", "enquiry_sent"]) {
    run(dir, ["transition", id, s]);
  }
  const rejected = run(dir, ["transition", id, "rejected_user", "available now, not holding to 1 Sep"]);
  assert.equal(rejected.status, 0, `enquiry_sent → rejected_user must be allowed: ${rejected.stderr}`);
  const rec = JSON.parse(run(dir, ["list"]).stdout)[0];
  assert.equal(rec.history.at(-1).note, "available now, not holding to 1 Sep");

  const dir2 = scratchDir();
  const { id: id2 } = JSON.parse(run(dir2, ["upsert"], thistle).stdout);
  for (const s of ["queued", "notified", "approved"]) {
    run(dir2, ["transition", id2, s]);
  }
  const rejected2 = run(dir2, ["transition", id2, "rejected_user", "changed our minds before the enquiry went in"]);
  assert.equal(rejected2.status, 0, `approved → rejected_user must be allowed: ${rejected2.stderr}`);
});

test("a viewed property can be rejected — the point of viewing is to say no", () => {
  // Found live 2026-08-03: Thomas viewed a house, judged the
  // reception too small, and the lifecycle had nowhere to put that. The only
  // exits from viewing_booked/viewing_done were `applied`, `lost_let_agreed`
  // (someone else took it) and `withdrawn` (the agent pulled it) — none of
  // which mean "we saw it and said no". A viewing that can only end in an
  // application is not a viewing.
  const dir = scratchDir();
  const { id } = JSON.parse(run(dir, ["upsert"], thistle).stdout);
  for (const s of ["queued", "notified", "approved", "enquiry_sent", "viewing_booked"]) {
    run(dir, ["transition", id, s]);
  }
  run(dir, ["transition", id, "viewing_done", "viewed 2026-08-03 17:30"]);
  const rejected = run(dir, ["transition", id, "rejected_user", "too small and too grubby"]);
  assert.equal(rejected.status, 0, `viewing_done → rejected_user must be allowed: ${rejected.stderr}`);
  const rec = JSON.parse(run(dir, ["list"]).stdout)[0];
  assert.equal(rec.history.at(-1).note, "too small and too grubby");

  // Rejecting straight off the booking (seen it in passing, cancelled) too.
  const dir2 = scratchDir();
  const { id: id2 } = JSON.parse(run(dir2, ["upsert"], thistle).stdout);
  for (const s of ["queued", "notified", "approved", "enquiry_sent", "viewing_booked"]) {
    run(dir2, ["transition", id2, s]);
  }
  const early = run(dir2, ["transition", id2, "rejected_user", "walked past it, no"]);
  assert.equal(early.status, 0, `viewing_booked → rejected_user must be allowed: ${early.stderr}`);

  // A reason stays mandatory on both paths.
  const dir3 = scratchDir();
  const { id: id3 } = JSON.parse(run(dir3, ["upsert"], thistle).stdout);
  for (const s of ["queued", "notified", "approved", "enquiry_sent", "viewing_booked", "viewing_done"]) {
    run(dir3, ["transition", id3, s]);
  }
  assert.notEqual(
    run(dir3, ["transition", id3, "rejected_user"]).status,
    0,
    "post-viewing rejection without a reason must still be refused"
  );
});

test("update patches assessment fields but refuses lifecycle-owned fields", () => {
  const dir = scratchDir();
  const { id } = JSON.parse(run(dir, ["upsert"], thistle).stdout);

  const up = run(dir, ["update", id], {
    scores: { total: 5, breakdown: { property_type: 3, garden: 2 } },
    flags: ["H3"],
    evidence: { H2: "reception 4.2m x 3.8m separate from bedrooms" },
  });
  assert.equal(up.status, 0, `update failed: ${up.stderr}`);

  const rec = JSON.parse(run(dir, ["list"]).stdout)[0];
  assert.equal(rec.scores.total, 5);
  assert.deepEqual(rec.flags, ["H3"]);
  assert.equal(rec.evidence.H2, "reception 4.2m x 3.8m separate from bedrooms");

  const illegal = run(dir, ["update", id], { status: "approved" });
  assert.notEqual(illegal.status, 0, "update must not set lifecycle-owned fields");
  assert.equal(JSON.parse(run(dir, ["list"]).stdout)[0].status, "seen");
});

test("pending lists notified records due a re-nudge, exactly once", () => {
  const dir = scratchDir();
  const { id } = JSON.parse(run(dir, ["upsert"], thistle).stdout);
  run(dir, ["transition", id, "queued"]);
  run(dir, ["transition", id, "notified"]);

  const notDue = run(dir, ["pending", "--hours=12"]);
  assert.equal(notDue.status, 0, `pending failed: ${notDue.stderr}`);
  assert.deepEqual(JSON.parse(notDue.stdout), [], "just-notified record is not yet due");

  const due = JSON.parse(run(dir, ["pending", "--hours=0"]).stdout);
  assert.equal(due.length, 1);
  assert.equal(due[0].id, id);

  run(dir, ["update", id], { renudged: true });
  assert.deepEqual(
    JSON.parse(run(dir, ["pending", "--hours=0"]).stdout),
    [],
    "renudged record must never come due again"
  );
});

test("heartbeat appends one parseable line per run to runs.jsonl", () => {
  const dir = scratchDir();
  const h1 = run(dir, ["heartbeat"], { portals: { rightmove: "ok", zoopla: "ok" }, seen: 12, new: 2, errors: [] });
  assert.equal(h1.status, 0, `heartbeat failed: ${h1.stderr}`);
  run(dir, ["heartbeat"], { portals: { rightmove: "blocked", zoopla: "ok" }, seen: 12, new: 0, errors: ["rightmove challenge"] });

  const lines = readFileSync(join(dir, "runs.jsonl"), "utf8").trim().split("\n");
  assert.equal(lines.length, 2);
  const [first, second] = lines.map((l) => JSON.parse(l));
  assert.equal(first.new, 2);
  assert.ok(first.timestamp, "heartbeat must stamp a timestamp");
  assert.equal(second.portals.rightmove, "blocked");
});

test("upserted listing is visible via list with status seen", () => {
  const dir = scratchDir();

  const up = run(dir, ["upsert"], thistle);
  assert.equal(up.status, 0, `upsert failed: ${up.stderr}`);

  const ls = run(dir, ["list"]);
  assert.equal(ls.status, 0, `list failed: ${ls.stderr}`);
  const listings = JSON.parse(ls.stdout);
  assert.equal(listings.length, 1);
  const rec = listings[0];
  assert.equal(rec.address, "12 Thistle Road, London, ZZ5 5DH");
  assert.equal(rec.price_pcm, 3800);
  assert.equal(rec.status, "seen");
});
