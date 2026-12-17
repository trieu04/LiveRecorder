// The web pages of a primary and a secondary: machine table, plan owner and
// move control, machine picker, sync status, and pins moved out of localStorage.
// Usage: node tests/e2e/check-sync-ui.mjs [screenshot-folder]
import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { createConnection, createServer } from "node:net";
import { chromium } from "playwright-core";
import { Instance, codeRoot, until } from "./instance.mjs";

const shots = process.argv[2];
const root = await codeRoot();
const osv = new Instance(root, "osv", { port: 17480, syncPort: 17481 });
const mac = new Instance(root, "mac", { port: 17482 });
let open = true;
const sockets = new Set();
const tunnel = createServer((socket) => {
  if (!open) return socket.destroy();
  const upstream = createConnection(17481, "127.0.0.1");
  for (const s of [socket, upstream]) {
    sockets.add(s);
    s.on("error", () => {});
    s.on("close", () => sockets.delete(s));
  }
  socket.pipe(upstream).pipe(socket);
}).listen(17483, "127.0.0.1");
let browser;
try {
  const quick = { minutes: 5, gapSeconds: 1, jitterSeconds: 0 };
  await osv.init({ ".recorder/checks.json": quick });
  await mac.init({ ".recorder/checks.json": quick, ".recorder/saved-channels.json": ["alpha"] });
  const token = (await osv.command("src/node-admin.js", "invite", "Mac mini", "--self", "osv")).match(/node:join \S+ (\S+)/)[1];
  await mac.command("src/node-admin.js", "join", "http://127.0.0.1:17483", token);
  await osv.start();
  await mac.start();
  const macId = JSON.parse(await mac.read(".recorder/node.json")).id;
  const osvId = JSON.parse(await osv.read(".recorder/node.json")).id;
  await until(async () => (await osv.get("/sessions")).nodes.length === 2 && (await osv.get("/sessions")).nodes.every((n) => n.online),
    { message: "nodes not online" });
  await mac.post(`/start?name=alpha&when=auto&quality=none&node=${macId}`);
  await until(async () => (await osv.get("/sessions")).plans.some((p) => p.name === "alpha" && p.owner === macId), { message: "plan not on osv" });

  browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort());
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // An older build kept pins in this browser.
  await page.goto(osv.url);
  await page.evaluate(() => localStorage.setItem("pinnedChannels", JSON.stringify(["alpha"])));
  await page.goto(osv.url + "/?page=channels");
  await until(async () => (await osv.get("/sessions")).pinnedChannels.includes("alpha"), { message: "pins not imported" });
  assert.equal(await page.evaluate(() => localStorage.getItem("pinnedChannels")), null);

  const row = page.locator('.channelRow[data-key="alpha"], .channelRow:has([data-pin="alpha"])').first();
  await row.waitFor();
  await page.waitForFunction(() => document.querySelector('[data-move="alpha"]'));
  assert.match(await row.innerText(), /Máy Mac mini/);
  if (shots) await page.screenshot({ path: join(shots, "sync-channels.png"), fullPage: true });
  // The machine picker sits on its own line above the actions, as tall as their buttons.
  const box = (selector) => row.locator(selector).first().boundingBox();
  const [pick, cancel] = [await box("[data-move]"), await box("[data-cancel]")];
  assert.equal(Math.round(pick.height), Math.round(cancel.height));
  assert.ok(pick.y + pick.height <= cancel.y, "machine picker not above the actions");
  // Machine filter: alpha belongs to the Mac.
  await page.waitForSelector("#channelNode:not([hidden])");
  await page.selectOption("#channelNode", osvId);
  await page.waitForSelector("#noChannels:not([hidden])");
  assert.match(page.url(), /cnode=/);
  await page.selectOption("#channelNode", macId);
  await row.waitFor();
  await page.selectOption("#channelNode", "");
  // Move the plan to osv from the row.
  await page.selectOption('[data-move="alpha"]', osvId);
  await until(async () => (await mac.get("/sessions")).plans.find((p) => p.name === "alpha")?.ownerName === "osv", { message: "move not applied" });

  // Machine picker in the record dialog.
  await page.click("#record");
  await page.waitForSelector("#nodeField:not([hidden])");
  const options = await page.locator("#recordNode option").allInnerTexts();
  assert.equal(options[0], "Tự chọn theo tải");
  assert.ok(options.some((o) => o.includes("Mac mini")));
  if (shots) await page.screenshot({ path: join(shots, "sync-record.png") });
  // Save a channel's options without recording.
  assert.ok(await page.isVisible("#saveRecordConfig"));
  await page.fill("#accounts", "@beta");
  await page.click('label:has(input[name="mode"][value="audio"])');
  await page.click("#saveRecordConfig");
  await until(async () => (await mac.get("/sessions")).recordingSettings?.channels?.beta?.quality === "audio",
    { message: "channel settings not saved" });
  assert.ok(!(await osv.get("/sessions")).plans.some((p) => p.name === "beta"));
  assert.ok(!(await osv.get("/sessions")).active.length);
  // Saving closes the dialog.
  await page.waitForFunction(() => !document.querySelector("dialog[open]"));

  // Machine table on the primary's settings page, editable.
  await page.click("#settingsTab");
  await page.waitForSelector("#nodesArticle:not([hidden]) .nodeTable");
  assert.equal(await page.locator(".nodeTable tbody tr").count(), 2);
  const macRow = page.locator(`tr[data-node="${macId}"]`);
  await macRow.locator("[data-max-jobs]").fill("7");
  await macRow.locator("[data-max-video]").fill("0");
  await macRow.locator("[data-save-node]").click();
  await until(async () => {
    const n = (await mac.get("/sessions")).nodes.find((x) => x.id === macId);
    return n?.maxJobs === 7 && n.maxVideo === 0;
  }, { message: "node settings not synced" });
  if (shots) await page.screenshot({ path: join(shots, "sync-settings.png"), fullPage: true });

  // The secondary shows when it lost the primary and how much is waiting.
  const second = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await second.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort());
  second.on("pageerror", (error) => errors.push(error.message));
  await second.goto(mac.url);
  open = false;
  for (const s of sockets) s.destroy();
  await mac.post("/saved-channels", { add: ["beta"] });
  await second.waitForFunction(() => /Mất kết nối máy chính \(\d+ thay đổi chờ gửi\)/.test(document.querySelector("#status").textContent), null, { timeout: 20000 });
  // The new status text must not widen the page beyond the header's own overflow.
  assert.ok(await second.evaluate(() => !document.querySelector("#status").getBoundingClientRect().right || document.querySelector("#status").getBoundingClientRect().right <= innerWidth));
  if (shots) await second.screenshot({ path: join(shots, "sync-offline-mobile.png") });
  open = true;
  await second.waitForFunction(() => !/Mất kết nối/.test(document.querySelector("#status").textContent), null, { timeout: 20000 });
  assert.deepEqual(errors, []);
  console.log("check-sync-ui: ok");
} catch (error) {
  console.error([...osv.logs, ...mac.logs].slice(-40).join("\n"));
  throw error;
} finally {
  await browser?.close();
  tunnel.close();
  for (const s of sockets) s.destroy();
  await osv.cleanup();
  await mac.cleanup();
  await rm(root, { recursive: true, force: true });
}
