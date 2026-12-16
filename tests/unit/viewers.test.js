import test from "node:test";
import assert from "node:assert/strict";
import { statsAverage, viewerAverage } from "../../src/analysis.js";
import { lives } from "../../src/cuts.js";

test("Average viewers by how long each sample lasted", () => {
  // 100 viewers for 1 minute, then 400 for 3 minutes.
  assert.deepEqual(
    viewerAverage([
      { ms: 0, viewers: 100 },
      { ms: 60000, viewers: 400 },
      { ms: 240000, viewers: 400 },
    ]),
    { averageViewers: 325, viewerMs: 240000 },
  );
  // Disconnected gaps do not count.
  assert.deepEqual(
    viewerAverage([
      { ms: 0, viewers: 10 },
      { ms: 1000, viewers: null },
      { ms: 9000, viewers: 30 },
      { ms: 10000, viewers: 30 },
    ]),
    { averageViewers: 20, viewerMs: 2000 },
  );
  assert.deepEqual(viewerAverage([{ ms: 0, viewers: 7 }]), { averageViewers: 7, viewerMs: 0 });
  assert.deepEqual(viewerAverage([{ ms: 0, viewers: null }]), { averageViewers: null, viewerMs: 0 });
});

test("Read the average from stats.csv", () => {
  const csv = "at,ms,viewers,totalHearts\n" +
    "2026-12-16T10:00:00.000Z,0,50,\n" +
    "2026-12-16T10:00:05.000Z,5000,,\n" +
    "2026-12-16T10:00:10.000Z,10000,150,9\n" +
    "2026-12-16T10:00:15.000Z,15000,150,12\n";
  assert.deepEqual(statsAverage(csv), { averageViewers: 100, viewerMs: 10000 });
});

test("Joined recordings weight their averages by observed time", () => {
  const base = { roomId: "1", status: "saved", size: 1, ms: 1000, started: 1 };
  const [live] = lives([
    { ...base, id: "a-2026-12-16T10-00-00.000Z-x", averageViewers: 100, viewerMs: 3000, hearts: 5 },
    { ...base, id: "a-2026-12-16T11-00-00.000Z-y", averageViewers: 200, viewerMs: 1000, hearts: 9 },
  ], new Map());
  assert.equal(live.averageViewers, 125);
  assert.equal(live.hearts, 9);
});
