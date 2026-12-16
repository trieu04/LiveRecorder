import { TikTokLiveConnection } from "tiktok-live-connector";

export async function isLive(name) {
  const live = new TikTokLiveConnection(name, {
    webClientOptions: { timeout: { request: 10000 }, retry: { limit: 0 } },
  });
  return live.fetchIsLive();
}

// Saved accounts can be offline, so a room ID is optional here.
export async function accountProfile(uniqueId) {
  const { webClient } = new TikTokLiveConnection(uniqueId, {
    webClientOptions: { timeout: { request: 6000 }, retry: { limit: 0 } },
  });
  const result = await webClient.getJsonObjectFromTikTokApi("api-live/user/room/", {
    ...webClient.clientParams,
    uniqueId,
    sourceType: "54",
  });
  const user = result?.data?.user;
  if (user?.uniqueId?.toLowerCase() === uniqueId.toLowerCase())
    return user;
}
