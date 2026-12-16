import { TikTokLiveConnection } from "tiktok-live-connector";

// One small JSON request with the owner and the latest room, live or not.
async function userRoom(uniqueId, timeout) {
  const { webClient } = new TikTokLiveConnection(uniqueId, {
    webClientOptions: { timeout: { request: timeout }, retry: { limit: 0 } },
  });
  return webClient.getJsonObjectFromTikTokApi("api-live/user/room/", {
    ...webClient.clientParams,
    uniqueId,
    sourceType: "54",
  });
}

// Saved accounts can be offline, so a room ID is optional here.
export async function accountProfile(uniqueId) {
  const user = (await userRoom(uniqueId, 6000))?.data?.user;
  if (user?.uniqueId?.toLowerCase() === uniqueId.toLowerCase())
    return user;
}

// A ~1.5 KB JSON answer instead of downloading the whole LIVE page.
// Status 4 means the room ended; anything else counts as on air.
export async function liveNow(uniqueId) {
  const result = await userRoom(uniqueId, 8000);
  if (result?.statusCode === 19881007) return false; // user_not_found
  if (result?.statusCode) throw Error(result.message || "TikTok " + result.statusCode);
  const status = result?.data?.liveRoom?.status ?? result?.data?.user?.status;
  if (typeof status === "number") return status !== 4;
  if (result?.data?.user) return false;
  throw Error("Không đọc được trạng thái LIVE.");
}
