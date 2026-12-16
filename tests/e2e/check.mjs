import { chromium } from "playwright-core";
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const p = await browser.newPage({ viewport: { width: 1360, height: 910 } });
  p.setDefaultTimeout(3000);
  p.on("pageerror", console.error);
  await p.goto("http://127.0.0.1:7450");
  await p.click("#archive");
  await p.locator("#sample").last().click();
  await p.waitForSelector(".row");
  await p.selectOption("#filter", "gift");
  await p.click("#archive");
  await p.locator("#sample").last().click();
  await p.click("#record");
  await p.fill("#accounts", "bad name");
  await p.click("form button[type=submit]");
  await p.waitForSelector("#err:not(:empty)");
  await p.focus("#accounts");
  await p.keyboard.press("Escape");
  await p.waitForSelector("dialog[open]", { state: "detached" });
  await p.setViewportSize({ width: 390, height: 844 });
  if (await p.evaluate(() => document.body.scrollWidth > 390))
    throw Error("Mobile overflow");
} finally {
  await browser.close();
}
