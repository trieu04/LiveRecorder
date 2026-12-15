import prices from "./gift-prices.js";

const byId = new Map(),
  byName = new Map();
const nameKey = (s) => s?.trim().normalize("NFC").toLowerCase();
for (const [name, price, ...ids] of prices) {
  const key = nameKey(name);
  // A localized name can refer to different gifts at different prices.
  if (!byName.has(key)) byName.set(key, price);
  else if (byName.get(key) !== price) byName.set(key, null);
  for (const id of ids) byId.set(String(id), { name, price });
}
function unitPrice(row, observed) {
  const value = Number(row.diamondsPerGift);
  if (Number.isSafeInteger(value) && value > 0) return value;
  return (
    observed.get(String(row.giftId))?.price ??
    byId.get(String(row.giftId))?.price ??
    byName.get(nameKey(row.gift)) ??
    null
  );
}

// Work on display copies: the raw journal retains every TikTok notification.
export function giftEvents(rows) {
  const streaks = new Map(),
    seen = new Set(),
    events = [],
    gifts = [];
  // Older parts may only have giftId. Reuse a price only if unambiguous
  // within this same live, never across different rooms.
  const observed = new Map();
  for (const row of rows) {
    if (row.type !== "gift" || !row.giftId) continue;
    const id = String(row.giftId);
    const price = Number(row.diamondsPerGift);
    if (!Number.isSafeInteger(price) || price <= 0) continue;
    if (!observed.has(id)) observed.set(id, { name: row.gift, price });
    else if (observed.get(id)?.price !== price) observed.set(id, null);
  }
  let units = 0,
    coins = 0,
    unknown = 0;
  for (const row of rows) {
    if (row.type !== "gift") {
      events.push(row);
      continue;
    }
    const count = Number(row.repeatCount || row.comboCount || 1);
    const qty = Number.isSafeInteger(count) && count > 0 ? count : 1;
    const sender = row.userId || row.username || row.profile?.secUid;
    const key = JSON.stringify([
      sender,
      row.giftId || row.gift,
      row.recipientId,
    ]);
    const message =
      row.messageId && row.messageId !== "0" ? String(row.messageId) : null;
    if (message) {
      const token = JSON.stringify([key, message, qty]);
      if (seen.has(token)) continue;
      seen.add(token);
    }
    const group =
      row.groupId && row.groupId !== "0"
        ? "group:" + row.groupId
        : message
          ? "msg:" + message
          : null;
    const identity = group && key + group;
    let gift = identity && streaks.get(identity);
    if (!gift) {
      gift = {
        ...row,
        gift:
          row.gift ||
          observed.get(String(row.giftId))?.name ||
          byId.get(String(row.giftId))?.name,
        repeatCount: qty,
        unitCoins: unitPrice(row, observed),
      };
      if (identity) streaks.set(identity, gift);
      gifts.push(gift);
      events.push(gift);
    } else {
      gift.repeatCount = Math.max(gift.repeatCount, qty);
      gift.gift ||= row.gift;
      if (!gift.diamondsPerGift && row.diamondsPerGift) {
        gift.diamondsPerGift = row.diamondsPerGift;
        gift.unitCoins = unitPrice(row, observed);
      }
      gift.unitCoins ??= unitPrice(row, observed);
    }
  }
  for (const gift of gifts) {
    units += gift.repeatCount;
    gift.coins =
      gift.unitCoins == null ? null : gift.repeatCount * gift.unitCoins;
    if (gift.coins == null) unknown += gift.repeatCount;
    else coins += gift.coins;
  }
  return { events, gifts, units, coins, unknown };
}

export function giftBins(gifts, duration, step) {
  const bins = Array.from(
    { length: Math.max(1, Math.ceil(duration / step)) },
    (_, i) => ({
      start: i * step,
      end: Math.min(duration, (i + 1) * step),
      count: 0,
      units: 0,
      coins: 0,
      unknown: 0,
      first: null,
    }),
  );
  for (const gift of gifts) {
    const bin =
      bins[Math.min(bins.length - 1, Math.max(0, Math.floor(gift.ms / step)))];
    bin.first ??= gift.ms;
    bin.count++;
    bin.units += gift.repeatCount;
    if (gift.coins == null) bin.unknown += gift.repeatCount;
    else bin.coins += gift.coins;
  }
  return bins;
}
