import { exportLegacy, stateDb } from "./shared-state.js";
import { localSetting, setLocalSetting } from "./db/state.js";

export const defaults = { minutes: 5, gapSeconds: 60, jitterSeconds: 2 };

export function checkSettings({ minutes, gapSeconds, jitterSeconds }) {
  if (!Number.isSafeInteger(minutes) || minutes < 5)
    throw Error("Chu kỳ mỗi kênh phải từ 5 phút.");
  if (!Number.isSafeInteger(gapSeconds) || gapSeconds < 1)
    throw Error("Khoảng cách giữa hai lượt phải từ 1 giây.");
  if (!Number.isSafeInteger(jitterSeconds) || jitterSeconds < 0 || jitterSeconds >= gapSeconds)
    throw Error("Độ lệch phải từ 0 và nhỏ hơn khoảng cách giữa hai lượt.");
  return { minutes, gapSeconds, jitterSeconds };
}

export function readChecks(db = stateDb()) {
  const saved = localSetting(db, "checks");
  return saved ? checkSettings(saved) : defaults;
}

export function saveChecks(data, db = stateDb()) {
  const settings = checkSettings(data);
  setLocalSetting(db, "checks", settings);
  exportLegacy(db);
  return settings;
}

// Sample once per slot. A late tick starts a new slot without catching up.
export class LiveChecks {
  constructor(settings = defaults, random = Math.random) {
    this.settings = settings;
    this.random = random;
    this.last = -Infinity;
    this.offset = 0.5;
  }

  started(now) {
    this.last = now;
    this.offset = this.random();
  }

  take(plans, jobs, now) {
    const { minutes, gapSeconds, jitterSeconds } = this.settings;
    const delta = Math.floor(this.offset * (2 * jitterSeconds + 1)) - jitterSeconds;
    if (now < this.last + (gapSeconds + delta) * 1000) return;

    let selected;
    let earliest = Infinity;
    for (const [key, plan] of plans) {
      const { start, end, lastCheck } = plan.config;
      if (jobs.has(key) || (end && now >= end) || plan.status === "checking") continue;
      const due = Math.max(start, lastCheck == null ? 0 : lastCheck + minutes * 60000);
      if (due <= now && due < earliest) {
        selected = [key, plan];
        earliest = due;
      }
    }
    if (!selected) return;
    selected[1].config.lastCheck = now;
    this.started(now);
    return selected;
  }
}
