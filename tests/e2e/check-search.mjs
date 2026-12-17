// Channel stats, comment search and viewer history read from events.sqlite.
// Usage: node tests/e2e/check-search.mjs [screenshot-folder]
import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

const home = await mkdtemp(join(tmpdir(), "lr-search-"));
const shots = process.argv[2];
const port = 17452;
const url = `http://127.0.0.1:${port}`;
const fan = { userId: "7000000000000000001", username: "fan.one", nickname: "Fan Một", profile: { followers: "321" } };
const other = { userId: "7000000000000000002", username: "fan.two", nickname: "Fan Hai" };

async function session(folder, start, room, rows) {
  const dir = join(home, "recordings", folder);
  await mkdir(dir, { recursive: true });
  const lines = [
    { ms: 0, type: "start", quality: "none" },
    { ms: 5, type: "connected", roomId: room, viewers: 40, hearts: 10 },
    ...rows,
    { ms: 600000, type: "sample", viewers: 40, hearts: 99 },
    { ms: 600001, type: "stop", reason: "streamEnd" },
  ].map((row) => JSON.stringify({ at: new Date(start + row.ms).toISOString(), viewers: null, hearts: null, ...row }));
  await writeFile(join(dir, "events.jsonl"), lines.join("\n") + "\n");
  await writeFile(join(dir, "summary.json"), "{}");
}
const day = Date.parse("2026-12-10T13:00:00Z");
await session("host-2026-12-10T13-00-00.000Z-aaaaaa", day, "11", [
  { ms: 1000, type: "chat", ...fan, comment: "Xin chào chị, đẹp quá", messageId: "m1", sequence: 1 },
  { ms: 2000, type: "chat", ...other, comment: "Chúc ngủ ngon", messageId: "m2", sequence: 2 },
  { ms: 3000, type: "gift", ...fan, giftId: "5655", gift: "Rose", diamondsPerGift: 1, repeatCount: 5, groupId: "g1", messageId: "m3", sequence: 3 },
  { ms: 4000, type: "like", ...fan, likes: 12, sequence: 4 },
]);
await session("other.host-2026-12-11T13-00-00.000Z-bbbbbb", day + 86400000, "22", [
  { ms: 1000, type: "chat", ...fan, comment: "Lại gặp nhau rồi, xin chào", messageId: "m4", sequence: 1 },
]);

const server = spawn(process.execPath, ["src/web.js"], {
  env: { ...process.env, LIVE_RECORDER_HOME: home, PORT: String(port) },
  stdio: ["ignore", "pipe", "inherit"],
});
let browser;
try {
  await once(server.stdout, "data");
  // Stats read the journals into events.sqlite on first use.
  const stats = await (await fetch(url + "/channel-stats?user=host")).json();
  assert.equal(stats.totals.lives, 1);
  assert.equal(stats.totals.coins, 5);
  assert.equal(stats.topChatters[0].username, "fan.one");
  // Accents and đ are optional; the last word matches as a prefix.
  const found = await (await fetch(url + "/comments?q=" + encodeURIComponent("xin chao"))).json();
  assert.deepEqual(found.results.map((r) => r.channel).sort(), ["host", "other.host"]);
  assert.equal((await (await fetch(url + "/comments?q=dep%20qu&channel=host")).json()).results.length, 1);
  assert.equal((await (await fetch(url + "/comments?q=chao&channel=nobody")).json()).results.length, 0);
  assert.equal((await fetch(url + "/comments?q=x&channel=../x")).status, 400);
  const history = await (await fetch(url + "/viewer?key=" + encodeURIComponent("id:" + fan.userId))).json();
  assert.deepEqual([history.totals.lives, history.totals.channels, history.totals.chat, history.totals.coins, history.totals.likes], [2, 2, 2, 5, 12]);
  assert.equal(history.person.profile.followers, 321);
  assert.equal((await fetch(url + "/viewer?key=id:404")).status, 404);
  assert.equal((await fetch(url + "/viewer?key=bad")).status, 400);

  browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  // Never reach TikTok from a check.
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort());
  await page.route("**/account**", (route) => route.fulfill({ status: 404, body: "{}" }));
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(url + "/?page=stats&channel=host");
  await page.locator(".statsTiles").waitFor();
  await page.fill("#commentQuery", "dep qua");
  await page.locator(".commentList li").first().waitFor();
  assert.equal(await page.locator(".commentList li").count(), 1);
  assert.match(await page.locator(".commentList").innerText(), /đẹp quá/);
  await page.check("#commentAll");
  await page.fill("#commentQuery", "xin chao");
  await page.waitForFunction(() => document.querySelectorAll(".commentList li").length === 2);
  assert.match(await page.locator(".commentList").innerText(), /@other\.host/);
  if (shots) await page.screenshot({ path: join(shots, "search.png"), fullPage: true });
  await page.locator(".commentList [data-person]").first().click();
  await page.locator("#viewer .viewerTiles").waitFor();
  const dialog = await page.locator("#viewer").innerText();
  assert.match(dialog, /Fan Một/);
  assert.match(dialog, /@other\.host/);
  assert.match(dialog, /5 xu/);
  if (shots) await page.screenshot({ path: join(shots, "viewer.png") });
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#viewer").evaluate((d) => d.open), false);
  // A person in the top lists opens the same history.
  await page.locator(".statsList [data-person]").first().click();
  await page.locator("#viewer .viewerTiles").waitFor();
  await page.locator('#viewer [data-stats-channel="other.host"]').click();
  await page.waitForFunction(() => new URLSearchParams(location.search).get("channel") === "other.host");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".statsList [data-person]").first().click();
  await page.locator("#viewer .viewerTiles").waitFor();
  if (shots) await page.screenshot({ path: join(shots, "viewer-mobile.png") });
  await page.keyboard.press("Escape");
  // The play button opens the recording with the feed filtered to the comment.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(url + "/?page=stats&channel=host");
  await page.fill("#commentQuery", "ngu ngon");
  await page.locator(".commentList .openFound").first().click();
  await page.waitForFunction(() => !document.getElementById("panel").hidden);
  assert.equal(await page.inputValue("#search"), "Chúc ngủ ngon");
  assert.equal(new URL(page.url()).searchParams.get("live"), "host-2026-12-10T13-00-00.000Z-aaaaaa");
  if (shots) await page.screenshot({ path: join(shots, "opened.png") });
  assert.deepEqual(errors, []);
  console.log("Comment search and viewer history checks passed");
} finally {
  await browser?.close();
  server.kill("SIGINT");
  await rm(home, { recursive: true, force: true });
}
