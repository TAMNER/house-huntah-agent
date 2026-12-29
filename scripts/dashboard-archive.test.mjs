import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { renderDashboard } from "./dashboard.mjs";

const listings = JSON.parse(readFileSync(new URL("../data/listings.json", import.meta.url), "utf8"));
const runs = readFileSync(new URL("../data/runs.jsonl", import.meta.url), "utf8")
  .trim().split("\n").map((line) => JSON.parse(line));

test("archive demo is fictional, deterministic, and has no live controls or property links", () => {
  const first = renderDashboard({ listings, runs, archiveDemo: true });
  const second = renderDashboard({ listings, runs, archiveDemo: true });
  assert.equal(first, second, "the same checked-in sample records produce identical HTML");
  assert.match(first, /^<!doctype html>\s*<html lang="en-GB">/i);
  assert.match(first, /<meta charset="utf-8">/);
  assert.match(first, /Fictional demo/i);
  assert.doesNotMatch(first, /id="stale"|id="refresh"|location\.reload/i);
  assert.doesNotMatch(first, /href="https?:\/\//i);
  assert.doesNotMatch(first, /pipeline sweeps hourly|pipeline really is down|Last run:/i);
  assert.match(first, /id="demo-status"/);
  assert.match(first, /id="demo-search"/);
  assert.match(first, /data-demo-record/);
  assert.match(first, /aria-live="polite"/);
});

test("the regular dashboard keeps live freshness and refresh behavior", () => {
  const html = renderDashboard({ listings, runs });
  assert.match(html, /id="stale"/);
  assert.match(html, /id="refresh"/);
  assert.match(html, /location\.reload/);
});
