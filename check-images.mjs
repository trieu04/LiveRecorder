import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(4000);
  const url = "http://127.0.0.1:7450";
  const frame = execFileSync("ffmpeg", [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "color=size=64x36",
    "-frames:v",
    "1",
    "-f",
    "image2pipe",
    "-c:v",
    "mjpeg",
    "pipe:1",
  ]);
  await page.addInitScript(() => {
    const interval = window.setInterval;
    window.setInterval = (fn, ms, ...args) => {
      if (ms === 4000) {
        window.poll = fn;
        return 0;
      }
      return interval(fn, ms, ...args);
    };
  });
  const live = {
    id: "live-1",
    ms: 5000,
    thumb: "a.jpg",
    size: 1000,
    status: "live",
    viewers: 10,
  };
  const past = { ...live, id: "past-2", status: "saved" };
  const frames = Array.from(
    { length: 12 },
    (_, n) => "frame-" + String(n).padStart(6, "0") + ".jpg",
  );
  await page.route("**/sessions", (r) =>
    r.fulfill({
      json: {
        sessions: [live, past],
        ids: [live.id, past.id],
        active: [live.id],
      },
    }),
  );
  await page.route("**/data?*", (r) =>
    r.fulfill({
      json: {
        rows: [{ ms: 0, type: "start", at: "2026-12-14T20:00:00Z" }],
        media: { frames, interval: 30, ready: false },
        available: ["video.mkv"],
      },
    }),
  );
  let release;
  const blocked = new Promise((resolve) => {
    release = resolve;
  });
  await page.route("**/media/**", async (r) => {
    if (r.request().url().endsWith("/b.jpg")) await blocked;
    await r.fulfill({ body: frame, contentType: "image/jpeg" });
  });
  await page.goto(url);
  await page.waitForSelector(".channel img");
  await page.evaluate(() => {
    window.images = [...document.images];
  });
  live.viewers = 30;
  await page.evaluate(() => window.poll());
  assert.equal(await page.locator(".facts span").first().textContent(), "30");
  assert.equal(
    await page.evaluate(() => images.every((img) => img.isConnected)),
    true,
  );
  live.thumb = "b.jpg";
  await page.evaluate(() => window.poll());
  assert.equal(
    await page.evaluate(() => images.every((img) => img.isConnected)),
    true,
  );
  release();
  await page.waitForSelector('.channel img[src$="b.jpg"]');
  assert.equal(await page.evaluate(() => images[1].isConnected), true);
  await page.click(".screen");
  await page.waitForSelector("#frames img");
  await page.evaluate(() => {
    window.framesBefore = [...document.querySelectorAll("#frames img")];
    const strip = document.querySelector("#frames");
    strip.scrollLeft = 230;
    window.positionBefore = strip.scrollLeft;
  });
  frames.push("frame-000012.jpg");
  await page.evaluate(() => window.poll());
  assert.equal(await page.locator("#frames img").count(), 13);
  assert.equal(
    await page.evaluate(
      () =>
        framesBefore.every((img) => img.isConnected) &&
        positionBefore > 0 &&
        positionBefore === document.querySelector("#frames").scrollLeft,
    ),
    true,
  );
  console.log(
    "Stable previews, delayed image replacement and filmstrip scroll passed",
  );
} finally {
  await browser.close();
}
