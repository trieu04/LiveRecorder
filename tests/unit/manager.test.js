import test from "node:test";
import assert from "node:assert/strict";
import { schedule } from "../../src/manager.js";

test("Ghi ngay, hẹn giờ và tự ghi với giờ dừng tùy chọn", () => {
  const parse = (query) => schedule(new URLSearchParams(query), 100);
  assert.deepEqual(parse(""), { mode: "now", start: 0, end: 0 });
  assert.deepEqual(parse("when=timer&start=101&end=102"), {
    mode: "timer",
    start: 101,
    end: 102,
  });
  assert.deepEqual(parse("when=auto&end=102"), {
    mode: "auto",
    start: 0,
    end: 102,
  });
  for (const query of [
    "when=timer",
    "when=timer&start=100",
    "when=timer&start=105&end=104",
    "when=auto&start=101",
    "end=99",
    "end=invalid",
    "when=unknown",
  ])
    assert.throws(() => parse(query));
});
