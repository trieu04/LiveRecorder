import test from "node:test";
import assert from "node:assert/strict";
import { AdaptiveQuality } from "../../src/adaptive.js";
import { adaptiveSources } from "../../src/media.js";

test("Chỉ dùng URL riêng từ mức đã chọn trở xuống", () => {
  const stream = { flv_pull_url: {
    FULL_HD1: "https://full", HD1: "https://hd", SD1: "https://hd", SD2: "https://low",
  }};
  assert.deepEqual(adaptiveSources(stream, "hd"), ["https://hd", "https://low"]);
  assert.deepEqual(adaptiveSources(stream, "low"), ["https://low"]);
  assert.deepEqual(adaptiveSources({}, "best"), []);
});

test("Bỏ qua lúc khởi động, hạ khi chậm liên tục, thử tăng khi ổn định", () => {
  const monitor = new AdaptiveQuality(["full", "hd", "sd"]);
  assert.equal(monitor.begin(0), "full");
  for (let i = 1; i <= 3; i++) {
    monitor.progress(i * 6000, i * 10000);
    assert.equal(monitor.check(i * 10000), i === 3 ? "downgrade" : undefined);
  }
  assert.equal(monitor.begin(30000), "hd");
  for (let i = 1; i <= 10; i++) {
    monitor.progress(i * 10000, 30000 + i * 10000);
    assert.equal(monitor.check(30000 + i * 10000), i === 10 ? "upgrade" : undefined);
  }
  assert.equal(monitor.begin(130000), "full");
  assert.equal(monitor.check(145000), "downgrade");
  assert.equal(monitor.cooldown, 180000);
});

test("Mất tín hiệu, thử lại có giới hạn", () => {
  const monitor = new AdaptiveQuality(["hd", "sd"]);
  monitor.begin(0);
  assert.equal(monitor.check(14999), undefined);
  assert.equal(monitor.check(15000), "downgrade");
  assert.equal(monitor.begin(15000), "sd");
  for (let i = 0; i < 4; i++) assert.equal(monitor.retry(), "reconnect");
  assert.equal(monitor.retry(), "exhausted");
});
