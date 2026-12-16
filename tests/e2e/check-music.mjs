import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  const id = "test-2026-12-12T00-00-00Z-abcdef";
  const calls = [],
    saved = {};
  let failAt,
    delay = false;
  await page.route("**/sessions", (route) =>
    route.fulfill({
      json: {
        ids: [id],
        active: [],
        sessions: [
          {
            id,
            size: 100,
            ms: 3600000,
            started: Date.now(),
            status: "saved",
            quality: "best",
            disk: "",
          },
        ],
        storage: { disk: "", options: [] },
      },
    }),
  );
  await page.route("**/data?*", (route) =>
    route.fulfill({
      json: {
        rows: [
          { type: "videoStart", ms: 0 },
          { type: "end", ms: 3600000 },
        ],
        available: ["video.mkv"],
        media: {
          ready: true,
          frames: [],
          interval: 0,
          music: { source: "sample", seconds: 12, tracks: saved },
        },
      },
    }),
  );
  await page.route("**/media/**", (route) => route.abort());
  await page.route("**/music?*", async (route) => {
    const start = Number(
      new URL(route.request().url()).searchParams.get("start"),
    );
    calls.push(start);
    if (delay) await new Promise((resolve) => setTimeout(resolve, 180));
    if (start === failAt)
      return route.fulfill({ status: 502, json: { error: "Lỗi thử nghiệm" } });
    saved[start] = start === 48 ? null : { title: "Test" };
    return route.fulfill({ json: { track: saved[start] } });
  });
  await page.goto("http://127.0.0.1:7450");
  await page.click("#recordingsTab");
  await page.locator("#history [data-open]").first().click();
  await page.click("#musicButton");
  await page.waitForSelector("#music");
  async function setVideo(duration, currentTime = 0) {
    await page.locator("video").evaluate(
      (video, values) => {
        for (const [key, value] of Object.entries(values))
          Object.defineProperty(video, key, { configurable: true, value });
        video.dispatchEvent(new Event("durationchange"));
      },
      { duration, currentTime },
    );
  }
  async function scan() {
    await page.click("#scan");
    await page.waitForSelector("#musicStatus:text('Đã quét xong')");
  }
  await setVideo(3600);
  await scan();
  assert.deepEqual(
    calls,
    Array.from({ length: 75 }, (_, i) => i * 48),
  );
  await scan();
  assert.equal(calls.length, 75);
  await setVideo(3653, 3615);
  await page.click("#identify");
  await page.waitForSelector("#identify:enabled");
  await scan();
  assert.deepEqual(calls.slice(75), [3612, 3600, 3648]);
  assert.equal(await page.locator("#tracks>div").count(), 1);
  assert.equal(await page.locator("#layers .songs span").count(), 2);
  await setVideo(3780, 3663);
  await page.selectOption("#scanScope", "cursor");
  await page.selectOption("#scanStep", "24");
  failAt = 3684;
  await page.click("#scan");
  await page.waitForSelector("#retryMusic:visible");
  assert.deepEqual(calls.slice(-5), [3660, 3684, 3708, 3732, 3756]);
  assert.match(await page.innerText("#musicStatus"), /Lỗi thử nghiệm/);
  failAt = undefined;
  await page.click("#retryMusic");
  await page.waitForSelector("#retryMusic", { state: "hidden" });
  await page.waitForFunction(
    () => !document.querySelector("#identify").disabled,
  );
  assert.equal(calls.at(-1), 3684);
  await setVideo(3852, 3780);
  delay = true;
  await page.click("#scan");
  await page.click("#scan");
  await page.waitForSelector("#scan:text('Tiếp tục quét')");
  delay = false;
  await scan();
  assert.deepEqual(calls.slice(-3), [3780, 3804, 3828]);
  await page.keyboard.press("Escape");
  await page.waitForSelector("#music", { state: "hidden" });
  assert.equal(new URL(page.url()).searchParams.has("music"), false);
  await page.locator("#rail").scrollIntoViewIfNeeded();
  const rail = await page.locator("#rail").boundingBox();
  await page.mouse.move(rail.x + rail.width * 0.13, rail.y + 90);
  assert.match(await page.innerText("#hoverTime"), /Test/);
  // Start with an empty cache and a cursor off the 12-second grid.
  for (const key of Object.keys(saved)) delete saved[key];
  calls.length = 0;
  await page.goto("http://127.0.0.1:7450/?live=" + id);
  await page.waitForSelector("#musicButton");
  await setVideo(120, 29);
  await page.click("#musicButton");
  await page.selectOption("#scanStep", "24");
  await scan();
  assert.deepEqual(calls, [24, 48, 72, 96]);
  assert.equal(saved[48], null);
  await page.reload();
  await page.waitForSelector("#music[open]");
  await setVideo(120);
  await page.selectOption("#scanScope", "all");
  await page.selectOption("#scanStep", "12");
  assert.match(
    await page.innerText("#scanPlan"),
    /Đã lưu 4\/10 mẫu · Cần quét 6 mẫu/,
  );
  await scan();
  assert.match(await page.innerText("#musicStatus"), /Dùng lại 4 mẫu/);
  assert.match(await page.innerText("#scanPlan"), /Đã lưu 10\/10 mẫu/);
  assert.deepEqual(calls.slice(4), [0, 12, 36, 60, 84, 108]);
  await scan();
  assert.equal(calls.length, 10);
  console.log(
    "Đã kiểm tra quét từ con trỏ, thử lại, tiếp tục, gom bài và tooltip.",
  );
} finally {
  await browser.close();
}
