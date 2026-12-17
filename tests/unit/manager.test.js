import test from "node:test";
import assert from "node:assert/strict";
import { LiveChecks, checkSettings, defaults } from "../../src/live-checks.js";
import { recordMode } from "../../src/manager.js";

test("Chỉ nhận Ghi ngay hoặc Tự động", () => {
  const parse = (query) => recordMode(new URLSearchParams(query));
  assert.equal(parse(""), "now");
  assert.equal(parse("when=now"), "now");
  assert.equal(parse("when=auto"), "auto");
  for (const query of ["when=timer", "when=unknown", "when="]) assert.throws(() => parse(query));
});

function waiting(names) {
  return new Map([...names].map((key) => [key, { config: {} }]));
}

test("6 kênh lần lượt trong vòng 6 phút, không kiểm tra bù khi máy thức lại", () => {
  const checks = new LiveChecks(defaults, () => 0.5);
  const plans = waiting("abcdef");
  const jobs = new Map();
  for (let i = 0; i < 12; i++) {
    const now = i * 60000;
    assert.equal(checks.take(plans, jobs, now)[0], "abcdef"[i % 6]);
    assert.equal(checks.take(plans, jobs, now + 59999), undefined);
  }
  assert.equal(checks.take(plans, jobs, 3600000)[0], "a");
  assert.equal(checks.take(plans, jobs, 3600001), undefined);
});

test("Độ lệch theo lượt, tối thiểu 5 phút mỗi kênh kể cả khi thử lại", () => {
  const samples = [0, 0.7, 0.99, 0.5];
  const checks = new LiveChecks(defaults, () => samples.shift());
  const plans = waiting("abc");
  const take = (seconds) => checks.take(plans, new Map(), seconds * 1000)?.[0];
  assert.equal(take(0), "a");
  plans.get("a").status = "retry";
  assert.equal(take(57), undefined);
  assert.equal(take(58), "b");
  assert.equal(take(118), undefined);
  assert.equal(take(119), "c");
  assert.equal(take(299), undefined);
  assert.equal(take(300), "a");
});

test("Đổi chu kỳ, bỏ qua kênh đang ghi và đang kiểm tra", () => {
  const checks = new LiveChecks({ minutes: 8, gapSeconds: 90, jitterSeconds: 0 });
  const plans = waiting("abcd");
  const jobs = new Map([["a", {}]]);
  plans.get("b").status = "checking";
  assert.equal(checks.take(plans, jobs, 100)[0], "c");
  assert.equal(checks.take(plans, jobs, 90099), undefined);
  assert.equal(checks.take(plans, jobs, 90100)[0], "d");
  plans.get("b").status = "waiting";
  assert.equal(checks.take(plans, jobs, 180100)[0], "b");
  assert.equal(checks.take(plans, jobs, 300100), undefined);
  checks.settings = defaults;
  assert.equal(checks.take(plans, jobs, 300100)[0], "c");
});

test("Từ chối chu kỳ dưới 5 phút và khoảng cách không hợp lệ", () => {
  for (const invalid of [
    { minutes: 4 }, { minutes: 5.1 }, { gapSeconds: 0 },
    { jitterSeconds: -1 }, { jitterSeconds: 60 }, { gapSeconds: NaN },
  ]) assert.throws(() => checkSettings({ ...defaults, ...invalid }));
});
