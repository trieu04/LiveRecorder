// IDs arrive as 64-bit decimal strings. Keep them out of JS number arithmetic.
function identifier(...values) {
  const value = values.find((v) => v != null && v !== "" && String(v) !== "0");
  return value == null ? undefined : String(value);
}
function timestamp(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return;
  const d = new Date(n < 1e11 ? n * 1000 : n);
  if (Number.isFinite(d.getTime())) return d.toISOString();
}
export function imageUrl(image) {
  const urls = typeof image === "string" ? [image] : image?.urlList ?? image?.url_list;
  if (Array.isArray(urls))
    return urls.find((v) => typeof v === "string" && /^https:\/\//i.test(v) && URL.canParse(v));
}

export function avatarUrl(user = {}) {
  for (const image of [
    user.avatarThumb, user.avatar_thumb, user.avatarMedium, user.avatar_medium,
    user.avatarLarge, user.avatarLarger, user.avatar_large, user.avatar_larger,
    user.profilePictureUrl,
  ]) {
    const url = imageUrl(image);
    if (url) return url;
  }
}

// TikTok sends levels and roles as badges, told apart by sceneType:
// 1 moderator, 2 new gifter, 6 top gifter, 8 gift level, 10 team heart,
// 12 host, 14 mystery (enigma) viewer, 16 guardian.
// A grey team heart means the membership is inactive.
function badges(u) {
  const out = {};
  for (const b of u.badgeList ?? []) {
    const scene = Number(b.sceneType);
    const uri = b.combine?.icon?.uri ?? b.image?.image?.uri ?? "";
    const link = b.openweburl || b.combine?.icon?.openWebUrl || "";
    const rank = identifier(link.match(/[?&]rank=(\d+)/)?.[1]);
    const prev = out[scene];
    out[scene] = {
      level: prev?.level ?? identifier(b.privilegeLogExtra?.level),
      name: prev?.name ?? (b.combine?.str || undefined),
      grey: prev?.grey || /_grey/.test(uri),
      rank: prev?.rank ?? rank,
    };
  }
  return out;
}

export function interaction(type, data) {
  const question =
    type === "questionNew"
      ? (data.data ?? data.details ?? data.questionDetails)
      : undefined;
  const u =
    (type === "roomPin" ? data.operator : undefined) ??
    data.user ??
    question?.user ??
    {};
  const gift = data.gift ?? data.giftDetails;
  const pinned =
    type === "roomPin"
      ? (data.chatMessage ?? data.giftMessage ?? data.socialMessage)
      : undefined;
  const common = data.common ?? data.event;
  const identity = data.userIdentity ?? {};
  const userId = identifier(
    u.id,
    u.idStr,
    u.userId,
    data.userId,
    data.operatorUserId,
  );
  const username = u.uniqueId || u.displayId || undefined;
  const badge = badges(u);
  const team = badge[10];
  const profile = {
    avatarUrl: avatarUrl(u),
    secUid: u.secUid || undefined,
    bio: u.bioDescription || undefined,
    verified: u.verified || undefined,
    followers: u.followInfo?.followerCount,
    following: u.followInfo?.followingCount,
    followStatus: u.followInfo?.followStatus,
    giftLevel: u.payGrade?.level || Number(badge[8]?.level) || undefined,
    fanClub:
      u.fansClubInfo?.fansClubName ||
      u.fansClub?.data?.clubName ||
      team?.name,
    fanLevel: identifier(
      u.fansClubInfo?.fansLevel,
      u.fansClub?.data?.level,
      team?.level,
    ),
    fanInactive: team?.level && team.grey ? true : undefined,
    badgeCount: u.badgeList?.length || u.badgeImageList?.length || undefined,
    topGifterRank: Number(badge[6]?.rank) || undefined,
    newGifter: badge[2] ? true : undefined,
    guardian: badge[16] ? true : undefined,
    mystery: badge[14] || u.enigmaInfo?.isEnigma ? true : undefined,
    anchor: identity.isAnchor || (badge[12] ? true : undefined),
    moderator:
      identity.isModeratorOfAnchor ||
      u.userAttr?.isAdmin ||
      u.userAttr?.isSuperAdmin ||
      (badge[1] ? true : undefined),
    subscriber:
      identity.isSubscriberOfAnchor ||
      u.subscribeInfo?.isSubscribedToAnchor ||
      u.isSubscribe ||
      undefined,
    giftGiver: identity.isGiftGiverOfAnchor || undefined,
    follower: identity.isFollowerOfAnchor || undefined,
    mutual: identity.isMutualFollowingWithAnchor || undefined,
  };
  return {
    userId,
    username,
    nickname: u.nickname || undefined,
    profile: Object.values(profile).some((v) => v != null)
      ? profile
      : undefined,
    messageId: identifier(common?.msgId),
    sourceAt: timestamp(common?.createTime),
    roomId: identifier(common?.roomId, data.roomId),
    comment:
      data.comment ??
      (typeof data.content === "string" ? data.content : undefined) ??
      question?.content ??
      question?.questionText,
    language: data.contentLanguage || undefined,
    questionId: identifier(question?.questionId),
    mentionedId: identifier(data.atUser?.id),
    mentionedUsername: data.atUser?.displayId || undefined,
    giftId: identifier(data.giftId, gift?.id),
    gift: gift?.giftName || gift?.name || gift?.describe || undefined,
    diamondsPerGift: gift?.diamondCount,
    recipientId: identifier(data.toUser?.id, data.toMemberId),
    recipientNickname: data.toUser?.nickname || data.toMemberNickname || undefined,
    groupId: identifier(data.groupId),
    repeatCount: data.repeatCount,
    repeatEnd: data.repeatEnd,
    comboCount: data.comboCount,
    shareCount: data.shareCount,
    shareType: data.shareType,
    subMonth: data.subMonth,
    memberCount: data.memberCount,
    enterType: data.enterType,
    enterSource: data.clientEnterSource || undefined,
    enterReason: data.clientLiveReason || undefined,
    enterMethod: data.clientEnterType || undefined,
    hostFollowers:
      type === "follow" ? Number(data.followCount) || undefined : undefined,
    emotes: (data.emoteList ?? data.emotes)
      ?.map((e) => e.emoteId ?? e.emote?.emoteId)
      .filter(Boolean),
    pinnedMessageId: identifier(
      data.chatMessage?.common?.msgId,
      data.giftMessage?.common?.msgId,
      data.socialMessage?.common?.msgId,
      data.pinMsgId,
    ),
    pinnedComment: data.chatMessage?.content,
    pinnedUserId: identifier(pinned?.user?.id, pinned?.user?.idStr),
    pinnedUsername: pinned?.user?.uniqueId || pinned?.user?.displayId || undefined,
    pinnedNickname: pinned?.user?.nickname || undefined,
    pinnedGift:
      data.giftMessage?.gift?.giftName || data.giftMessage?.gift?.name || undefined,
    pinSeconds: Number(data.displayDuration) || undefined,
  };
}

// Archive decoded interaction messages only, never connection options or stream URLs.
export function archiveMessage(row, data) {
  const { at, ms, type, sequence, sourceAt, messageId, userId, roomId } = row;
  return JSON.stringify(
    { sequence, at, ms, type, sourceAt, roomId, messageId, userId, data },
    (key, v) => {
      if (
        /^(signature|cookie|authorization|sessionid|accessToken|refreshToken|token|password|secret|streamUrl|stream_url|authToken)$/i.test(
          key,
        )
      )
        return undefined;
      if (typeof v === "bigint") return String(v);
      if (v?.type === "Buffer" && Array.isArray(v.data))
        return { base64: Buffer.from(v.data).toString("base64") };
      return v;
    },
  );
}
// Same identity order as the review room: TikTok ID, then Sec UID, then handle.
export function personKey(row) {
  if (row.userId) return "id:" + row.userId;
  if (row.profile?.secUid) return "sec:" + row.profile.secUid;
  if (row.username) return "name:" + String(row.username).toLowerCase();
}

export function addParticipant(map, e) {
  const key = e.userId
    ? "id:" + e.userId
    : e.profile?.secUid
      ? "sec:" + e.profile.secUid
      : e.username
        ? "name:" + e.username.toLowerCase()
        : null;
  if (!key) return;
  const p = map.get(key) ?? {
    userId: e.userId,
    username: e.username,
    nickname: e.nickname,
    profile: {},
    firstAt: e.at,
    events: {},
    interactions: 0,
    observedLikes: 0,
  };
  p.lastAt = e.at;
  if (e.username) p.username = e.username;
  if (e.nickname) p.nickname = e.nickname;
  Object.assign(p.profile, e.profile);
  p.interactions++;
  p.events[e.type] = (p.events[e.type] ?? 0) + 1;
  if (e.type === "like")
    p.observedLikes =
      e.likes == null || p.observedLikes == null
        ? null
        : p.observedLikes + Number(e.likes);
  map.set(key, p);
}
