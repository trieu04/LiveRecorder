// Compare FFmpeg's output clock to elapsed time, independent of variable bitrate.
export class AdaptiveQuality {
  index = 0;
  failures = 0;
  cooldown = 90000;

  constructor(sources) {
    this.sources = sources;
  }

  begin(now) {
    this.started = this.sample = this.lastProgress = now;
    this.position = this.previous = 0;
    this.slow = this.stable = 0;
    return this.sources[this.index];
  }

  progress(ms, now) {
    if (ms > this.position) {
      this.position = ms;
      this.lastProgress = now;
    }
  }

  check(now) {
    if (now - this.lastProgress >= 15000) return this.retry();
    const elapsed = now - this.sample;
    if (elapsed < 10000) return;
    const speed = (this.position - this.previous) / elapsed;
    this.previous = this.position;
    this.sample = now;
    // Ignore initial buffering. Require sustained trouble before switching.
    if (now - this.started < 15000) return;
    this.slow = speed < 0.8 ? (this.slow ?? 0) + elapsed : 0;
    this.stable = speed >= 0.95 ? this.stable + elapsed : 0;
    if (this.stable >= 30000) this.failures = 0;
    if (this.stable >= 90000) this.probing = false;
    if (this.slow >= 20000 && this.index + 1 < this.sources.length)
      return this.retry();
    if (this.index && this.stable >= this.cooldown) {
      this.probing = true;
      this.index--;
      return "upgrade";
    }
  }

  retry() {
    if (++this.failures > 5) return "exhausted";
    if (this.index + 1 === this.sources.length) return "reconnect";
    if (this.probing) {
      this.cooldown = Math.min(600000, this.cooldown * 2);
      this.probing = false;
    }
    this.index++;
    return "downgrade";
  }
}
