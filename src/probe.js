import { TikTokLiveConnection } from "tiktok-live-connector";

export async function isLive(name) {
  const live = new TikTokLiveConnection(name);
  return live.fetchIsLive();
}
