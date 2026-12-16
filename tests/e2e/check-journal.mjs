import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(5000);
  const sessions = ["none", "audio"].map((quality) => ({
    id: quality + "-2026-12-12T00-00-00Z-abcdef",
    quality,
    avatar: "/media/" + quality + "/avatar.jpg",
    thumb: "thumbnail.jpg",
    ms: 1200000,
    size: quality === "none" ? 0 : 1200,
    started: Date.now(),
    status: "saved",
    disk: "",
  }));
  await page.route("**/sessions", (route) =>
    route.fulfill({
      json: {
        ids: sessions.map((s) => s.id),
        sessions,
        active: [],
        storage: { disk: "", options: [] },
      },
    }),
  );
  await page.route("**/data?*", (route) =>
    route.fulfill({
      json: {
        available: route.request().url().includes("audio-")
          ? ["audio.m4a"]
          : [],
        rows: [
          { type: "connected", ms: 0 },
          { type: "chat", ms: 5000, comment: "Hello" },
          { type: "like", likes: 8, ms: 720000 },
          { type: "stop", ms: 1200000 },
        ],
        media: { ready: false, interval: 0, frames: route.request().url().includes("none-")
          ? [{ file: "preview-000000600000.jpg", ms: 600000 }] : [] },
      },
    }),
  );
  await page.route("**/media/**", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50"><rect width="50" height="50" fill="green"/></svg>',
    }),
  );
  await page.goto("http://127.0.0.1:7450");
  await page.click("#recordingsTab");
  for (const { id, quality } of sessions) {
    await page.setViewportSize({
      width: quality === "audio" ? 390 : 1280,
      height: 850,
    });
    const card = page.locator(".session").filter({ hasText: "@" + quality });
    await card.locator(".owner img").waitFor();
    await card.locator(".preview img").evaluate((img) => img.decode());
    const symbol = quality === "audio" ? "headphones" : "file-text";
    await card.locator(".mediaType .lucide-" + symbol).waitFor();
    await page.click('.replay[data-open="' + id + '"]');
    await page.waitForSelector("#timeline.journal");
    assert.equal(
      await page.innerText("#recordLaneName"),
      quality === "audio" ? "Âm thanh" : "Dữ liệu",
    );
    assert.ok(await page.isHidden("#studio"));
    assert.equal(await page.locator("#layers .bars").count(), 4);
    assert.equal(await page.locator(".laneNames span:visible").count(), quality === "none" ? 7 : 6);
    if (quality === "none") {
      const img = page.locator("#layers .film img");
      await img.waitFor();
      assert.equal(await img.evaluate(el => el.style.left), "50%");
    }
    assert.equal(await page.locator("#chapters button").count(), 2);
    await page.locator(".stamp").first().click();
    assert.match(await page.innerText("#position"), /00:12:00/);
    await page.check("#limitFeed");
    assert.equal(await page.locator(".stamp").count(), 1);
    await page.locator("#rail").press("ArrowRight");
    await page.click("#zoomIn");
    await page.reload();
    await page.waitForSelector("#timeline.journal");
    await page.waitForFunction(
      () => document.querySelector("#zoom").value === "2",
    );
    assert.match(await page.innerText("#position"), /00:12:01/);
    await page.click("#fit");
    await page.click("#rangeMode");
    await page.locator("#rail").scrollIntoViewIfNeeded();
    const { x, y, width } = await page.locator("#rail").boundingBox();
    await page.mouse.move(x + width * 0.5, y + 40);
    await page.mouse.down();
    await page.mouse.move(x + width * 0.8, y + 40);
    await page.mouse.up();
    await page.waitForSelector("#region");
    assert.match(await page.innerText("#rangeTotals"), /1 tương tác/);
    assert.equal(await page.innerText(".timelineHead #rangeLabel"), "6 phút");
    assert.ok(
      await page.evaluate(() => document.body.scrollWidth <= innerWidth),
    );
    await page.click("#recordingsTab");
  }
  // A past video remains playable, but it does not determine the card icon.
  const lives = ["live", "planned", "recent"].map((name) => {
    const video = { ...sessions[0], id: name + "-01", quality: "best", size: 100, video: true };
    const latest = { ...sessions[0], id: name + "-02", status: name === "live" ? "live" : "saved" };
    return {
      ...video, sources: [video, latest], status: latest.status,
      activeId: name === "live" ? latest.id : undefined,
    };
  });
  const plans = ["live", "planned", "new"].map((name) => ({
    name, mode: "auto", quality: name === "new" ? "best" : "audio",
  }));
  await page.route("**/sessions", (route) =>
    route.fulfill({ json: { lives, plans, storage: { disk: "", options: [] } } }),
  );
  await page.reload();
  await page.click("#archive");
  for (const [name, symbol] of [
    ["live", "file-text"], ["planned", "headphones"], ["new", "video"],
  ]) {
    await page.waitForSelector(`#favoriteGrid [data-key="${name}"] .mediaType .lucide-${symbol}`);
  }
  assert.equal(await page.locator("#history .mediaType .lucide-file-text").count(), 2);
  assert.equal(await page.locator("#history .replay").first().innerText(), "Xem lại");
  assert.deepEqual(errors, []);
  console.log("Data-only and audio timeline checks passed");
} finally {
  await browser.close();
}
