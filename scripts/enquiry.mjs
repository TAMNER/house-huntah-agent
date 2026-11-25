#!/usr/bin/env node
// Enquiry renderer — produces the byte-exact signed-off blurb (SPEC §7) for a
// stored listing. Sessions must use this, never retype the blurb.
// Usage: node enquiry.mjs [--data-dir=DIR] <id> [--standout="One sentence. "]
//   Output JSON: {text, address, price_pcm, agent, urls}
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { dataDirFrom, loadListings } from "./data.mjs";

const args = process.argv.slice(2);
const dataDir = dataDirFrom(process.argv.slice(2));
let standout = "";
const positional = [];
for (const a of args) {
  if (a.startsWith("--data-dir=")) { /* handled by dataDirFrom */ }
  else if (a.startsWith("--standout=")) standout = a.slice("--standout=".length);
  else positional.push(a);
}
const [id] = positional;

const listings = loadListings(dataDir);
const rec = listings.find((l) => l.id === id);
if (!rec) {
  console.error(`no listing with id ${id ?? "(none)"}`);
  process.exit(1);
}

const profile = JSON.parse(
  readFileSync(join(import.meta.dirname, "..", "config", "profile.json"), "utf8")
);
const text = profile.enquiry_template
  .replace("{property_line}", `, regarding ${rec.address}`)
  .replace("{standout_sentence}", standout);

console.log(
  JSON.stringify({
    text,
    address: rec.address,
    price_pcm: rec.price_pcm,
    agent: rec.agent ?? null,
    urls: rec.portals.map((p) => p.url).filter(Boolean),
  })
);
