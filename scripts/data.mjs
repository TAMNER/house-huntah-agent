// The one module that knows where pipeline data lives and how it is shaped.
//
// Before this existed, five scripts each carried their own copy of
//   const p = join(dataDir, "listings.json");
//   const listings = existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : [];
// which meant the file layout, the missing-file behaviour, and the record
// shape were known in five places. Changing any of them meant five edits and
// four chances to break something silently.
//
// Interface (deliberately small — callers should need nothing else):
//   dataDirFrom(args)          resolve --data-dir=, else the repo's data/
//   loadListings(dataDir)      every listing, [] when the store is empty
//   saveListings(dataDir, l)   write them back, creating data/ if needed
//   loadRuns(dataDir)          heartbeat entries, oldest first
//   appendRun(dataDir, entry)  add one heartbeat line
//
// Record shape (listings.json is an array of):
//   { id, address, price_pcm, beds, baths, available_from,
//     portals: [{portal, portal_id, url}],   // merged across portals
//     status,                                // SPEC §8 lifecycle
//     flags: [],                             // confirm-at-viewing rule ids
//     scores: {total, breakdown} | null,
//     evidence: {<rule>: <note>},
//     telegram_message_id,                   // card, for swipe-reply matching
//     history: [{status, timestamp, note?, kind?}] }
import { readFileSync, writeFileSync, appendFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";

const REPO_DATA = join(import.meta.dirname, "..", "data");
const LISTINGS = "listings.json";
const RUNS = "runs.jsonl";

export const dataDirFrom = (args) => {
  const flag = args.find((a) => a.startsWith("--data-dir="));
  return flag ? flag.slice("--data-dir=".length) : REPO_DATA;
};

export const loadListings = (dataDir) => {
  const p = join(dataDir, LISTINGS);
  return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : [];
};

export const saveListings = (dataDir, listings) => {
  mkdirSync(dataDir, { recursive: true });
  writeFileSync(join(dataDir, LISTINGS), JSON.stringify(listings, null, 2) + "\n");
};

export const loadRuns = (dataDir) => {
  const p = join(dataDir, RUNS);
  if (!existsSync(p)) return [];
  return readFileSync(p, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
};

export const appendRun = (dataDir, entry) => {
  mkdirSync(dataDir, { recursive: true });
  appendFileSync(join(dataDir, RUNS), JSON.stringify(entry) + "\n");
};
