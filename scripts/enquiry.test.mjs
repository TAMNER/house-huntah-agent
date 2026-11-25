import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ENQUIRY = join(import.meta.dirname, "enquiry.mjs");
const STORE = join(import.meta.dirname, "store.mjs");

function seededStore() {
  const dir = mkdtempSync(join(tmpdir(), "pf-enquiry-"));
  const res = spawnSync(process.execPath, [STORE, `--data-dir=${dir}`, "upsert"], {
    input: JSON.stringify({
      portal: "zoopla",
      portal_id: "70000001",
      url: "https://www.zoopla.co.uk/to-rent/details/70000001/",
      address: "14 Larkspur Road, London ZZ4",
      price_pcm: 4250,
      agent: "Example Lettings",
    }),
    encoding: "utf8",
  });
  return { dir, id: JSON.parse(res.stdout).id };
}

function run(args) {
  const res = spawnSync(process.execPath, [ENQUIRY, ...args], { encoding: "utf8" });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

// Expected text is built from the SPEC §7 literal (typed here independently),
// with the slots filled the way enquiry.mjs is specified to fill them.
const spec7 = (propertyLine, standout) =>
  `Hi${propertyLine} — we're a group of four friends looking to rent from 1 September. We've all lived together before and are currently in/around Kingsmere, so we know and love the area and have friends nearby. Three of us are working professionals (a staff nurse, a freelance graphic designer, and one working in hospitality); the fourth is a financial analyst returning from a planned career break, currently studying and interviewing, with savings and a UK guarantor earning £150k+ ready to cover referencing. References available immediately, no pets, all non-smokers. We're considerate, house-proud, keen cooks, and looking for a long-term home. ${standout}We can view at short notice — same day if needed. — Thomas Marsh, +44 7700 900123`;

test("renders the signed-off blurb byte-exact with address and standout woven in", () => {
  const { dir, id } = seededStore();
  const r = run([`--data-dir=${dir}`, id, "--standout=The patio and big kitchen are exactly what we're after. "]);
  assert.equal(r.status, 0, `enquiry failed: ${r.stderr}`);
  const out = JSON.parse(r.stdout);
  assert.equal(
    out.text,
    spec7(", regarding 14 Larkspur Road, London ZZ4", "The patio and big kitchen are exactly what we're after. ")
  );
  assert.equal(out.address, "14 Larkspur Road, London ZZ4");
  assert.equal(out.agent, "Example Lettings");
  assert.deepEqual(out.urls, ["https://www.zoopla.co.uk/to-rent/details/70000001/"]);
});

test("no standout still renders valid text", () => {
  const { dir, id } = seededStore();
  const r = run([`--data-dir=${dir}`, id]);
  assert.equal(r.status, 0);
  assert.equal(JSON.parse(r.stdout).text, spec7(", regarding 14 Larkspur Road, London ZZ4", ""));
});

test("unknown id fails non-zero", () => {
  const { dir } = seededStore();
  assert.notEqual(run([`--data-dir=${dir}`, "l999"]).status, 0);
});
