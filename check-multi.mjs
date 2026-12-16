import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, symlink, writeFile, copyFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

const root = await mkdtemp(join(tmpdir(), "lr-multi-"));
for (const file of [
  "manager.js",
  "web.js",
  "music.js",
  "cuts.js",
  "media.js",
  "storage.js",
  "package.json",
  "analysis.js",
  "participants.js",
])
  await copyFile(file, join(root, file));
for (const file of ["public", "node_modules"])
  await symlink(join(process.cwd(), file), join(root, file));
await writeFile(
  join(root, "record.js"),
  `
import {writeFileSync} from 'node:fs'
import {journal,analyze} from './analysis.js'
const dir=process.env.LIVE_RECORDER_DIR
const quality=process.argv[4]
if (quality !== 'none') writeFileSync(dir+'/video.mkv','test')
else if (process.argv[3] !== '0') process.exit(1)
const log=journal(dir,quality)
log('connected',{viewerCount:12,totalLikeCount:321})
const user={id:'9777777777777777777',displayId:'testviewer',nickname:'Viewer',avatarThumb:{urlList:['https://example.org/avatar?x=1&y=2']},followInfo:{followerCount:'1234'}}
log('chat',{user,content:'<img src=x> test'})
log('like',{user,count:9,total:'330'})
process.on('SIGINT',async()=>{log('stop');await analyze(dir);process.exit(0)})
setInterval(()=>{},5000)
`,
);
await writeFile(
  join(root, "probe.js"),
  `
  export async function isLive(name) { return name !== "offline"; }
`,
);
const startServer = () =>
  spawn(process.execPath, ["web.js"], {
    cwd: root,
    env: { ...process.env, PORT: "17451" },
    stdio: ["ignore", "pipe", "inherit"],
  });
let server = startServer();
const startRecorder = () =>
  spawn(process.execPath, ["manager.js"], {
    cwd: root,
    stdio: ["ignore", "pipe", "inherit"],
  });
let browser, recorder;
try {
  await once(server.stdout, "data");
  browser = await chromium.launch({ channel: "chrome" });
  const p = await browser.newPage();
  await p.route("https://example.org/**", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle cx="12" cy="12" r="12"/></svg>',
    }),
  );
  p.setDefaultTimeout(9000);
  const url = "http://127.0.0.1:17451";
  await p.goto(url);
  await p.waitForSelector("#recorderNotice");
  assert.equal(
    (
      await fetch(url + "/start?name=offline", {
        method: "POST",
        headers: { "X-Recorder": "1" },
      })
    ).status,
    503,
  );
  recorder = startRecorder();
  await once(recorder.stdout, "data");
  await p.waitForSelector("#recorderNotice", { state: "hidden" });
  await p.click("#record");
  await p.fill("#accounts", "@test1\n@test2");
  await p.click("form button[type=submit]");
  await p.waitForSelector(".channel .live");
  assert.equal(await p.locator(".channel").count(), 2);
  server.kill("SIGINT");
  await once(server, "close");
  server = startServer();
  await once(server.stdout, "data");
  assert.equal(
    (await (await fetch(url + "/sessions")).json()).active.length,
    2,
  );
  const duplicate = await fetch(url + "/start?name=Test1", {
    method: "POST",
    headers: { "X-Recorder": "1" },
  });
  assert.equal(duplicate.status, 409);
  await p.setViewportSize({ width: 390, height: 844 });
  assert.equal(await p.evaluate(() => document.body.scrollWidth), 390);
  await p
    .locator(".channel")
    .filter({ hasText: "@test1" })
    .locator(".end")
    .click();
  await p.click("dialog .stop");
  await p.waitForSelector("#history .saved");
  assert.equal(await p.locator(".channel").count(), 1);
  assert.match(await p.locator(".channel").innerText(), /test2/);
  await p.click("#record");
  await p.fill("#accounts", "https://www.tiktok.com/@Test1/live");
  assert.equal(
    await p.getAttribute("[data-channel=test1]", "aria-pressed"),
    "true",
  );
  assert.equal(
    await p.inputValue("#accounts"),
    "https://www.tiktok.com/@Test1/live",
  );
  await p.fill("#accounts", "@test1\nhttps://www.tiktok.com/@Test1/live");
  assert.equal(await p.innerText("#channelCount"), "1 kênh");
  assert.ok(await p.locator("[data-channel=test2]").isDisabled());
  await p.fill("#accounts", "@other");
  await p.click("[data-channel=test1]");
  assert.equal(await p.inputValue("#accounts"), "@other\n@test1");
  await p.click("#closeDialog");
  await p.click(".replay");
  await p.waitForSelector("#choose:not(:empty)");
  assert.match(await p.locator("#choose").innerText(), /test1/);
  await p.waitForFunction(
    () => document.querySelector("#events .avatar img")?.naturalWidth === 24,
  );
  await p.locator(".personName").first().click();
  assert.equal(
    await p.getAttribute("#body > .avatar img", "src"),
    "https://example.org/avatar?x=1&y=2",
  );
  await p.locator("#body > .avatar img").dispatchEvent("error");
  assert.equal(await p.locator("#body > .avatar img").count(), 0);
  assert.equal(await p.innerText("#body > .avatar"), "V");
  assert.match(await p.locator(".person").innerText(), /1234/);
  assert.equal(await p.locator(".personalHistory button").count(), 2);
  assert.equal(await p.locator(".personalHistory img").count(), 0);
  await p.click("#closeDialog");
  await p.click("#download");
  for (const file of ["interactions.jsonl", "participants.json"]) {
    const url = await p.locator('a[href$="' + file + '"]').getAttribute("href");
    const response = await p.request.get(new URL(url, p.url()).href);
    assert.equal(response.status(), 200);
    assert.match(await response.text(), /testviewer/);
  }
  await p.click("#closeDialog");
  assert.equal(
    (await (await fetch(url + "/sessions")).json()).active.length,
    1,
  );
  await p.click("#archive");
  await p.click("#storage");
  await p.click("#applyStorage");
  await p.waitForSelector("dialog", { state: "hidden" });
  await p.click(".trash");
  await p.click("#cancelErase");
  await p.check("#all");
  assert.equal(await p.locator("input[data-pick]:checked").count(), 1);
  await p.click("#remove");
  await p.click("#erase");
  await p.waitForSelector(".replay", { state: "detached" });
  const listing = await (await fetch(url + "/sessions")).json();
  assert.equal(listing.ids.length, 1);
  const key = listing.active[0];
  const denied = await fetch(url + "/delete?id=" + key + "&disk=", {
    method: "POST",
    headers: { "X-Recorder": "1", "X-Confirm-Delete": key },
  });
  assert.equal(denied.status, 409);
  await p.click("#record");
  await p.fill("#accounts", "@stats");
  await p.check('input[value="audio"]');
  assert.ok(await p.isDisabled("#interval"));
  await p.check('input[value="video"]');
  await p.selectOption("#quality", "sd");
  assert.ok(await p.isEnabled("#interval"));
  await p.check('input[value="none"]');
  assert.ok(await p.isHidden("#interval"));
  await p.click("form button[type=submit]");
  const stats = p.locator(".channel").filter({ hasText: "@stats" });
  await stats.locator(".live").waitFor();
  await stats.locator(".end").click();
  await p.click("dialog .stop");
  await p.waitForSelector("#history .saved");
  await p.click(".replay");
  await p.waitForFunction(() =>
    document.querySelector("#choose").textContent.includes("@stats"),
  );
  assert.match(await p.innerText("#choose"), /Đã lưu/);
  assert.ok(await p.isHidden("#studio"));
  await p.click("#archive");
  await p.click("#record");
  await p.fill("#accounts", "@offline");
  await p.click("#saveChannels");
  await p.click("#closeDialog");
  await p.reload();
  await p.waitForSelector(".channel");
  await p.click("#record");
  await p.click("[data-channel=offline]");
  assert.equal(await p.inputValue("#accounts"), "@offline");
  await p.check('input[value="timer"]');
  await p.check("#limitTime");
  await p.fill("#startAt", "2099-01-01T10:00");
  await p.fill("#endAt", "2099-01-01T09:00");
  await p.click("form button[type=submit]");
  await p.waitForSelector("#err:not(:empty)");
  await p.fill("#endAt", "2099-01-01T11:00");
  await p.click("form button[type=submit]");
  await p.click("[data-cancel=offline]");
  await p.waitForSelector("#plans", { state: "hidden" });
  await p.click("#record");
  await p.fill("#accounts", "@offline, @online");
  await p.check('input[value="auto"]');
  await p.click("form button[type=submit]");
  await p.waitForSelector("[data-cancel=online]");
  const listingNow = async () => (await fetch(url + "/sessions")).json();
  const post = (path) =>
    fetch(url + path, { method: "POST", headers: { "X-Recorder": "1" } });
  const start = Date.now() + 2300;
  assert.equal(
    (
      await post(
        "/start?name=timed&when=timer&start=" +
          start +
          "&end=" +
          (start + 3500),
      )
    ).status,
    200,
  );
  server.kill("SIGTERM");
  await once(server, "close");
  await new Promise((resolve) => setTimeout(resolve, 4000));
  server = startServer();
  await once(server.stdout, "data");
  const during = await listingNow();
  assert.ok(during.active.some((k) => k.startsWith("timed-")));
  assert.ok(during.active.some((k) => k.startsWith("online-")));
  assert.ok(!during.ids.some((k) => k.startsWith("offline-")));
  assert.equal(during.plans.length, 2);
  await new Promise((resolve) => setTimeout(resolve, 3500));
  const after = await listingNow();
  assert.equal(
    after.sessions.find((s) => s.id.startsWith("timed-")).status,
    "saved",
  );
  recorder.kill("SIGINT");
  await once(recorder, "close");
  const stopped = await listingNow();
  assert.equal(stopped.recorderOnline, false);
  assert.equal(stopped.active.length, 0);
  assert.equal(
    stopped.sessions.find((s) => s.id.startsWith("test2-")).status,
    "saved",
  );
  assert.equal(
    stopped.sessions.find((s) => s.id.startsWith("online-")).status,
    "saved",
  );
  recorder = startRecorder();
  await once(recorder.stdout, "data");
  const restored = await listingNow();
  assert.equal(restored.recorderOnline, true);
  assert.equal(restored.plans.length, 2);
  console.log("Multi-session, restart, scheduling and deletion checks passed");
} finally {
  await browser?.close();
  if (recorder && recorder.exitCode === null && recorder.signalCode === null) {
    recorder.kill("SIGTERM");
    await once(recorder, "close");
  }
  if (server.exitCode === null && server.signalCode === null) {
    server.kill();
    await once(server, "close");
  }
  await rm(root, { recursive: true, force: true });
}
