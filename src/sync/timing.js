// Every sync delay in one place. LIVE_RECORDER_TIME_SCALE shrinks them for
// tests (0.02 turns the 5-minute failover into 6 seconds).
const scale = Number(process.env.LIVE_RECORDER_TIME_SCALE) > 0 ? Number(process.env.LIVE_RECORDER_TIME_SCALE) : 1;
const ms = (value) => Math.max(20, Math.round(value * scale));

export const timing = {
  pollWait: ms(25000),       // long poll
  status: ms(15000),         // a secondary reports its jobs and checks
  online: ms(45000),         // without a status for this long, a machine is offline
  failover: ms(5 * 60000),   // offline this long: its plans move elsewhere
  takeover: ms(60000),       // no status this long: its running recordings start on another machine
  command: ms(60000),        // an immediate command expires
  events: ms(30000),         // journal upload while recording
  uploadSlice: ms(10000),    // longest upload before the next pull
  retry: ms(5000),           // after a failed request
  checkBlock: ms(30 * 60000),// no LIVE checks for a machine that keeps failing
  backup: ms(24 * 3600000),  // primary: daily state.sqlite copy
  firstBackup: ms(60000),    // ...the first one a minute after start
  tunnelRetry: ms(2000),     // ssh restarts after 2, 4, 8 … seconds
  tunnelMax: ms(60000),      // ...at most a minute apart
  tunnelStable: ms(60000),   // up this long: the wait starts over
};
export const PROTOCOL = "1";
