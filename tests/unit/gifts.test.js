import test from "node:test";
import assert from "node:assert/strict";
import { giftEvents, giftBins } from "../../public/gifts.js";

const base = {
  type: "gift",
  ms: 1000,
  username: "a",
  giftId: "5655",
  groupId: "9999999999999999999",
};
test("Combos use the highest cumulative quantity, ignoring late or duplicate updates", () => {
  const rows = [1, 3, 2, 3].map((repeatCount, i) => ({
    ...base,
    repeatCount,
    ms: 1000 + i * 2000,
    repeatEnd: i === 3,
  }));
  const result = giftEvents([
    ...rows,
    { ...base, username: "b" },
    { ...base, giftId: "5658" },
  ]);
  assert.equal(result.gifts.length, 3);
  assert.equal(result.units, 5);
  assert.equal(result.coins, 24);
  assert.equal(result.unknown, 0);
  assert.equal(rows[0].repeatCount, 1);
});
test("Recorded price, catalog ID, unambiguous name and unknown price", () => {
  const row = { type: "gift", ms: 0 };
  const result = giftEvents([
    { ...row, gift: "Bouquet", diamondsPerGift: 100 },
    { ...row, gift: "Bouquet" },
    { ...row, gift: "encore ticket", repeatCount: 2 },
    { ...row, giftId: "5658" },
    { ...row, giftId: "missing" },
  ]);
  assert.deepEqual(
    result.gifts.map((g) => g.coins),
    [100, null, 10, 20, null],
  );
  assert.equal(result.unknown, 2);
  assert.equal(result.coins, 130);
});
test("Count single gifts once by message, preserve anonymous sends and the final boundary", () => {
  const g = { ...base, groupId: undefined, messageId: "125" };
  const result = giftEvents([
    g,
    g,
    { ...g, ms: 60000, messageId: "126" },
    { ...g, ms: 120000, messageId: null },
  ]);
  const bins = giftBins(result.gifts, 120000, 60000);
  assert.deepEqual(
    bins.map((b) => [b.count, b.coins]),
    [
      [1, 1],
      [2, 2],
    ],
  );
});
test("Legacy ID-only gifts use consistent same-live prices only", () => {
  const old = { type: "gift", giftId: "1137702", ms: 500 };
  const recent = {
    ...old,
    gift: "Encore Ticket",
    diamondsPerGift: 5,
    ms: 10000,
  };
  assert.equal(giftEvents([old, recent]).coins, 10);
  assert.equal(
    giftEvents([old, recent, { ...recent, diamondsPerGift: 6 }]).unknown,
    1,
  );
  assert.equal(giftEvents([old]).unknown, 1);
});
