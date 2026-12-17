// Step 4: state.sqlite replaces the JSON files on a standalone machine. Old
// files are imported once, edits survive a restart, and the files stay current.
// Usage: node tests/e2e/check-state.mjs
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { Instance, codeRoot, until } from "./instance.mjs";

const root = await codeRoot();
const solo = new Instance(root, "solo", { port: 17460 });
try {
  await solo.init({
    ".recorder/saved-channels.json": ["alpha", "beta"],
    ".recorder/channel-notes.json": { alpha: { tags: ["Game"], note: "tối thứ 6" } },
    ".recorder/recording-settings.json": { defaults: null, channels: { alpha: { quality: "audio", adaptive: false } } },
    ".recorder/checks.json": { minutes: 5, gapSeconds: 1, jitterSeconds: 0 },
    ".recorder/plans.json": [{ name: "gamma", mode: "auto", quality: "none", adaptive: false, interval: 0, previewMinutes: 10, start: 0, end: 0, lastCheck: Date.now() }],
  });
  await solo.start();
  let s = await solo.get("/sessions");
  assert.deepEqual(s.savedChannels, ["alpha", "beta"]);
  assert.deepEqual(s.channelNotes.alpha, { tags: ["Game"], note: "tối thứ 6" });
  assert.equal(s.recordingSettings.channels.alpha.quality, "audio");
  assert.deepEqual(s.plans.map((p) => [p.name, p.mode]), [["gamma", "auto"]]);
  assert.deepEqual(s.checks, { minutes: 5, gapSeconds: 1, jitterSeconds: 0 });
  assert.deepEqual(s.pinnedChannels, []);

  await solo.post("/pinned-channels", { add: ["beta"] });
  await solo.post("/channel-notes", { name: "beta", tags: ["Nhạc", "Game"], note: "" });
  await solo.post("/saved-channels", { remove: ["alpha"] });
  // An auto plan is checked at once; a LIVE channel starts recording.
  await solo.live(["delta"]);
  await solo.post("/start?name=delta&when=auto&quality=audio");
  await assert.rejects(solo.post("/start?name=delta&when=auto&quality=audio"), /đã có lịch/);
  await until(async () => (await solo.get("/sessions")).active.some((id) => id.startsWith("delta")), { message: "delta not recording" });
  await solo.live([]);
  await until(async () => !(await solo.get("/sessions")).active.length, { message: "recording did not end" });
  await solo.post("/start?name=epsilon&when=auto&quality=none");
  await solo.post("/cancel?id=gamma");

  // Restart: everything comes back from state.sqlite, not the JSON files.
  await rm(join(solo.home, ".recorder/plans.json"));
  await solo.stop();
  assert.ok(existsSync(join(solo.home, ".recorder/state.sqlite")));
  await solo.start();
  s = await solo.get("/sessions");
  assert.deepEqual(s.savedChannels, ["beta"]);
  assert.deepEqual(s.pinnedChannels, ["beta"]);
  assert.deepEqual(s.channelNotes.beta.tags, ["Nhạc", "Game"]);
  assert.deepEqual(s.plans.map((p) => p.name).sort(), ["delta", "epsilon"]);
  // The old files are still written for an earlier build.
  assert.deepEqual(JSON.parse(await solo.read(".recorder/saved-channels.json")), ["beta"]);
  assert.deepEqual(JSON.parse(await solo.read(".recorder/plans.json")).map((p) => p.name).sort(), ["delta", "epsilon"]);
  await solo.post("/checks?minutes=7&gapSeconds=1&jitterSeconds=0");
  assert.equal(JSON.parse(await solo.read(".recorder/checks.json")).minutes, 7);

  // Recorder events land in system-events.jsonl.
  const system = (await solo.read(".recorder/system-events.jsonl")).trim().split("\n").map((l) => JSON.parse(l));
  const types = new Set(system.map((e) => e.type));
  for (const type of ["check", "recordStart", "recordEnd"]) assert.ok(types.has(type), type);
  console.log("check-state: ok");
} catch (error) {
  console.error(solo.logs.slice(-30).join("\n"));
  throw error;
} finally {
  await solo.cleanup();
  await rm(root, { recursive: true, force: true });
}
