import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  const id = "test-2026-12-12T00-00-00Z-abcdef";
  const calls = [];
  await page.route("**/sessions", (route) => route.fulfill({ json: {
    ids: [id], active: [], sessions: [{ id, size: 100, ms: 3600000,
      started: Date.now(), status: "saved", quality: "best", disk: "" }],
    storage: { disk: "", options: [] },
  } }));
  await page.route("**/data?*", (route) => route.fulfill({ json: {
    rows: [{ type: "videoStart", ms: 0 }, { type: "end", ms: 3600000 }],
    available: ["video.mkv"],
    media: { ready: true, frames: [], interval: 0,
      music: { source: "sample", seconds: 12, tracks: {} } },
  } }));
  await page.route("**/media/**", (route) => route.abort());
  await page.route("**/music?*", (route) => {
    const start = Number(new URL(route.request().url()).searchParams.get("start"));
    calls.push(start);
    return route.fulfill({ json: { track: start === 48 ? null : { title: "Test" } } });
  });
  await page.goto("http://127.0.0.1:7450");
  await page.locator("[data-open]").first().click();
  await page.waitForSelector("#music");
  async function setVideo(duration, currentTime = 0) {
    await page.locator("video").evaluate((video, values) => {
      for (const [key, value] of Object.entries(values))
        Object.defineProperty(video, key, { configurable: true, value });
      video.dispatchEvent(new Event("durationchange"));
    }, { duration, currentTime });
  }
  async function scan() {
    await page.click("#scan");
    await page.waitForSelector("#musicStatus:text('Đã quét xong')");
  }
  await setVideo(3600);
  await scan();
  assert.deepEqual(calls, Array.from({ length: 75 }, (_, i) => i * 48));
  await scan();
  assert.equal(calls.length, 75);
  await setVideo(3653, 3615);
  await page.click("#identify");
  await page.waitForSelector("#identify:enabled");
  await scan();
  assert.deepEqual(calls.slice(75), [3612, 3600, 3648]);
  console.log("Quét 1 giờ, dùng lại kết quả, tìm thủ công và quét đoạn cuối đều đạt.");
} finally {
  await browser.close();
}
