import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { once } from "node:events";
import { spawn, execFileSync } from "node:child_process";
import {
  cp,
  mkdir,
  mkdtemp,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = await mkdtemp(join(tmpdir(), "lr-live-"));
let server, browser;
try {
  for (const file of ["src", "package.json"])
    await cp(file, join(root, file), { recursive: true });
  for (const file of ["public", "node_modules"])
    await symlink(join(process.cwd(), file), join(root, file));
  const ids = [
    "test-2026-12-14T10-00-00.000Z-abcdef",
    "test-2026-12-14T10-00-18.000Z-ghijkl",
    "test-2026-12-14T10-01-19.000Z-mnopqr",
  ];
  const interactions = [
    "like",
    "follow",
    "share",
    "member",
    "questionNew",
    "emote",
    "subNotify",
    "social",
    "roomPin",
    "subPinEvent",
  ];
  for (const [i, id] of ids.entries()) {
    const dir = join(root, "recordings", id),
      media = join(dir, "media");
    await mkdir(media, { recursive: true });
    const start = Date.UTC(2026, 11, 14, 10, 0, [0, 18, 79][i]);
    const rows = [
      { type: "connected", ms: 0, roomId: "7719136008813546261" },
      { type: "videoStart", ms: 1000 },
      { type: "chat", ms: 2000, comment: "Comment " + i },
      ...(i === 0
        ? [1, 3, 3].map((repeatCount, n) => ({
            type: "gift",
            ms: 2100 + 100 * n,
            groupId: "same",
            giftId: "5658",
            repeatCount,
          }))
        : []),
      ...(i === 0
        ? interactions.map((type, n) => ({
            type,
            ms: 2500 + n * 50,
            ...(type === "like" ? { likes: 7 } : {}),
          }))
        : []),
      { type: "stop", ms: 1000 + [3000, 61000, 31000][i] },
    ];
    await writeFile(
      join(dir, "events.jsonl"),
      rows
        .map((r) =>
          JSON.stringify({ ...r, at: new Date(start + r.ms).toISOString() }),
        )
        .join("\n") + "\n",
    );
    await writeFile(join(dir, "summary.json"), "{}");
    await writeFile(join(dir, "video.mkv"), "test");
    execFileSync(
      "ffmpeg",
      [
        "-v",
        "error",
        "-f",
        "lavfi",
        "-i",
        "color=c=" + (i ? "blue" : "red") + ":s=128x96:r=10",
        "-t",
        ["3", "61", "31"][i],
        "-c:v",
        "libx264",
        "-g",
        "10",
        "-f",
        "hls",
        "-hls_playlist_type",
        "event",
        "play.m3u8",
      ],
      { cwd: media },
    );
  }
  server = spawn(process.execPath, ["src/web.js"], {
    cwd: root,
    env: { ...process.env, PORT: "17464" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  await once(server.stdout, "data");
  browser = await chromium.launch({ channel: "chrome" });
  const p = await browser.newPage();
  p.setDefaultTimeout(8000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto("http://127.0.0.1:17464");
  await p.click("#recordingsTab");
  await p.waitForSelector(".session");
  assert.equal(await p.locator(".session").count(), 1);
  assert.match(await p.innerText(".session"), /Đã nối 3 lần ghi/);
  await p.click("#settingsTab");
  assert.equal(await p.inputValue("#minutes"), "10");
  await p.fill("#minutes", "1");
  await p.click("#savePreferences");
  await p.getByText("Đã lưu trong LiveRecorder.").waitFor();
  await p.reload();
  await p.waitForSelector("#settingsPage");
  assert.equal(await p.inputValue("#minutes"), "1");
  await p.click("#recordingsTab");
  await p.selectOption("#kind", "joined");
  let unlock;
  const wait = new Promise((resolve) => (unlock = resolve));
  await p.route("**/data?*", async (route) => {
    await wait;
    await route.continue();
  });
  await p.click(".replay");
  await p.waitForSelector("#panel #loadingDesk");
  assert.ok(await p.isHidden("#recordingsPage"));
  unlock();
  await p.waitForFunction(
    () => document.querySelector("video").readyState >= 2,
  );
  assert.equal(await p.locator("#chapters button").count(), 4);
  assert.equal(
    await p.locator("#events .stamp").count(),
    4 + interactions.length,
  );
  assert.equal(await p.locator("#rail .splice").count(), 0);
  assert.equal(await p.locator(".recordLane .run").count(), 2);
  assert.equal(await p.locator(".recordLane .clipLabel").count(), 4);
  assert.ok(await p.isDisabled("#periodRange"));
  await p.selectOption("#trendStep", "5");
  for (const metric of ["0", "1", "2", "3"]) {
    await p.selectOption("#metric", metric);
    assert.equal(await p.inputValue("#trendStep"), "5");
    assert.ok(await p.isVisible("#trend #graph"));
  }
  for (const type of interactions) {
    await p.selectOption("#metric", type);
    const label = await p
      .locator('#filter option[value="' + type + '"]')
      .innerText();
    assert.equal(
      await p.innerText("#trendLegend"),
      label + " · " + (type === "like" ? 7 : 1),
    );
    assert.equal(await p.locator("#graph linearGradient").count(), 1);
    assert.equal(await p.inputValue("#trendStep"), "5");
  }
  await p.selectOption("#metric", "3");
  await p.selectOption("#trendStep", "1");
  assert.equal(await p.locator("#graph linearGradient").count(), 2);
  await p.focus("#graph");
  await p.keyboard.press("ArrowRight");
  assert.match(await p.innerText("#graph output"), /0 lượt/);
  await p.keyboard.press("ArrowLeft");
  assert.match(await p.innerText("#graph output"), /60 xu/);
  assert.equal(await p.innerText("#giftCount"), "1 lượt tặng");
  assert.equal(await p.innerText("#giftCoins"), "60 xu");
  await p.locator("#graph").click({ position: { x: 70, y: 100 } });
  await p.waitForFunction(
    () => Math.abs(document.querySelector("video").currentTime - 1.1) < 0.1,
  );
  assert.equal(await p.locator(".recordLane .cut").count(), 1);
  assert.equal(
    await p.locator("#trend").evaluate((el) => el.offsetWidth),
    await p.locator("#timeline").evaluate((el) => el.offsetWidth),
  );
  for (const period of ["120", "60", "30", "all"]) {
    await p.click('[data-period="' + period + '"]');
    assert.equal(
      await p.getAttribute('[data-period="' + period + '"]', "aria-pressed"),
      "true",
    );
    assert.equal(await p.innerText("#giftCoins"), "60 xu");
  }
  assert.ok(await p.isVisible("#xScroll"));
  await p.locator("#rail").scrollIntoViewIfNeeded();
  let track = await p.locator("#rail").boundingBox();
  const blank = await p.locator(".noVideo").boundingBox();
  assert.ok(Math.abs(blank.width / track.width - 15 / 110) < 0.001);
  await p.mouse.click(blank.x + blank.width / 2, blank.y + 15);
  assert.ok(
    Math.abs((await p.locator("video").evaluate((v) => v.currentTime)) - 1.1) <
      0.1,
  );
  await p.click("#rangeMode");
  await p.locator("#rail").scrollIntoViewIfNeeded();
  track = await p.locator("#rail").boundingBox();
  await p.mouse.move(track.x + track.width * 0.24, track.y + 70);
  await p.mouse.down();
  await p.mouse.move(track.x + track.width * 0.07, track.y + 70);
  await p.mouse.up();
  await p.waitForSelector("#region");
  assert.equal(await p.innerText(".timelineHead #rangeLabel"), "0,1 phút");
  assert.equal(await p.innerText("#rangeChats"), "1 bình luận");
  assert.equal(await p.innerText("#rangeCoins"), "0 xu");
  assert.equal(await p.innerText("#giftCount"), "0 lượt tặng");
  await p.click('[data-period="all"]');
  assert.equal(await p.innerText("#giftCount"), "1 lượt tặng");
  assert.ok(await p.isVisible("#region"));
  await p.click("#periodRange");
  assert.equal(await p.innerText("#giftCount"), "0 lượt tặng");
  const samples = [];
  await p.route("**/music?*", (route) => {
    const params = new URL(route.request().url()).searchParams;
    samples.push([params.get("id"), Number(params.get("start"))]);
    return route.fulfill({
      json: { track: { title: "Song", artist: "Artist" } },
    });
  });
  await p.click("#musicButton");
  assert.equal(await p.inputValue("#scanScope"), "range");
  await p.click("#scan");
  await p.waitForSelector("#musicStatus:text('Đã quét xong')");
  assert.deepEqual(samples, [[ids[1], 0]]);
  await p.selectOption("#scanScope", "all");
  await p.click("#scan");
  await p.waitForFunction(() => !document.querySelector("#identify").disabled);
  assert.deepEqual(samples, [
    [ids[1], 0],
    [ids[0], 0],
    [ids[1], 48],
    [ids[2], 0],
  ]);
  assert.equal(await p.locator("#tracks>div").count(), 1);
  assert.equal(await p.locator("#layers .songs span").count(), 2);
  await p.selectOption("#scanStep", "24");
  assert.match(await p.innerText("#scanPlan"), /Đã lưu 4\/6 mẫu/);
  await p.click("#scan");
  await p.waitForFunction(() => !document.querySelector("#identify").disabled);
  assert.deepEqual(samples.slice(4), [
    [ids[1], 24],
    [ids[2], 24],
  ]);
  await p.selectOption("#scanStep", "12");
  assert.match(await p.innerText("#scanPlan"), /Đã lưu 6\/10 mẫu/);
  await p.click("#scan");
  await p.waitForFunction(() => !document.querySelector("#identify").disabled);
  assert.deepEqual(samples.slice(6), [
    [ids[1], 12],
    [ids[1], 36],
    [ids[1], 60],
    [ids[2], 12],
  ]);
  assert.equal(
    new Set(samples.map(([id, start]) => id + "/" + start)).size,
    10,
  );
  await p.click("#closeMusic");
  await p.selectOption("#metric", "follow");
  assert.equal(await p.innerText("#trendLegend"), "Theo dõi · 0");
  const restrictedURL = p.url();
  await p.selectOption("#metric", "3");
  const other = await browser.newPage();
  let playerReady;
  const delayed = new Promise((resolve) => (playerReady = resolve));
  await other.route("**/hls.js", async (route) => {
    await delayed;
    await route.continue();
  });
  await other.goto(restrictedURL, { waitUntil: "commit" });
  await other.waitForSelector("#loadingDesk", { timeout: 4000 });
  assert.ok(await other.isHidden("#library"));
  playerReady();
  await other.waitForSelector("#region", { timeout: 8000 });
  assert.equal(await other.inputValue("#metric"), "follow");
  assert.equal(await other.innerText("#trendLegend"), "Theo dõi · 0");
  await other.selectOption("#metric", "3");
  assert.equal(await other.innerText("#giftCount"), "0 lượt tặng");
  assert.equal(await other.inputValue("#trendStep"), "1");
  await other.close();
  await p.click("#clearRange");
  assert.equal(await p.innerText("#giftCount"), "1 lượt tặng");
  await p.check("#limitFeed");
  await p.locator("#chapters button").nth(2).click();
  await p.waitForSelector("#events .stamp", { state: "detached" });
  assert.equal(await p.locator("video").evaluate((v) => v.currentTime), 63);
  await p.click("#sourceTab");
  assert.match(await p.innerText(".recordLane"), /Lần 2–3/);
  await p.locator("#chapters button").nth(1).click();
  await p.waitForFunction(() =>
    document.querySelector("#playbackClock").textContent.includes("17:00:19"),
  );
  assert.equal(await p.locator("video").evaluate((v) => v.currentTime), 3);
  await p.locator("video").evaluate((v) => {
    v.currentTime = 2;
    v.muted = true;
    return v.play();
  });
  await p.waitForFunction(
    () => document.querySelector("video").currentTime > 3.5,
  );
  await p.locator("video").evaluate((v) => v.pause());
  await p.click("#zoomIn");
  await p.locator("#xScroll").press("End");
  assert.ok(await p.locator("#scroll").evaluate((el) => el.scrollLeft > 0));
  await p.locator("#xScroll").press("Home");
  await p.locator("#rail").scrollIntoViewIfNeeded();
  const box = await p.locator("#rail").boundingBox();
  const x = box.x + box.width * 0.34,
    y = box.y + 65;
  await p.mouse.move(x - 70, y);
  await p.mouse.down();
  await p.mouse.move(x, y, { steps: 5 });
  const needle = await p.locator("#needle").boundingBox();
  assert.ok(Math.abs(needle.x + 1 - x) < 2);
  await p.mouse.up();
  const at = await p.locator("video").evaluate((v) => v.currentTime);
  assert.ok(Math.abs(at - (110 * 0.34 - 15)) < 0.2);
  await p.click("#musicButton");
  await p.reload();
  await p.waitForSelector("#music[open]");
  await p.waitForFunction(
    () => document.querySelector("video").readyState >= 2,
  );
  assert.equal(await p.inputValue("#zoom"), "2");
  assert.ok(await p.isChecked("#limitFeed"));
  assert.ok(await p.locator("#sourceTab.active").count());
  assert.ok(
    Math.abs((await p.locator("video").evaluate((v) => v.currentTime)) - at) <
      0.1,
  );
  await p.keyboard.press("Escape");
  await p.goBack();
  await p.waitForSelector(".session");
  assert.equal(await p.inputValue("#kind"), "joined");
  await p.goForward();
  await p.waitForSelector("#timeline");
  await p.click("#download");
  assert.equal(await p.locator('a[href$="video.mkv"]').count(), 3);
  await p.click("#closeDialog");
  await p.setViewportSize({ width: 390, height: 844 });
  assert.equal(await p.evaluate(() => document.body.scrollWidth), 390);
  await p.click("#recordingsTab");
  await p.click(".trash");
  assert.equal(await p.locator(".eraseList p").count(), 3);
  await p.click("#cancelErase");
  // A data-only recording before the videos belongs to the same room.
  const journal = join(root, "recordings", "test-2026-12-14T09-59-50.000Z-aaaaaa");
  await mkdir(journal);
  await writeFile(join(journal, "summary.json"), "{}");
  await writeFile(
    join(journal, "events.jsonl"),
    [
      { type: "connected", roomId: "7719136008813546261", ms: 0 },
      { type: "chat", comment: "Journal", ms: 5000 },
      { type: "stop", ms: 10000 },
    ].map((r) => JSON.stringify({
      ...r, connected: true, quality: "none",
      at: new Date(Date.UTC(2026, 11, 14, 9, 59, 50) + r.ms).toISOString(),
    })).join("\n") + "\n",
  );
  await p.goto("http://127.0.0.1:17464/?page=recordings");
  await p.waitForSelector(".session");
  assert.equal(await p.locator(".session").count(), 1);
  assert.match(await p.innerText(".session"), /Đã nối 4 lần ghi/);
  await p.click(".replay");
  await p.waitForFunction(() => document.querySelector("video").readyState >= 2);
  await p.click("#sourceTab");
  await p.locator("#chapters button").nth(2).click();
  await p.waitForFunction(() => document.querySelector("video").currentTime === 3);
  assert.match(await p.innerText("#position"), /00:00:13/);
  await p.locator("#chapters button").first().click();
  assert.match(await p.innerText("#position"), /00:00:00/);
  assert.deepEqual(errors, []);
  console.log(
    "Joined playback, real timestamps, chapter settings, feed and original file checks passed",
  );
} finally {
  await browser?.close();
  server?.kill();
  await rm(root, { recursive: true, force: true });
}
