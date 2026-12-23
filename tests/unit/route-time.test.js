import test from "node:test";
import assert from "node:assert/strict";
import { routeSecond, readRouteSecond } from "../../public/route-time.js";

test("t= is written in whole seconds", () => {
  assert.equal(routeSecond(8056.136), "8056");
  assert.equal(routeSecond(8056.999), "8056");
  assert.equal(routeSecond(8056), "8056");
  assert.equal(routeSecond(1.2), "1");
});

test("t= is left out at the start or for a bad time", () => {
  for (const value of [0, 0.4, -3, NaN, Infinity, undefined]) assert.equal(routeSecond(value), null);
});

test("t= is read back, also from older links with decimals", () => {
  assert.equal(readRouteSecond("8056"), 8056);
  assert.equal(readRouteSecond("8056.136"), 8056.136);
  for (const value of [null, "", "0", "-1", "abc"]) assert.equal(readRouteSecond(value), null);
});

test("the same second gives the same address", () => {
  const seconds = [8056.01, 8056.4, 8056.9].map(routeSecond);
  assert.deepEqual(new Set(seconds), new Set(["8056"]));
});
