import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, symlink, writeFile, copyFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

const root = await mkdtemp(join(tmpdir(), "lr-multi-"));
for (const file of [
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
const server = spawn(process.execPath, ["web.js"], {
  cwd: root,
  env: { ...process.env, PORT: "17451" },
  stdio: ["ignore", "pipe", "inherit"],
});
let browser;
try {
  await once(server.stdout, "data");
  browser = await chromium.launch({ channel: "chrome" });
  const p = await browser.newPage();
  await p.route("https://example.org/**", (route) => route.fulfill({
    contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle cx="12" cy="12" r="12"/></svg>',
  }));
  p.setDefaultTimeout(9000);
  const url = "http://127.0.0.1:17451";
  await p.goto(url);
  await p.click("#record");
  await p.fill("#accounts", "@test1\n@test2");
  await p.click("form button");
  await p.waitForSelector(".channel .live");
  assert.equal(await p.locator(".channel").count(), 2);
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
  await p.selectOption("#recent", "test1");
  assert.equal(
    await p.inputValue("#accounts"),
    "https://www.tiktok.com/@Test1/live",
  );
  await p.fill("#accounts", "@test1\nhttps://www.tiktok.com/@Test1/live");
  assert.equal(await p.innerText("#channelCount"),"1 kênh");
  assert.ok(await p.locator("#recent option[value=test2]").isDisabled());
  await p.fill("#accounts", "@other");
  await p.selectOption("#recent", "test1");
  assert.equal(await p.inputValue("#accounts"), "@other\n@test1");
  await p.click("#closeDialog");
  await p.click(".replay");
  await p.waitForSelector("#choose:not(:empty)");
  assert.match(await p.locator("#choose").innerText(), /test1/);
  await p.waitForFunction(() => document.querySelector("#events .avatar img")?.naturalWidth === 24);
  await p.locator(".personName").first().click();
  assert.equal(await p.getAttribute("#body > .avatar img", "src"), "https://example.org/avatar?x=1&y=2");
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
  await p.click("form button");
  const stats = p.locator(".channel").filter({ hasText: "@stats" });
  await stats.locator(".live").waitFor();
  await stats.locator(".end").click();
  await p.click("dialog .stop");
  await p.waitForSelector("#history .saved");
  await p.click(".replay");
  await p.waitForFunction(() => document.querySelector("#choose").textContent.includes("@stats"));
  assert.match(await p.innerText("#choose"), /Đã lưu/);
  assert.ok(await p.isHidden("#studio"));
  console.log("Multi-session and deletion checks passed");
} finally {
  await browser?.close();
  server.kill();
  await once(server, "close");
  await rm(root, { recursive: true, force: true });
}
