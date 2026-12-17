import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, symlink, writeFile, cp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

const root = await mkdtemp(join(tmpdir(), "lr-multi-"));
for (const file of ["src", "package.json"])
  await cp(file, join(root, file), { recursive: true });
for (const file of ["public", "node_modules"])
  await symlink(join(process.cwd(), file), join(root, file));
await writeFile(
  join(root, "src/record.js"),
  `
import {writeFileSync} from 'node:fs'
import {journal,analyze} from './analysis.js'
const dir=process.env.LIVE_RECORDER_DIR
const quality=process.argv[4]
if (quality !== 'none') writeFileSync(dir+'/video.mkv','test')
else if (process.argv[3] !== '0') process.exit(1)
const log=journal(dir,quality)
log('connected',{displayName:'Mây <live>',viewerCount:12,totalLikeCount:321})
const user={id:'9777777777777777777',displayId:'testviewer',nickname:'Viewer',avatarThumb:{urlList:['https://example.org/avatar?x=1&y=2']},followInfo:{followerCount:'1234'}}
log('chat',{user,content:'<img src=x> test'})
log('like',{user,count:9,total:'330'})
process.on('SIGINT',async()=>{log('stop');await analyze(dir);process.exit(0)})
setInterval(()=>{},5000)
`,
);
await writeFile(
  join(root, "src/probe.js"),
  `
  export async function accountProfile(name) { return { nickname: "Tên " + name }; }
  export async function liveNow(name) { return name !== "offline"; }
`,
);
const startServer = () =>
  spawn(process.execPath, ["src/web.js"], {
    cwd: root,
    env: { ...process.env, PORT: "17451" },
    stdio: ["ignore", "pipe", "inherit"],
  });
let server = startServer();
const startRecorder = () =>
  spawn(process.execPath, ["src/manager.js"], {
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
  await p.click("#settingsTab");
  await p.waitForSelector("#checkForm");
  assert.equal(await p.inputValue('[name="minutes"]'), "5");
  await p.fill('[name="minutes"]', "6");
  await p.click("#saveChecks");
  await p.getByText("Đã lưu cho lần khởi động bộ ghi tiếp theo.").waitFor();
  await p.click("#archive");
  recorder = startRecorder();
  await once(recorder.stdout, "data");
  await p.waitForSelector("#recorderNotice", { state: "hidden" });
  await p.click("#settingsTab");
  assert.equal(await p.inputValue('[name="minutes"]'), "6");
  await p.fill('[name="minutes"]', "5");
  await p.click("#saveChecks");
  await p.getByText("Đã lưu cho tất cả kênh.").waitFor();
  await p.click("#archive");
  await p.click("#record");
  assert.equal(await p.getAttribute("#accounts", "type"), "text");
  await p.fill("#accounts", "@test1, @test2");
  await p.click("form button[type=submit]");
  await p.waitForSelector("#err:not(:empty)");
  assert.equal((await (await fetch(url + "/sessions")).json()).active.length, 0);
  await p.fill("#accounts", "@test1");
  await p.click("form button[type=submit]");
  await p.waitForSelector(".channel time.live");
  // A manual recording can queue an auto plan for the next LIVE.
  await p.click("#favoriteGrid [data-auto=test1]");
  await p.waitForSelector("#favoriteGrid [data-cancel=test1]");
  assert.equal(await p.locator("#favoriteGrid .channel [data-stop]").count(), 1);
  await p.click("#favoriteGrid [data-cancel=test1]");
  await p.waitForSelector("#favoriteGrid [data-auto=test1]");
  await p.click("#record");
  await p.fill("#accounts", "@test2");
  await p.click("form button[type=submit]");
  await p.locator(".channel time.live").nth(1).waitFor();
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
  await p.waitForSelector("#history .saved", { state: "attached" });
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
  await p.locator("#accounts").blur();
  assert.equal(await p.inputValue("#accounts"), "@Test1");
  await p.fill("#accounts", "https://www.tiktok.com/@vh.maytrang.002?_r=1&_t=ZS-9CGf0BxitNZ");
  await p.press("#accounts", "Tab");
  assert.equal(await p.inputValue("#accounts"), "@vh.maytrang.002");
  const invalidUrl = "https://example.org/@test1?x=1";
  await p.fill("#accounts", invalidUrl);
  await p.locator("#accounts").blur();
  assert.equal(await p.inputValue("#accounts"), invalidUrl);
  assert.ok(await p.locator("[data-channel=test2]").isDisabled());
  await p.fill("#accounts", "@other");
  assert.equal(await p.locator("[data-channel]:visible").count(), 0);
  assert.ok(await p.isVisible("#quickChannels [role=status]"));
  await p.fill("#accounts", "@TeSt1");
  assert.ok(await p.isHidden("[data-channel=test2]"));
  await p.click("[data-channel=test1]");
  assert.equal(await p.inputValue("#accounts"), "@test1");
  await p.click("#closeDialog");
  await p.click("#recordingsTab");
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
  await p.click("#settingsTab");
  assert.equal(await p.inputValue("#defaultInterval"), "30");
  await p.fill("#defaultInterval", "45");
  assert.deepEqual((await p.locator("#defaultQuality option").allTextContents()).slice(0, 4),
    ["FULL_HD1", "HD1", "SD1", "SD2"]);
  await p.selectOption("#defaultQuality", "hd");
  assert.equal(await p.isChecked("#defaultAdaptive"), false);
  await p.check("#defaultAdaptive");
  await p.click("#savePreferences");
  await p.getByText("Đã lưu trong LiveRecorder.").waitFor();
  await p.click("#storage");
  await p.click("#applyStorage");
  await p.waitForSelector("dialog", { state: "hidden" });
  await p.click("#recordingsTab");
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
  assert.equal(await p.inputValue("#previewMinutes"), "10");
  await p.fill("#previewMinutes", "7");
  await p.click("form button[type=submit]");
  await p.click("#archive");
  const stats = p.locator(".channel").filter({ hasText: "@stats" });
  await stats.locator("time.live").waitFor();
  const cfg = (await (await fetch(url + "/sessions")).json()).recordingConfigs;
  assert.equal(Object.values(cfg).find(c => c.quality === "none").previewMinutes, 7);
  assert.match(await stats.innerText(), /Mây <live>/);
  await stats.locator(".end").click();
  await p.click("dialog .stop");
  await p.waitForSelector("#history .saved", { state: "attached" });
  await p.click("#recordingsTab");
  await p.click(".replay");
  await p.waitForFunction(() =>
    document.querySelector("#choose").textContent.includes("@stats"),
  );
  assert.match(await p.innerText("#choose"), /Đã lưu/);
  assert.ok(await p.isHidden("#studio"));
  await p.click("#archive");
  await p.click("#manageChannels");
  assert.equal(await p.locator("#recordForm").count(), 0);
  await p.fill("#newChannels", "@offline, @quick, @Quick");
  await p.click("#saveChannels");
  await p.click("#closeDialog");
  assert.equal(await p.locator("#favoriteGrid [data-forget]").count(), 2);
  await p.click("#favoriteGrid [data-forget=quick]");
  assert.equal(await p.innerText("#favoriteCount"), "2");
  await p.click("#manageChannels");
  await p.fill("#newChannels", "@quick");
  await p.click("#saveChannels");
  await p.click("#closeDialog");
  await p.reload();
  await p.waitForSelector(".channel");
  // A new saved channel is checked at once; the red ring means LIVE only.
  await p.waitForSelector('#favoriteGrid [data-key="quick"] .owner.onAir', { timeout: 15000 });
  assert.equal(await p.locator('#favoriteGrid [data-key="offline"] .owner.onAir').count(), 0);
  assert.equal(await p.locator('#favoriteGrid [data-key="quick"] .recordTime').count(), 0);
  await p.click("#checkLive");
  await p.waitForFunction(() => {
    const button = document.querySelector("#checkLive");
    return !button.disabled && button.textContent.includes("Kiểm tra LIVE");
  }, null, { timeout: 30000 });
  await p.click("#record");
  assert.equal(await p.locator("#saveChannels").count(), 0);
  await p.locator("[data-channel=offline]").getByText("Tên offline").waitFor();
  assert.match(await p.innerText("[data-channel=offline]"), /^@offline\s*Tên offline/);
  await p.fill("#accounts", "https://www.tiktok.com/@StaTs/live");
  assert.ok(await p.isChecked('input[value="none"]'));
  assert.equal(await p.inputValue("#previewMinutes"), "7");
  await p.fill("#accounts", "ten OFF");
  assert.ok(await p.isChecked('input[value="video"]'));
  assert.ok(await p.isVisible("[data-channel=offline]"));
  assert.ok(await p.isHidden("[data-channel=quick]"));
  await p.fill("#accounts", "");
  await p.click("[data-channel=quick]");
  await p.click("[data-channel=offline]");
  assert.equal(await p.locator('[data-channel][aria-pressed="true"]').count(), 1);
  assert.equal(await p.inputValue("#accounts"), "@offline");
  await p.click("#closeDialog");
  await p.click("[data-timer=offline]");
  assert.equal(await p.inputValue("#interval"), "45");
  assert.equal(await p.inputValue("#quality"), "hd");
  assert.ok(await p.isChecked("#adaptive"));
  await p.selectOption("#quality", "low");
  assert.ok(await p.isHidden("#adaptive"));
  await p.selectOption("#quality", "hd");
  assert.equal(await p.inputValue("#accounts"), "@offline");
  assert.ok(await p.isChecked('input[value="timer"]'));
  await p.check("#limitTime");
  await p.fill("#startAt", "2099-01-01T10:00");
  await p.fill("#endAt", "2099-01-01T09:00");
  await p.click("form button[type=submit]");
  await p.waitForSelector("#err:not(:empty)");
  await p.fill("#endAt", "2099-01-01T11:00");
  await p.click("form button[type=submit]");
  const timerCard = p.locator("#favoriteGrid article:has([data-cancel=offline])");
  await timerCard.waitFor();
  assert.equal(await p.locator("#favoriteGrid article").count(), 3);
  assert.match(await timerCard.innerText(), /Hẹn giờ từ .*10:00/);
  assert.match(await timerCard.innerText(), /Đến .*11:00/);
  assert.equal(await timerCard.locator("[data-start]").count(), 0);
  await p.click("[data-cancel=offline]");
  await p.waitForSelector("[data-start=offline]:enabled");
  await p.click("[data-auto=offline]");
  await p.waitForSelector("[data-cancel=offline]");
  assert.equal(await p.innerText("[data-cancel=offline]"), "Tắt tự ghi");
  assert.doesNotMatch(await timerCard.innerText(), /lịch|Hẹn giờ/);
  await p.click("[data-configure=offline]");
  await p.check('input[value="none"]');
  await p.fill("#previewMinutes", "0");
  await p.click("#recordForm button[type=submit]");
  await timerCard.getByText("Chỉ dữ liệu").waitFor();
  await p.click("[data-configure=offline]");
  assert.ok(await p.isChecked('input[value="none"]'));
  assert.equal(await p.inputValue("#previewMinutes"), "0");
  await p.click("#closeDialog");
  await p.click("[data-cancel=offline]");
  await p.waitForSelector("[data-auto=offline]:enabled");
  await p.click("#record");
  await p.fill("#accounts", "@offline");
  assert.ok(await p.isChecked('input[value="none"]'));
  assert.equal(await p.inputValue("#previewMinutes"), "0");
  await p.check('input[value="auto"]');
  await p.click("form button[type=submit]");
  await p.waitForSelector("[data-cancel=offline]");
  await p.click("#record");
  await p.fill("#accounts", "@online");
  await p.check('input[value="auto"]');
  await p.selectOption("#quality", "sd");
  await p.fill("#interval", "15");
  await p.check("#limitTime");
  await p.fill("#endAt", "2099-01-01T11:00");
  await p.click("form button[type=submit]");
  await p.waitForSelector("#favoriteGrid [data-cancel=online]");
  assert.equal(await p.innerText("#favoriteCount"), "4");
  assert.equal(await p.locator("#unsavedChannels").count(), 0);
  const online = p.locator("#favoriteGrid article:has([data-cancel=online])");
  assert.match(await online.innerText(), /Tự động/);
  const listingNow = async () => (await fetch(url + "/sessions")).json();
  await online.locator("time.live").waitFor();
  // Both auto plans get their first check inside the default 60-second gap.
  const autoPlans = (await listingNow()).plans;
  const checkedAt = (name) => autoPlans.find((plan) => plan.name === name).lastCheck;
  assert.ok(Math.abs(checkedAt("online") - checkedAt("offline")) < 58000);
  await p.click("#settingsTab");
  assert.equal(await p.inputValue('[name="minutes"]'), "5");
  assert.equal(await p.inputValue('[name="gapSeconds"]'), "60");
  await p.fill('[name="gapSeconds"]', "1");
  await p.fill('[name="jitterSeconds"]', "0");
  await p.click("#saveChecks");
  await p.getByText("Đã lưu cho tất cả kênh.").waitFor();
  await p.click("#archive");
  const firstPin = p.locator("#favoriteGrid [data-pin]").first();
  await online.locator("[data-pin]").click();
  assert.equal(await firstPin.getAttribute("data-pin"), "online");
  assert.equal(await firstPin.getAttribute("aria-pressed"), "true");
  await p.reload();
  await p.waitForSelector('#favoriteGrid [data-pin=online][aria-pressed="true"]');
  assert.equal(await firstPin.getAttribute("data-pin"), "online");
  assert.equal(await p.locator("#favoriteGrid article").count(), 4);
  await firstPin.click();
  assert.equal(await firstPin.getAttribute("data-pin"), "offline");
  assert.equal(await online.locator("[data-pin]").getAttribute("aria-pressed"), "false");
  const activeId = (await listingNow()).active.find((id) => id.startsWith("online-"));
  await p.click("#favoriteGrid [data-pin=online]");
  await p.click("#favoriteGrid [data-save=online]");
  assert.equal(await p.innerText("#favoriteCount"), "4");
  assert.equal(await firstPin.getAttribute("data-pin"), "online");
  await p.click("#favoriteGrid [data-configure=online]");
  assert.ok(await p.isChecked('input[value="auto"]'));
  assert.equal(await p.locator("#recordForm :is(input, select, button):enabled").count(), 0);
  assert.ok(await p.isDisabled("#recordForm button[type=submit]"));
  assert.equal(await p.inputValue("#interval"), "15");
  assert.equal(await p.inputValue("#quality"), "sd");
  assert.equal(await p.inputValue("#endAt"), "2099-01-01T11:00");
  await p.click("#closeDialog");
  const post = (path) =>
    fetch(url + path, { method: "POST", headers: { "X-Recorder": "1" } });
  assert.equal((await post("/updateAuto?name=online&when=auto&quality=none")).status, 409);
  const unchanged = await listingNow();
  assert.ok(unchanged.active.includes(activeId));
  assert.equal(unchanged.deadlines[activeId], new Date("2099-01-01T11:00").getTime());
  assert.equal(unchanged.recordingConfigs[activeId].quality, "sd");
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
  await p.click("[data-timer=quick]");
  await p.fill("#interval", "27");
  await p.fill("#startAt", "2099-01-01T10:00");
  await p.click("#recordForm button[type=submit]");
  await p.click("[data-cancel=quick]");
  await p.waitForSelector("[data-start=quick]:enabled");
  await p.reload();
  await p.click("[data-configure=quick]");
  assert.equal(await p.inputValue("#accounts"), "@quick");
  assert.equal(await p.inputValue("#interval"), "27");
  assert.ok(await p.isChecked('input[value="now"]'));
  assert.equal(await p.inputValue("#startAt"), "");
  const other = await browser.newPage();
  await other.addInitScript(() => {
    localStorage.setItem("liveQuality", "audio");
    localStorage.setItem("liveChannelConfig:quick", JSON.stringify({ quality: "none" }));
    localStorage.setItem("liveChannelConfig:legacy", JSON.stringify({ quality: "none", previewMinutes: 17 }));
  });
  await other.goto(url);
  await other.click("#record");
  assert.equal(await other.inputValue("#quality"), "hd");
  await other.fill("#accounts", "@QUICK");
  assert.equal(await other.inputValue("#interval"), "27");
  await other.fill("#accounts", "@stats");
  assert.equal(await other.inputValue("#previewMinutes"), "7");
  await other.fill("#accounts", "@legacy");
  assert.equal(await other.inputValue("#previewMinutes"), "17");
  assert.equal(await other.evaluate(() => localStorage.getItem("liveChannelConfig:legacy")), null);
  assert.equal(await other.evaluate(() => localStorage.getItem("liveQuality")), null);
  await other.close();
  assert.deepEqual((await listingNow()).recordingSettings.channels.quick,
    { quality: "hd", interval: 27, adaptive: true });
  await p.fill("#interval", "39");
  await p.click("#closeDialog");
  const quick = p.locator('#favoriteGrid [data-key="quick"]');
  const beforeStart = await quick.elementHandle();
  await quick.locator("[data-start=quick]").click();
  await quick.locator("time.live").waitFor();
  assert.equal(await beforeStart.evaluate((card) => card.isConnected), true);
  assert.equal(await quick.count(), 1);
  assert.equal(await quick.locator(".end").count(), 1);
  await quick.locator("[data-configure=quick]").click();
  assert.ok(await p.isChecked('input[value="now"]'));
  assert.equal(await p.inputValue("#interval"), "27");
  assert.ok(await p.isChecked("#adaptive"));
  assert.equal(await p.inputValue("#quality"), "hd");
  assert.ok(await p.isDisabled("#recordForm button[type=submit]"));
  await p.click("#closeDialog");
  assert.ok((await listingNow()).active.some((id) => id.startsWith("quick-")));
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
  assert.deepEqual(restored.checks, { minutes: 5, gapSeconds: 1, jitterSeconds: 0 });
  assert.equal(restored.plans.length, 2);
  assert.equal(restored.plans.find((plan) => plan.name === "online").quality, "sd");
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
