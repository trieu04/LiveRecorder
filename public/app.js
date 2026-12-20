import { giftEvents, giftBins } from "./gifts.js";
const $ = (id) => document.getElementById(id);
const icon = (name) => '<i data-lucide="' + name + '"></i>';
function icons() {
  if (!document.querySelector("i[data-lucide]")) return;
  lucide.createIcons();
  // Lucide also marks its rendered SVGs. Only process new placeholders next time.
  document
    .querySelectorAll("svg[data-lucide]")
    .forEach((el) => el.removeAttribute("data-lucide"));
}
const esc = (s) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
const fmt = (n) => (n == null ? "—" : n.toLocaleString("vi-VN"));
const time = (ms) =>
  [3600, 60, 1]
    .map((k, i) =>
      String(Math.floor(ms / 1000 / k) % (i ? 60 : 1e6)).padStart(2, "0"),
    )
    .join(":");
let sessionStart = 0;
const zone = "Asia/Ho_Chi_Minh";
const dayFormat = new Intl.DateTimeFormat("vi-VN", {
  timeZone: zone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const clockFormat = new Intl.DateTimeFormat("vi-VN", {
  timeZone: zone,
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});
const clockAt = (ms) => clockFormat.format(wallTime(ms));
const fullAt = (ms) => dayFormat.format(wallTime(ms)) + " " + clockAt(ms);
const colors = ["#7052f5", "#f34880", "#2589e9", "#ef9728", "#10ad91"];
const kinds = {
  chat: "Bình luận",
  like: "Thả tim",
  gift: "Quà tặng",
  follow: "Theo dõi",
  share: "Chia sẻ",
  member: "Vào phòng",
  questionNew: "Câu hỏi",
  emote: "Biểu cảm",
  subNotify: "Đăng ký",
  social: "Tương tác khác",
  roomPin: "Ghim nội dung",
  subPinEvent: "Ghim đăng ký",
};
const glyph = {
  chat: "message-circle",
  like: "heart",
  gift: "gift",
  follow: "user-plus",
  share: "share-2",
  member: "log-in",
  questionNew: "circle-help",
  emote: "smile",
  subNotify: "star",
  social: "users",
  roomPin: "pin",
  subPinEvent: "pin",
};
// Preserve the original four URL values. New metrics use stable event names.
const interactionTypes = Object.keys(kinds).filter(
  (type) => type !== "chat" && type !== "gift",
);
const metrics = {
  0: "Người xem",
  1: "Tổng tim",
  2: kinds.chat,
  3: "Quà tặng · Lượt và xu",
  ...Object.fromEntries(interactionTypes.map((type) => [type, kinds[type]])),
};
const metricColor = (type) =>
  type === "like" ? 1 : $("metric").selectedIndex % colors.length;
const options = (list) =>
  Object.entries(list)
    .map(([k, v]) => '<option value="' + k + '">' + v + "</option>")
    .join("");
$("metric").innerHTML = options(metrics);
$("filter").innerHTML = options({ "": "Tất cả", ...kinds });
const modal = document.querySelector("dialog");
function openBox(title, html) {
  $("heading").textContent = title;
  $("body").innerHTML = html;
  icons();
  modal.showModal();
}
$("closeDialog").onclick = () => modal.close();
for (const button of [$("closeDialog"), $("closeMusic")]) {
  button.closest("dialog").addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || event.isComposing || event.defaultPrevented) return;
    event.preventDefault();
    if (!event.repeat) button.click();
  });
}
let state = { ids: [], sessions: [], active: [] },
  id,
  events = [],
  series = [],
  trendBins = [],
  duration,
  available = [],
  shown = 80;
const demo = "demo";
const names = [
  "Minh Anh",
  "Huy Trần",
  "Ngọc Linh",
  "Quang Vũ",
  "Mây",
  "Tuấn Nguyễn",
  "Khánh Vy",
  "Bảo An",
];
function sample() {
  const points = [
    120, 240, 220, 415, 390, 520, 740, 590, 670, 550, 450, 640, 690, 970, 890,
    1070, 1120, 920, 1010, 840, 680, 720, 910, 820, 970, 1230, 1180, 1430, 1290,
    1560, 1620, 1480, 1340, 1450, 1230, 1150, 1260, 1080, 990, 1130, 1100, 1360,
    1320, 1540, 1450, 1590, 1690, 1842, 1710, 1420, 1350, 1500, 1370, 1220,
    1260, 1130, 1360, 1500, 1450, 1580, 1526,
  ];
  const rows = points.map((viewers, i) => ({
    ms: i * 60000,
    type: "sample",
    viewers,
    hearts: Math.round(28642 * (i / 60) ** 1.3),
  }));
  for (let i = 0; i < 2450; i++) {
    const type = [
      "chat",
      "like",
      "gift",
      "chat",
      "follow",
      "like",
      "chat",
      "share",
      "chat",
      "like",
      "chat",
      "member",
      "like",
      "chat",
      "chat",
      "follow",
      "like",
    ][i % 17];
    rows.push({
      ms: Math.floor(
        3599900 *
          Math.pow((i + 1) / 2450, 0.79) *
          (1 + 0.0019 * Math.sin((2449 - i) * 0.12)),
      ),
      type,
      nickname: names[i % 8],
      likes: 15 + (i % 35),
      gift: type === "gift" ? "Hoa hồng" : undefined,
      giftId: type === "gift" ? "5655" : undefined,
      repeatCount: (i % 5) + 1,
      comment:
        type === "chat"
          ? [
              "Nhạc hay quá 🎵",
              "Cho mình xin tên bài này với",
              "Chào cả nhà 👋",
              "Đỉnh quá ạ!",
              "Góc này đẹp ghê",
              "Tối nay live đến mấy giờ vậy?",
              "Mê giọng bạn quá 💜",
            ][i % 7]
          : undefined,
    });
  }
  for (const e of rows)
    e.at = new Date(Date.parse("2026-12-12T13:00:00Z") + e.ms).toISOString();
  return rows.sort((a, b) => a.ms - b.ms);
}
const sampleRows = sample();
const name = (k) => (k === demo ? "may.music" : k.split("-")[0]);
async function api(path, post = false, body) {
  const r = await fetch(
    path,
    post ? { method: "POST", headers: { "X-Recorder": "1" }, body: JSON.stringify(body) } : {},
  );
  const data = await r.json();
  if (!r.ok) throw Error(data.error || "Không tải được phiên");
  return data;
}
function curve(a, w, h, max, i, key, points, dashed = false) {
  const color = colors[i];
  const x = (j) => points?.[j] ?? (j * w) / Math.max(1, a.length - 1);
  const y = (j) => h - (a[j] * h) / max;
  let stroke = "",
    area = "",
    start = 0;
  for (let j = 0; j < a.length; j++) {
    if (a[j] == null) continue;
    if (a[j - 1] == null) start = j;
    const mid = j ? (x(j - 1) + x(j)) / 2 : 0;
    const segment =
      j === start
        ? `M${x(j)} ${y(j)}`
        : `C${mid} ${y(j - 1)} ${mid} ${y(j)} ${x(j)} ${y(j)}`;
    stroke += segment;
    area += segment;
    if (a[j + 1] == null) {
      area += `V${h}H${x(start)}Z`;
      if (start === j) stroke += "h0.01";
    }
  }
  return `<defs><linearGradient id="${key}" x2="0" y2="1"><stop stop-color="${color}" stop-opacity=".2"/><stop offset="1" stop-color="${color}" stop-opacity=".01"/></linearGradient></defs>
 <path d="${area}" fill="url(#${key})"/>
 <path d="${stroke}" stroke="${color}" stroke-width="2.6" ${dashed ? 'stroke-dasharray="6 5"' : ""} fill="none" stroke-linecap="round"/>`;
}
function chart() {
  const box = $("graph"),
    i = $("metric").value,
    bins = trendBins;
  if (!bins.length || !box.clientWidth) return;
  const gifts = i === "3";
  const lines = (gifts ? [3, "coins"] : [i]).map((index, k) => {
    const values = series[index],
      color = gifts ? [0, 3][k] : metricColor(i);
    const peak = Math.max(1, ...values);
    const unit = 10 ** Math.max(0, Math.floor(Math.log10(peak / 4)));
    return { values, color, max: 4 * unit * Math.ceil(peak / (4 * unit)) };
  });
  box.onpointermove =
    box.onpointerleave =
    box.onfocus =
    box.onblur =
    box.onkeydown =
    box.onclick =
      null;
  if (!lines[0].values.some((n) => n != null)) {
    box.textContent = "Chưa có dữ liệu";
    return;
  }
  const margin = Math.max(35, ...lines.map((l) => fmt(l.max).length * 8 + 10));
  const w = Math.max(1, box.clientWidth - margin * 2),
    h = box.clientHeight - 36;
  const x = (ms) => margin + (w * ms) / (statsSpan || 1);
  const points = bins.map((b) => x((b.start + b.end) / 2));
  let svg = "";
  for (let j = 0; j <= 4; j++) {
    const y = (j * h) / 4;
    svg += `<path d="M${margin} ${y}h${w}" stroke="#dedfeb" stroke-dasharray="4 4"/>`;
    lines.forEach(({ max, color }, k) => {
      svg += `<text text-anchor="${k ? "start" : "end"}" x="${k ? margin + w + 8 : margin - 8}" y="${y + 4}" fill="${gifts ? colors[color] : "#656d83"}">${fmt((max * (4 - j)) / 4)}</text>`;
    });
  }
  const ticks = Math.max(
    1,
    Math.min(6, Math.floor(w / 76), Math.floor(statsSpan / 1000)),
  );
  for (let j = 0; j <= ticks; j++) {
    svg += `<text text-anchor="middle" x="${margin + (w * j) / ticks}" y="${h + 26}">${axisClock(statsStart + (statsSpan * j) / ticks)}</text>`;
  }
  lines.forEach(({ values, color, max }, k) => {
    const single = bins.length === 1;
    svg += curve(
      single ? [values[0], values[0]] : values,
      w,
      h,
      max,
      color,
      "trendFill" + k,
      single ? [margin, margin + w] : points,
      k === 1,
    );
  });
  box.innerHTML = `<svg role="img" aria-label="${$("metric").selectedOptions[0].textContent}" font-size="12" fill="#656d83">${svg}<g id="marker"></g></svg><output hidden></output>`;
  const tip = box.querySelector("output"),
    marker = $("marker");
  let index = 0;
  function highlight(j) {
    index = j;
    const b = bins[j],
      cx = points[j];
    marker.innerHTML =
      `<path d="M${cx} 0v${h}" stroke="#888aa2" stroke-dasharray="4 4"/>` +
      lines
        .map(({ values, color, max }, k) =>
          values[j] == null
            ? ""
            : `<circle cx="${cx}" cy="${h - (values[j] * h) / max}" r="${k ? 3 : 5.5}" fill="${colors[color]}" stroke="white" stroke-width="1.5"/>`,
        )
        .join("");
    const details =
      series[i][j] == null
        ? "Chưa có dữ liệu"
        : gifts
          ? `${fmt(b.count)} lượt · ${fmt(b.units)} món · ${coinText(b.coins, b.unknown)}`
          : $("metric").selectedOptions[0].textContent +
            " · " +
            fmt(series[i][j]);
    tip.textContent =
      axisClock(statsStart + b.start) +
      " – " +
      axisClock(statsStart + b.end) +
      "\n" +
      details;
    tip.hidden = false;
    tip.style.left =
      Math.max(0, Math.min(cx + 8, box.clientWidth - tip.offsetWidth)) + "px";
  }
  function jump(j) {
    highlight(j);
    if (!timelineMedia) return;
    const b = bins[j],
      target = mediaTime(statsStart + ((gifts ? b.first : null) ?? b.start));
    if (target === null) return;
    seek(Math.max(0, target / 1000));
    revealTimelineTarget();
  }
  const atPointer = (e) =>
    Math.min(
      bins.length - 1,
      Math.max(
        0,
        Math.floor(
          ((e.clientX - box.getBoundingClientRect().left - margin) *
            statsSpan) /
            w /
            (bins[0].end || 1),
        ),
      ),
    );
  box.onpointermove = (e) => highlight(atPointer(e));
  box.onclick = (e) => jump(atPointer(e));
  box.onfocus = () => highlight(index);
  box.onkeydown = (e) => {
    if (!["ArrowLeft", "ArrowRight", "Enter"].includes(e.key)) return;
    e.preventDefault();
    if (e.key === "Enter") jump(index);
    else
      highlight(
        Math.max(
          0,
          Math.min(bins.length - 1, index + (e.key === "ArrowRight" ? 1 : -1)),
        ),
      );
  };
  box.onblur = box.onpointerleave = () => {
    tip.hidden = true;
    marker.innerHTML = "";
  };
}
$("metric").onchange = showMetric;
$("trendStep").onchange = () => updateTrend();
new ResizeObserver(chart).observe($("graph"));
function eventTime(e) {
  const at = Date.parse(e.at);
  const instant = Number.isFinite(at) ? at : sessionStart + e.ms;
  return (
    '<span title="' +
    dayFormat.format(instant) +
    " " +
    clockFormat.format(instant) +
    "." +
    String(instant % 1000).padStart(3, "0") +
    ' UTC+7">' +
    clockFormat.format(instant) +
    "<br>" +
    dayFormat.format(instant) +
    "</span>"
  );
}
let displayedPeople = [];
function userKey(e) {
  if (e.userId) return "id:" + e.userId;
  if (e.profile?.secUid) return "sec:" + e.profile.secUid;
  if (e.username) return "name:" + e.username.toLowerCase();
}
const avatars = new Map();
function avatar(e, color) {
  const name = e.nickname || e.username || "Ẩn danh";
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0])
    .join("")
    .toUpperCase();
  const url = avatars.get(userKey(e)) || e.profile?.avatarUrl;
  const image =
    typeof url === "string" && /^https:\/\//i.test(url)
      ? '<img loading="lazy" referrerpolicy="no-referrer" alt="" src="' +
        esc(url).replaceAll('"', "&quot;") +
        '">'
      : "";
  return (
    '<span class="avatar" aria-hidden="true" style="--c:' +
    color +
    '">' +
    esc(initials) +
    image +
    "</span>"
  );
}
document.addEventListener(
  "error",
  (event) => {
    if (event.target.matches?.(".avatar img, .owner img, .preview img")) event.target.remove();
  },
  true,
);

function showPerson(e) {
  const key = userKey(e);
  const history = key ? events.filter((row) => userKey(row) === key) : [e];
  const p = {};
  const counts = {};
  let likes = 0,
    missingLikes = false;
  for (const row of [...history].reverse()) {
    Object.assign(p, row.profile);
    counts[row.type] = (counts[row.type] ?? 0) + 1;
    if (row.type === "like") {
      if (row.likes == null) missingLikes = true;
      else likes += Number(row.likes);
    }
  }
  const team = history.find((row) => row.profile?.fanLevel);
  // Rank badges come and go during a session, so show the latest one.
  const rank = history.find((row) => row.profile?.topGifterRank)?.profile
    .topGifterRank;
  const entered = history.find((row) => row.enterSource);
  const roles = [
    [p.anchor, "Chủ phòng"],
    [p.moderator, "Quản trị viên"],
    [p.subscriber, "Đăng ký"],
    [p.follower, "Theo dõi chủ phòng"],
    [p.mutual, "Theo dõi lẫn nhau"],
    [p.giftGiver, "Đã tặng quà cho chủ phòng"],
    [p.newGifter, "Người tặng quà mới"],
    [p.guardian, "Guardian"],
    [p.mystery, "Chế độ bí ẩn"],
    [p.verified, "Đã xác minh"],
  ]
    .filter(([v]) => v)
    .map(([, v]) => v);
  const fields = [
    ["Tài khoản", e.username ? "@" + e.username : null],
    ["ID TikTok", e.userId],
    ["Sec UID", p.secUid],
    ["Tiểu sử", p.bio],
    ["Vai trò đã ghi nhận", roles.join(", ")],
    ["Người theo dõi", p.followers],
    ["Đang theo dõi", p.following],
    ["Cấp tặng quà", p.giftLevel],
    ["Top tặng quà gần nhất", rank && "#" + rank],
    [
      "Vào phòng từ",
      entered &&
        [entered.enterSource, entered.enterReason, entered.enterMethod]
          .filter(Boolean)
          .join(" · "),
    ],
    ["Huy hiệu", p.badgeCount],
    ["Tên đội", p.fanClub],
    [
      "Cấp tim đội",
      p.fanLevel &&
        p.fanLevel + (team?.profile.fanInactive ? " (chưa kích hoạt)" : ""),
    ],
    ["Lần đầu", fullAt(history.at(-1).ms)],
    ["Gần nhất", fullAt(history[0].ms)],
    ["Tim đã ghi nhận", counts.like && !missingLikes ? fmt(likes) : null],
    [
      "Số sự kiện",
      Object.entries(counts)
        .map(([k, n]) => kinds[k] + " × " + fmt(n))
        .join(" · "),
    ],
  ];
  const html = fields
    .filter(([, v]) => v != null && v !== "")
    .map(([k, v]) => "<dt>" + k + "</dt><dd>" + esc(v) + "</dd>")
    .join("");
  openBox(
    e.nickname || e.username || "Chi tiết tương tác",
    avatar(e, colors[2]) +
      '<dl class="person">' +
      html +
      "</dl>" +
      (!key
        ? "<p>Không có ID hoặc tên tài khoản để ghép các tương tác.</p>"
        : "") +
      "<details><summary>Dữ liệu sự kiện đã chọn</summary><pre>" +
      esc(JSON.stringify(e, null, 2)) +
      "</pre></details>" +
      "<h3>Tương tác trong phiên · " +
      history.length +
      '</h3><div class="personalHistory"></div>',
  );
  const list = $("body").querySelector(".personalHistory");
  for (const row of history) {
    const item = document.createElement("button");
    const text =
      row.comment ||
      row.pinnedComment ||
      (row.gift &&
        row.gift + (row.recipientNickname ? " cho " + row.recipientNickname : "")) ||
      (row.likes != null ? fmt(row.likes) + " tim" : "");
    item.innerHTML =
      "<span>" +
      esc(kinds[row.type]) +
      (text ? " · " + esc(text) : "") +
      "</span><time>" +
      eventTime(row) +
      "</time>";
    item.disabled = !timelineMedia;
    item.onclick = () => {
      modal.close();
      seek((row.ms - origin) / 1000);
      revealTimelineTarget();
    };
    list.append(item);
  }
}

// Team heart level (TikTok fan club) as the viewer showed it at that moment.
function teamBadge(p) {
  if (!p?.fanLevel) return "";
  const title =
    "Cấp tim đội " +
    p.fanLevel +
    (p.fanClub ? " · " + p.fanClub : "") +
    (p.fanInactive ? " · chưa kích hoạt" : "");
  return (
    '<span class="teamBadge' +
    (p.fanInactive ? " off" : "") +
    '" title="' +
    esc(title).replaceAll('"', "&quot;") +
    '">' +
    icon("heart") +
    esc(p.fanLevel) +
    "</span>"
  );
}

let feedIndex = -1;
function feed() {
  feedIndex = chapterIndex(cursorSeconds() * 1000);
  const limited = timelineMedia && $("limitFeed").checked;
  const q = $("search").value.trim().toLowerCase(),
    f = $("filter").value;
  const filtered = events.filter(
    (e) =>
      (!limited || chapterIndex(e.ms - origin) === feedIndex) &&
      (!f || e.type === f) &&
      [
        e.username,
        e.username && "@" + e.username,
        e.nickname,
        e.comment,
        e.gift,
        e.userId,
        e.profile?.secUid,
        e.profile?.fanClub,
        e.messageId,
        e.pinnedComment,
        e.pinnedNickname,
        e.pinnedUsername,
        e.recipientNickname,
      ]
        .join(" ")
        .toLowerCase()
        .includes(q),
  );
  displayedPeople = filtered.slice(0, shown);
  $("events").innerHTML =
    displayedPeople
      .map((e, j) => {
        const n = e.nickname || e.username || "Ẩn danh";
        const pinnedBy = e.pinnedNickname || e.pinnedUsername;
        const text =
          (e.type === "roomPin" &&
            "Đã ghim " +
              (pinnedBy ? "tin của " + pinnedBy : "nội dung") +
              (e.pinnedComment
                ? ": " + e.pinnedComment
                : e.pinnedGift
                  ? ": " + e.pinnedGift
                  : "")) ||
          e.comment ||
          e.pinnedComment ||
          {
            like:
              e.likes == null
                ? "Đã thả tim"
                : "Đã thả " + fmt(e.likes) + " tim",
            gift:
              "Đã tặng " +
              (e.gift || "quà") +
              " × " +
              (e.repeatCount || 1) +
              (e.recipientNickname ? " cho " + e.recipientNickname : "") +
              " · " +
              coinText(e.coins, e.coins == null),
            follow: "Đã theo dõi",
            share: "Đã chia sẻ live",
            member: "Đã vào phòng",
          }[e.type] ||
          kinds[e.type];
        return (
          '<div class="row">' +
          avatar(e, colors[(j + 2) % 5]) +
          '<div><button class="personName" data-person="' +
          j +
          '" title="Hồ sơ và lịch sử tương tác">' +
          esc(n) +
          "</button>" +
          teamBadge(e.profile) +
          '<div class="line" style="--c:' +
          colors[{ chat: 2, like: 1, gift: 3, follow: 4 }[e.type] ?? 0] +
          '">' +
          icon(glyph[e.type]) +
          esc(text) +
          "</div></div>" +
          (timelineMedia
            ? '<button class="stamp" data-ms="' +
              e.ms +
              '" title="Đến mốc trên timeline">' +
              eventTime(e) +
              "</button>"
            : "<time>" + eventTime(e) + "</time>") +
          "</div>"
        );
      })
      .join("") || "<p>Không có tương tác phù hợp</p>";
  if (filtered.length > shown) {
    const more = document.createElement("button");
    more.textContent = "Xem thêm";
    more.onclick = () => {
      shown += 80;
      feed();
    };
    $("events").append(more);
  }
  icons();
}
$("limitFeed").onchange =
  $("search").oninput =
  $("filter").onchange =
    () => {
      shown = 80;
      $("events").scrollTop = 0;
      feed();
    };
let giftSummary;
const coinText = (n, missing) =>
  missing && !n ? "Chưa rõ giá" : (missing ? "≥ " : "") + fmt(n) + " xu";
let period = "all",
  trendRows = [];
function statsFor(
  rows,
  start,
  end,
  windowed,
  step = Math.max(60000, Math.ceil((end - start) / 180)),
) {
  const span = end - start;
  const bins = Math.max(1, Math.ceil(span / step));
  const values = {
      0: [],
      1: [],
      2: [],
      3: [],
      coins: [],
      ...Object.fromEntries(interactionTypes.map((type) => [type, []])),
    },
    gifts = [];
  let ptr = 0,
    viewers = null,
    hearts = windowed ? 0 : null,
    coins = 0,
    unknown = 0,
    units = 0;
  for (let j = 0; j < bins; j++) {
    const counts = Object.create(null);
    let peakViewers = null,
      chats = 0,
      sends = 0,
      binCoins = 0;
    const until = Math.min(end, start + step * (j + 1));
    while (ptr < rows.length) {
      const at = axisTime(rows[ptr].ms - origin);
      if (at > until || (at === until && j < bins - 1)) break;
      const e = rows[ptr++];
      if (e.viewers !== undefined) viewers = e.viewers;
      if (e.viewers != null)
        peakViewers = Math.max(peakViewers ?? 0, e.viewers);
      if (windowed) {
        if (e.type === "like") hearts += e.likes ?? 1;
      } else if (e.hearts !== undefined) hearts = e.hearts;
      if (e.type === "chat") chats++;
      else if (e.type !== "gift" && Object.hasOwn(kinds, e.type))
        counts[e.type] =
          (counts[e.type] ?? 0) + (e.type === "like" ? (e.likes ?? 1) : 1);
      if (e.type === "gift") {
        sends++;
        gifts.push({ ...e, ms: at - start });
        units += e.repeatCount;
        if (e.coins == null) unknown += e.repeatCount;
        else {
          coins += e.coins;
          binCoins += e.coins;
        }
      }
    }
    values.coins.push(binCoins);
    for (const type of interactionTypes) values[type].push(counts[type] ?? 0);
    [peakViewers, hearts, chats, sends].forEach((n, i) => values[i].push(n));
  }
  return {
    values,
    viewers,
    hearts,
    giftSummary: { gifts, units, coins, unknown },
  };
}
function rowsInRange(rows, start, end, includeEnd = false) {
  return rows.filter((row) => {
    const at = axisTime(row.ms - origin);
    return at >= start && (includeEnd ? at <= end : at < end);
  });
}
function changePeriod(next) {
  period =
    next === "range" && statsRange
      ? next
      : ["30", "60", "120"].includes(next)
        ? next
        : "all";
  updateTrend();
  saveRoute();
}
function updateTrend() {
  const end = axisTime(duration - origin);
  const selected = period === "range" && statsRange;
  statsStart = selected
    ? statsRange[0]
    : period === "all"
      ? -origin
      : Math.max(-origin, end - Number(period) * 60000);
  const stop = selected ? statsRange[1] : end;
  statsSpan = Math.max(0, stop - statsStart);
  const windowed = period !== "all";
  const auto =
    [1, 2, 5, 10, 15, 30, 60, 120].find((m) => statsSpan <= 90 * m * 60000) ??
    120;
  $("trendStep").options[0].textContent = "Tự động · " + auto + " phút";
  const step = (+$("trendStep").value || auto) * 60000;
  const summary = statsFor(
    windowed ? rowsInRange(trendRows, statsStart, stop, !selected) : trendRows,
    statsStart,
    stop,
    windowed,
    step,
  );
  series = summary.values;
  giftSummary = summary.giftSummary;
  trendBins = giftBins(giftSummary.gifts, statsSpan, step);
  series.coins = trendBins.map((b) => (b.unknown && !b.coins ? null : b.coins));
  trendBins.forEach((bin, j) => {
    if (
      gaps.some(
        (g) =>
          statsStart + bin.start >= g.start && statsStart + bin.end <= g.end,
      )
    )
      for (const line of Object.values(series)) line[j] = null;
  });
  $("periodRange").disabled = !statsRange;
  for (const b of $("periods").children)
    b.setAttribute("aria-pressed", String(b.dataset.period === period));
  $("trendClock").textContent =
    axisClock(statsStart) + " – " + axisClock(stop) + " (UTC+7)";
  $("metric").options[1].textContent = windowed
    ? "Tim trong khoảng"
    : "Tổng tim";
  showMetric();
}
function showMetric() {
  const i = $("metric").value;
  if (!series[i]) return;
  const { gifts, units, coins, unknown } = giftSummary;
  const key = (color, label, id = "") =>
    `<span ${id ? 'id="' + id + '"' : ""} style="--series:${colors[color]}">${label}</span>`;
  const a = series[i];
  const total = a.reduce((sum, n) => sum + n, 0);
  const label =
    i === "0"
      ? "Đỉnh người xem · " +
        fmt(a.some((n) => n != null) ? Math.max(...a) : null)
      : i === "1"
        ? $("metric").selectedOptions[0].textContent +
          " · " +
          fmt(a.findLast((n) => n != null))
        : metrics[i] + " · " + fmt(total);
  $("trendLegend").innerHTML =
    i === "3"
      ? key(0, fmt(gifts.length) + " lượt tặng", "giftCount") +
        key(3, coinText(coins, unknown), "giftCoins") +
        `<div id="giftUnits">${fmt(units)} món</div>`
      : key(metricColor(i), label);
  $("trendNote").textContent =
    {
      0: "Mỗi điểm là số người xem cao nhất trong khoảng.",
      3: unknown
        ? fmt(unknown) + " món chưa xác định giá, chưa cộng vào tổng xu."
        : "Trục trái hiển thị lượt tặng, trục phải hiển thị số xu. Mỗi combo tính một lượt.",
      like: "Mỗi điểm là số tim được thả trong khoảng.",
      member:
        "Mỗi lần vào phòng được tính một lượt, kể cả khi cùng một người quay lại.",
    }[i] ?? "";
  chart();
}
$("periods").onclick = (e) => {
  const button = e.target.closest("[data-period]");
  if (button && !button.disabled) changePeriod(button.dataset.period);
};

function render(rows) {
  allRows = rows;
  const full = giftEvents(rows);
  rows = full.events;
  allEvents = rows.filter((e) => Object.hasOwn(kinds, e.type));
  if (timelineMedia) indexInteractions();
  const legacyZero = rows.some((e) => e.type === "connected" && e.hearts === 0);
  if (legacyZero) for (const e of rows) if (e.hearts === 0) e.hearts = null;
  duration = rows.at(-1)?.ms || 0;
  if (timelineMedia?.journal) {
    duration = Math.max(duration, currentLive(id)?.ms || 0);
    journalSeconds = Math.min(journalSeconds, duration / 1000);
  }
  const date = new Date(wallTime(0));
  $("choose").innerHTML =
    (id === demo
      ? ownerAvatar(name(id)) + ownerLabel(name(id))
      : `<button type="button" id="channelInfo" aria-haspopup="dialog" title="Thông tin kênh và cấu hình đang chạy">${ownerAvatar(name(id)) + ownerLabel(name(id))}</button>`) +
    "<em>" +
    (id === demo
      ? "Dữ liệu mẫu"
      : state.active.includes(id)
        ? "Đang ghi"
        : available.includes("video.mkv")
          ? (labels[currentLive(id)?.status] ?? "Đã lưu")
          : (labels[state.sessions.find((s) => s.id === id)?.status] ??
            "Chưa có video")) +
    "</em>";
  $("meta").innerHTML =
    icon("calendar-days") +
    "<span>" +
    dayFormat.format(date) +
    "</span>" +
    icon("clock-3") +
    "<span>" +
    clockFormat.format(date) +
    " – " +
    clockAt(duration) +
    " (UTC+7)" +
    "</span>" +
    icon("timer") +
    time(duration);
  trendRows = rows;
  const [start, stop] = statsRange ?? [-origin, axisTime(duration - origin)];
  if (statsRange) rows = rowsInRange(rows, start, stop);
  events = rows.filter((e) => Object.hasOwn(kinds, e.type)).reverse();
  const current = statsFor(rows, start, stop, !!statsRange);
  const { viewers: v, hearts: t } = current;
  const counts = {};
  avatars.clear();
  for (const e of events) {
    counts[e.type] = (counts[e.type] || 0) + 1;
    const key = userKey(e);
    if (key && e.profile?.avatarUrl && !avatars.has(key))
      avatars.set(key, e.profile.avatarUrl);
  }
  if (!statsRange && state.active.includes(id))
    $("meta").innerHTML += icon("users") + fmt(v) + " đang xem";
  if (t === null && id !== demo && rows.some((e) => e.type === "connected")) {
    const note = document.createElement("small");
    note.textContent = legacyZero
      ? "Phiên cũ không lưu được tổng tim. Số sự kiện thả tim: " +
        (counts.like || 0)
      : "Chưa nhận được tổng tim từ TikTok";
    $("meta").append(note);
  }
  const peak = rows.reduce(
    (p, e) => (e.viewers == null ? p : Math.max(p ?? 0, e.viewers)),
    null,
  );
  const { coins, unknown } = current.giftSummary;
  const coinValue =
    unknown && !coins ? fmt(null) : (unknown ? "≥ " : "") + fmt(coins);
  $("cards").innerHTML = [peak, t, counts.chat || 0, coinValue]
    .map((n, i) => {
      const a = current.values[i === 3 ? "coins" : i].slice(-18);
      return (
        '<article style="--c:' +
        colors[i] +
        '"><div class="line"><span class="icon">' +
        icon(["users", "heart", "message-circle", "coins"][i]) +
        "</span>" +
        [
          "Đỉnh người xem",
          statsRange ? "Tim trong vùng" : "Tổng lượt tim",
          "Bình luận",
          statsRange ? "Xu trong vùng" : "Tổng xu",
        ][i] +
        '</div><div class="value"' +
        (i === 3 && unknown
          ? ' title="' + fmt(unknown) + ' món chưa xác định giá"'
          : "") +
        ">" +
        (typeof n === "string" ? n : fmt(n)) +
        '</div><svg class="spark" viewBox="0 0 118 44" preserveAspectRatio="none">' +
        curve(a, 118, 42, Math.max(...a, 1), i, "s" + i) +
        "</svg></article>"
      );
    })
    .join("");
  const groups = [
    counts.chat || 0,
    counts.like || 0,
    counts.gift || 0,
    counts.follow || 0,
  ];
  groups.push(events.length - groups.reduce((a, b) => a + b, 0));
  const groupLabels = ["Bình luận", "Thả tim", "Quà tặng", "Theo dõi", "Khác"];
  $("total").textContent = fmt(events.length) + " sự kiện";
  $("distribution").innerHTML =
    '<div class="bar">' +
    groups
      .map((n, i) =>
        n
          ? '<div style="flex:' + n + ";background:" + colors[i] + '"></div>'
          : "",
      )
      .join("") +
    '</div><div class="legend">' +
    groups
      .map(
        (n, i) =>
          '<span style="--c:' +
          colors[i] +
          '">' +
          groupLabels[i] +
          "<div>" +
          fmt(n) +
          "</div></span>",
      )
      .join("") +
    "</div>";
  updateTrend();
  feed();
}
let parts = [],
  sourceFiles = [],
  playingSources = "";
const loadedParts = new Map();
const currentLive = (k) => state.sessions.find((s) => s.id === k);
const sourcesOf = (s) => s?.sources ?? (s ? [s] : []);
const partAt = (ms) => parts.findLast((p) => p.offset <= ms) ?? parts[0];
function wallTime(ms) {
  const part = partAt(ms);
  return part ? part.start + ms - part.offset : sessionStart + ms;
}
async function readLive(k) {
  const live = currentLive(k);
  const sources = sourcesOf(live);
  if (!sources.length) throw Error("Phiên không còn trên ổ lưu");
  const data = await Promise.all(
    sources.map(async (s) => {
      const key = [s.disk, s.id, s.playMs, s.size].join("/");
      let item = loadedParts.get(key);
      if (!item) item = await api("/data?id=" + s.id);
      if (
        sources.length > 1 &&
        s.id !== live.activeId &&
        (item.media.ready || !s.video) &&
        !item.media.busy
      )
        loadedParts.set(key, item);
      return item;
    }),
  );
  if (data.length === 1)
    return { ...data[0], files: [{ id: k, available: data[0].available }] };
  const rows = [],
    frames = [],
    segments = [],
    files = [];
  // Journal time includes every recording. HLS time only advances for video.
  let offset = 0, videoOffset = 0;
  for (const [i, item] of data.entries()) {
    const s = sources[i],
      m = item.media;
    const hasVideo = live.videoIds.includes(s.id);
    const start = hasVideo && item.rows.find((r) => r.type === "videoStart");
    const first = item.rows.find((r) => r.at);
    const lead = start?.ms || 0;
    const length = s.playMs || Math.max(1, s.ms - lead);
    segments.push({
      id: s.id,
      offset,
      length,
      start: Date.parse(start?.at) || (first ? Date.parse(first.at) - first.ms : s.started) + lead,
      videoOffset: hasVideo ? videoOffset : null,
      ready: !!s.playMs && m.ready,
      interval: m.interval,
      tracks: m.music?.tracks ?? {},
    });
    files.push({ id: s.id, available: item.available });
    for (const r of item.rows) {
      const ms = offset + Math.max(0, Math.min(length - 1, r.ms - lead));
      rows.push({ ...r, ms });
    }
    for (const f of m.frames) {
      const local = f.ms ?? parseInt(f.slice(6), 10) * m.interval * 1000;
      if (local < length)
        frames.push({ file: f.file ?? f, ms: offset + local, id: s.id });
    }
    if (hasVideo) videoOffset += length;
    offset += length;
  }
  rows.push({ type: "end", ms: offset });
  const ready = videoOffset > 0 && segments.every((p) => p.videoOffset === null || p.ready);
  return {
    rows,
    parts: segments,
    files,
    available: [...new Set(files.flatMap((f) => f.available))],
    media: {
      ready,
      frames,
      interval: frames.length ? 1 : 0,
      busy: data.some((d) => d.media.busy),
      failed: data.some((d) => d.media.failed),
      music: live.activeId
        ? null
        : {
            seconds: 12,
            source: data
              .map((d, i) =>
                [sources[i].id, segments[i].length, d.media.music?.source].join(
                  "/",
                ),
              )
              .join("|"),
          },
    },
  };
}

let revision = 0;
async function load(k) {
  const r = ++revision;
  const result =
    k === demo ? { rows: sampleRows, available: [] } : await readLive(k);
  if (r !== revision) return;
  id = k;
  parts = result.parts ?? [];
  buildAxis();
  buildClips(currentLive(id)?.ms || 0);
  sourceFiles = result.files ?? [];
  $("stopOne").hidden = !state.active.includes(id);
  available = result.available;
  const first = result.rows.find((r) => r.at);
  sessionStart = first ? Date.parse(first.at) - first.ms : Date.now();
  updateMedia(result.media, result.rows);
  setupTimeline(result.media);
  render(result.rows);
  drawTimeline();
}
$("download").onclick = () => {
  if (id === demo) {
    openBox(
      "Xuất dữ liệu mẫu",
      '<a download="demo.jsonl">events.jsonl ' + icon("download") + "</a>",
    );
    const a = $("body").firstChild;
    a.href = URL.createObjectURL(
      new Blob([sampleRows.map((e) => JSON.stringify(e)).join("\n") + "\n"]),
    );
    modal.addEventListener("close", () => URL.revokeObjectURL(a.href), {
      once: true,
    });
  } else
    openBox(
      "Tệp gốc",
      sourceFiles
        .map(
          (part, i) =>
            (sourceFiles.length > 1
              ? "<h3>Lần ghi " +
                (i + 1) +
                " · " +
                fullAt(parts[i].offset) +
                "</h3>"
              : "") +
            part.available
              .map(
                (f) =>
                  '<a href="/download?id=' +
                  part.id +
                  "&file=" +
                  f +
                  '">' +
                  f +
                  icon("download") +
                  "</a>",
              )
              .join(""),
        )
        .join("") || "Chưa có tệp",
    );
};
const labels = {
  live: "Đang ghi",
  saving: "Đang lưu",
  connecting: "Đang kết nối",
  saved: "Đã lưu",
  partial: "Gián đoạn",
  failed: "Ghi thất bại",
  remote: "Đang ghi trên máy khác",
};
// Several machines share the work once a primary has secondaries.
const multiNode = () => (state.nodes?.length ?? 0) > 1;
const nodeById = (id) => state.nodes?.find((n) => n.id === id);
const nodeColors = ["blue", "teal", "amber", "green", "purple", "coral"];
// The same badge for a machine everywhere: label (OSV, FD, MAC) in its color.
// The machine this page runs on: with data from osv, the Mac itself.
const selfId = () => state.remote?.node?.id ?? state.node?.id;
function nodeBadge(id, fallbackName) {
  const index = state.nodes?.findIndex((n) => n.id === id) ?? -1;
  const n = index >= 0 ? state.nodes[index] : id === state.node?.id ? state.node : null;
  const name = n?.name ?? fallbackName ?? "máy khác";
  const label = n?.label || String(name).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3) || "?";
  const color = nodeColors.includes(n?.color) ? n.color : nodeColors[Math.max(index, 0) % nodeColors.length];
  return `<span class="nodeBadge node-${color}" title="${attr(name)}${id && id === selfId() ? " · máy này" : ""}">${esc(label)}</span>`;
}
// Data-only and video recordings have separate limits.
// The machine a channel row belongs to: where it records, else its plan's owner.
const channelNodeOf = (item) =>
  item.recording ? state.node?.id : item.remote ? item.remote.node : item.plan?.owner || savedNode(item.id) || "";
// Sessions without a node were recorded here.
const sessionNode = (s) => s.node || state.node?.id;
let channelNode = "";
let libraryNode = "";
// Options of a machine filter with counts; hidden while only one machine exists.
function fillNodeSelect(select, value, counts, total) {
  const nodes = state.nodes ?? [];
  select.hidden = nodes.length < 2;
  // Machines not known yet (first load): keep the value from the address.
  if (!nodes.length) return value;
  const html = [`<option value="">Mọi máy (${total})</option>`,
    ...nodes.map((n) => `<option value="${n.id}">${esc(n.name)} (${counts.get(n.id) || 0})</option>`)].join("");
  if (select.dataset.key !== html) {
    select.dataset.key = html;
    select.innerHTML = html;
  }
  select.value = value;
  if (select.selectedIndex === -1) select.value = "";
  return select.value;
}
const nodeLoad = (n) => `${n.jobs}/${n.maxJobs ?? "∞"} dữ liệu · ${n.videoJobs ?? 0}/${n.maxVideo ?? "∞"} hình`;
const storageSize = (s) => s.totalSize ?? s.size;
const bytes = (n) =>
  n >= 1073741824
    ? (n / 1073741824).toFixed(2) + " GB"
    : n >= 1048576
      ? (n / 1048576).toFixed(1) + " MB"
      : n >= 1024
        ? (n / 1024).toFixed(1) + " KB"
        : n + " B";
const stamp = (s) =>
  s.started
    ? new Date(s.started).toLocaleString("vi-VN", {
        timeZone: zone,
        second: "2-digit",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";
const badge = (s) =>
  '<em class="' + s.status + '">' + labels[s.status] + "</em>";
const ownerPhotos = new Map();
const recordedNames = new Map();
const profiles = new Map();
const recordedAt = new Map();
function profileFor(user) {
  const profile = profiles.get(user);
  return profile?.updatedAt >= (recordedAt.get(user) || 0) ? profile : undefined;
}
function ownerPhoto(user) {
  return profileFor(user)?.avatar || ownerPhotos.get(user) || profiles.get(user)?.avatar;
}
function displayName(user) {
  const key = user.toLowerCase();
  return profileFor(key)?.displayName || recordedNames.get(key) || profiles.get(key)?.displayName || "";
}
function ownerLabel(user) {
  const label = displayName(user);
  const handle = "@" + esc(user);
  return label
    ? `<span class="ownerLabel"><bdi>${esc(label)}</bdi><small>${handle}</small></span>`
    : handle;
}
async function fetchAccount(user) {
  const current = profiles.get(user);
  if (current?.expiresAt > Date.now()) return;
  // Reserve the key before the request so polling never repeats a lookup.
  profiles.set(user, { ...current, expiresAt: Date.now() + 15 * 60 * 1000 });
  try {
    const profile = await api("/account?user=" + encodeURIComponent(user));
    if (!Number.isFinite(profile.expiresAt)) return;
    profiles.set(user, profile);
    if (listing()) library();
    else if (!$("statsPage").hidden) statsNav();
    else renderRail();
    const preview = $("accountPreview");
    if (preview?.dataset.user === user) preview.dispatchEvent(new Event("profilechange"));
  } catch {
    // Keep the handle available when TikTok cannot resolve the account.
  }
}
// LIVE and recording are separate states. LIVE comes from the recorder's shared
// TikTok checks, or from a recording that is connected to the room right now.
function recordingLive(user) {
  return state.sessions?.some((s) => s.activeId && s.status === "live" && name(s.id).toLowerCase() === user);
}
function liveOf(user) {
  const key = user.toLowerCase();
  if (recordingLive(key)) return { live: true };
  return state.liveStatus?.[key];
}
const isOnAir = (user) => !!liveOf(user)?.live;
function ownerAvatar(user, ring = true) {
  const photo = ownerPhoto(user.toLowerCase());
  const img = photo
    ? `<img loading="lazy" alt="" referrerpolicy="no-referrer" src="${esc(photo).replaceAll('"', "&quot;")}">`
    : "";
  return `<b class="owner${ring && isOnAir(user) ? " onAir" : ""}" aria-hidden="true">${esc(user[0].toUpperCase())}${img}</b>`;
}
function currentRecording(session) {
  const sources = sourcesOf(session);
  const active = session?.activeId && sources.find((s) => s.id === session.activeId);
  return active || sources.at(-1);
}
function recordingType(session, plan) {
  const source = plan || currentRecording(session);
  if (!source) return null;
  if (source.quality === "audio") return ["headphones", "Âm thanh"];
  if (source.quality === "none") return ["file-text", "Chỉ dữ liệu"];
  if (source.status === "failed" && !source.size) return ["video-off", "Chưa có video"];
  return ["video", "Video"];
}
function thumb(s, type) {
  if (!type) return `<div class="preview standby">${icon("radio")}</div>`;
  const [symbol, label] = type;
  const img = s?.thumb
    ? `<img loading="lazy" alt="" src="/media/${s.thumbId || s.id}/${s.thumb}">`
    : "";
  return `<div class="preview">${img}<span class="mediaType" title="${label}" aria-label="${label}" role="img">${icon(symbol)}</span></div>`;
}
const selected = new Set();
function selection() {
  const boxes = [...document.querySelectorAll("#history input[data-pick]")];
  for (const el of boxes) el.checked = selected.has(el.dataset.pick);
  $("all").checked = boxes.length > 0 && boxes.every((el) => el.checked);
  $("all").indeterminate = !$("all").checked && boxes.some((el) => el.checked);
  $("all").disabled = !boxes.length;
  $("remove").hidden = !selected.size;
  $("remove").disabled = !selected.size;
  $("remove").innerHTML =
    icon("trash-2") + "Xóa đã chọn (" + selected.size + ")";
  icons();
}
$("all").onchange = () => {
  for (const el of document.querySelectorAll("#history input[data-pick]")) {
    if ($("all").checked) selected.add(el.dataset.pick);
    else selected.delete(el.dataset.pick);
  }
  selection();
};
$("history").onchange = (e) => {
  const k = e.target.dataset.pick;
  if (!k) return;
  if (e.target.checked) selected.add(k);
  else selected.delete(k);
  selection();
};
function removeSessions(keys) {
  const items = state.sessions.filter(
    (s) => keys.includes(s.id) && !state.active.includes(s.id),
  );
  if (!items.length) return;
  const recordings = items.flatMap(sourcesOf);
  openBox(
    "Xóa " + items.length + " phiên ghi?",
    "<p>Xóa vĩnh viễn cả " +
      recordings.length +
      ' bản ghi gốc, ảnh, nhật ký và báo cáo sau.</p><div class="eraseList">' +
      recordings
        .map(
          (s) =>
            "<p>@" +
            esc(name(s.id)) +
            " · " +
            stamp(s) +
            "<br><small>" +
            esc(s.disk || "Trên máy") +
            " · " +
            bytes(storageSize(s)) +
            "</small></p>",
        )
        .join("") +
      '</div><div id="err"></div><section><button id="cancelErase" class="border">Hủy</button><button id="erase" class="primary stop">Xóa vĩnh viễn</button></section>',
  );
  $("cancelErase").onclick = () => modal.close();
  $("cancelErase").focus();
  $("erase").onclick = async () => {
    $("erase").disabled = true;
    const errors = [];
    for (const s of recordings) {
      try {
        const r = await fetch(
          "/delete?id=" + s.id + "&disk=" + encodeURIComponent(s.disk),
          {
            method: "POST",
            headers: { "X-Recorder": "1", "X-Confirm-Delete": s.id },
          },
        );
        if (!r.ok) throw Error((await r.json()).error || "Xóa thất bại");
        selected.delete(s.id);
        if (id === s.id) id = undefined;
      } catch (e) {
        errors.push("@" + name(s.id) + " — " + e.message);
      }
    }
    loadedParts.clear();
    if (errors.length) openBox("Chưa xóa được phiên", esc(errors.join("\n")));
    else modal.close();
    await refresh();
  };
}
$("remove").onclick = () => removeSessions([...selected]);
$("storage").onclick = () => {
  const cfg = state.storage;
  if (!cfg) return;
  openBox("Nơi lưu phiên mới", $("storageTemplate").innerHTML);
  $("cancelStorage").onclick = () => modal.close();
  for (const [index, disk] of cfg.options.entries()) {
    const space = disk.online ? "còn " + bytes(disk.free) : "Chưa kết nối";
    const option = new Option((disk.name || "Trên máy") + " · " + space, index);
    option.disabled = !disk.online;
    $("volume").add(option);
    if (disk.name === cfg.disk) option.selected = true;
  }
  if (!cfg.options.length) {
    $("applyStorage").disabled = true;
    $("err").textContent = "Không tìm thấy ổ lưu trữ.";
    return;
  }
  const current = () => cfg.options[Number($("volume").value)];
  $("volume").onchange = () => {
    const { name, folder, path } = current();
    $("err").textContent = "";
    $("folderField").hidden = !name;
    $("diskFolder").value = folder;
    $("diskFolder").oninput = () => {
      const preview = name
        ? "/Volumes/" + name + "/" + $("diskFolder").value.trim() + "/recordings"
        : path;
      $("folder").innerHTML = esc(preview).replaceAll("/", "/<wbr>");
    };
    $("diskFolder").oninput();
    $("applyStorage").disabled = !current().online;
  };
  $("volume").onchange();
  $("storageForm").onsubmit = async (event) => {
    event.preventDefault();
    if (!current().online) return;
    try {
      const params = new URLSearchParams({ disk: current().name });
      if (current().name) params.set("folder", $("diskFolder").value);
      await api("/storage?" + params, true);
      modal.close();
      await refresh();
    } catch (e) {
      $("err").textContent = e.message;
    }
  };
};

function setText(el, value) {
  if (el.textContent !== String(value)) el.textContent = value;
}

// Keep mounted cards, focus and decoded images between polls.
function syncRows(container, items, html, update) {
  const existing = new Map(
    [...container.children].map((el) => [el.dataset.key, el]),
  );
  let cursor = container.firstElementChild;
  for (const item of items) {
    let el = existing.get(item.id);
    if (!el) {
      el = html(item);
      el.dataset.key = item.id;
    } else {
      existing.delete(item.id);
      update(el, item);
    }
    if (el !== cursor) container.insertBefore(el, cursor);
    cursor = el.nextElementSibling;
  }
  for (const obsolete of existing.values()) obsolete.remove();
}

function updatePreview(el, s) {
  if (!s.thumb) return;
  const preview = el.querySelector(".preview");
  const src = "/media/" + (s.thumbId || s.id) + "/" + s.thumb;
  if (
    preview.firstElementChild?.getAttribute("src") === src ||
    preview.dataset.pending === src
  )
    return;
  preview.dataset.pending = src;
  const next = new Image();
  next.alt = "";
  next.src = src;
  next
    .decode()
    .then(() => {
      if (preview.dataset.pending === src) {
        preview.querySelector("img")?.remove();
        preview.prepend(next);
      }
    })
    .catch(() => {
      /* Keep the last good thumbnail until the next poll. */
    })
    .finally(() => {
      if (preview.dataset.pending === src) delete preview.dataset.pending;
    });
}

function cardHeader(user, tools, session) {
  const fullName = [displayName(user), "@" + user].filter(Boolean).join(" · ");
  const identity = ownerAvatar(user) +
    `<span class="cardName" title="${esc(fullName).replaceAll('"', "&quot;")}">${ownerLabel(user)}</span>`;
  return `<div class="cardHeader">
    ${session
      ? `<button class="identity" data-open="${session.id}">${identity}</button>`
      : `<div class="identity">${identity}</div>`}
    ${tools}
  </div>`;
}
function cardPreview(session, status, type = recordingType(session)) {
  const content = thumb(session, type);
  if (!session) return `<div class="screen">${content}${status}</div>`;
  return `<button data-open="${session.id}" class="screen" aria-label="Mở phiên @${name(session.id)} ${stamp(session)}">
    ${content}${status}<time>${time(session.ms)}</time>
  </button>`;
}
function liveSize(s) {
  return bytes(storageSize(s));
}
function liveFacts(s) {
  return `<div class="facts">
    ${icon("users")}<span title="Người xem">${fmt(s.viewers)}</span>
    ${icon("heart")}<span title="Lượt thích">${fmt(s.hearts)}</span>
    <small>${liveSize(s)}</small>
  </div>`;
}
function updateChannel(el, item) {
  const { session, recording } = item;
  if (el.dataset.layout !== item.layout) {
    const next = channelHTML(item);
    el.className = next.className;
    el.dataset.layout = item.layout;
    el.setAttribute("aria-busy", next.getAttribute("aria-busy"));
    el.replaceChildren(...next.childNodes);
    return;
  }
  if (!recording) return;
  updatePreview(el, session);
  setText(el.querySelector("time"), time(session.ms));
  const [viewers, hearts] = el.querySelectorAll(".facts span");
  setText(viewers, fmt(session.viewers));
  setText(hearts, fmt(session.hearts));
  setText(el.querySelector(".facts small"), liveSize(session));
}
let channelFilter = "";
let segmentMinutes = 10;
const qualityNames = {
  none: "Chỉ dữ liệu", audio: "Âm thanh", best: "FULL_HD1",
  hd: "HD1", sd: "SD1", low: "SD2",
};
const recordingDefaults = { quality: "best", adaptive: false, interval: 30, previewMinutes: 10 };
const hasVideo = (quality) => !["audio", "none"].includes(quality);
function channelConfig(user) {
  const channels = state.recordingSettings?.channels;
  const key = user?.toLowerCase();
  return key && channels && Object.hasOwn(channels, key)
    ? { ...recordingDefaults, ...channels[key] } : recordingDefaults;
}
// The machine saved for a channel, if it still exists; "" lets the primary choose.
function savedNode(user) {
  const node = channelConfig(user).node;
  return node && nodeById(node) ? node : "";
}
function savedNodeText(user) {
  const node = savedNode(user);
  return node ? esc(nodeById(node).name) : "Tự động";
}
function applyDefaults(defaults) {
  if (!defaults) return;
  const { minutes, ...recording } = defaults;
  segmentMinutes = minutes;
  Object.assign(recordingDefaults, recording);
}

// One-time import from earlier web builds. Existing application settings win.
async function importRecordingSettings(settings) {
  const prefix = "liveChannelConfig:";
  const keys = ["liveQuality", "liveAdaptive", "liveInterval", "livePreviewMinutes", "liveMinutes"];
  const legacy = Object.keys(localStorage).filter(k => keys.includes(k) || k.startsWith(prefix));
  if (!legacy.length) return settings;
  const fields = new Map(legacy.map(k => [k, localStorage.getItem(k)]));
  const channels = Object.create(null);
  for (const [key, value] of fields) {
    if (key.startsWith(prefix)) channels[key.slice(prefix.length)] = JSON.parse(value);
  }
  const defaults = keys.some(k => fields.has(k)) ? {
    quality: fields.get("liveQuality") ?? "best",
    adaptive: fields.get("liveAdaptive") === "true",
    interval: Number(fields.get("liveInterval") ?? 30),
    previewMinutes: Number(fields.get("livePreviewMinutes") ?? 10),
    minutes: Number(fields.get("liveMinutes") ?? 10),
  } : undefined;
  const saved = await api("/import-recording-settings", true, { defaults, channels });
  for (const [key, value] of fields)
    if (localStorage.getItem(key) === value) localStorage.removeItem(key);
  return saved;
}
const adaptiveUnavailable = "Khi ghi xong, hãy khởi động lại bộ ghi và máy chủ web để dùng tự điều chỉnh chất lượng.";
function updateAdaptive(input, quality) {
  input.closest(".adaptiveOption").hidden = input.disabled =
    !["best", "hd", "sd"].includes(quality);
}
function updateCaptureHelp() {
  updateAdaptive($("defaultAdaptive"), $("defaultQuality").value);
  const video = hasVideo($("defaultQuality").value);
  const dataOnly = $("defaultQuality").value === "none";
  $("defaultInterval").closest("label").hidden = dataOnly;
  $("defaultPreviewField").hidden = $("defaultPreviewMinutes").disabled = !dataOnly;
  $("defaultInterval").disabled = !video;
  $("captureHelp").textContent = video
    ? "Nhập 0 để tắt chụp ảnh." : "Âm thanh chỉ lưu ảnh bìa.";
}
$("defaultQuality").onchange = updateCaptureHelp;
$("preferences").oninput = () => $("preferenceMessage").textContent = "";
$("preferences").onsubmit = async (event) => {
  event.preventDefault();
  const quality = $("defaultQuality").value;
  const adaptive = !$("defaultAdaptive").disabled && $("defaultAdaptive").checked;
  const interval = hasVideo(quality) ? $("defaultInterval").valueAsNumber : recordingDefaults.interval;
  const previewMinutes = quality === "none" ? $("defaultPreviewMinutes").valueAsNumber : recordingDefaults.previewMinutes;
  const minutes = $("minutes").valueAsNumber;
  $("savePreferences").disabled = true;
  try {
    const settings = await api("/recording-settings", true, { quality, interval, adaptive, previewMinutes, minutes });
    applyDefaults(settings.defaults);
    state.recordingSettings = settings;
    $("preferenceMessage").textContent = "Đã lưu trong LiveRecorder.";
  } catch (err) {
    $("preferenceMessage").textContent = err.message;
  } finally {
    $("savePreferences").disabled = false;
  }
};
const checkForm = $("checkForm");
function displayChecks() {
  for (const field of checkForm.querySelectorAll("input"))
    field.value = state.checks[field.name];
  $("checkMessage").textContent = "";
}
checkForm.oninput = () => $("checkMessage").textContent = "";
checkForm.onsubmit = async (event) => {
  event.preventDefault();
  $("saveChecks").disabled = true;
  try {
    const params = new URLSearchParams(new FormData(checkForm));
    const checks = await api("/checks?" + params, true);
    state.checks = checks;
    $("checkMessage").textContent = state.recorderOnline === false
      ? "Đã lưu cho lần khởi động bộ ghi tiếp theo."
      : "Đã lưu cho tất cả kênh.";
    await refresh();
  } catch (error) {
    $("checkMessage").textContent = error.message;
  } finally {
    $("saveChecks").disabled = false;
  }
};
const chapterMs = () => segmentMinutes * 60000;
function historyHTML(s) {
  const recordings = sourcesOf(s);
  const count = recordings.reduce(
    (n, p) => n + Math.ceil((p.playMs || p.ms) / chapterMs()),
    0,
  );
  const joined = recordings.length > 1;
  const title =
    s.video || (s.size && !["audio", "none"].includes(s.quality)) ? "Xem lại" : "Nhật ký";
  const user = name(s.id);
  const pick = `<label class="pick"><input type="checkbox" data-pick="${s.id}"
    aria-label="Chọn @${user} ${stamp(s)}"></label>`;
  const type = s.size && s.quality !== "audio" ? count + " đoạn"
    : s.quality === "audio" ? "Âm thanh" : "Nhật ký";
  return `<article class="mediaCard session">
    ${cardHeader(user, pick, s)}
    ${cardPreview(s, badge(s))}
    <div class="cardDetails">
      <div class="cardLine">${icon("calendar-days")}${stamp(s)}</div>
      <div class="facts">${icon("layers-3")}${type} ${icon("users")}${fmt(s.viewers)}
        <small>${bytes(storageSize(s))}</small></div>
      ${s.roomId ? `<small class="roomNumber">Phòng ${esc(s.roomId)}</small>` : ""}
      ${s.nodeName ? `<small class="nodeName">${nodeBadge(s.node, s.nodeName)}Ghi trên ${esc(s.nodeName)}</small>` : ""}
      ${joined ? `<small>Đã nối ${recordings.length} lần ghi</small>
        <div class="ribbon">${recordings.map((r, i) => `<i style="flex:${r.playMs || r.ms || 1}" title="Lần ${i + 1} · ${time(r.playMs || r.ms)}"></i>`).join("")}</div>` : ""}
    </div>
    <div class="cardActions"><button class="replay" data-open="${s.id}">${icon("play")}${title}</button>
      ${s.disk === "archive" ? "" : `<button class="trash" data-remove="${s.id}" aria-label="Xóa phiên @${user}">${icon("trash-2")}</button>`}</div>
  </article>`;
}
function channelSet(storageKey) {
  try {
    const keys = JSON.parse(localStorage.getItem(storageKey) || "[]");
    return new Set(keys.filter((k) => typeof k === "string" && /^\w[\w.]{0,63}$/.test(k))
      .map((k) => k.toLowerCase()));
  } catch {
    return new Set();
  }
}
const savedChannels = () => new Set(state.savedChannels ?? []);
const pinnedChannels = () => new Set(state.pinnedChannels ?? []);

function channelOrder(...groups) {
  return [...new Set(groups.flatMap((group) => [...group]))];
}

function pinButton(user, pinned) {
  const label = pinned ? "Bỏ ghim" : "Ghim lên đầu";
  return `<button type="button" class="pinChannel" data-pin="${user}"
    title="${label}" aria-label="${label} @${user}" aria-pressed="${pinned}">${icon("pin")}</button>`;
}

// Pins are shared by every browser and machine. The page changes at once and
// a failed save is undone; polls during a save keep the local list.
let pinPending = 0;
async function togglePin(user, container) {
  const pinned = pinnedChannels().has(user);
  const change = pinned ? { remove: [user] } : { add: [user] };
  const apply = (on) => {
    const next = pinnedChannels();
    if (on) next.add(user);
    else next.delete(user);
    state.pinnedChannels = [...next];
  };
  apply(!pinned);
  library();
  container.querySelector(`[data-pin="${user}"]`)?.focus();
  pinPending++;
  try {
    const { pinnedChannels: list } = await api("/pinned-channels", true, change);
    if (pinPending === 1) state.pinnedChannels = list;
  } catch (err) {
    apply(pinned);
    $("warning").textContent = err.message || "Không lưu được kênh ghim.";
    library();
  } finally {
    pinPending--;
  }
}
// One-time move of the pins kept by earlier builds in this browser.
let pinImport;
async function importPins() {
  const legacy = channelSet("pinnedChannels");
  if (!legacy.size) return null;
  const { pinnedChannels: list } = await api("/pinned-channels", true, { add: [...legacy] });
  localStorage.removeItem("pinnedChannels");
  return list;
}
// The page changes at once; a failed save is undone. Polls that overlap a
// save keep the local list, since their answer may predate it.
let savedEdits = 0;
let savedPending = 0;
function applySaved(add, remove) {
  const next = new Set(state.savedChannels ?? []);
  for (const key of add) next.add(key);
  for (const key of remove) next.delete(key);
  state.savedChannels = [...next];
}
async function updateSaved({ add = [], remove = [] }) {
  savedEdits++;
  savedPending++;
  applySaved(add, remove);
  try {
    const { savedChannels } = await api("/saved-channels", true, { add, remove });
    if (savedPending === 1) state.savedChannels = savedChannels;
    return savedChannels;
  } catch (err) {
    applySaved(remove, add);
    library();
    throw err;
  } finally {
    savedPending--;
  }
}
// One-time move of the list kept by earlier builds in this browser.
let savedImport;
async function importSavedChannels() {
  const legacy = channelSet("savedChannels");
  const list = legacy.size ? await updateSaved({ add: [...legacy] }) : [];
  localStorage.removeItem("savedChannels");
  return list;
}

// Labels and notes live in LiveRecorder so every browser on this machine sees them.
const attr = (s) => esc(s).replaceAll('"', "&quot;");
function noteOf(user) {
  const note = state.channelNotes?.[user];
  return { tags: Array.isArray(note?.tags) ? note.tags : [], note: note?.note || "" };
}
const tagKey = (tag) => tag.toLocaleLowerCase("vi");
function tagTone(tag) {
  let hash = 0;
  for (const char of tagKey(tag)) hash = (hash * 31 + char.codePointAt(0)) >>> 0;
  return "tone" + (hash % 6);
}
function tagChip(tag, pressed) {
  return `<button type="button" class="tag ${tagTone(tag)}" data-tag="${attr(tag)}"
    aria-pressed="${pressed}" title="${pressed ? "Bỏ lọc" : "Lọc theo"} nhãn ${attr(tag)}">${esc(tag)}</button>`;
}
function allTags() {
  const tags = new Map();
  for (const value of Object.values(state.channelNotes || {}))
    for (const tag of value?.tags || []) {
      const entry = tags.get(tagKey(tag)) || { tag, count: 0 };
      entry.count++;
      tags.set(tagKey(tag), entry);
    }
  return [...tags.values()].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, "vi"));
}
// Match "ban hang" with "Bán hàng" while typing.
const fold = (text) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").replace(/[đĐ]/g, "d").toLowerCase();
const tagLimits = { count: 12, length: 32 };

// Saves for one channel run in order; polling keeps the optimistic value meanwhile.
const noteQueues = new Map();
let noteSaves = 0;
function saveNote(user, patch) {
  const next = { ...noteOf(user), ...patch };
  state.channelNotes = { ...state.channelNotes, [user]: next };
  noteSaves++;
  const run = (noteQueues.get(user) || Promise.resolve())
    .catch(() => {})
    .then(() => api("/channel-notes", true, { name: user, ...noteOf(user) }))
    .then((notes) => {
      if (noteSaves === 1) state.channelNotes = notes;
      return notes;
    })
    .finally(() => {
      noteSaves--;
      if (noteQueues.get(user) === run) noteQueues.delete(user);
    });
  noteQueues.set(user, run);
  library();
  return run;
}

let editorCount = 0;
function tagEditor(root, { tags, label, onChange }) {
  const listId = "tagOptions" + ++editorCount;
  let value = [...tags];
  let options = [];
  let active = -1;
  root.classList.add("tagEditor");
  root.innerHTML = `<div class="tagField">
      <span class="tagTokens"></span>
      <input type="text" role="combobox" aria-autocomplete="list" aria-expanded="false"
        aria-controls="${listId}" aria-label="${attr(label)}" autocomplete="off" id="${root.id}Input"
        autocapitalize="off" spellcheck="false" enterkeyhint="done">
    </div>
    <ul class="tagOptions" role="listbox" id="${listId}" aria-label="Gợi ý nhãn" hidden></ul>
    <small class="tagHint" aria-live="polite"></small>`;
  const field = root.querySelector(".tagField");
  const tokens = root.querySelector(".tagTokens");
  const input = root.querySelector("input");
  const list = root.querySelector("ul");
  const hint = root.querySelector(".tagHint");
  const say = (text) => (hint.textContent = text);
  function renderTokens() {
    tokens.innerHTML = value.map((tag, i) =>
      `<span class="tag ${tagTone(tag)}">${esc(tag)}<button type="button" data-drop="${i}"
        aria-label="Bỏ nhãn ${attr(tag)}" title="Bỏ nhãn">${icon("x")}</button></span>`).join("");
    input.placeholder = value.length ? "Thêm nhãn…" : "Gõ để tìm hoặc tạo nhãn…";
    icons();
  }
  function renderOptions() {
    const text = input.value.replace(/\s+/g, " ").trim();
    const query = fold(text);
    const chosen = new Set(value.map(tagKey));
    const known = allTags();
    const matches = known
      .filter(({ tag }) => !chosen.has(tagKey(tag)) && fold(tag).includes(query))
      .sort((a, b) => fold(b.tag).startsWith(query) - fold(a.tag).startsWith(query))
      .slice(0, 8);
    options = matches.map(({ tag, count }) => ({ tag, count }));
    if (text && !known.some(({ tag }) => tagKey(tag) === tagKey(text)) && !chosen.has(tagKey(text)))
      options.push({ tag: text, create: true });
    if (active >= options.length) active = options.length - 1;
    const open = document.activeElement === input && options.length > 0;
    list.innerHTML = options.map((option, i) => `<li role="option" id="${listId}-${i}" data-pick="${i}"
      aria-selected="${i === active}">${option.create
        ? `${icon("plus")}<span>Tạo nhãn</span><span class="tag ${tagTone(option.tag)}">${esc(option.tag)}</span>`
        : `<span class="tag ${tagTone(option.tag)}">${esc(option.tag)}</span><small>${option.count} kênh</small>`}</li>`).join("");
    list.hidden = !open;
    input.setAttribute("aria-expanded", String(open));
    if (open && active >= 0) {
      input.setAttribute("aria-activedescendant", `${listId}-${active}`);
      list.children[active]?.scrollIntoView({ block: "nearest" });
    } else input.removeAttribute("aria-activedescendant");
    icons();
  }
  function commit() {
    renderTokens();
    renderOptions();
    onChange([...value]);
  }
  function add(raw) {
    const text = raw.replace(/\s+/g, " ").trim();
    if (!text) return;
    if (text.length > tagLimits.length) return say(`Mỗi nhãn tối đa ${tagLimits.length} ký tự.`);
    input.value = "";
    active = -1;
    if (value.some((tag) => tagKey(tag) === tagKey(text))) {
      say(`Đã có nhãn “${text}”.`);
      return renderOptions();
    }
    if (value.length >= tagLimits.count) return say(`Mỗi kênh tối đa ${tagLimits.count} nhãn.`);
    // Reuse the existing spelling so one label never splits by letter case.
    value.push(allTags().find(({ tag }) => tagKey(tag) === tagKey(text))?.tag || text);
    say("");
    commit();
  }
  function drop(index) {
    const [tag] = value.splice(index, 1);
    say(`Đã bỏ nhãn “${tag}”.`);
    commit();
    input.focus();
  }
  input.addEventListener("keydown", (event) => {
    if (event.isComposing || event.keyCode === 229) return;
    const text = input.value.trim();
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!options.length) return;
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      active = (active + step + options.length + (active < 0 && step < 0 ? 1 : 0)) % options.length;
      renderOptions();
    } else if (event.key === "Enter") {
      if (active >= 0 && !list.hidden) {
        event.preventDefault();
        add(options[active].tag);
      } else if (text) {
        event.preventDefault();
        add(text);
      }
    } else if (event.key === "," || (event.key === "Tab" && text && !event.shiftKey)) {
      event.preventDefault();
      add(text);
    } else if (event.key === "Backspace" && !input.value && value.length) {
      event.preventDefault();
      drop(value.length - 1);
    } else if (event.key === "Escape" && (input.value || active >= 0)) {
      event.preventDefault();
      event.stopPropagation();
      input.value = "";
      active = -1;
      renderOptions();
    }
  });
  input.addEventListener("input", () => {
    if (input.value.includes(",")) {
      const parts = input.value.split(",");
      input.value = "";
      for (const part of parts.slice(0, -1)) add(part);
      input.value = parts.at(-1);
    }
    active = input.value.trim() ? 0 : -1;
    say("");
    renderOptions();
  });
  input.addEventListener("focus", renderOptions);
  input.addEventListener("blur", () => {
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
  });
  // Keep focus in the input while picking with the mouse.
  list.addEventListener("mousedown", (event) => event.preventDefault());
  list.addEventListener("click", (event) => {
    const index = event.target.closest("[data-pick]")?.dataset.pick;
    if (index !== undefined) add(options[index].tag);
  });
  field.addEventListener("click", (event) => {
    const index = event.target.closest("[data-drop]")?.dataset.drop;
    if (index !== undefined) return drop(Number(index));
    input.focus();
  });
  renderTokens();
  return { input, refresh: renderOptions };
}

// Quick label editor anchored to a channel row. Every change saves immediately.
const labelPopover = $("labelPopover");
let labelUser = "";
let labelEditor;
function placeLabels() {
  if (!labelPopover.matches(":popover-open")) return;
  const anchor = $("favoriteGrid").querySelector(`[data-key="${labelUser}"] [data-labels]`);
  if (!anchor) return;
  const box = anchor.getBoundingClientRect();
  const width = labelPopover.offsetWidth;
  const height = labelPopover.offsetHeight;
  const below = box.bottom + 6 + height <= innerHeight || box.top < height + 6;
  labelPopover.style.left = Math.max(8, Math.min(box.left, innerWidth - width - 8)) + "px";
  labelPopover.style.top = (below ? box.bottom + 6 : box.top - height - 6) + "px";
}
let labelClosedAt = 0;
let labelEscape = false;
let noteTimer = 0;
let flushNote = () => {};
function openLabels(user, focus = "tags") {
  // The anchor click that light-dismissed the popover should not reopen it.
  if (labelUser === user && performance.now() - labelClosedAt < 300) return;
  if (labelPopover.matches(":popover-open")) {
    labelPopover.hidePopover();
    if (labelUser === user) return;
  }
  labelUser = user;
  $("labelTitle").textContent = "Nhãn và ghi chú @" + user;
  $("labelStatus").textContent = "";
  let version = 0;
  function persist(patch) {
    const current = ++version;
    $("labelStatus").textContent = "Đang lưu…";
    saveNote(user, patch)
      .then(() => {
        if (current === version) $("labelStatus").textContent = "Đã lưu";
      })
      .catch((error) => {
        $("labelStatus").textContent = error.message;
        refresh();
      });
  }
  labelEditor = tagEditor($("labelEditor"), {
    tags: noteOf(user).tags,
    label: "Nhãn cho @" + user,
    onChange(tags) {
      persist({ tags });
      requestAnimationFrame(placeLabels);
    },
  });
  const text = $("labelNote");
  text.value = noteOf(user).note;
  const count = () => ($("labelNoteCount").textContent = `${text.value.length}/2000`);
  count();
  // Notes save shortly after typing stops, and immediately when the popup closes.
  flushNote = () => {
    clearTimeout(noteTimer);
    if (text.value.trim() !== noteOf(user).note) persist({ note: text.value });
  };
  text.oninput = () => {
    count();
    $("labelStatus").textContent = "";
    clearTimeout(noteTimer);
    noteTimer = setTimeout(flushNote, 700);
  };
  text.onblur = flushNote;
  labelPopover.showPopover();
  placeLabels();
  if (focus === "note") {
    text.focus();
    text.setSelectionRange(text.value.length, text.value.length);
  } else labelEditor.input.focus();
}
labelPopover.addEventListener("keydown", (event) => {
  if (event.key === "Escape") labelEscape = true;
});
labelPopover.addEventListener("toggle", (event) => {
  if (event.newState !== "closed") return;
  flushNote();
  labelClosedAt = performance.now();
  if (tagFilterOn()) library();
  if (labelEscape)
    $("favoriteGrid").querySelector(`[data-key="${labelUser}"] [data-labels]`)?.focus({ preventScroll: true });
  labelEscape = false;
});
addEventListener("resize", placeLabels);
addEventListener("scroll", placeLabels, { passive: true });

const pendingActions = new Map();
const channelErrors = new Map();
function channelHTML(item) {
  const { id: key, session, recording, plan, pinned, count, pending, error, note, saved, remote } = item;
  const auto = !!plan;
  const disabled = pending || state.recorderOnline === false ? "disabled" : "";
  const configure = recording ? "Xem cấu hình ghi" : auto ? "Cấu hình tự ghi" : "Cấu hình ghi";
  const settings = `<button class="settings" data-configure="${key}" title="${configure}" aria-label="${configure} @${key}" ${pending ? "disabled" : ""}>${icon("sliders-horizontal")}</button>`;
  const defaults = item.defaults;
  const line = (symbol, text, title = "", extra = "") =>
    `<span class="metaItem${extra}"${title ? ` title="${attr(title)}"` : ""}>${icon(symbol)}<span>${text}</span></span>`;
  // Fixed settings: the running job, the plan, or the channel defaults.
  const cfg = (recording && state.recordingConfigs?.[session.activeId || session.id]) || plan || defaults;
  const type = recording ? recordingType(session) : recordingType(null, cfg);
  const typeText = type[1] === "Video" ? qualityNames[cfg.quality] || "Video" : type[1];
  const capture = cfg.quality === "none"
    ? cfg.previewMinutes ? `Ảnh LIVE mỗi ${cfg.previewMinutes} phút` : "Không lưu ảnh LIVE"
    : !hasVideo(cfg.quality) ? "Chỉ ảnh bìa"
    : cfg.interval ? `Ảnh mỗi ${cfg.interval} giây` : "Tắt chụp ảnh";
  const config = [
    plan
      ? line("repeat", "Tự động khi LIVE", "", " strong")
      : recording ? line("hand", "Ghi thủ công", "", " strong") : line("calendar-x", "Chưa lên lịch"),
    line(type[0], typeText, "Nội dung ghi", " mediaType"),
    line("camera", capture),
  ];
  if (plan && multiNode()) {
    const home = plan.home !== plan.owner ? nodeById(plan.home)?.name : "";
    config.push(line("server", plan.ownerName ? "Máy " + esc(plan.ownerName) : "Đang chọn máy",
      home ? "Máy nhà: " + home + ". Lịch sẽ về máy nhà khi máy đó trực tuyến và còn chỗ." : "Máy giữ lịch"));
  } else if (recording && multiNode()) {
    config.push(line("server", "Máy " + esc(state.node?.name ?? ""), "Máy đang ghi"));
  } else if (!remote && multiNode()) {
    config.push(line("server", "Máy " + savedNodeText(key),
      savedNode(key) ? "Máy đã lưu cho kênh" : "Máy chính chọn theo tải khi bắt đầu ghi"));
  }
  config.push(`<a class="metaItem tiktokLink" href="https://www.tiktok.com/@${encodeURIComponent(key)}"
    target="_blank" rel="noopener noreferrer" title="Mở trang TikTok của @${key}">${icon("external-link")}<span>tiktok.com/@${esc(key)}</span></a>`);
  // Changing state: live numbers, waiting status and history.
  const activity = [];
  if (recording) {
    // Recording time leads the activity column; the cover keeps only the picture.
    activity.push(`<time class="recordTime ${session.status}" title="Thời gian ghi">${time(session.ms)}</time>`);
    activity.push(liveFacts(session));
    if (session.status !== "live") activity.push(line("loader", labels[session.status] || "Đang kết nối", "", " strong"));
    if (session.started)
      activity.push(line("play", "Bắt đầu " + localTime(session.started), stamp(session)));
  } else {
    // Recording on another machine replaces the plan's waiting status.
    if (plan && !remote) {
      const statusText = plan.status === "retry" ? "Chờ lượt thử lại"
        : plan.status === "full" ? "Máy đã đủ phiên"
        : plan.status === "assigning" ? "Đang chọn máy"
        : plan.status === "checking" ? "Đang kiểm tra LIVE" : "Chờ LIVE";
      activity.push(line("clock-3", statusText, "", " strong"));
    }
    // Same red badge as a recording here; the other machine shares no running time.
    if (remote) activity.push(`<span class="recordTime live" title="Đang ghi trên máy ${attr(remote.nodeName)}">${nodeBadge(remote.node, remote.nodeName)}Đang ghi trên ${esc(remote.nodeName)}</span>`);
    activity.push(session?.started
      ? line("history", "Gần nhất " + localTime(session.started), stamp(session))
      : line("history", "Chưa có phiên"));
    // Audience of the latest session: time-weighted mean viewers and final heart total.
    const avg = session?.averageViewers;
    if (Number.isFinite(avg) || Number.isFinite(session?.hearts))
      activity.push(`<span class="metaItem lastStats" title="Phiên gần nhất: trung bình người xem · tổng tim">
        ${icon("users")}<span>${fmt(avg)}</span>${icon("heart")}<span>${fmt(session.hearts)}</span></span>`);
  }
  const cancel = "Tắt tự ghi";
  const actions = [];
  let move = "";
  if (recording) {
    actions.push(`<button class="end" data-stop="${session.id}" ${session.status === "saving" ? "disabled" : ""}>${icon("square")}Dừng</button>`);
  }
  if (remote && !recording)
    actions.push(`<button class="end" data-stop-node="${remote.node}" data-stop-name="${key}" aria-label="Dừng ghi @${key} trên ${attr(remote.nodeName)}" ${disabled}>${icon("square")}Dừng</button>`);
  if (plan) {
    actions.push(`<button data-cancel="${key}" aria-label="${cancel} @${key}" ${disabled}>${pending ? "Đang xử lý…" : cancel}</button>`);
    if (multiNode() && plan.owner)
      move = `<select class="moveNode" data-move="${key}" aria-label="Chuyển lịch @${key} sang máy khác" ${disabled}>
        ${state.nodes.map((n) => `<option value="${n.id}" ${n.id === plan.owner ? "selected" : ""} ${!n.online && n.id !== plan.owner ? "disabled" : ""}>
          ${n.id === plan.owner ? "Máy " : "Chuyển sang "}${esc(n.name)} · ${nodeLoad(n)}${n.online ? "" : " · ngoại tuyến"}</option>`).join("")}
      </select>`;
  } else if (remote) {
    // Already being recorded by another machine.
  } else if (recording) {
    // Queue the next recording while this one runs.
    actions.push(`<button data-auto="${key}" aria-label="Tự động ghi @${key} lần LIVE sau" ${disabled}>${icon("repeat")}${pending === "auto" ? "Đang bật…" : "Tự động"}</button>`);
  } else {
    const start = state.recorderOnline === false ? "Bộ ghi tắt" : pending === "now" ? "Đang bật…" : "Ghi ngay";
    actions.push(`<button data-start="${key}" aria-label="${start} @${key}" ${disabled}>${icon("circle-dot")}${start}</button>
      <button data-auto="${key}" aria-label="Tự động ghi @${key} khi LIVE" ${disabled}>${icon("repeat")}${pending === "auto" ? "Đang bật…" : "Tự động"}</button>`);
  }
  const live = item.live;
  const liveTitle = live?.live
    ? "Đang LIVE" + (live.checkedAt ? " · kiểm tra lúc " + localTime(live.checkedAt) : "") : "";
  const identity = ownerAvatar(key) +
    `<span class="cardName" title="${attr([displayName(key), "@" + key, liveTitle].filter(Boolean).join(" · "))}">${ownerLabel(key)}` +
    (liveTitle ? `<span class="srOnly">, ${esc(liveTitle)}</span>` : "") + `</span>`;
  const labeled = note.tags.length > 0 || !!note.note;
  const tags = note.tags.map((tag) => tagChip(tag, channelTags.has(tagKey(tag)))).join("") +
    `<button type="button" class="addLabel${labeled ? " iconOnly" : ""}" data-labels="${key}" aria-haspopup="dialog"
      title="${labeled ? "Sửa nhãn và ghi chú" : "Thêm nhãn, ghi chú"}" aria-label="${labeled ? "Sửa" : "Thêm"} nhãn và ghi chú @${key}">${icon(labeled ? "pencil" : "tag")}${labeled ? "" : "Nhãn, ghi chú"}</button>`;
  const saveLabel = saved ? "Bỏ lưu kênh" : "Lưu kênh";
  const tools = settings +
    (count ? `<button type="button" data-stats="${key}" title="Thống kê kênh" aria-label="Thống kê @${key}">${icon("chart-column")}</button>` : "") +
    (count ? `<button type="button" data-sessions="${key}" title="Xem ${count} phiên đã ghi" aria-label="Xem ${count} phiên đã ghi của @${key}">${icon("library")}<span>${count}</span></button>` : "") +
    `<button type="button" class="saveChannel" ${saved ? "data-forget" : "data-save"}="${key}" aria-pressed="${saved}"
      title="${saveLabel}" aria-label="${saveLabel} @${key}">${icon("bookmark")}</button>` +
    pinButton(key, pinned);
  const card = document.createElement("article");
  card.className = "channelRow" + (recording ? " channel" : "") + (pinned ? " pinned" : "");
  card.dataset.layout = item.layout;
  card.setAttribute("aria-busy", String(!!pending));
  const img = session?.thumb
    ? `<img loading="lazy" alt="" src="/media/${session.thumbId || session.id}/${session.thumb}">` : "";
  // Only the duration sits on the cover; status and type live in the text column.
  const cover = `<div class="preview">${img}${img ? "" : icon(session ? "image" : "radio")}</div>` +
    (session && !recording ? `<time>${time(session.ms)}</time>` : "");
  card.innerHTML = `
    ${session
      ? `<button data-open="${session.id}" class="screen" aria-label="Mở phiên @${key} ${stamp(session)}">${cover}</button>`
      : `<div class="screen">${cover}</div>`}
    <div class="channelInfo">
      ${session ? `<button class="identity" data-open="${session.id}">${identity}</button>` : `<div class="identity">${identity}</div>`}
      ${error ? `<small class="channelError" role="alert">${esc(error)}</small>` : ""}
      <div class="tags">${tags}</div>
      ${note.note ? `<button type="button" class="channelNote" data-labels="${key}" data-focus="note"
        aria-haspopup="dialog" title="Sửa ghi chú">${esc(note.note)}</button>` : ""}
    </div>
    <div class="channelActivity" aria-label="Hoạt động">${activity.join("")}</div>
    <div class="channelConfig" aria-label="Cấu hình">${config.join("")}</div>
    <div class="channelSide">
      <div class="channelTools">${tools}</div>
      <div class="cardControls">${move}<div class="cardActions">${actions.join("")}</div></div>
    </div>`;
  return card;
}

function configureChannel(key) {
  const active = state.active.find((id) => name(id).toLowerCase() === key);
  if (active) {
    const session = currentLive(active);
    const config = state.recordingConfigs?.[session.activeId || active];
    if (!config) return openBox("Cấu hình ghi", "<p>Chưa tải được cấu hình của lần ghi này.</p>");
    return openRecorder(key, config, true);
  }
  return openRecorder(key, state.plans?.find((p) => p.name.toLowerCase() === key));
}
function showChannelSessions(key) {
  channelFilter = key;
  $("lookup").value = "";
  $("kind").value = "all";
  showPage("recordings");
}
// Channel card for the session title: profile, LIVE state, history and the
// configuration that applies right now (running job, plan, or channel defaults).
function channelDetails(user) {
  const key = user.toLowerCase();
  const fact = (label, value, title = "") =>
    value ? `<dt>${label}</dt><dd${title ? ` title="${attr(title)}"` : ""}>${value}</dd>` : "";
  const label = displayName(key);
  const live = liveOf(key);
  const liveText = live?.live ? '<span class="onAirBadge">Đang LIVE</span>'
    : live ? "Không LIVE" : "Chưa kiểm tra";
  const checked = live?.checkedAt ? " · kiểm tra lúc " + localTime(live.checkedAt) : "";
  const note = noteOf(key);
  const sessions = state.sessions.filter((s) => name(s.id).toLowerCase() === key);
  const latest = sessions[0];
  const totalMs = sessions.reduce((n, s) => n + (s.ms || 0), 0);
  const plan = state.plans?.find((p) => p.name.toLowerCase() === key);
  const activeId = state.active.find((id) => name(id).toLowerCase() === key);
  const session = activeId && currentLive(activeId);
  const job = session && state.recordingConfigs?.[session.activeId || session.id];
  const remote = !activeId && state.remoteJobs?.find((j) => j.name === key);
  const pinned = pinnedChannels().has(key);
  const saved = savedChannels().has(key);

  let heading, status;
  if (session) {
    heading = "Cấu hình đang chạy";
    const how = job?.mode === "auto" || plan ? "Tự động khi LIVE" : "Ghi thủ công";
    status = `<strong class="recBadge">Đang ghi</strong> · ${how} · ${time(session.ms)}`;
  } else if (remote) {
    heading = "Cấu hình đang chạy";
    status = `<strong class="recBadge">Đang ghi trên ${esc(remote.nodeName)}</strong> ${nodeBadge(remote.node, remote.nodeName)}`;
  } else if (plan) {
    heading = "Cấu hình đang chạy";
    const wait = plan.status === "retry" ? "Chờ lượt thử lại"
      : plan.status === "full" ? "Máy đã đủ phiên"
      : plan.status === "assigning" ? "Đang chọn máy"
      : plan.status === "checking" ? "Đang kiểm tra LIVE" : "Chờ LIVE";
    status = `<strong>Tự động khi LIVE</strong> · ${wait}`;
  } else {
    heading = "Cấu hình mặc định của kênh";
    status = "Chưa lên lịch";
  }
  // The running job wins, then the plan, then the channel's saved options.
  const cfg = job || plan || channelConfig(key);
  const content = cfg.quality === "none" ? "Chỉ dữ liệu" : cfg.quality === "audio" ? "Âm thanh"
    : "Video " + (qualityNames[cfg.quality] || "");
  const capture = cfg.quality === "none"
    ? cfg.previewMinutes ? `Ảnh LIVE mỗi ${cfg.previewMinutes} phút` : "Không lưu ảnh LIVE"
    : !hasVideo(cfg.quality) ? "Chỉ ảnh bìa"
    : cfg.interval ? `Ảnh mỗi ${cfg.interval} giây` : "Tắt chụp ảnh";
  // Always shown, also when no machine is picked and the load decides.
  const machine = session ? nodeBadge(state.node?.id) + esc(state.node?.name || "Máy này")
    : remote ? nodeBadge(remote.node, remote.nodeName) + esc(remote.nodeName || "Máy khác")
    : plan ? (plan.ownerName ? nodeBadge(plan.owner, plan.ownerName) + esc(plan.ownerName) : "Đang chọn máy") +
      (plan.home && plan.home !== plan.owner ? " · máy nhà " + esc(nodeById(plan.home)?.name ?? "") : "")
    : savedNodeText(key) + (savedNode(key) ? "" : multiNode() ? " · máy chính chọn theo tải" : " · máy này");
  const where = job?.folder || plan?.folder || job?.disk || plan?.disk;
  // Another machine's job settings are not shared; its plan, if any, still is.
  const config = remote && !plan ? fact("Trạng thái", status) + fact("Máy", machine) : [
    fact("Trạng thái", status),
    fact("Nội dung", esc(content.trim())),
    hasVideo(cfg.quality) ? fact("Thích ứng", cfg.adaptive ? "Bật · tự hạ chất lượng khi mạng yếu" : "Tắt") : "",
    fact("Ảnh", capture),
    session?.started ? fact("Bắt đầu", localTime(session.started)) : "",
    fact("Máy", machine),
    fact("Lưu tại", where ? esc(job?.disk || plan?.disk || where) : "", where || ""),
  ].join("");

  const tags = note.tags.map((tag) => `<span class="tag ${tagTone(tag)}">${esc(tag)}</span>`).join("");
  const can = state.recorderOnline !== false;
  const editLabel = session ? "Xem cấu hình ghi" : plan ? "Sửa cấu hình tự ghi" : "Sửa cấu hình kênh";
  return `<div class="channelCard">
    <header>
      ${ownerAvatar(key)}
      <div>
        <strong>${label ? esc(label) : "@" + esc(key)}</strong>
        <small>${label ? "@" + esc(key) + " · " : ""}${liveText}${esc(checked)}</small>
        <a href="https://www.tiktok.com/@${encodeURIComponent(key)}" target="_blank" rel="noopener noreferrer">${icon("external-link")}tiktok.com/@${esc(key)}</a>
      </div>
    </header>
    ${tags || note.note ? `<div class="cardNotes">${tags ? `<div class="tags">${tags}</div>` : ""}${note.note ? `<p>${esc(note.note)}</p>` : ""}</div>` : ""}
    <h3>Thông tin kênh</h3>
    <dl>
      ${fact("Đã ghi", sessions.length ? `${sessions.length} phiên · ${time(totalMs)}` : "Chưa có phiên")}
      ${latest?.started ? fact("Gần nhất", localTime(latest.started), stamp(latest)) : ""}
      ${Number.isFinite(latest?.averageViewers) ? fact("Người xem TB", fmt(latest.averageViewers) + " (phiên gần nhất)") : ""}
      ${fact("Danh sách", [pinned && "Đã ghim", saved && "Đã lưu"].filter(Boolean).join(" · ") || "Chưa lưu")}
    </dl>
    <h3>${heading}</h3>
    <dl>${config}</dl>
    <footer>
      ${sessions.length ? `<button type="button" class="border" data-card-stats="${attr(key)}">${icon("chart-column")}Thống kê</button>
      <button type="button" class="border" data-card-sessions="${attr(key)}">${icon("library")}${sessions.length} phiên</button>` : ""}
      <button type="button" class="border" data-card-configure="${attr(key)}" ${!session && !can ? "disabled" : ""}>${icon("sliders-horizontal")}${editLabel}</button>
    </footer>
  </div>`;
}
function openChannelDetails(user) {
  openBox("Thông tin kênh", channelDetails(user));
  $("body").onclick = (event) => {
    const b = event.target.closest("button");
    if (!b) return;
    const { cardStats, cardSessions, cardConfigure } = b.dataset;
    if (!cardStats && !cardSessions && !cardConfigure) return;
    // The configuration form reuses this dialog; the other two leave the session.
    if (cardConfigure) return configureChannel(cardConfigure);
    modal.close();
    if (cardStats) showStats(cardStats);
    if (cardSessions) showChannelSessions(cardSessions);
  };
  modal.addEventListener("close", () => ($("body").onclick = null), { once: true });
}
$("choose").onclick = (event) => {
  if (event.target.closest("#channelInfo") && id !== demo) openChannelDetails(name(id));
};

// Replaces a container's children, but keeps elements that are still there
// (same tag, same data-* attributes) in place, so their CSS transitions play
// and focus stays. Only added or removed elements touch the DOM tree.
function morph(container, html) {
  const template = document.createElement("template");
  template.innerHTML = html;
  const id = (el) => el.tagName + [...el.attributes].filter((a) => a.name.startsWith("data-"))
    .map((a) => a.name + "=" + a.value).join();
  const pool = new Map();
  for (const el of container.children) pool.set(id(el), [...(pool.get(id(el)) ?? []), el]);
  const wanted = [...template.content.children].map((el) => {
    const old = pool.get(id(el))?.shift();
    if (!old) return el;
    for (const { name } of [...old.attributes]) if (!el.hasAttribute(name)) old.removeAttribute(name);
    for (const { name, value } of [...el.attributes]) if (old.getAttribute(name) !== value) old.setAttribute(name, value);
    if (old.innerHTML !== el.innerHTML) old.innerHTML = el.innerHTML;
    return old;
  });
  for (const rest of pool.values()) for (const el of rest) el.remove();
  wanted.forEach((el, i) => {
    if (container.children[i] !== el) container.insertBefore(el, container.children[i] ?? null);
  });
}

// Channel page filters.
const channelTags = new Set();
let tagMatch = "any";
let untagged = false;
let tagsExpanded = false;
const tagFilterOn = () => untagged || channelTags.size > 0;
let channelState = "all";
const channelStates = {
  all: "Tất cả", onair: "Đang LIVE", recording: "Đang ghi", auto: "Tự động", idle: "Chưa lên lịch",
};
const stateOf = (item) =>
  item.recording ? "recording" : item.plan ? "auto" : "idle";
function renderFavorites(users) {
  const plans = new Map((state.plans || []).map((p) => [p.name.toLowerCase(), p]));
  const pins = pinnedChannels();
  const saved = savedChannels();
  const active = new Map(state.active.map((id) => [name(id).toLowerCase(), currentLive(id)]));
  const latest = new Map();
  for (const s of state.sessions) {
    const key = name(s.id).toLowerCase();
    if (!latest.has(key)) latest.set(key, s);
  }
  const everything = $("channelScope").value === "all";
  const keys = channelOrder(pins, saved, plans.keys(), active.keys(), everything ? users.keys() : []);
  const tagList = allTags();
  const known = new Set(tagList.map(({ tag }) => tagKey(tag)));
  for (const key of channelTags) if (!known.has(key)) channelTags.delete(key);
  const q = $("channelLookup").value.trim().toLocaleLowerCase("vi").replace(/^@/, "");
  let items = keys.map((id) => {
    if (!active.has(id)) void fetchAccount(id);
    const session = active.get(id) || latest.get(id);
    const recording = !!active.get(id);
    return {
      defaults: channelConfig(id),
      recordingType: recordingType(session, recording ? null : plans.get(id)),
      id, recording, plan: plans.get(id), pinned: pins.has(id), saved: saved.has(id),
      count: users.get(id) || 0, note: noteOf(id), live: liveOf(id),
      remote: recording ? null : state.remoteJobs?.find((j) => j.name === id),
      pending: pendingActions.get(id), error: channelErrors.get(id), session,
    };
  });
  const total = items.length;
  const searched = items.filter(({ id, note }) =>
    !q || [id, displayName(id), note.note, ...note.tags].some((v) => v.toLocaleLowerCase("vi").includes(q)));
  const editing = labelPopover.matches(":popover-open") ? labelUser : "";
  const matchesTags = ({ id, note }) => {
    // The row being labeled stays put until its editor closes.
    if (id === editing) return true;
    const keys = note.tags.map(tagKey);
    if (untagged) return !keys.length;
    if (!channelTags.size) return true;
    return tagMatch === "all"
      ? [...channelTags].every((key) => keys.includes(key))
      : keys.some((key) => channelTags.has(key));
  };
  // "Đang LIVE" overlaps the other states: a live channel may or may not be recording.
  const statusOk = (item) => channelState === "all" ||
    (channelState === "onair" ? !!item.live?.live : stateOf(item) === channelState);
  const nodeOk = (item) => !channelNode || !multiNode() || channelNodeOf(item) === channelNode;
  // Machine counts apply every other filter.
  const nodeCounts = new Map();
  const beforeNode = searched.filter(matchesTags).filter(statusOk);
  for (const item of beforeNode) nodeCounts.set(channelNodeOf(item), (nodeCounts.get(channelNodeOf(item)) || 0) + 1);
  channelNode = fillNodeSelect($("channelNode"), channelNode, nodeCounts, beforeNode.length);
  const tagged = searched.filter(matchesTags).filter(nodeOk);
  const counts = { all: tagged.length };
  for (const item of tagged) {
    counts[stateOf(item)] = (counts[stateOf(item)] || 0) + 1;
    if (item.live?.live) counts.onair = (counts.onair || 0) + 1;
  }
  // Each facet counts with the other filters applied, so numbers predict the result.
  const tagCounts = new Map();
  let untaggedCount = 0;
  for (const { note } of searched.filter(statusOk).filter(nodeOk)) {
    if (!note.tags.length) untaggedCount++;
    for (const tag of note.tags) tagCounts.set(tagKey(tag), (tagCounts.get(tagKey(tag)) || 0) + 1);
  }
  items = tagged.filter(statusOk);
  const sort = $("channelSort").value;
  const label = (id) => (displayName(id) || id).toLocaleLowerCase("vi");
  if (sort === "name") items.sort((a, b) => label(a.id).localeCompare(label(b.id), "vi"));
  if (sort === "count") items.sort((a, b) => b.count - a.count);
  // Recording channels lead, longest-running first; the rest follow by latest session.
  if (sort === "recent")
    items.sort((a, b) =>
      b.recording - a.recording ||
      (a.recording
        ? (a.session?.started || Infinity) - (b.session?.started || Infinity) ||
          (b.session?.ms || 0) - (a.session?.ms || 0)
        : (b.session?.started || 0) - (a.session?.started || 0)));
  // Every state stays listed, with 0 when empty, so the tabs never shift.
  const statusHTML = Object.entries(channelStates)
    .map(([value, text]) => `<button type="button" data-state="${value}" aria-pressed="${channelState === value}">${text}<small>${counts[value] || 0}</small></button>`)
    .join("");
  if ($("channelStatus").dataset.key !== statusHTML) {
    $("channelStatus").dataset.key = statusHTML;
    morph($("channelStatus"), statusHTML);
  }
  $("tagFilter").hidden = !tagList.length;
  const shown = tagList.filter(({ tag }) => tagCounts.get(tagKey(tag)) || channelTags.has(tagKey(tag)));
  const limit = 10;
  const visible = tagsExpanded || shown.length <= limit + 2
    ? shown
    : shown.filter(({ tag }, i) => i < limit || channelTags.has(tagKey(tag)));
  const hiddenCount = shown.length - visible.length;
  const chips = visible.map(({ tag }) => tagChip(tag, channelTags.has(tagKey(tag)))
    .replace("</button>", `<small>${tagCounts.get(tagKey(tag)) || 0}</small></button>`)).join("");
  const tagHTML = `<span class="tagLabel">${icon("tag")}Nhãn</span>${chips}
    ${hiddenCount ? `<button type="button" class="moreTags" data-more aria-expanded="false">+${hiddenCount} nhãn</button>`
      : tagsExpanded && shown.length > limit + 2 ? `<button type="button" class="moreTags" data-more aria-expanded="true">Thu gọn</button>` : ""}
    <button type="button" class="tag untagged" data-untagged aria-pressed="${untagged}"
      title="Kênh chưa có nhãn nào">Chưa gắn nhãn<small>${untaggedCount}</small></button>
    ${channelTags.size > 1 ? `<span class="tagMatch" role="group" aria-label="Cách khớp nhãn">
      <button type="button" data-match="any" aria-pressed="${tagMatch === "any"}" title="Kênh có ít nhất một nhãn đã chọn">Bất kỳ</button>
      <button type="button" data-match="all" aria-pressed="${tagMatch === "all"}" title="Kênh có đủ mọi nhãn đã chọn">Tất cả</button>
    </span>` : ""}
    ${tagFilterOn() ? `<button type="button" class="clearTag" data-cleartags>${icon("x")}Bỏ lọc nhãn</button>` : ""}`;
  if ($("tagFilter").dataset.key !== tagHTML) {
    $("tagFilter").dataset.key = tagHTML;
    morph($("tagFilter"), tagHTML);
  }
  $("favoriteCount").textContent = items.length === total ? total : items.length + "/" + total;
  items = items.map((item) => {
    const { session, recording } = item;
    // Ticks and live thumbnails update in place, preserving focus and decoded photos.
    const layout = JSON.stringify([{ ...item, session: undefined }, displayName(item.id), ownerPhoto(item.id),
      state.recorderOnline, [...channelTags], multiNode() && state.nodes.map((n) => item.plan ? [n.id, n.name, n.online, nodeLoad(n)] : [n.id, n.name]),
      recording ? [session.id, session.status, session.quality] : session?.id,
      !recording && [session?.thumb, session?.averageViewers, session?.hearts], session?.started]);
    return { ...item, layout };
  });
  syncRows($("favoriteGrid"), items, channelHTML, updateChannel);
  placeLabels();
  const filtered = !!q || channelState !== "all" || tagFilterOn() || !!channelNode;
  $("noChannels").hidden = !!items.length;
  $("clearChannelFilters").hidden = !filtered;
  $("noChannels").firstElementChild.textContent = total
    ? "Không có kênh phù hợp bộ lọc."
    : everything ? "Chưa có kênh nào. Chọn “Thêm kênh” để bắt đầu."
    : "Chọn “Thêm kênh” để lưu kênh và ghi nhanh từ đây, hoặc chuyển sang “Tất cả kênh”.";
}
const accountPattern =
  /^(?:https:\/\/(?:www\.)?tiktok\.com\/)?@?(\w[\w.]{0,63})(?:\/live\/?(?:\?.*)?)?$/;
function parseAccounts(text) {
  const unique = new Map();
  for (const line of text.split(/[\n,]+/)) {
    const value = line.trim();
    if (!value) continue;
    const key = value.match(accountPattern)?.[1]?.toLowerCase() ?? value;
    if (!unique.has(key)) unique.set(key, value);
  }
  return unique;
}

// Saved channels are checked in rounds by the recorder: on this button, when a
// channel is added, and every 15-20 minutes. Polling the page costs nothing.
function updateCheckLive() {
  const button = $("checkLive");
  const round = state.liveRound;
  const offline = state.recorderOnline === false;
  button.disabled = offline || !!round?.running;
  button.setAttribute("aria-busy", String(!!round?.running));
  setText(button.querySelector("span"), round?.running
    ? `Đang kiểm tra ${round.done}/${round.total}` : "Kiểm tra LIVE");
  button.title = offline ? "Bộ ghi đang tắt"
    : round?.running ? "Đang kiểm tra lần lượt các kênh đã lưu"
    : round?.nextAt ? "Kiểm tra các kênh đã lưu. Tự kiểm tra lúc " + localTime(round.nextAt)
    : "Kiểm tra các kênh đã lưu";
}
// Errors stay next to the button; refresh() resets the shared warning line.
$("checkLive").onclick = async () => {
  $("checkLive").disabled = true;
  $("checkLiveError").textContent = "";
  try {
    await api("/check-live", true, {});
  } catch (err) {
    $("checkLiveError").textContent = err.message || "Không bắt đầu kiểm tra được.";
  }
  await refresh();
};
$("manageChannels").onclick = () => {
  openBox("Thêm kênh", $("channelTemplate").innerHTML);
  $("heading").insertAdjacentHTML("afterbegin", icon("bookmark-plus"));
  icons();
  const input = $("newChannels");
  const message = $("channelMessage");
  function notify(text, error = false) {
    message.textContent = text;
    message.classList.toggle("error", error);
  }
  input.oninput = () => notify("");
  $("channelForm").onsubmit = (e) => {
    e.preventDefault();
    const selected = parseAccounts(input.value);
    if (!selected.size || [...selected.values()].some((v) => !accountPattern.test(v))) {
      notify("Kiểm tra lại tên kênh hoặc URL LIVE.", true);
      input.focus();
      return;
    }
    const saved = savedChannels();
    const added = [...selected.keys()].filter((key) => !saved.has(key));
    if (!added.length) return notify("Các kênh này đã được lưu.");
    updateSaved({ add: added })
      .catch((err) => notify(err.message || "Không lưu được danh sách kênh.", true));
    notify(`Đã lưu thêm ${added.length} kênh.`);
    input.value = "";
    library();
  };
};
for (const field of ["channelLookup", "channelScope", "channelSort"])
  $(field).addEventListener("input", () => {
    library();
    saveRoute();
  });
$("channelNode").onchange = () => {
  channelNode = $("channelNode").value;
  library();
  saveRoute();
};
$("nodePick").onchange = () => {
  libraryNode = $("nodePick").value;
  library();
  saveRoute();
};
$("channelStatus").onclick = (event) => {
  const value = event.target.closest("[data-state]")?.dataset.state;
  if (!value) return;
  channelState = value;
  library();
  saveRoute();
};
$("library").onclick = async (event) => {
  const button = event.target.closest("button");
  if (!button || button.disabled) return;
  const { configure, cancel, auto, start, pin, labels, sessions, stats, save, forget, tag, open, stop } = button.dataset;
  if (stats) return showStats(stats);
  if (button.dataset.stopNode) {
    const machine = nodeById(button.dataset.stopNode)?.name ?? "máy khác";
    if (!confirm(`Dừng ghi @${button.dataset.stopName} trên ${machine}?`)) return;
    button.disabled = true;
    try {
      await api("/stop?" + new URLSearchParams({ node: button.dataset.stopNode, name: button.dataset.stopName }), true);
      await refresh();
    } catch (err) {
      channelErrors.set(button.dataset.stopName, err.message);
      library();
    }
    return;
  }
  if (open) return selectSession(open);
  if (stop) return confirmStop(stop);
  if (pin) return togglePin(pin, $("favoriteGrid"));
  if (labels) return openLabels(labels, button.dataset.focus);
  const filter = button.dataset;
  if (tag !== undefined || "untagged" in filter || "cleartags" in filter || filter.match || "more" in filter
    || button.id === "clearChannelFilters") {
    if (tag) {
      const key = tagKey(tag);
      if (!channelTags.delete(key)) channelTags.add(key);
      untagged = false;
    }
    if ("untagged" in filter) {
      untagged = !untagged;
      channelTags.clear();
    }
    if ("cleartags" in filter) {
      untagged = false;
      channelTags.clear();
    }
    if (filter.match) tagMatch = filter.match;
    if ("more" in filter) tagsExpanded = !tagsExpanded;
    if (button.id === "clearChannelFilters") {
      untagged = false;
      channelTags.clear();
      channelState = "all";
      channelNode = "";
      $("channelLookup").value = "";
    }
    library();
    saveRoute();
    // Re-rendering replaces the chips; keep keyboard focus on the same control.
    const same = tag ? `#tagFilter [data-tag="${CSS.escape(tag)}"]`
      : "untagged" in filter ? "#tagFilter [data-untagged]"
      : filter.match ? `#tagFilter [data-match="${filter.match}"]`
      : "more" in filter ? "#tagFilter [data-more]" : "#channelLookup";
    if (button.closest("#tagFilter")) ($(button.id) || document.querySelector(same))?.focus();
    return;
  }
  if (sessions) return showChannelSessions(sessions);
  if (save || forget) {
    updateSaved(save ? { add: [save] } : { remove: [forget] }).catch((err) => {
      $("warning").textContent = err.message || "Không lưu được danh sách kênh.";
    });
    library();
    $("favoriteGrid").querySelector(`[data-key="${save || forget}"] .saveChannel`)?.focus();
    return;
  }
  if (configure) return configureChannel(configure);
  const key = cancel || auto || start;
  if (!key || pendingActions.has(key)) return;
  const action = cancel ? "cancel" : auto ? "auto" : "now";
  pendingActions.set(key, action);
  channelErrors.delete(key);
  library();
  try {
    const { node, ...config } = channelConfig(key);
    if (savedNode(key)) config.node = node;
    if (!cancel && config.adaptive && !state.supportsAdaptive)
      throw Error(adaptiveUnavailable);
    const path = cancel ? "/cancel?id=" + encodeURIComponent(key)
      : "/start?" + new URLSearchParams({ name: key, when: action, ...config });
    const result = await api(path, true);
    if (result.warning) channelErrors.set(key, result.warning);
    if (result.node && result.node !== state.node?.id)
      $("warning").textContent = `Đã giao @${key} cho máy ${result.nodeName ?? "khác"}.`;
    await refresh();
  } catch (err) {
    channelErrors.set(key, err.message);
  } finally {
    pendingActions.delete(key);
    library();
  }
};
// Moving a plan by hand also makes the new machine its home.
$("library").addEventListener("change", async (event) => {
  const select = event.target.closest("[data-move]");
  if (!select) return;
  const key = select.dataset.move;
  const plan = state.plans?.find((p) => p.name === key);
  if (!plan || select.value === plan.owner) return;
  pendingActions.set(key, "move");
  library();
  try {
    await api("/transfer?" + new URLSearchParams({ name: key, to: select.value }), true);
    channelErrors.delete(key);
    await refresh();
  } catch (err) {
    channelErrors.set(key, err.message);
  } finally {
    pendingActions.delete(key);
    library();
  }
});
window.addEventListener("storage", (event) => {
  if (["savedChannels", "pinnedChannels", null].includes(event.key)) library();
});
function channelNav() {
  const users = new Map();
  for (const s of state.sessions) {
    const user = name(s.id).toLowerCase();
    users.set(user, (users.get(user) || 0) + 1);
  }
  renderFavorites(users);
  if (!users.has(channelFilter)) channelFilter = "";
  const html = [["", state.sessions.length], ...users]
    .map(([user, n]) => `<option value="${user}">${user ? "@" + user + (displayName(user) ? " · " + esc(displayName(user)) : "") : "Tất cả kênh"} (${n})</option>`)
    .join("");
  const pick = $("channelPick");
  if (pick.dataset.key !== html) {
    pick.dataset.key = html;
    pick.innerHTML = html;
  }
  pick.value = channelFilter;
}
$("channelPick").onchange = () => {
  channelFilter = $("channelPick").value;
  library();
  saveRoute();
};
function localTime(ms) {
  return new Date(ms).toLocaleString("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
  });
}
function updateStorage() {
  const cfg = state.storage;
  if (cfg) {
    const dest = cfg.options.find((o) => o.name === cfg.disk);
    $("disk").textContent =
      (cfg.disk || "Trên máy") +
      " · " +
      (dest?.online ? bytes(dest.free) + " trống" : "Ngoại tuyến");
    $("storage").title = dest?.path || "";
  }
}
function library() {
  channelNav();
  const byChannel = state.sessions.filter(
    (s) => !channelFilter || name(s.id).toLowerCase() === channelFilter,
  );
  const sessionCounts = new Map();
  for (const s of byChannel) sessionCounts.set(sessionNode(s), (sessionCounts.get(sessionNode(s)) || 0) + 1);
  libraryNode = fillNodeSelect($("nodePick"), libraryNode, sessionCounts, byChannel.length);
  const list = byChannel.filter((s) => !libraryNode || !multiNode() || sessionNode(s) === libraryNode);
  const past = list.filter((s) => !state.active.includes(s.id));
  $("libraryName").textContent = "Đã ghi";
  $("overview").innerHTML = [
    ["radio", "Phiên live", list.length],
    ["layers", "Lần ghi", list.reduce((n, s) => n + sourcesOf(s).length, 0)],
    ["clock-3", "Đã ghi", time(list.reduce((n, s) => n + s.ms, 0))],
    ["database", "Dung lượng", bytes(list.reduce((n, s) => n + storageSize(s), 0))],
  ]
    .map(
      ([symbol, label, value]) =>
        `<div>${icon(symbol)}<small>${label}</small><strong>${value}</strong></div>`,
    )
    .join("");
  const q = $("lookup").value.trim().toLowerCase().replace(/^@/, "");
  const filtered = past.filter(
    (s) =>
      (name(s.id).toLowerCase().includes(q) ||
        displayName(name(s.id)).toLowerCase().includes(q) || s.roomId?.includes(q)) &&
      ($("kind").value === "all" ||
        ($("kind").value === "joined"
          ? sourcesOf(s).length > 1
          : s.status === $("kind").value)),
  );
  if ($("order").value === "old") filtered.reverse();
  if ($("order").value === "long") filtered.sort((a, b) => b.ms - a.ms);
  $("saved").textContent = filtered.length;
  const key = JSON.stringify([filtered, segmentMinutes, filtered.map((s) =>
    [displayName(name(s.id)), ownerPhoto(name(s.id).toLowerCase())])]);
  if (lastHistory !== key) {
    lastHistory = key;
    $("history").innerHTML =
      filtered.map(historyHTML).join("") ||
      '<article class="empty">' +
        icon("library") +
        "<h2>" +
        (q || past.length ? "Không có phiên phù hợp" : "Chưa có phiên đã lưu") +
        "</h2><small>" +
        (q || past.length
          ? "Thử thay đổi bộ lọc."
          : "Bắt đầu ghi để tạo thư viện live của bạn.") +
        "</small></article>";
    for (const k of selected)
      if (!filtered.some((s) => s.id === k)) selected.delete(k);
    selection();
  }
  icons();
}
let lastHistory = "";
$("lookup").oninput = $("kind").onchange = $("order").onchange = library;
$("recordingsPage").onclick = (e) => {
  const b = e.target.closest("button");
  if (b?.dataset.open) selectSession(b.dataset.open);
  if (b?.dataset.remove) removeSessions([b.dataset.remove]);
  if (b?.dataset.stop) confirmStop(b.dataset.stop);
};
$("sample").onclick = $("railSample").onclick = () => selectSession(demo);

// Review rail: every session stays one click away while reviewing.
// Recorded sessions fold under their channel, newest first, five at a time.
const railLimit = 5;
const railOpen = new Set();
const railAll = new Set();
let railSeen;
// Toggles under the search add a line of numbers to every session row.
const railMetricList = [
  ["viewers", "eye"],
  ["hearts", "heart"],
  ["chat", "message-circle"],
  ["coins", "coins"],
];
const railMetrics = new Set(
  (localStorage.getItem("railMetrics") ?? "").split(",").filter((m) => railMetricList.some(([k]) => k === m)),
);
// Four numbers share one line of a 260px rail: "42,2N", "117N", "1,23Tr".
const railCompact = new Intl.NumberFormat("vi-VN", { notation: "compact", maximumSignificantDigits: 3 });
const railNumber = (n) => (n == null ? "—" : n >= 10000 ? railCompact.format(n).replace(/\s/g, "") : fmt(n));
function railStats(s, live) {
  if (!railMetrics.size) return "";
  const missingCoins = s.unknownCoins > 0;
  const values = {
    viewers: [s.viewers, live ? "Người xem hiện tại" : "Người xem cao nhất", fmt(s.viewers)],
    hearts: [s.hearts, "Tổng tim", fmt(s.hearts)],
    chat: [s.chat, "Bình luận", fmt(s.chat)],
    coins: [
      missingCoins && !s.coins ? null : s.coins,
      "Xu quà",
      s.coins == null ? "—" : coinText(s.coins, missingCoins),
    ],
  };
  const items = railMetricList.filter(([key]) => railMetrics.has(key)).map(([key, glyph]) => {
    const [value, label, full] = values[key];
    const more = key === "coins" && missingCoins && s.coins ? "+" : "";
    return `<span class="railStat ${key}" title="${attr(label + ": " + full)}">${icon(glyph)}${railNumber(value)}${more}</span>`;
  });
  return `<span class="railStats">${items.join("")}</span>`;
}
function railItem(s) {
  const user = name(s.id);
  const live = state.active.includes(s.id);
  const label = displayName(user);
  const current = switching ? railTarget : id;
  return `<button data-rail="${s.id}" ${s.id === current ? 'aria-current="page"' : ""}
    title="${attr((label ? label + " · " : "") + "@" + user + " · " + stamp(s))}">
    ${ownerAvatar(user)}
    <span class="railText"><span>${label ? esc(label) : "@" + esc(user)}</span>
      <small>${live ? '<i class="liveDot"></i>' : ""}${s.started ? localTime(s.started) : "—"} · ${time(s.ms)}</small>
      ${railStats(s, live)}</span>
  </button>`;
}
function railSession(s, current) {
  return `<button data-rail="${s.id}" class="railSession" ${s.id === current ? 'aria-current="page"' : ""}
    title="${attr(stamp(s))}"><span>${s.started ? localTime(s.started) : "—"}</span><small>${time(s.ms)}</small>${railStats(s, false)}</button>`;
}
function railGroup([user, rows], current, searching) {
  const label = displayName(user);
  const open = searching || railOpen.has(user);
  const hit = rows.findIndex((s) => s.id === current);
  const all = railAll.has(user) || hit >= railLimit;
  const shown = all ? rows : rows.slice(0, railLimit);
  const more = rows.length > railLimit
    ? `<button class="railMore" data-rail-more="${attr(user)}">${all ? icon("chevron-up") + "Thu gọn" : icon("chevrons-down") + "Xem tất cả " + rows.length + " phiên"}</button>`
    : "";
  return `<div class="railGroup${hit >= 0 ? " hasCurrent" : ""}">
    <button class="railChannel" data-rail-group="${attr(user)}" aria-expanded="${open}"
      title="${attr((label ? label + " · " : "") + "@" + user + " · " + rows.length + " phiên")}">
      ${ownerAvatar(user, false)}
      <span class="railText"><span>${label ? esc(label) : "@" + esc(user)}</span>
        <small>${label ? "@" + esc(user) + " · " : ""}${rows.length} phiên</small></span>
      ${icon("chevron-down")}
    </button>
    ${open ? `<div class="railSessions">${shown.map((s) => railSession(s, current)).join("")}${more}</div>` : ""}
  </div>`;
}
function renderRail() {
  if ($("panel").hidden) return;
  const q = $("railSearch").value.trim().toLowerCase().replace(/^@/, "");
  const match = (s) => !q || name(s.id).toLowerCase().includes(q) ||
    displayName(name(s.id)).toLowerCase().includes(q) || s.roomId?.includes(q);
  const live = state.sessions.filter((s) => state.active.includes(s.id) && match(s));
  const past = state.sessions.filter((s) => !state.active.includes(s.id) && match(s));
  const current = switching ? railTarget : id;
  // Opening a session unfolds its channel once; the user may fold it again.
  if (current !== railSeen) {
    railSeen = current;
    if (current && current !== demo) railOpen.add(name(current));
  }
  const groups = new Map();
  for (const s of past) {
    const user = name(s.id);
    if (!groups.has(user)) groups.set(user, []);
    groups.get(user).push(s);
  }
  const views = [
    [$("railLive"), live.map(railItem).join("")],
    [$("railPast"), [...groups].map((g) => railGroup(g, current, !!q)).join("")],
  ];
  for (const [el, html] of views) {
    if (el.dataset.key !== html) {
      el.dataset.key = html;
      el.innerHTML = html;
    }
  }
  $("railLiveHead").hidden = $("railLive").hidden = !live.length;
  $("railCount").textContent = past.length;
  $("railEmpty").hidden = !!(live.length || past.length);
  $("railSample").setAttribute("aria-current", current === demo ? "page" : "false");
  icons();
}
$("railSearch").oninput = renderRail;
function showRailMetrics() {
  for (const b of $("railMetrics").querySelectorAll("button"))
    b.setAttribute("aria-pressed", railMetrics.has(b.dataset.metric));
}
showRailMetrics();
$("sessionRail").onclick = (event) => {
  const b = event.target.closest("button");
  if (!b) return;
  const { rail: key, railGroup: group, railMore: more, metric } = b.dataset;
  if (metric) {
    railMetrics.has(metric) ? railMetrics.delete(metric) : railMetrics.add(metric);
    localStorage.setItem("railMetrics", [...railMetrics].join(","));
    showRailMetrics();
    return renderRail();
  }
  if (key) return selectSession(key);
  if (group) railOpen.has(group) ? railOpen.delete(group) : railOpen.add(group);
  if (more) railAll.has(more) ? railAll.delete(more) : railAll.add(more);
  if (group || more) renderRail();
};
// CHANNEL STATS
let statsUser = "",
  statsDays = 0,
  statsData = null,
  statsLoadedAt = 0,
  statsRequest = 0,
  statsMetric = "coins",
  commentQuery = "",
  commentAll = false,
  commentRequest = 0,
  commentTimer,
  viewerRequest = 0;
// Market view: every channel side by side, narrowed to one label.
let statsView = "channel",
  marketData = null,
  marketRequest = 0,
  marketSegment = "",
  marketSort = "averageViewers",
  marketAsc = false;
const statsDayOptions = [7, 30, 90, 0];
const compact = new Intl.NumberFormat("vi-VN", { notation: "compact", maximumFractionDigits: 1 });
const statsMetrics = {
  coins: { label: "Xu quà", value: (l) => l.coins, text: (l) => coinText(l.coins, l.unknown) },
  averageViewers: { label: "Người xem trung bình", value: (l) => l.averageViewers },
  peakViewers: { label: "Đỉnh người xem", value: (l) => l.peakViewers },
  people: { label: "Người tương tác", value: (l) => l.people },
  gifters: { label: "Người tặng quà", value: (l) => l.gifters },
  chat: { label: "Bình luận", value: (l) => l.counts.chat },
  ms: { label: "Thời lượng ghi (phút)", value: (l) => Math.round(l.ms / 60000), text: (l) => time(l.ms) },
};
const dayLabel = (ms) =>
  new Date(ms).toLocaleDateString("vi-VN", { timeZone: zone, day: "2-digit", month: "2-digit" });
const hoursText = (ms) => {
  const minutes = Math.round(ms / 60000);
  return minutes < 60 ? minutes + " phút" : Math.floor(minutes / 60) + " giờ " + String(minutes % 60).padStart(2, "0");
};
function statsChannels() {
  const users = new Map();
  for (const s of state.sessions ?? []) {
    const user = name(s.id).toLowerCase();
    const entry = users.get(user) ?? { count: 0, last: 0 };
    entry.count++;
    entry.last = Math.max(entry.last, s.started || 0);
    users.set(user, entry);
  }
  return [...users].sort((a, b) => b[1].last - a[1].last);
}
function statsNav() {
  const market = statsView === "market";
  for (const button of $("statsView").querySelectorAll("[data-view]"))
    button.setAttribute("aria-pressed", String(button.dataset.view === statsView));
  $("statsTitle").textContent = market ? "Thị trường" : "Thống kê kênh";
  $("statsLead").textContent = market
    ? "So sánh các kênh đã ghi trong một phân khúc nhãn. Chỉ số theo giờ tính trên thời lượng đã ghi."
    : "Tổng hợp các phiên live đã ghi của từng kênh. Chỉ tính phần đã ghi.";
  $("statsChannel").hidden = market;
  $("statsSegment").hidden = !market;
  $("statsSessions").hidden = market;
  $("statsRailTitle").textContent = market ? "Phân khúc" : "Kênh";
  $("statsRailSearch").placeholder = market ? "Tìm nhãn…" : "Tìm kênh…";
  $("statsRailSearch").setAttribute("aria-label", market ? "Tìm nhãn" : "Tìm kênh");
  const channels = statsChannels();
  if (channels.length && !channels.some(([user]) => user === statsUser)) statsUser = channels[0][0];
  const html = channels
    .map(([user, { count }]) => `<option value="${attr(user)}">@${esc(user)}${displayName(user) ? " · " + esc(displayName(user)) : ""} (${count} phiên)</option>`)
    .join("");
  const pick = $("statsChannel");
  if (pick.dataset.key !== html) {
    pick.dataset.key = html;
    pick.innerHTML = html;
  }
  pick.value = statsUser;
  if (market) renderSegmentRail();
  else renderStatsRail(channels);
  for (const button of $("statsDays").querySelectorAll("[data-days]"))
    button.setAttribute("aria-pressed", String(Number(button.dataset.days) === statsDays));
  $("statsSessions").disabled = !statsUser;
}
// Left-hand channel list on the stats page, styled like the review room's rail.
function renderStatsRail(channels = statsChannels()) {
  const q = $("statsRailSearch").value.trim().toLowerCase().replace(/^@/, "");
  const shown = channels.filter(([user]) => !q || user.includes(q) || displayName(user).toLowerCase().includes(q));
  const html = shown
    .map(([user, { count, last }]) => {
      const label = displayName(user);
      const live = state.sessions.some((s) => s.activeId && name(s.id).toLowerCase() === user);
      return `<button type="button" data-stats-pick="${attr(user)}" ${user === statsUser ? 'aria-current="page"' : ""}
        title="${attr((label ? label + " · " : "") + "@" + user + " · " + count + " phiên" + (last ? " · ghi gần nhất " + localTime(last) : ""))}">
        ${ownerAvatar(user)}
        <span class="railText"><span>${label ? esc(label) : "@" + esc(user)}</span>
          <small>${live ? '<i class="liveDot"></i>' : ""}${label ? "@" + esc(user) + " · " : ""}${count} phiên</small></span>
      </button>`;
    })
    .join("");
  const list = $("statsRailList");
  if (list.dataset.key !== html) {
    list.dataset.key = html;
    list.innerHTML = html;
  }
  $("statsRailCount").textContent = channels.length;
  $("statsRailEmpty").hidden = !channels.length || !!shown.length;
}
$("statsRailSearch").oninput = () => (statsView === "market" ? renderSegmentRail() : renderStatsRail());
$("statsRail").onclick = (event) => {
  const segment = event.target.closest("[data-segment]")?.dataset.segment;
  if (segment != null) return pickSegment(segment);
  const user = event.target.closest("[data-stats-pick]")?.dataset.statsPick;
  if (!user || user === statsUser) return;
  statsUser = user;
  loadStats();
  saveRoute();
};
async function loadStats(force = false) {
  if (statsView === "market") return loadMarket(force);
  statsNav();
  if (!statsUser) {
    statsData = null;
    $("statsSpan").textContent = "";
    $("statsBody").innerHTML = `<article class="empty">${icon("chart-column")}<h2>Chưa có phiên đã ghi</h2><small>Ghi một phiên live để xem thống kê kênh.</small></article>`;
    icons();
    return;
  }
  const key = statsUser + "/" + statsDays;
  if (!force && statsData?.key === key) return renderStats();
  const request = ++statsRequest;
  if (statsData?.key !== key) {
    $("statsBody").setAttribute("aria-busy", "true");
    $("statsBody").innerHTML = `<article class="empty">${icon("loader-circle")}<h2>Đang tổng hợp…</h2><small>Đọc nhật ký các phiên của @${esc(statsUser)}.</small></article>`;
    icons();
  }
  try {
    const data = await api("/channel-stats?user=" + encodeURIComponent(statsUser) + "&days=" + statsDays);
    if (request !== statsRequest || statsView !== "channel") return;
    statsData = { ...data, key };
    statsLoadedAt = Date.now();
    renderStats();
  } catch (error) {
    if (request !== statsRequest || statsView !== "channel") return;
    statsData = null;
    $("statsBody").innerHTML = `<article class="empty">${icon("triangle-alert")}<h2>Không tải được thống kê</h2><small>${esc(error.message === "Không tải được phiên" ? "Kiểm tra máy chủ web và ổ lưu trữ." : error.message)}</small></article>`;
    icons();
  } finally {
    if (request === statsRequest && statsView === "channel") $("statsBody").removeAttribute("aria-busy");
  }
}
// Clean axis steps: 1, 2, 2.5 or 5 times a power of ten, never below one.
function niceTicks(max) {
  if (!(max > 0)) return [0, 1];
  const raw = max / 4;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= raw));
  const ticks = [];
  for (let t = 0; t <= max + step * 0.999; t += step) ticks.push(Math.round(t * 100) / 100);
  return ticks;
}
const axisNumber = (n) => (n >= 10000 ? compact.format(n) : fmt(n));
// Single-series column chart in HTML so text never scales with the plot.
function columnChart({ values, tips, labels, every = 1, reference, open }) {
  const ticks = niceTicks(Math.max(0, ...values.filter(Number.isFinite)));
  const top = ticks.at(-1);
  const pct = (v) => (v / top) * 100;
  const grid = ticks
    .map((t) => `<span style="bottom:${pct(t)}%"><small>${axisNumber(t)}</small></span>`)
    .join("");
  const line = Number.isFinite(reference?.value) && reference.value > 0
    ? `<span class="colReference" style="bottom:${pct(reference.value)}%"><small>${esc(reference.label)} ${axisNumber(reference.value)}</small></span>` : "";
  const bars = values
    .map((v, i) => {
      const height = Number.isFinite(v) && v > 0 ? Math.max(1.5, pct(v)) : 0;
      const tag = open ? "button" : "span";
      return `<${tag} ${open ? `type="button" data-live="${i}"` : 'tabindex="0"'} class="col" data-tip="${attr(tips[i])}" aria-label="${attr(tips[i].replaceAll("\n", ". "))}"><i style="height:${height}%"></i></${tag}>`;
    })
    .join("");
  const axis = labels
    .map((label, i) => `<span>${i % every === 0 ? esc(label) : ""}</span>`)
    .join("");
  return `<div class="colChart"><div class="colPlot"><div class="colGrid" aria-hidden="true">${grid}</div>${line}<div class="colBars">${bars}</div></div><div class="colAxis" aria-hidden="true">${axis}</div></div>`;
}
// Opens the viewer's history across every recorded channel.
function personButton(p) {
  const label = p.nickname || p.username || "Ẩn danh";
  return p.key
    ? `<button type="button" class="personLink" data-person="${attr(p.key)}"><bdi>${esc(label)}</bdi></button>`
    : `<bdi>${esc(label)}</bdi>`;
}
const tiktokHandle = (username) => username
  ? `<a href="https://www.tiktok.com/@${encodeURIComponent(username)}" target="_blank" rel="noopener noreferrer">@${esc(username)}</a>` : "";
function statsPerson(p, i, value, detail) {
  return `<li><span class="rank">${i + 1}</span>${avatar({ ...p, profile: { avatarUrl: p.avatarUrl } }, colors[i % colors.length])}
    <span class="who">${personButton(p)}<small>${tiktokHandle(p.username)}</small></span>
    <span class="score"><strong>${value}</strong><small>${detail}</small></span></li>`;
}
function statsList(title, symbol, rows, empty) {
  return `<article class="statsList"><h2>${icon(symbol)}${title}</h2>${rows.length ? `<ol>${rows.join("")}</ol>` : `<p>${empty}</p>`}</article>`;
}
function renderStats() {
  const data = statsData;
  const t = data.totals;
  const range = statsDays ? statsDays + " ngày gần nhất" : "Toàn bộ";
  $("statsSpan").textContent = t.lives
    ? `${range} · ${dayLabel(t.first)}${dayLabel(t.first) !== dayLabel(t.last) ? " – " + dayLabel(t.last) : ""}` : "";
  if (!t.lives) {
    $("statsBody").innerHTML = `<article class="empty">${icon("calendar-x")}<h2>Không có phiên trong khoảng này</h2><small>Chọn khoảng thời gian dài hơn.</small></article>`;
    icons();
    return;
  }
  const lives = data.lives;
  const seen = data.coverage?.recorded + data.coverage?.missed ? data.coverage : null;
  const tiles = [
    ["radio", "Phiên live", fmt(t.lives), seen
      ? `Đã ghi ${fmt(seen.recorded)}/${fmt(seen.recorded + seen.missed)} phiên thấy LIVE`
      : t.recordings > t.lives ? fmt(t.recordings) + " lần ghi" : "Mỗi phiên một lần ghi"],
    ["clock-3", "Thời gian ghi", hoursText(t.ms), "Trung bình " + hoursText(t.ms / t.lives) + " mỗi phiên"],
    ["users", "Người xem trung bình", fmt(t.averageViewers), "Đỉnh " + fmt(t.peakViewers)],
    ["gift", "Xu quà", coinText(t.coins, t.unknown),
      (t.unknown ? "≥ " : "") + rate(perHourOf(t.coins, t.ms)) + " xu/giờ · " + fmt(t.gifters) + " người tặng"],
    ["user-check", "Người tương tác", fmt(t.people), fmt(t.returning) + " người có mặt từ 2 phiên"],
    ["message-circle", "Bình luận", fmt(t.counts.chat), rate(perHourOf(t.counts.chat, t.ms)) + "/giờ · " + fmt(t.likes) + " tim"],
  ]
    .map(([symbol, label, value, detail]) => `<div>${icon(symbol)}<small>${label}</small><strong>${value}</strong><span>${detail}</span></div>`)
    .join("");
  const metric = statsMetrics[statsMetric];
  const values = lives.map(metric.value);
  const known = values.filter(Number.isFinite);
  const mean = known.length ? Math.round(known.reduce((n, v) => n + v, 0) / known.length) : null;
  const perLive = columnChart({
    values,
    labels: lives.map((l) => dayLabel(l.started)),
    every: Math.max(1, Math.ceil(lives.length / 8)),
    reference: lives.length > 1 ? { value: mean, label: "TB" } : null,
    open: true,
    tips: lives.map((l, i) =>
      `${fullAt(l.started)}${l.active ? " · Đang ghi" : ""}\n${metric.label}: ${metric.text ? metric.text(l) : fmt(values[i])}\nThời lượng ${time(l.ms)} · ${fmt(l.people)} người tương tác`),
  });
  const hourChart = columnChart({
    values: data.hours,
    labels: data.hours.map((_, h) => h + "h"),
    every: 3,
    tips: data.hours.map((n, h) => `${String(h).padStart(2, "0")}:00–${String(h).padStart(2, "0")}:59\nCó ghi trong ${n}/${t.lives} phiên`),
  });
  const metricOptions = Object.entries(statsMetrics)
    .map(([key, m]) => `<option value="${key}" ${key === statsMetric ? "selected" : ""}>${m.label}</option>`)
    .join("");
  const gifters = data.topGifters.map((p, i) =>
    statsPerson(p, i, coinText(p.coins, p.unknown), `${fmt(p.units)} món · ${fmt(p.lives)} phiên`));
  const chatters = data.topChatters.map((p, i) =>
    statsPerson(p, i, fmt(p.chat), `bình luận · ${fmt(p.lives)} phiên`));
  const loyal = data.topLoyal.map((p, i) =>
    statsPerson(p, i, fmt(p.lives) + " phiên", `${fmt(p.events)} tương tác`));
  const gifts = data.topGifts.map((g, i) => `<li><span class="rank">${i + 1}</span><span class="who"><bdi>${esc(g.name)}</bdi>
    <small>${g.unitCoins == null ? "Chưa rõ giá" : fmt(g.unitCoins) + " xu/món"}</small></span>
    <span class="score"><strong>${g.unitCoins == null ? "—" : fmt(g.coins) + " xu"}</strong><small>${fmt(g.units)} món · ${fmt(g.senders)} người</small></span></li>`);
  const rows = lives
    .map((l, i) => [l, i])
    .reverse()
    .map(([l, i]) => `<tr>
      <th scope="row"><button type="button" data-live="${i}">${fullAt(l.started)}</button>${l.active ? '<em class="live">Đang ghi</em>' : ""}</th>
      <td>${time(l.ms)}${l.ids.length > 1 ? `<small>${l.ids.length} lần ghi</small>` : ""}</td>
      <td>${fmt(l.averageViewers)}</td><td>${fmt(l.peakViewers)}</td>
      <td>${fmt(l.people)}</td><td>${fmt(l.counts.chat)}</td>
      <td>${coinText(l.coins, l.unknown)}<small>${fmt(l.gifters)} người tặng</small></td>
    </tr>`)
    .join("");
  $("statsBody").innerHTML = `
    <div class="statsTiles">${tiles}</div>
    <div class="statsCharts">
      <article class="statsChart">
        <div class="chartHead"><div><h2>Theo từng phiên</h2><small>Bấm một cột để mở phiên. Đường đứt là mức trung bình.</small></div>
          <select id="statsMetric" aria-label="Chỉ số">${metricOptions}</select></div>
        ${perLive}
      </article>
      <article class="statsChart">
        <div class="chartHead"><div><h2>Khung giờ LIVE</h2><small>Số phiên có ghi trong từng giờ, giờ Việt Nam.</small></div></div>
        ${hourChart}
      </article>
    </div>
    <div class="statsLists">
      ${statsList("Tặng quà nhiều nhất", "gift", gifters, "Chưa có quà.")}
      ${statsList("Quà được tặng", "package", gifts, "Chưa có quà.")}
      ${statsList("Bình luận nhiều nhất", "message-circle", chatters, "Chưa có bình luận.")}
      ${statsList("Quay lại nhiều phiên", "repeat", loyal, t.lives > 1 ? "Chưa có ai xuất hiện ở từ 2 phiên." : "Cần ít nhất 2 phiên.")}
    </div>
    <article class="statsSearch">
      <h2>${icon("search")}Tìm bình luận</h2>
      <form id="commentForm" role="search">
        <input id="commentQuery" type="search" maxlength="200" autocomplete="off" value="${attr(commentQuery)}"
          placeholder="Nhập từ khóa, gõ không dấu cũng được" aria-label="Từ khóa bình luận">
        <label class="commentScope"><input id="commentAll" type="checkbox" ${commentAll ? "checked" : ""}>Mọi kênh</label>
      </form>
      <div id="commentResults"></div>
    </article>
    <article class="statsLives">
      <h2>${icon("list")}Các phiên <em>${fmt(t.lives)}</em></h2>
      <div class="tableScroll"><table>
        <thead><tr><th scope="col">Bắt đầu</th><th scope="col">Thời lượng ghi</th><th scope="col">Người xem TB</th><th scope="col">Đỉnh</th>
          <th scope="col">Tương tác</th><th scope="col">Bình luận</th><th scope="col">Xu quà</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
    </article>`;
  icons();
  if (commentQuery.trim()) searchComments();
}
function openStatsLive(index) {
  const live = statsData?.lives[index];
  if (!live) return;
  const session = state.sessions.find((s) => sourcesOf(s).some((p) => live.ids.includes(p.id)));
  selectSession(session?.id ?? live.id);
}
// MARKET
const hourMs = 3600000;
// Below this a channel is listed but not ranked: one lucky live is not a lead.
const rankLives = 2;
const rankMs = hourMs;
const untaggedSegment = "_untagged";
const rate = (v) => (v == null || !Number.isFinite(v) ? "—"
  : v >= 100 ? fmt(Math.round(v)) : v.toLocaleString("vi-VN", { maximumFractionDigits: 1 }));
const percent = (v) => (v == null || !Number.isFinite(v) ? "—" : Math.round(v * 100) + "%");
const perHourOf = (value, ms) => (ms > 0 ? value / (ms / hourMs) : null);
const coverageRate = (c) => (c && c.recorded + c.missed ? c.recorded / (c.recorded + c.missed) : null);
const ranks = (r) => r.lives >= rankLives && r.ms >= rankMs;
function median(values) {
  const list = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!list.length) return null;
  const mid = list.length >> 1;
  return list.length % 2 ? list[mid] : Math.round((list[mid - 1] + list[mid]) / 2);
}
function inSegment(row, segment = marketSegment) {
  if (!segment) return true;
  const tags = noteOf(row.channel).tags.map(tagKey);
  return segment === untaggedSegment ? !tags.length : tags.includes(segment);
}
// Labels of the channels in the market data, most used first.
function marketSegments() {
  const rows = marketData?.channels ?? [];
  const tags = new Map();
  let untagged = 0;
  for (const row of rows) {
    const list = noteOf(row.channel).tags;
    if (!list.length) untagged++;
    for (const tag of list) {
      const entry = tags.get(tagKey(tag)) ?? { key: tagKey(tag), tag, count: 0 };
      entry.count++;
      tags.set(tagKey(tag), entry);
    }
  }
  return [
    { key: "", label: "Tất cả kênh", count: rows.length },
    ...[...tags.values()]
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, "vi"))
      .map(({ key, tag, count }) => ({ key, label: tag, count, tag })),
    ...(untagged ? [{ key: untaggedSegment, label: "Chưa gắn nhãn", count: untagged }] : []),
  ];
}
function segmentLabel() {
  return marketSegments().find((s) => s.key === marketSegment)?.label
    ?? allTags().find((t) => tagKey(t.tag) === marketSegment)?.tag ?? marketSegment;
}
function renderSegmentRail() {
  const segments = marketSegments();
  const q = fold($("statsRailSearch").value.trim());
  const shown = segments.filter((s) => !q || !s.key || fold(s.label).includes(q));
  const html = shown
    .map((s) => `<button type="button" data-segment="${attr(s.key)}" ${s.key === marketSegment ? 'aria-current="page"' : ""}>
        ${s.tag ? `<span class="segmentDot ${tagTone(s.tag)}" aria-hidden="true"></span>` : icon(s.key ? "tag" : "layers")}
        <span class="railText"><span>${esc(s.label)}</span></span><em>${fmt(s.count)}</em></button>`)
    .join("");
  const list = $("statsRailList");
  if (list.dataset.key !== html) {
    list.dataset.key = html;
    list.innerHTML = html;
    icons();
  }
  $("statsRailCount").textContent = segments.length - 1;
  $("statsRailEmpty").hidden = !!shown.length;
  const options = segments
    .map((s) => `<option value="${attr(s.key)}">${esc(s.label)} (${fmt(s.count)} kênh)</option>`)
    .join("");
  const pick = $("statsSegment");
  if (pick.dataset.key !== options) {
    pick.dataset.key = options;
    pick.innerHTML = options;
  }
  pick.value = marketSegment;
}
function pickSegment(segment) {
  if (segment === marketSegment) return;
  marketSegment = segment;
  statsNav();
  if (marketData) renderMarket();
  saveRoute();
}
async function loadMarket(force = false) {
  statsNav();
  const key = String(statsDays);
  if (!force && marketData?.key === key) return renderMarket();
  const request = ++marketRequest;
  if (marketData?.key !== key) {
    $("statsBody").setAttribute("aria-busy", "true");
    $("statsBody").innerHTML = `<article class="empty">${icon("loader-circle")}<h2>Đang tổng hợp…</h2><small>Đọc nhật ký mọi kênh đã ghi. Lần đầu có thể mất vài giây.</small></article>`;
    icons();
  }
  try {
    const data = await api("/market-stats?days=" + statsDays);
    if (request !== marketRequest || statsView !== "market") return;
    marketData = { ...data, key };
    statsLoadedAt = Date.now();
    // A label removed since the link was saved falls back to every channel.
    if (marketSegment && !marketSegments().some((s) => s.key === marketSegment)) marketSegment = "";
    statsNav();
    renderMarket();
  } catch (error) {
    if (request !== marketRequest || statsView !== "market") return;
    marketData = null;
    $("statsBody").innerHTML = `<article class="empty">${icon("triangle-alert")}<h2>Không tải được thị trường</h2><small>${esc(error.message)}</small></article>`;
    icons();
  } finally {
    if (request === marketRequest && statsView === "market") $("statsBody").removeAttribute("aria-busy");
  }
}
const marketColumns = [
  { key: "lives", label: "Phiên", title: "Số phiên live đã ghi trong khoảng thời gian", value: (r) => r.lives, text: (r) => fmt(r.lives) },
  { key: "ms", label: "Giờ ghi", title: "Tổng thời lượng đã ghi", value: (r) => r.ms, text: (r) => (r.ms ? hoursText(r.ms) : "—") },
  { key: "averageViewers", label: "Người xem TB", title: "Người xem trung bình theo thời gian, gộp mọi phiên", value: (r) => r.averageViewers, text: (r) => fmt(r.averageViewers) },
  { key: "peakViewers", label: "Đỉnh", title: "Số người xem cao nhất từng thấy", value: (r) => r.peakViewers, text: (r) => fmt(r.peakViewers) },
  {
    key: "coinsPerHour", label: "Xu/giờ", title: "Xu quà trên mỗi giờ đã ghi",
    value: (r) => r.coinsPerHour,
    text: (r) => (r.coinsPerHour == null ? "—" : (r.unknown ? "≥ " : "") + rate(r.coinsPerHour)),
    sub: (r) => (r.lives ? coinText(r.coins, r.unknown) : ""),
  },
  { key: "chatPerHour", label: "Bình luận/giờ", title: "Bình luận trên mỗi giờ đã ghi", value: (r) => r.chatPerHour, text: (r) => rate(r.chatPerHour) },
  { key: "followsPerHour", label: "Theo dõi/giờ", title: "Lượt theo dõi mới trên mỗi giờ đã ghi", value: (r) => r.followsPerHour, text: (r) => rate(r.followsPerHour) },
  {
    key: "returningRate", label: "Quay lại", title: "Phần người tương tác có mặt từ 2 phiên trở lên. Cần ít nhất 2 phiên",
    value: (r) => r.returningRate, text: (r) => percent(r.returningRate),
  },
  {
    key: "coverage", label: "Độ phủ", title: "Phiên đã ghi trên số phiên mà lần kiểm tra LIVE thấy kênh đang LIVE",
    value: (r) => coverageRate(r.coverage),
    text: (r) => (r.coverage ? `${r.coverage.recorded}/${r.coverage.recorded + r.coverage.missed}` : "—"),
    sub: (r) => (r.coverage?.missed ? "Lỡ " + fmt(r.coverage.missed) : ""),
    warn: (r) => r.coverage?.missed > 0,
  },
];
function sortMarket(rows) {
  const column = marketColumns.find((c) => c.key === marketSort) ?? marketColumns[2];
  return rows.sort((a, b) => {
    const x = column.value(a), y = column.value(b);
    const known = (v) => v != null && Number.isFinite(v);
    if (!known(x) || !known(y)) return known(x) ? -1 : known(y) ? 1 : a.channel.localeCompare(b.channel);
    return (marketAsc ? x - y : y - x) || a.channel.localeCompare(b.channel);
  });
}
// Average viewers of each live, oldest first, on a zero-based scale.
function sparkline(row) {
  const points = row.trend.filter((p) => Number.isFinite(p.averageViewers)).slice(-12);
  if (!points.length) return "—";
  const w = 96, h = 26;
  const max = Math.max(...points.map((p) => p.averageViewers)) || 1;
  const x = (i) => (points.length === 1 ? w / 2 : 3 + (i * (w - 6)) / (points.length - 1));
  const y = (v) => h - 3 - (v / max) * (h - 6);
  const coords = points.map((p, i) => [x(i).toFixed(1), y(p.averageViewers).toFixed(1)]);
  const [lx, ly] = coords.at(-1);
  const tip = "Người xem TB từng phiên\n" + points.map((p) => `${dayLabel(p.started)}: ${fmt(p.averageViewers)}`).join("\n");
  return `<span class="col trendSpark" tabindex="0" data-tip="${attr(tip)}" aria-label="${attr(tip.replaceAll("\n", ". "))}"><svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">
    ${points.length > 1 ? `<polyline points="${coords.map((c) => c.join(",")).join(" ")}"/>` : ""}<circle cx="${lx}" cy="${ly}" r="2.5"/></svg></span>`;
}
function marketRow(row, rank) {
  const label = displayName(row.channel);
  const tags = noteOf(row.channel).tags.map((tag) => `<span class="tag ${tagTone(tag)}">${esc(tag)}</span>`).join("");
  const who = `${ownerAvatar(row.channel)}<span class="railText"><span>${label ? esc(label) : "@" + esc(row.channel)}</span>
    <small>${row.active ? '<i class="liveDot"></i>Đang ghi · ' : ""}${label ? "@" + esc(row.channel) : row.lives ? "" : "Chưa ghi phiên nào"}</small></span>`;
  // A channel with no recording has no channel page to open.
  const name = row.lives || row.recordings
    ? `<button type="button" class="marketChannel" data-stats-channel="${attr(row.channel)}" title="Mở thống kê @${attr(row.channel)}">${who}</button>`
    : `<span class="marketChannel">${who}</span>`;
  const cells = marketColumns
    .map((c) => `<td${c.key === marketSort ? ' class="sorted"' : ""}${c.warn?.(row) ? ' data-warn=""' : ""}>${c.text(row)}${c.sub?.(row) ? `<small>${c.sub(row)}</small>` : ""}</td>`)
    .join("");
  return `<tr${rank == null ? ' class="thin"' : ""}><th scope="row"><div class="marketWho"><span class="rank">${rank ?? "–"}</span>${name}</div>${tags ? `<span class="tags">${tags}</span>` : ""}</th>${cells}<td class="trend">${sparkline(row)}</td></tr>`;
}
function renderMarket() {
  const all = marketData.channels;
  const rows = all.filter((r) => inSegment(r));
  const range = statsDays ? statsDays + " ngày gần nhất" : "Toàn bộ";
  $("statsSpan").textContent = `${range} · ${segmentLabel()}`;
  if (!all.length || !rows.length) {
    $("statsBody").innerHTML = all.length
      ? `<article class="empty">${icon("tag")}<h2>Không có kênh trong phân khúc này</h2><small>Chọn phân khúc khác hoặc khoảng thời gian dài hơn.</small></article>`
      : `<article class="empty">${icon("calendar-x")}<h2>Không có phiên trong khoảng này</h2><small>Chọn khoảng thời gian dài hơn.</small></article>`;
    icons();
    return;
  }
  const ranked = sortMarket(rows.filter(ranks));
  const thin = sortMarket(rows.filter((r) => !ranks(r)));
  const sum = (key) => rows.reduce((n, r) => n + (r[key] || 0), 0);
  const ms = sum("ms"), coins = sum("coins"), chat = sum("chat"), lives = sum("lives");
  const unknown = rows.some((r) => r.unknown > 0);
  const seen = rows.filter((r) => r.coverage);
  const recorded = seen.reduce((n, r) => n + r.coverage.recorded, 0);
  const missed = seen.reduce((n, r) => n + r.coverage.missed, 0);
  const viewers = median(ranked.map((r) => r.averageViewers));
  const leader = [...ranked].sort((a, b) => (b.averageViewers ?? -1) - (a.averageViewers ?? -1))[0];
  const tiles = [
    ["radio-tower", "Kênh", fmt(rows.length), `${fmt(ranked.length)} xếp hạng · ${fmt(thin.length)} ít dữ liệu`],
    ["clock-3", "Thời gian ghi", ms ? hoursText(ms) : "—", fmt(lives) + " phiên"],
    ["users", "Người xem TB (trung vị)", fmt(viewers),
      leader?.averageViewers != null ? `Cao nhất ${fmt(leader.averageViewers)} · @${esc(leader.channel)}` : "Cần kênh có từ 2 phiên"],
    ["gift", "Xu mỗi giờ", ms ? (unknown ? "≥ " : "") + rate(perHourOf(coins, ms)) : "—", coinText(coins, unknown) + " tổng"],
    ["message-circle", "Bình luận mỗi giờ", ms ? rate(perHourOf(chat, ms)) : "—", fmt(chat) + " bình luận"],
    ["scan-eye", "Độ phủ", percent(recorded + missed ? recorded / (recorded + missed) : null),
      recorded + missed ? `Đã ghi ${fmt(recorded)}/${fmt(recorded + missed)} phiên thấy LIVE` : "Chưa có lần kiểm tra thấy LIVE"],
  ]
    .map(([symbol, label, value, detail]) => `<div>${icon(symbol)}<small>${label}</small><strong>${value}</strong><span>${detail}</span></div>`)
    .join("");
  const head = marketColumns
    .map((c) => {
      const on = c.key === marketSort;
      const sort = on ? (marketAsc ? "ascending" : "descending") : "none";
      return `<th scope="col" aria-sort="${sort}"${on ? ' class="sorted"' : ""}><button type="button" data-sort="${c.key}" title="${attr(c.title)}">${c.label}${on ? icon(marketAsc ? "arrow-up" : "arrow-down") : ""}</button></th>`;
    })
    .join("");
  const span = marketColumns.length + 2;
  const since = marketData.checksSince;
  $("statsBody").innerHTML = `
    <div class="statsTiles">${tiles}</div>
    <article class="statsLives marketTable">
      <h2>${icon("trophy")}Bảng xếp hạng <em>${fmt(ranked.length)} kênh</em></h2>
      <div class="tableScroll"><table>
        <thead><tr><th scope="col">Kênh</th>${head}<th scope="col" class="trend">Người xem theo phiên</th></tr></thead>
        <tbody>${ranked.length ? ranked.map((r, i) => marketRow(r, i + 1)).join("")
          : `<tr><td colspan="${span}" class="note">Chưa có kênh đủ dữ liệu để xếp hạng.</td></tr>`}</tbody>
        ${thin.length ? `<tbody class="thinGroup"><tr><th colspan="${span}" scope="rowgroup">${icon("eye-off")}Ít dữ liệu, chưa xếp hạng <small>Dưới ${rankLives} phiên hoặc dưới 1 giờ ghi</small></th></tr>
          ${thin.map((r) => marketRow(r, null)).join("")}</tbody>` : ""}
      </table></div>
      <p class="marketNote">Bấm tiêu đề cột để sắp xếp, bấm tên kênh để xem chi tiết. Chỉ số theo giờ chia cho thời lượng đã ghi, nên so được kênh ghi nhiều và ghi ít.
        Độ phủ là số phiên đã ghi trên số phiên mà lần kiểm tra LIVE thấy kênh đang LIVE${since ? ", tính từ " + dayLabel(since) : ""}. Kênh đang được ghi không được kiểm tra, nên phiên đó luôn tính là đã ghi.</p>
    </article>`;
  icons();
}
function showStats(user) {
  if (user) statsUser = user.toLowerCase();
  if ($("statsPage").hidden) showPage("stats");
  else {
    loadStats();
    saveRoute();
  }
}
$("statsTab").onclick = () => showStats();
$("statsView").onclick = (event) => {
  const view = event.target.closest("[data-view]")?.dataset.view;
  if (!view || view === statsView) return;
  statsView = view;
  $("statsRailSearch").value = "";
  $("statsTip").hidden = true;
  loadStats();
  saveRoute();
};
$("statsSegment").onchange = () => pickSegment($("statsSegment").value);
$("statsChannel").onchange = () => {
  statsUser = $("statsChannel").value;
  loadStats();
  saveRoute();
};
$("statsDays").onclick = (event) => {
  const value = event.target.closest("[data-days]")?.dataset.days;
  if (value == null) return;
  statsDays = Number(value);
  loadStats();
  saveRoute();
};
$("statsRefresh").onclick = () => loadStats(true);
$("statsSessions").onclick = () => {
  if (!statsUser) return;
  channelFilter = statsUser;
  $("lookup").value = "";
  $("kind").value = "all";
  showPage("recordings");
};
$("statsBody").onchange = (event) => {
  if (event.target.id === "commentAll") {
    commentAll = event.target.checked;
    return searchComments();
  }
  if (event.target.id !== "statsMetric") return;
  statsMetric = event.target.value;
  renderStats();
  $("statsMetric").focus();
  saveRoute();
};
$("statsBody").onclick = (event) => {
  const sort = event.target.closest("[data-sort]")?.dataset.sort;
  if (sort) {
    if (sort === marketSort) marketAsc = !marketAsc;
    else [marketSort, marketAsc] = [sort, false];
    renderMarket();
    $("statsBody").querySelector(`[data-sort="${sort}"]`)?.focus();
    return saveRoute();
  }
  const channel = event.target.closest("[data-stats-channel]")?.dataset.statsChannel;
  if (channel) {
    statsView = "channel";
    statsUser = channel;
    $("statsRailSearch").value = "";
    $("statsTip").hidden = true;
    loadStats();
    window.scrollTo(0, 0);
    // Back returns to the market table.
    return saveRoute(true);
  }
  const index = event.target.closest("[data-live]")?.dataset.live;
  if (index != null) openStatsLive(Number(index));
  personClick(event);
};
// COMMENT SEARCH AND VIEWER HISTORY (events.sqlite)
function commentItem(r, i) {
  const p = r.person ?? {};
  return `<li>${avatar({ ...p, profile: { avatarUrl: p.avatarUrl } }, colors[i % colors.length])}
    <div class="commentText">
      <div class="commentHead">${personButton(p)}${commentAll ? `<small>@${esc(r.channel)}</small>` : ""}<small>${fullAt(r.at)}</small></div>
      <p>${esc(r.text)}</p>
    </div>
    <button type="button" class="border openFound" data-folder="${attr(r.folder)}" data-text="${attr(r.text)}"
      aria-label="Mở phiên tại bình luận này" title="Mở phiên tại bình luận này">${icon("play")}</button></li>`;
}
async function searchComments() {
  clearTimeout(commentTimer);
  const box = $("commentResults");
  const q = commentQuery.trim();
  const request = ++commentRequest;
  if (!box) return;
  if (!q) {
    box.innerHTML = "";
    return;
  }
  box.setAttribute("aria-busy", "true");
  try {
    const data = await api("/comments?q=" + encodeURIComponent(q) +
      (commentAll ? "" : "&channel=" + encodeURIComponent(statsUser)));
    if (request !== commentRequest || !$("commentResults")) return;
    $("commentResults").innerHTML = data.results.length
      ? `<ol class="commentList">${data.results.map(commentItem).join("")}</ol>` +
        (data.more ? "<p>Hiện 50 bình luận mới nhất. Thêm từ khóa để thu hẹp.</p>" : "")
      : `<p>Không có bình luận khớp${commentAll ? "" : " trên @" + esc(statsUser)}.</p>`;
    icons();
  } catch (error) {
    if (request === commentRequest && $("commentResults"))
      $("commentResults").innerHTML = `<p>${esc(error.message)}</p>`;
  } finally {
    if (request === commentRequest) $("commentResults")?.removeAttribute("aria-busy");
  }
}
$("statsBody").addEventListener("input", (event) => {
  if (event.target.id !== "commentQuery") return;
  commentQuery = event.target.value;
  clearTimeout(commentTimer);
  commentTimer = setTimeout(searchComments, 300);
});
$("statsBody").addEventListener("submit", (event) => {
  if (event.target.id !== "commentForm") return;
  event.preventDefault();
  searchComments();
});
// Opens a recording; with text, the event list is filtered to that comment.
function openFound(folder, text) {
  if ($("viewer").open) $("viewer").close();
  const params = new URLSearchParams({ live: folder });
  if (text) params.set("search", text.slice(0, 80));
  window.history.pushState(null, "", "?" + params);
  restoreRoute();
}
function personClick(event) {
  const key = event.target.closest("[data-person]")?.dataset.person;
  if (key) return openViewer(key);
  const found = event.target.closest(".openFound");
  if (found) return openFound(found.dataset.folder, found.dataset.text);
  const channel = event.target.closest("[data-stats-channel]")?.dataset.statsChannel;
  if (channel) {
    $("viewer").close();
    showStats(channel);
  }
}
async function openViewer(key) {
  const request = ++viewerRequest;
  $("viewerBody").innerHTML = `<p class="viewerNote">${icon("loader-circle")}Đang tải…</p>`;
  icons();
  if (!$("viewer").open) $("viewer").showModal();
  try {
    const data = await api("/viewer?key=" + encodeURIComponent(key));
    if (request === viewerRequest) renderViewer(data);
  } catch (error) {
    if (request === viewerRequest) $("viewerBody").innerHTML = `<p class="viewerNote">${esc(error.message)}</p>`;
  }
}
function renderViewer(data) {
  const p = data.person;
  const t = data.totals;
  const followers = p.profile?.followers;
  const tiles = [
    ["Phiên live", fmt(t.lives), fmt(t.channels) + " kênh"],
    ["Bình luận", fmt(t.chat), fmt(t.events) + " tương tác"],
    ["Tim", fmt(t.likes), "quan sát được"],
    ["Xu quà", coinText(t.coins, t.unknown), fmt(t.units) + " món"],
  ].map(([label, value, detail]) => `<div><small>${label}</small><strong>${value}</strong><span>${detail}</span></div>`).join("");
  const channels = data.channels.map((c) => `<tr>
      <th scope="row"><button type="button" data-stats-channel="${attr(c.channel)}">@${esc(c.channel)}</button></th>
      <td>${fmt(c.lives)}</td><td>${fmt(c.chat)}</td><td>${fmt(c.likes)}</td><td>${coinText(c.coins, c.unknown)}</td>
    </tr>`).join("");
  const lives = data.lives.map((l) => `<tr>
      <th scope="row"><button type="button" class="openFound" data-folder="${attr(l.folder)}">${fullAt(l.first)}</button></th>
      <td class="text">@${esc(l.channel)}</td><td>${fmt(l.events)}</td><td>${fmt(l.chat)}</td><td>${coinText(l.coins, l.unknown)}</td>
    </tr>`).join("");
  const comments = data.comments.map((c) => `<li><small>${fullAt(c.at)} · @${esc(c.channel)}</small>
      <button type="button" class="openFound" data-folder="${attr(c.folder)}" data-text="${attr(c.text)}"><bdi>${esc(c.text)}</bdi></button></li>`).join("");
  $("viewerBody").innerHTML = `
    <div class="viewerHead">${avatar({ ...p, profile: { avatarUrl: p.avatarUrl } }, colors[0])}
      <div><strong><bdi>${esc(p.nickname || p.username || "Ẩn danh")}</bdi></strong>
        <small>${tiktokHandle(p.username)}${followers != null ? " · " + fmt(followers) + " người theo dõi" : ""}</small>
        <small>Thấy lần đầu ${fullAt(data.first)} · lần cuối ${fullAt(data.last)}</small></div></div>
    <div class="viewerTiles">${tiles}</div>
    <h3>Theo kênh</h3>
    <div class="tableScroll"><table class="viewerTable"><thead><tr><th scope="col">Kênh</th><th scope="col">Phiên</th>
      <th scope="col">Bình luận</th><th scope="col">Tim</th><th scope="col">Xu</th></tr></thead><tbody>${channels}</tbody></table></div>
    <h3>Các phiên đã tham gia${data.lives.length < t.lives ? ` <small>${fmt(data.lives.length)}/${fmt(t.lives)} mới nhất</small>` : ""}</h3>
    <div class="tableScroll"><table class="viewerTable"><thead><tr><th scope="col">Lần đầu thấy</th><th scope="col" class="text">Kênh</th>
      <th scope="col">Tương tác</th><th scope="col">Bình luận</th><th scope="col">Xu</th></tr></thead><tbody>${lives}</tbody></table></div>
    ${comments ? `<h3>Bình luận gần đây</h3><ol class="viewerComments">${comments}</ol>` : ""}`;
  icons();
}
$("viewerBody").onclick = personClick;
$("closeViewer").onclick = () => $("viewer").close();
// One tooltip for every column; follows hover and keyboard focus.
function statsTip(event) {
  const col = event.target.closest?.(".col");
  const tip = $("statsTip");
  if (!col) return;
  tip.textContent = col.dataset.tip;
  tip.hidden = false;
  const box = col.getBoundingClientRect();
  const width = tip.offsetWidth;
  const left = Math.min(window.innerWidth - width - 8, Math.max(8, box.left + box.width / 2 - width / 2));
  const bar = col.firstElementChild.getBoundingClientRect();
  tip.style.left = left + window.scrollX + "px";
  tip.style.top = Math.min(bar.top, box.bottom - 24) - tip.offsetHeight - 8 + window.scrollY + "px";
}
function hideStatsTip(event) {
  if (event.relatedTarget?.closest?.(".col") === event.target.closest?.(".col")) return;
  $("statsTip").hidden = true;
}
$("statsBody").addEventListener("pointerover", statsTip);
$("statsBody").addEventListener("focusin", statsTip);
$("statsBody").addEventListener("pointerout", hideStatsTip);
$("statsBody").addEventListener("focusout", hideStatsTip);

let switching = false;
let railTarget;
const pages = { channels: "library", recordings: "recordingsPage", stats: "statsPage", settings: "settingsPage" };
const tabs = { channels: "archive", recordings: "recordingsTab", stats: "statsTab", settings: "settingsTab" };
const listing = () => !$("library").hidden || !$("recordingsPage").hidden;
let listPage = "channels";
function showLoadingDesk(k) {
  for (const page of Object.keys(pages)) {
    $(pages[page]).hidden = true;
    $(tabs[page]).classList.remove("on");
  }
  railTarget = k;
  $("panel").hidden = false;
  $("panel").setAttribute("aria-busy", "true");
  $("loadingChannel").textContent = "@" + name(k);
  document.title = "@" + name(k) + " · LiveRecorder";
  $("loadingDesk").hidden = false;
  $("dash").classList.add("on");
  $("warning").textContent = "";
  document.body.classList.remove("statsMode");
  document.body.classList.add("reviewing");
  renderRail();
  window.scrollTo(0, 0);
  icons();
}
function hideLoadingDesk() {
  $("panel").removeAttribute("aria-busy");
  $("loadingDesk").hidden = true;
}
function showLibrary() {
  showPage(listPage);
}
$("settingsTab").onclick = () => {
  if ($("settingsPage").hidden) showPage("settings");
  loadSystemLog();
};

const nodeColorNames = { blue: "Lam", teal: "Ngọc", amber: "Hổ phách", green: "Lục", purple: "Tím", coral: "San hô" };
// Machines: load ("osv 6/16"), capacity and video. Edited on the primary.
const nodeEdits = new Set();
function renderNodes() {
  const nodes = state.nodes ?? [];
  $("nodesArticle").hidden = !nodes.length;
  if (!nodes.length) return;
  const sync = state.sync;
  $("syncState").textContent = sync?.role === "secondary"
    ? (sync.online ? `Đã kết nối máy chính ${sync.primary ?? ""}` : "Mất kết nối máy chính: " + (sync.error ?? "đang thử lại"))
      + (sync.pending ? ` · ${sync.pending} thay đổi chờ gửi` : "")
      + (sync.lastSync ? " · đồng bộ lúc " + localTime(sync.lastSync) : "")
    : "Máy này là máy chính. Máy phụ kết nối qua SSH tunnel.";
  // Keep inputs the user is typing into.
  if (nodeEdits.size) return;
  const editable = state.node?.role === "primary";
  $("nodeList").innerHTML = `<table class="nodeTable"><thead><tr><th>Máy</th><th>Nhãn</th><th>Đang ghi</th><th>Lịch</th><th>Kênh dữ liệu</th><th>Kênh hình</th><th title="Số nhỏ hơn được chọn trước khi ghi kênh có hình">Ưu tiên hình</th><th></th></tr></thead><tbody>
    ${nodes.map((n) => `<tr data-node="${n.id}">
      <td>${icon(n.online ? "circle-check" : "circle-off")} ${nodeBadge(n.id)} ${esc(n.name)}${n.role === "primary" ? ' <small class="inline">(chính)</small>' : ""}${n.id === selfId() ? ' <small class="inline">(máy này)</small>' : ""}
        ${n.online ? "" : `<small>Ngoại tuyến${n.lastSeen ? " từ " + localTime(n.lastSeen) : ""}</small>`}
        ${n.checkBlocked ? "<small>Tạm không giao kiểm tra LIVE (lỗi liên tiếp)</small>" : ""}</td>
      <td>${editable ? `<input class="nodeLabelInput" maxlength="4" value="${attr(n.label ?? "")}" data-label aria-label="Nhãn của ${attr(n.name)}">
        <select data-color aria-label="Màu của ${attr(n.name)}">${nodeColors.map((c) => `<option value="${c}" ${c === n.color ? "selected" : ""}>${nodeColorNames[c]}</option>`).join("")}</select>` : nodeBadge(n.id)}</td>
      <td>${nodeLoad(n)}</td><td>${n.plans ?? 0}</td>
      <td>${editable ? `<input type="number" min="0" max="100" value="${n.maxJobs ?? 0}" data-max-jobs aria-label="Số kênh dữ liệu tối đa của ${attr(n.name)}">` : n.maxJobs ?? "∞"}</td>
      <td>${editable ? `<input type="number" min="0" max="100" value="${n.maxVideo ?? 0}" data-max-video aria-label="Số kênh có hình tối đa của ${attr(n.name)}">` : n.maxVideo ?? "∞"}</td>
      <td>${editable ? `<input type="number" min="0" max="9" value="${n.videoPriority ?? 1}" data-video-priority aria-label="Ưu tiên ghi hình của ${attr(n.name)}">` : n.videoPriority ?? 1}</td>
      <td>${editable ? `<button type="button" data-save-node>Lưu</button>` : ""}</td></tr>`).join("")}
  </tbody></table>`;
  icons();
}
// Each machine's own defaults and disk, from its last report. Saving sends
// the machine a command through the primary.
const nodeSettingEdits = new Set();
function renderNodeSettings() {
  const nodes = (state.nodes ?? []).filter((n) => n.local);
  $("nodeSettings").closest("article").querySelector("h3 + p").hidden = !nodes.length;
  $("nodeSettings").previousElementSibling.previousElementSibling.hidden = !nodes.length;
  if (nodeSettingEdits.size) return;
  $("nodeSettings").innerHTML = nodes.map((n) => {
    const d = n.local.defaults ?? {};
    const disks = (n.local.storage?.options ?? []).filter((o) => o.online);
    return `<form class="nodeSettings" data-node-settings="${attr(n.id)}">
      <h4>${nodeBadge(n.id)} ${esc(n.name)}${n.online ? "" : ' <small class="inline">(ngoại tuyến)</small>'}</h4>
      <label>Nội dung mặc định<select name="quality">${Object.entries(qualityNames).map(([q, label]) =>
        `<option value="${q}" ${q === (d.quality ?? "best") ? "selected" : ""}>${esc(label)}</option>`).join("")}</select></label>
      <label>Chụp ảnh mỗi (giây)<input name="interval" type="number" min="0" max="3600" value="${attr(d.interval ?? 30)}"></label>
      <label>Kiểm tra ảnh LIVE (phút)<input name="previewMinutes" type="number" min="0" max="1440" value="${attr(d.previewMinutes ?? 0)}"></label>
      <label>Độ dài đoạn (phút)<input name="minutes" type="number" min="1" max="999" value="${attr(d.minutes ?? 30)}"></label>
      <label><span><input name="adaptive" type="checkbox" ${d.adaptive ? "checked" : ""}> Tự điều chỉnh chất lượng</span></label>
      <label>Ổ lưu<select name="disk">${disks.map((o) =>
        `<option value="${attr(o.name)}" ${o.name === (n.local.storage?.disk ?? "") ? "selected" : ""}>${esc(o.name || "Thư mục mặc định")}${o.free != null ? " · còn " + (o.free / 1024 ** 3).toFixed(0) + " GB" : ""}</option>`).join("")}</select></label>
      <button type="submit" ${n.online ? "" : "disabled"}>Lưu cho ${esc(n.name)}</button>
      <span role="status"></span>
    </form>`;
  }).join("");
  icons();
}
$("nodeSettings").addEventListener("input", (event) => {
  const form = event.target.closest("[data-node-settings]");
  if (form) nodeSettingEdits.add(form.dataset.nodeSettings);
});
$("nodeSettings").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.target;
  const id = form.dataset.nodeSettings;
  const n = state.nodes.find((x) => x.id === id);
  const status = form.querySelector("[role=status]");
  const button = form.querySelector("button");
  button.disabled = true;
  status.textContent = "Đang gửi…";
  try {
    const f = form.elements;
    await api("/node-command?node=" + encodeURIComponent(id), true, { type: "setLocal", key: "defaults", value: {
      quality: f.quality.value, adaptive: f.adaptive.checked, interval: String(f.interval.value),
      previewMinutes: String(f.previewMinutes.value), minutes: Number(f.minutes.value),
    } });
    if (f.disk.value !== (n?.local?.storage?.disk ?? ""))
      await api("/node-command?node=" + encodeURIComponent(id), true, { type: "setLocal", key: "storage", value: { disk: f.disk.value } });
    nodeSettingEdits.delete(id);
    status.textContent = "Đã gửi. Máy đó báo lại trong vài giây.";
  } catch (err) {
    status.textContent = err.message;
  } finally {
    button.disabled = false;
  }
});

// The bar above every page: each machine, and whether this page can still
// reach the primary.
function renderMachineBar() {
  const nodes = state.nodes ?? [];
  const remote = state.remote;
  $("machineBar").hidden = nodes.length < 2 && !remote;
  if ($("machineBar").hidden) return;
  const tunnelDown = (id) => remote?.media?.find((m) => m.id === id && m.id !== remote.node.id && m.state !== "up");
  $("machineBar").innerHTML = nodes.map((n) => `<span class="machine">
      <span class="dot ${n.online ? "" : "off"}" aria-hidden="true"></span>${nodeBadge(n.id)} ${esc(n.name)}
      <small>${n.online ? nodeLoad(n) : "ngoại tuyến"}${tunnelDown(n.id) ? " · chưa xem được ảnh và video" : ""}</small>
    </span>`).join("")
    + (remote && !remote.online
      ? `<span class="readOnly">Mất kết nối máy chính từ ${localTime(remote.since)}${remote.cachedAt ? ", đang xem dữ liệu lúc " + localTime(remote.cachedAt) : ""}. Chưa sửa hay ghi được gì cho tới khi nối lại.</span>`
      : "");
  icons();
}

// "Đang LIVE": every recording on every machine, with a button to follow it.
let liveNowAt = 0;
let liveNowMissing = false;
async function loadLiveNow() {
  if (liveNowMissing || Date.now() - liveNowAt < 5000) return;
  liveNowAt = Date.now();
  let data;
  try {
    const r = await fetch("/live-now");
    if (r.status === 404) return void (liveNowMissing = true);
    data = await r.json();
  } catch {
    return;
  }
  const jobs = data.jobs ?? [];
  $("liveNowArticle").hidden = !jobs.length;
  $("liveNowCount").textContent = jobs.length || "";
  $("liveNowList").innerHTML = `<table class="liveNowTable"><thead><tr><th>Kênh</th><th>Máy</th><th>Chế độ</th><th>Bắt đầu</th><th></th></tr></thead><tbody>
    ${jobs.map((j) => `<tr>
      <td>@${esc(j.name)}</td><td>${nodeBadge(j.node, j.nodeName)} ${esc(j.nodeName ?? "")}</td>
      <td>${esc(qualityNames[j.quality] ?? "")}</td><td>${j.started ? localTime(j.started) : ""}</td>
      <td>${j.id ? `<button type="button" data-follow="${attr(j.id)}" data-follow-name="${attr(j.name)}">${icon("eye")}Theo dõi</button>` : ""}</td>
    </tr>`).join("")}</tbody></table>`;
  icons();
}
$("liveNowList").onclick = (event) => {
  const button = event.target.closest("[data-follow]");
  if (button) openFollow(button.dataset.follow, button.dataset.followName);
};

// Following a LIVE as it happens: comments, gifts and viewers from the
// journal, read from the recording machine (or osv's copy, up to 30 s late).
let followStream = null;
const followTypes = { chat: "", gift: "tặng", member: "vào phòng", like: "thả tim", follow: "theo dõi", share: "chia sẻ", social: "", questionNew: "hỏi" };
function openFollow(sessionId, channel) {
  followStream?.close();
  $("followTitle").querySelector("span").textContent = "@" + channel;
  $("followSource").textContent = "Đang kết nối…";
  $("followSource").classList.remove("late");
  $("followStats").textContent = "";
  $("followList").replaceChildren();
  if (!$("follow").open) $("follow").showModal();
  icons();
  followStream = new EventSource("/follow?id=" + encodeURIComponent(sessionId));
  followStream.addEventListener("source", (event) => {
    const source = JSON.parse(event.data);
    $("followSource").textContent = source.error ?? (source.direct
      ? `Trực tiếp từ máy ${source.name}`
      : `Đang đọc bản sao ở ${source.name}, có thể trễ đến 30 giây`);
    $("followSource").classList.toggle("late", !source.direct);
  });
  followStream.addEventListener("lines", (event) => {
    const items = [];
    for (const line of JSON.parse(event.data)) {
      let row;
      try {
        row = JSON.parse(line);
      } catch {
        continue;
      }
      if (row.viewers != null || row.hearts != null)
        $("followStats").textContent = [row.viewers != null ? row.viewers.toLocaleString("vi-VN") + " người xem" : "",
          row.hearts != null ? row.hearts.toLocaleString("vi-VN") + " tim" : ""].filter(Boolean).join(" · ");
      if (!(row.type in followTypes) || (row.type === "like" && !row.nickname)) continue;
      const who = row.nickname || row.username || "";
      const what = row.type === "chat" ? row.comment
        : row.type === "gift" ? `${followTypes.gift} ${row.gift ?? "quà"}${row.repeatCount > 1 ? " ×" + row.repeatCount : ""}`
        : row.type === "questionNew" ? `${followTypes.questionNew}: ${row.comment ?? ""}`
        : followTypes[row.type] || row.comment || row.type;
      const li = document.createElement("li");
      li.innerHTML = `<time>${new Date(row.at).toLocaleTimeString("vi-VN")}</time><span><b>${esc(who)}</b> ${esc(what ?? "")}</span>`;
      items.push(li);
    }
    if (!items.length) return;
    const list = $("followList");
    const atBottom = list.scrollTop + list.clientHeight >= list.scrollHeight - 20;
    list.append(...items);
    while (list.children.length > 300) list.firstChild.remove();
    if (atBottom) list.scrollTop = list.scrollHeight;
  });
}
$("closeFollow").onclick = () => $("follow").close();
$("follow").addEventListener("close", () => {
  followStream?.close();
  followStream = null;
});

$("nodeList").addEventListener("input", (event) => {
  const row = event.target.closest("[data-node]");
  if (row) nodeEdits.add(row.dataset.node);
});
$("nodeList").onclick = async (event) => {
  const button = event.target.closest("[data-save-node]");
  if (!button) return;
  const row = button.closest("[data-node]");
  button.disabled = true;
  try {
    await api("/nodes?" + new URLSearchParams({
      id: row.dataset.node,
      maxJobs: row.querySelector("[data-max-jobs]").value,
      maxVideo: row.querySelector("[data-max-video]").value,
      label: row.querySelector("[data-label]").value,
      color: row.querySelector("[data-color]").value,
      videoPriority: row.querySelector("[data-video-priority]").value,
    }), true);
    nodeEdits.delete(row.dataset.node);
    $("syncState").textContent = "Đã lưu.";
    await refresh();
  } catch (err) {
    $("syncState").textContent = err.message;
  } finally {
    button.disabled = false;
  }
};
const systemLabels = {
  noCapacity: "Không máy nào còn chỗ ghi",
  planMoved: "Chuyển lịch",
  planLost: "Lịch đã sang máy khác",
  opRejected: "Máy chính không nhận thay đổi",
  noteOverwritten: "Ghi chú bị ghi đè",
  tagLimit: "Bỏ nhãn vượt giới hạn",
  syncOffline: "Mất kết nối máy chính",
  syncOnline: "Kết nối lại máy chính",
  nodeJoined: "Máy mới tham gia",
  recordingDeleted: "Xóa phiên",
  ffmpegExit: "ffmpeg dừng bất thường",
  checkError: "Lỗi kiểm tra LIVE",
};
const moveReasons = { full: "máy giữ đã đủ phiên", offline: "máy giữ ngoại tuyến", home: "về máy nhà" };
async function loadSystemLog() {
  if (!multiNode()) return ($("systemLog").innerHTML = "");
  try {
    const { events } = await api("/system-events");
    const shown = events.filter((e) => systemLabels[e.type]).slice(0, 20);
    $("systemLog").innerHTML = shown.length ? shown.map((e) => {
      const detail = e.type === "planMoved"
        ? ` @${e.channel} → ${nodeById(e.data?.to)?.name ?? "máy khác"} (${moveReasons[e.data?.reason] ?? "bằng tay"})`
        : e.type === "noteOverwritten" ? ` @${e.channel}: bản cũ "${e.data?.old}"`
        : e.channel ? " @" + e.channel : e.data?.reason ? ": " + e.data.reason : "";
      return `<li><time>${localTime(e.at)}</time> ${esc(e.nodeName ?? "")} · ${esc(systemLabels[e.type] + detail)}</li>`;
    }).join("") : "<li>Chưa có sự kiện.</li>";
  } catch {
    $("systemLog").innerHTML = "";
  }
}
$("recordingsTab").onclick = () => {
  if ($("recordingsPage").hidden) showPage("recordings");
};
function showPage(page) {
  if (!Object.hasOwn(pages, page)) page = "channels";
  const settings = page === "settings";
  if (!settings) listPage = page;
  hideLoadingDesk();
  loadedParts.clear();
  pendingSeek = null;
  setupMusic(null);
  revision++;
  switching = false;
  video.pause();
  timelineMedia = null;
  if (playingId) {
    hls?.destroy();
    hls = null;
    video.removeAttribute("src");
    video.load();
    playingId = null;
  }
  document.body.classList.remove("reviewing");
  document.body.classList.toggle("statsMode", page === "stats");
  for (const name of Object.keys(pages)) {
    $(pages[name]).hidden = name !== page;
    $(tabs[name]).classList.toggle("on", name === page);
  }
  $("panel").hidden = true;
  $("dash").classList.remove("on");
  if (settings) {
    $("minutes").value = segmentMinutes;
    $("defaultQuality").value = recordingDefaults.quality;
    $("defaultAdaptive").checked = recordingDefaults.adaptive;
    $("defaultInterval").value = recordingDefaults.interval;
    $("defaultPreviewMinutes").value = recordingDefaults.previewMinutes;
    $("preferenceMessage").textContent = "";
    updateCaptureHelp();
    displayChecks();
    window.scrollTo(0, 0);
    icons();
  } else if (page === "stats") {
    $("statsTip").hidden = true;
    loadStats();
    window.scrollTo(0, 0);
  } else {
    library();
    window.scrollTo(0, 0);
  }
  saveRoute(true);
}
async function selectSession(k, params = null) {
  if (!params && !$("panel").hidden && (k === id || switching)) return;
  pendingSeek = null;
  journalSeconds = 0;
  journalCursor = null;
  viewMode = params?.get("view") === "sources" ? "sources" : "chapters";
  if (k !== id) loadedParts.clear();
  $("search").value = $("filter").value = "";
  $("search").value = params?.get("search") || "";
  $("limitFeed").checked = params?.get("segment") === "1";
  if (params?.has("giftStep") && !params.has("trendStep"))
    params.set("trendStep", params.get("giftStep"));
  for (const field of ["filter", "metric", "trendStep"])
    readSelect(field, params || new URLSearchParams());
  shown = 80;
  switching = true;
  statsRange = draftRange = null;
  period = "all";
  rangeModeOn(false);
  video.pause();
  timelineMedia = null;
  showLoadingDesk(k);
  const request = revision + 1;
  if (!routing) {
    const params = new URLSearchParams(location.search);
    for (const field of [
      "t",
      "zoom",
      "music",
      "view",
      "range",
      "segment",
      "search",
      "filter",
      "metric",
      "trendStep",
      "giftStep",
      "period",
      "channel",
      "days",
      "smetric",
    ])
      params.delete(field);
    params.delete("page");
    params.set("live", k);
    window.history.pushState(null, "", "?" + params);
  }
  try {
    await load(k);
    if (request !== revision) return;
    hideLoadingDesk();
    $("warning").textContent = "";
    if (!switching || id !== k) return;
    switching = false;
    $("panel").hidden = false;
    document.body.classList.add("reviewing");
    renderRail();
    drawTimeline();
    saveRoute();
    window.scrollTo(0, 0);
  } catch {
    if (request !== revision) return;
    $("warning").textContent = "Không tải được phiên.";
    showLibrary();
  }
}
$("archive").onclick = () => showPage("channels");
$("dash").onclick = () =>
  selectSession(
    id || state.active[0] || state.sessions.find((s) => s.size)?.id || demo,
  );
$("stopOne").onclick = () => confirmStop(id);
function confirmStop(k) {
  openBox(
    "Dừng ghi @" + name(k) + "?",
    '<p>Các phiên khác vẫn tiếp tục ghi.</p><div id="err"></div><button class="primary stop">Dừng và lưu</button>',
  );
  $("body").querySelector("button").onclick = async () => {
    try {
      await api("/stop?id=" + (currentLive(k)?.activeId || k), true);
      modal.close();
      refresh();
    } catch (err) {
      $("err").textContent = err.message;
    }
  };
}
$("record").innerHTML = icon("plus") + "Ghi phiên mới";
$("record").onclick = () => openRecorder();
// New recording: type a channel, its name shows below. From a channel's card or
// details the channel is fixed; an auto plan or a running job opens its own options.
function openRecorder(initialChannel, plan, readOnly = false) {
  const fixed = !!initialChannel;
  const title = readOnly ? "Cấu hình đang ghi @" + initialChannel
    : plan ? "Cấu hình tự ghi @" + initialChannel
    : fixed ? "Cấu hình ghi @" + initialChannel : "Ghi TikTok LIVE";
  openBox(title, $("recordTemplate").innerHTML);
  $("heading").insertAdjacentHTML("afterbegin", icon("radio"));
  icons();
  const form = $("recordForm"),
    quality = $("quality");
  const input = $("accounts");
  const preview = $("accountPreview");
  const submit = form.querySelector('[type="submit"]');
  const autoButton = $("autoRecord");
  const saveButton = $("saveRecordConfig");
  function fillConfig(config) {
    const videoMode = hasVideo(config.quality);
    form.elements.mode.value = videoMode ? "video" : config.quality;
    quality.value = videoMode ? config.quality : "best";
    $("adaptive").checked = !!config.adaptive;
    $("previewMinutes").value = config.quality === "none" ? config.previewMinutes ?? 10 : recordingDefaults.previewMinutes;
    $("interval").value = videoMode ? config.interval : recordingDefaults.interval;
    if (!$("nodeField").hidden && !plan) {
      const node = config.node && nodeById(config.node);
      $("recordNode").value = node?.online ? node.id : "auto";
    }
    updateMode();
  }
  function updateMode() {
    const mode = form.elements.mode.value;
    updateAdaptive($("adaptive"), mode === "video" ? quality.value : mode);
    $("previewSettings").hidden = $("previewMinutes").disabled = mode !== "none";
    $("captureSettings").hidden =
      $("interval").disabled =
      quality.disabled =
        mode !== "video";
  }
  quality.onchange = updateMode;
  for (const radio of form.elements.mode) radio.onchange = updateMode;
  // New recordings and plans may go to any machine; editing keeps the plan where it is.
  $("nodeField").hidden = !multiNode() || !!plan;
  if (!$("nodeField").hidden)
    $("recordNode").innerHTML = `<option value="auto">Tự chọn theo tải</option>` + state.nodes.map((n) =>
      `<option value="${n.id}" ${n.online ? "" : "disabled"}>${esc(n.name)} · ${nodeLoad(n)}${n.maxVideo === 0 ? " · không ghi hình" : ""}${n.online ? "" : " · ngoại tuyến"}</option>`).join("");
  let selectedUser = initialChannel?.toLowerCase();
  fillConfig(plan || channelConfig(selectedUser));
  if (initialChannel) input.value = "@" + initialChannel;
  // The channel of a card or details popup cannot be changed here.
  input.readOnly = fixed;
  form.classList.toggle("fixedChannel", fixed);
  if (readOnly) form.classList.add("viewRecording");
  // Editing an auto plan only saves its options.
  if (plan && !readOnly) {
    form.classList.add("editAuto");
    saveButton.hidden = autoButton.hidden = true;
    submit.innerHTML = icon("check") + "<span>Lưu cấu hình</span>";
    icons();
  }
  const labels = new Map([submit, autoButton, saveButton].map((b) => [b, b.querySelector("span").textContent]));

  function recorderAccount() {
    const value = input.value.trim();
    const url = value.match(/^https:\/\/(?:www\.|m\.)?tiktok\.com\/@?(\w[\w.]{0,63})(?:\/live)?\/?(?:[?#]\S*)?$/i);
    return url ? "@" + url[1] : value;
  }
  const userOf = () => recorderAccount().match(accountPattern)?.[1].toLowerCase();
  // What the typed channel is doing now, so only the possible actions stay enabled.
  function channelNow(key) {
    if (!key) return {};
    const recording = state.active.some((k) => name(k).toLowerCase() === key);
    const remote = state.remoteJobs?.find((j) => j.name === key);
    const auto = state.plans?.some((p) => p.name.toLowerCase() === key);
    return { recording, remote, auto };
  }
  // Avatar, TikTok name and status of the typed channel, from what the page knows.
  function showAccount() {
    const key = userOf();
    preview.hidden = !key;
    preview.dataset.user = key ?? "";
    if (!key) return updateButtons();
    const label = displayName(key);
    const { recording, remote, auto } = channelNow(key);
    const status = [
      isOnAir(key) && '<span class="onAirBadge">Đang LIVE</span>',
      recording && "Đang ghi",
      remote && "Đang ghi trên " + esc(remote.nodeName || "máy khác"),
      auto && !plan && "Đã bật tự động",
    ].filter(Boolean).join(" · ");
    preview.innerHTML = ownerAvatar(key) +
      `<span><strong>${label ? `<bdi>${esc(label)}</bdi>` : "@" + esc(key)}</strong>` +
      (label || status ? `<small>${[label && "@" + esc(key), status].filter(Boolean).join(" · ")}</small>` : "") + "</span>";
    updateButtons();
  }
  // Ask for the TikTok name once the typing pauses; answers are cached for 15 minutes.
  let lookup;
  function findName(wait = 1000) {
    clearTimeout(lookup);
    const key = userOf();
    if (key && !displayName(key)) lookup = setTimeout(() => void fetchAccount(key), wait);
  }
  preview.addEventListener("profilechange", showAccount);
  function updateButtons() {
    if (readOnly || plan) return;
    const { recording, remote, auto } = channelNow(userOf());
    // A recording channel can still turn on auto recording for its next LIVE.
    submit.disabled = !!(recording || remote || auto);
    autoButton.disabled = !!auto;
    $("recordHint").textContent = auto ? "Kênh đã bật tự động. Sửa cấu hình từ thẻ kênh."
      : recording || remote ? "Kênh đang được ghi. Có thể bật Tự động cho lần LIVE sau." : "";
  }
  input.onblur = () => {
    input.value = recorderAccount();
    if (!input.readOnly) findName(0);
  };
  const invalidChannel = "Chỉ nhập một tên kênh TikTok hoặc một URL LIVE.";
  input.onpaste = (event) => {
    // Single-line inputs silently join lines when pasting.
    const text = event.clipboardData.getData("text").trim();
    if (/[\r\n]/.test(text)) {
      event.preventDefault();
      $("err").textContent = invalidChannel;
    }
  };
  input.oninput = () => {
    $("err").textContent = "";
    const key = userOf();
    if (key !== selectedUser) {
      const config = channelConfig(key);
      // Preserve manual choices when entering a new name without a saved config.
      if (config !== recordingDefaults || channelConfig(selectedUser) !== recordingDefaults)
        fillConfig(config);
      selectedUser = key;
    }
    showAccount();
    findName();
  };
  showAccount();
  findName();
  if (readOnly) {
    $("recordHint").textContent = "Chỉ xem cấu hình trong khi đang ghi.";
    $("intervalHelp").hidden = true;
    form.querySelector(".recordButtons").hidden = true;
    for (const field of form.querySelectorAll("input, select, button")) field.disabled = true;
    form.onsubmit = (event) => event.preventDefault();
    $("closeDialog").focus();
    return;
  }
  if (fixed) form.querySelector("fieldset input:checked")?.focus();
  // Channel and options from the form, or null after showing what is wrong.
  function readOptions() {
    const mode = form.elements.mode.value;
    const selectedQuality = mode === "video" ? quality.value : mode;
    const adaptive = !$("adaptive").disabled && $("adaptive").checked;
    if (adaptive && !state.supportsAdaptive) {
      $("err").textContent = adaptiveUnavailable;
      return null;
    }
    if (selectedQuality !== "best" && !state.supportsQuality) {
      $("err").textContent =
        "Máy chủ chưa hỗ trợ chọn chất lượng. Khi các phiên đã kết thúc, hãy khởi động lại máy chủ và tải lại trang.";
      return null;
    }
    const account = recorderAccount();
    const user = account.match(accountPattern)?.[1];
    if (!user) {
      $("err").textContent = invalidChannel;
      input.focus();
      return null;
    }
    for (const field of [$("interval"), $("previewMinutes")])
      if (!field.disabled && !field.reportValidity()) return null;
    return { mode, selectedQuality, adaptive, account, user };
  }
  const buttons = [submit, autoButton, saveButton];
  function busy(button, text) {
    for (const b of buttons) b.disabled = true;
    form.querySelector(".recordFields").inert = true;
    button.querySelector("span").textContent = text;
  }
  function idle() {
    form.querySelector(".recordFields").inert = false;
    for (const b of buttons) {
      b.disabled = false;
      b.querySelector("span").textContent = labels.get(b);
    }
    updateButtons();
  }
  // Keeps the options for this channel without recording now.
  saveButton.onclick = async () => {
    if (saveButton.disabled) return;
    $("err").textContent = "";
    const options = readOptions();
    if (!options) return;
    const { mode, selectedQuality, adaptive, user } = options;
    busy(saveButton, "Đang lưu…");
    try {
      state.recordingSettings = await api("/channel-settings", true, {
        name: user, quality: selectedQuality, adaptive,
        interval: $("interval").valueAsNumber, previewMinutes: mode === "none" ? $("previewMinutes").valueAsNumber : undefined,
        ...($("nodeField").hidden ? {} : { node: $("recordNode").value }),
      });
      if (form.isConnected && modal.open) modal.close();
      library();
    } catch (err) {
      if (form.isConnected && modal.open) {
        $("err").textContent = err.message;
        idle();
      }
    }
  };
  // Records now, turns on auto recording, or saves the auto plan being edited.
  async function start(when, button) {
    if (button.disabled) return;
    $("err").textContent = "";
    const options = readOptions();
    if (!options) return;
    const { mode, selectedQuality, adaptive, account, user } = options;
    if (!state.plans) {
      $("err").textContent =
        "Máy chủ chưa hỗ trợ bộ ghi riêng. Chờ các phiên cũ kết thúc, chạy lại pnpm run web rồi tải lại trang.";
      return;
    }
    const params = new URLSearchParams({ when, name: account });
    params.set("interval", $("interval").disabled ? "0" : $("interval").value);
    if (mode === "none") params.set("previewMinutes", $("previewMinutes").value);
    params.set("quality", selectedQuality);
    params.set("adaptive", adaptive);
    if (!$("nodeField").hidden) params.set("node", $("recordNode").value);
    busy(button, plan ? "Đang lưu…" : when === "auto" ? "Đang bật…" : "Đang bắt đầu…");
    try {
      const result = await api((plan ? "/updateAuto?" : "/start?") + params, true);
      if (result.warning) channelErrors.set(user.toLowerCase(), result.warning);
      else channelErrors.delete(user.toLowerCase());
      if (result.node && result.node !== state.node?.id)
        $("warning").textContent = `Đã giao @${user} cho máy ${result.nodeName ?? "khác"}.`;
      if (form.isConnected && modal.open) {
        modal.close();
        if (!plan) {
          channelFilter = "";
          showLibrary();
        }
      }
    } catch (err) {
      if (form.isConnected && modal.open) {
        $("err").textContent = err.message;
        idle();
        if (!fixed) input.focus();
      }
    }
    refresh();
  }
  autoButton.onclick = () => start("auto", autoButton);
  form.onsubmit = (e) => {
    e.preventDefault();
    start(plan ? "auto" : "now", submit);
  };
}
let tick = 0;
async function refresh() {
  const token = ++tick;
  const edits = savedEdits;
  try {
    const prev = state;
    const next = await api("/sessions");
    // A list saved while this request was in flight is newer than its answer.
    if (edits !== savedEdits || savedPending) next.savedChannels = state.savedChannels;
    if (pinPending) next.pinnedChannels = state.pinnedChannels;
    if (token !== tick) return;
    if (next.lives) {
      next.sessions = next.lives;
      next.ids = next.sessions.map((s) => s.id);
      next.active = next.sessions.filter((s) => s.activeId).map((s) => s.id);
      delete next.lives;
    }
    if (id && id !== demo && !next.ids.includes(id) && !switching) {
      const parent = next.sessions.find((s) =>
        sourcesOf(s).some((p) => p.id === id),
      );
      if (parent) {
        id = parent.id;
        saveRoute();
      } else {
        id = undefined;
        if (!$("panel").hidden) showLibrary();
      }
    }
    ownerPhotos.clear();
    recordedNames.clear();
    recordedAt.clear();
    for (const session of next.sessions) {
      const user = name(session.id).toLowerCase();
      if ((session.displayName || session.avatar) && !recordedAt.has(user)) recordedAt.set(user, session.started);
      if (session.displayName && !recordedNames.has(user)) recordedNames.set(user, session.displayName);
      if (session.avatar && !ownerPhotos.has(user)) ownerPhotos.set(user, session.avatar);
    }
    let importWarning = "";
    if (next.recordingSettings && !prev.recordingSettings) {
      try {
        next.recordingSettings = await importRecordingSettings(next.recordingSettings);
      } catch {
        importWarning = "Chưa chuyển được cấu hình ghi cũ. Dữ liệu vẫn còn trong trình duyệt.";
      }
      if (token !== tick) return;
    }
    if (next.savedChannels === null) {
      savedImport ??= importSavedChannels().finally(() => (savedImport = undefined));
      try {
        next.savedChannels = await savedImport;
      } catch {
        next.savedChannels = [...channelSet("savedChannels")];
        importWarning ||= "Chưa chuyển được danh sách kênh đã lưu lên máy chủ.";
      }
      if (token !== tick) return;
    }
    if (Array.isArray(next.pinnedChannels) && channelSet("pinnedChannels").size) {
      pinImport ??= importPins().finally(() => (pinImport = undefined));
      try {
        next.pinnedChannels = (await pinImport) ?? next.pinnedChannels;
      } catch {
        importWarning ||= "Chưa chuyển được kênh ghim lên máy chủ.";
      }
      if (token !== tick) return;
    }
    applyDefaults(next.recordingSettings?.defaults);
    // Keep labels being saved instead of flashing back to the stored version.
    if (noteSaves) next.channelNotes = prev.channelNotes;
    state = next;
    updateStorage();
    $("checksOffline").hidden = state.recorderOnline !== false;
    updateCheckLive();
    if (!switching) $("warning").textContent = importWarning;
    $("recorderNotice").hidden = state.recorderOnline !== false;
    $("status").classList.toggle("offline", state.recorderOnline === false);
    const sync = state.sync;
    const syncText = sync?.role === "secondary"
      ? sync.online ? "" : " · Mất kết nối máy chính" + (sync.pending ? ` (${sync.pending} thay đổi chờ gửi)` : "")
      : "";
    const remoteOff = state.remote && !state.remote.online;
    $("status").textContent = remoteOff ? "Mất kết nối máy chính · chỉ xem" :
      (state.recorderOnline === false
        ? "Bộ ghi đang tắt"
        : state.active.length
          ? state.active.length + " đang ghi"
          : "Sẵn sàng") + syncText;
    $("status").classList.toggle("syncOffline", !!syncText);
    renderNodes();
    renderNodeSettings();
    renderMachineBar();
    if (state.remote) {
      const primary = state.nodes?.find((n) => n.role === "primary");
      $("settingsTarget").hidden = false;
      $("settingsTarget").textContent = `Trang này lấy dữ liệu từ máy chính ${primary?.name ?? ""}. Kiểm tra LIVE, Ghi và xem lại, Lưu trữ bên dưới là cài đặt của máy đó; cài đặt của từng máy ở mục Máy ghi.`;
    }
    if (!$("library").hidden) void loadLiveNow();
    if (listing()) {
      if (JSON.stringify(prev) !== JSON.stringify(state)) library();
    } else if (!$("statsPage").hidden) {
      statsNav();
      // A channel being recorded keeps changing; refresh its totals each minute.
      const recording = state.sessions.some((s) => s.activeId &&
        (statsView === "market" || name(s.id).toLowerCase() === statsUser));
      if (recording && Date.now() - statsLoadedAt > 60000) loadStats(true);
    } else renderRail();
    if (
      !$("panel").hidden && id &&
      !switching &&
      (state.active.includes(id) ||
        prev.active?.includes(id) ||
        busy ||
        JSON.stringify(currentLive(id)) !==
          JSON.stringify(prev.sessions.find((s) => s.id === id)))
    )
      await load(id);
  } catch {
    $("warning").textContent = "Không thể tải dữ liệu từ LiveRecorder.";
  }
}
// MEDIA
const video = $("video");
const playbackClock = document.createElement("small");
playbackClock.id = "playbackClock";
video.after(playbackClock);
video.addEventListener("timeupdate", () => {
  playbackClock.textContent =
    fullAt(origin + timelineSeconds(video.currentTime) * 1000) + " (UTC+7)";
});
let playingId,
  hls,
  busy = false,
  origin = 0;
let music;
const songText = (track) =>
  [track.title, track.artist].filter(Boolean).join(" · ");
function setupMusic(data) {
  $("musicButton").hidden = !data;
  if (!data) $("music").close();
  if (data && music?.id === id && music.source === data.source) return;
  music = data && { ...data, id, runs: [], failed: new Map() };
  $("musicStatus").textContent = "";
  $("scanProgress").hidden = true;
  $("tracks").replaceChildren();
  if (music) {
    rebuildMusic();
    updateMusic();
  }
}

// Times in music.json are in seconds relative to each original recording.
// The timeline uses integer milliseconds and skips missing media during playback.
function rebuildMusic() {
  const runs = [],
    songs = new Map();
  for (const part of parts.length ? parts : [null]) {
    // Numeric property keys are enumerated in ascending local-second order.
    for (const [sec, track] of Object.entries(part?.tracks ?? music.tracks)) {
      if (!track || (part && Number(sec) * 1000 >= part.length)) continue;
      const start = (part?.offset ?? 0) + Number(sec) * 1000;
      const end = Math.min(
        start + music.seconds * 1000,
        part ? part.offset + part.length : Infinity,
      );
      const key = songText(track).normalize("NFC").trim().toLowerCase();
      const last = runs.at(-1);
      // Bridge at most one quick-scan interval, never a recording gap or a different song.
      if (
        last?.key === key &&
        start - last.sample <= 48000 &&
        axisTime(start) - start === axisTime(last.sample) - last.sample
      ) {
        last.end = end;
        last.sample = start;
      } else {
        const run = { key, track, start, end, sample: start };
        runs.push(run);
        if (!songs.has(key)) songs.set(key, []);
        songs.get(key).push(run);
      }
    }
  }
  music.runs = runs;
  music.count = songs.size;
  const list = $("tracks"),
    scroll = list.scrollTop;
  const fragment = document.createDocumentFragment();
  for (const entries of songs.values()) {
    const { track } = entries[0];
    const row = document.createElement("div");
    row.innerHTML = `<div class="trackInfo"><div>${esc(track.title)}</div><small>${esc(track.artist)}</small></div>`;
    if (/^https:\/\//i.test(track.url)) {
      const link = document.createElement("a");
      link.href = track.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "Mở ↗";
      row.append(link);
    }
    const jumps = document.createElement("div");
    jumps.className = "songTimes";
    for (const run of entries) {
      const button = document.createElement("button");
      button.dataset.start = run.start / 1000;
      button.textContent = time(run.start) + " – " + time(songEnd(run));
      button.title = "Nghe lại · Khoảng thời gian ước tính";
      button.onclick = () => {
        closeMusic();
        seek(run.start / 1000);
      };
      jumps.append(button);
    }
    row.append(jumps);
    fragment.append(row);
  }
  list.replaceChildren(fragment);
  list.scrollTop = scroll;
  setText($("songCount"), songs.size + " bài · " + runs.length + " đoạn");
}
function songEnd(run) {
  return Math.min(
    run.end,
    playingId === id && Number.isFinite(video.duration)
      ? Math.round(timelineSeconds(video.duration) * 1000)
      : Infinity,
  );
}
function songAt(ms) {
  const run = music?.runs.findLast((r) => r.start <= ms);
  return run && ms < songEnd(run) ? run.track : null;
}
function songLane() {
  if (!music?.runs.length) return "Chưa có bài hát được nhận diện";
  return music.runs
    .map((run) => {
      const left = axisTime(run.start),
        length = Math.min(spanMs, run.end) - run.start;
      if (length <= 0) return "";
      return `<span style="left:${(100 * left) / elapsedMs}%;width:${(100 * length) / elapsedMs}%">${esc(songText(run.track))}</span>`;
    })
    .join("");
}

// Cache identity is the original recording and its local 12-second slot.
// Global time is only used for display and navigation.
function musicSample(job, part, local) {
  const sourceId = part?.id ?? job.id;
  return {
    sourceId,
    local,
    key: sourceId + "/" + local,
    ms: (part?.offset ?? 0) + local * 1000,
    tracks: part?.tracks ?? job.tracks,
  };
}
function currentSample() {
  const ms = Math.round(cursorSeconds() * 1000),
    part = partAt(ms);
  const local =
    Math.floor((ms - (part?.offset ?? 0)) / (music.seconds * 1000)) *
    music.seconds;
  return musicSample(music, part, local);
}
function cachedSample(sample) {
  return Object.hasOwn(sample.tracks, sample.local);
}
function updateMusic() {
  if (!music) return;
  const ready =
    playingId === id && Number.isFinite(video.duration) && video.duration > 0;
  const busy = !!music.running;
  const sample = currentSample(),
    start = sample.ms / 1000,
    part = partAt(sample.ms);
  const end = part ? (part.offset + part.length) / 1000 : video.duration;
  const track = songAt(cursorSeconds() * 1000);
  setText(
    $("musicCount"),
    busy ? music.done + "/" + music.total : music.count || "",
  );
  $("scanScope").options[2].disabled = !statsRange;
  if (!statsRange && $("scanScope").value === "range")
    $("scanScope").value = "all";
  $("scanScope").disabled = $("scanStep").disabled = busy;
  $("identify").disabled = !ready || busy || part?.videoOffset === null || end - start < 1;
  $("scan").disabled = !ready || music.running === "single" || !!music.stop;
  $("retryMusic").hidden = busy || !music.failed.size;
  if (!busy && ready && $("music").open) {
    const scope = $("scanScope").value;
    const { pending, total } = musicPlan(music, scope);
    const reused = total - pending.length;
    setText(
      $("scanPlan"),
      total
        ? `Đã lưu ${fmt(reused)}/${fmt(total)} mẫu · ${pending.length ? "Cần quét " + fmt(pending.length) + " mẫu từ " + time(pending[0].ms) : "Không cần quét lại"}`
        : "Không có mẫu âm thanh trong khoảng này.",
    );
  } else if (!ready) setText($("scanPlan"), "");
  $("scanPlan").hidden = busy;

  setText(
    $("scan"),
    music.stop
      ? "Đang dừng…"
      : busy
        ? "Dừng quét"
        : music.paused
          ? "Tiếp tục quét"
          : "Bắt đầu quét",
  );
  setText(
    $("sampleTime"),
    ready
      ? time(start * 1000) +
          " – " +
          time(Math.min(start + music.seconds, end) * 1000)
      : "Đang tải thời lượng…",
  );
  setText(
    $("currentSong"),
    track
      ? songText(track)
      : sample.tracks[sample.local] === null
        ? "Không nhận diện được"
        : "Chưa nhận diện tại đây",
  );
}
function musicPlan(job, scope) {
  if (scope === "single") return { pending: [currentSample()], total: 1 };
  if (scope === "retry")
    return { pending: [...job.failed.values()], total: job.failed.size };
  if (job.paused)
    return {
      pending: job.paused.filter((s) => !cachedSample(s)),
      total: job.paused.length,
    };
  const key = [
    scope,
    $("scanStep").value,
    video.duration,
    scope === "cursor" ? currentSample().key : statsRange,
  ].join("|");
  if (job.plan?.key === key) return job.plan;
  let total = 0;
  const starts = [],
    step = Number($("scanStep").value) * 1000,
    unit = job.seconds * 1000;
  const [from, to] =
    scope === "range"
      ? statsRange
      : [
          scope === "cursor" ? axisTime(Math.round(cursorSeconds() * 1000)) : 0,
          Infinity,
        ];
  for (const p of parts.length
    ? parts
    : [{ offset: 0, elapsed: 0, length: Math.round(video.duration * 1000) }]) {
    if (p.videoOffset === null) continue;
    const a = Math.max(0, from - p.elapsed),
      b = Math.min(p.length, to - p.elapsed);
    if (a >= b) continue;
    // The server accepts only multiples of 12 s in each source. Include the sample containing the cursor.
    for (
      let local = Math.floor(a / unit) * unit;
      local < b && local + 1000 <= p.length;
      local += step
    ) {
      total++;
      const sample = musicSample(job, p, local / 1000);
      if (!cachedSample(sample)) starts.push(sample);
    }
  }
  job.plan = { key, total, pending: starts };
  return job.plan;
}
async function scanMusic(scope) {
  const job = music;
  if (!job || job.running) return;
  const batch = scope !== "single" && scope !== "retry";
  const { pending: starts, total } = musicPlan(job, scope);
  const reused = total - starts.length;
  if (batch) job.paused = null;
  job.running = scope;
  job.done = 0;
  job.total = starts.length;
  const status = $("musicStatus"),
    progress = $("scanProgress");
  progress.hidden = scope === "single" || !starts.length;
  progress.max = starts.length || 1;
  progress.value = 0;
  let consecutive = 0,
    lastError = "",
    errors = 0;
  updateMusic();
  try {
    for (const sample of starts) {
      if (music !== job || switching) return;
      if (job.stop) break;
      const { sourceId, local, ms, tracks, key } = sample;
      status.textContent = `Đang tìm tại ${time(ms)} · ${job.done + 1}/${starts.length}${reused ? " · Dùng lại " + fmt(reused) + " mẫu" : ""}${errors ? " · " + errors + " lỗi" : ""}`;
      if (!cachedSample(sample)) {
        try {
          const { track } = await api(
            "/music?id=" + encodeURIComponent(sourceId) + "&start=" + local,
            true,
          );
          if (music !== job) return;
          tracks[local] = track;
          job.plan = null;
          job.failed.delete(key);
          consecutive = 0;
          const files = sourceFiles.find((f) => f.id === sourceId)?.available;
          if (files && !files.includes("music.json")) files.push("music.json");
        } catch (error) {
          if (music !== job) return;
          job.failed.set(key, sample);
          lastError = error.message;
          errors++;
          consecutive++;
        }
        if (tracks[local]) {
          rebuildMusic();
          const lane = $("layers").querySelector(".songs");
          if (lane) lane.innerHTML = songLane();
          moveNeedle();
        }
      }
      progress.value = ++job.done;
      updateMusic();
      if (consecutive >= 3) break;
    }
    if (music !== job) return;
    if (batch && job.done < starts.length) job.paused = starts.slice(job.done);
    status.textContent = errors
      ? (job.paused ? "Đã tạm dừng" : "Đã xử lý " + job.done + " mốc") +
        " · " +
        errors +
        " lỗi. " +
        lastError
      : job.stop
        ? "Đã dừng quét · " + job.done + "/" + starts.length
        : scope === "single"
          ? (starts[0].tracks[starts[0].local]?.title ??
            "Không nhận diện được bài hát")
          : "Đã quét xong · " +
            fmt(job.done) +
            " mẫu mới" +
            (reused ? " · Dùng lại " + fmt(reused) + " mẫu" : "");
  } finally {
    job.running = null;
    job.stop = false;
    if (music === job) updateMusic();
  }
}
function openMusic() {
  $("scanScope").value =
    music.running || music.paused
      ? $("scanScope").value
      : statsRange
        ? "range"
        : cursorSeconds() > 0
          ? "cursor"
          : "all";
  $("music").showModal();
  updateMusic();
  saveRoute();
}
$("musicButton").onclick = openMusic;
function closeMusic() {
  $("music").close();
  saveRoute();
}
$("closeMusic").onclick = closeMusic;
$("music").oncancel = (e) => {
  e.preventDefault();
  closeMusic();
};
$("scanScope").onchange = $("scanStep").onchange = () => {
  music.paused = null;
  $("scanProgress").hidden = true;
  $("musicStatus").textContent = "";
  updateMusic();
};
$("identify").onclick = () => scanMusic("single");
$("retryMusic").onclick = () => scanMusic("retry");
$("scan").onclick = () => {
  if (music.running) {
    music.stop = true;
    updateMusic();
  } else scanMusic($("scanScope").value);
};
video.addEventListener("timeupdate", updateMusic);
video.addEventListener("durationchange", () => {
  if (music) rebuildMusic();
  updateMusic();
});

function updateMedia(media, rows) {
  setupMusic(media?.ready && !media.busy ? media.music : null);
  const active = state.active.includes(id);
  origin = parts.length ? 0 : rows.find((e) => e.type === "videoStart")?.ms || 0;
  playbackClock.textContent =
    fullAt(origin + (playingId === id ? timelineSeconds(video.currentTime) : 0) * 1000) +
    " (UTC+7)";
  busy = media?.busy;
  const signature = parts.length ? currentLive(id).videoIds.join("/") : "";
  const resume =
    playingId === id && signature !== playingSources
      ? { id, at: video.currentTime, play: !video.paused }
      : null;
  if (playingId && (playingId !== id || resume || !media?.ready)) {
    hls?.destroy();
    hls = null;
    video.pause();
    video.removeAttribute("src");
    video.load();
    playingId = null;
  }
  const quality = state.sessions.find((s) => s.id === id)?.quality;
  $("studio").hidden =
    ["none", "audio"].includes(quality) ||
    (!available.includes("video.mkv") && !active);
  if ($("studio").hidden) return;
  const base = "/media/" + id + "/";
  $("prepare").hidden = media.ready || active || busy;
  $("prepare").textContent = recordingDefaults.interval
    ? `Tạo bản phát và ảnh mỗi ${recordingDefaults.interval} giây`
    : "Tạo bản phát";
  $("playStatus").title = parts.length
    ? parts.length + " lần ghi cùng phòng"
    : "";
  $("player").hidden = !media.ready;
  $("edge").hidden = !active || (parts.length > 0 && parts.at(-1).videoOffset === null);
  $("playStatus").textContent = media.failed
    ? "Không tạo được bản phát"
    : media.ready
      ? active
        ? "Đang ghi · Phát trễ vài giây"
        : parts.length
          ? "Đã nối " + parts.length + " lần ghi"
          : "Phát lại"
      : active || busy
        ? "Đang chuẩn bị video…"
        : "Chưa có bản phát";
  if (media.ready && playingId !== id) {
    playingId = id;
    playingSources = signature;
    const source = parts.length ? "/live.m3u8?id=" + id : base + "play.m3u8";
    if (resume)
      video.addEventListener(
        "loadedmetadata",
        () => {
          if (playingId !== resume.id || playingSources !== signature) return;
          seek(timelineSeconds(resume.at));
          if (resume.play) video.play().catch(() => {});
        },
        { once: true },
      );
    if (Hls.isSupported()) {
      hls = new Hls({ maxBufferLength: 25 });
      hls.on(Hls.Events.ERROR, (_, data) => {
        if (data.fatal)
          $("playStatus").textContent =
            "Không phát được video. Bạn có thể tải MKV trong Tệp gốc.";
      });
      hls.loadSource(source);
      hls.attachMedia(video);
    } else video.src = source;
    video.defaultPlaybackRate = Number($("speed").value);
  }
}
$("prepare").onclick = async () => {
  $("prepare").disabled = true;
  try {
    const target = id;
    for (const p of parts.length ? parts.filter((p) => p.videoOffset !== null && !p.ready) : [{ id }])
      await api("/prepare?" + new URLSearchParams({ id: p.id, interval: recordingDefaults.interval }), true);
    if (id === target && !$("panel").hidden) await load(target);
  } catch {
    $("playStatus").textContent = "Không tạo được bản phát";
  } finally {
    $("prepare").disabled = false;
  }
};
function timelineSeconds(seconds) {
  const p = parts.findLast((part) =>
    part.videoOffset !== null && part.videoOffset <= seconds * 1000);
  return p ? seconds + (p.offset - p.videoOffset) / 1000 : seconds;
}
let journalCursor = null;
video.addEventListener("play", () => { journalCursor = null; });
let pendingSeek = null,
  journalSeconds = 0;
function cursorSeconds() {
  if (timelineMedia?.journal) return journalSeconds;
  if (journalCursor !== null) return journalCursor;
  return pendingSeek?.id === id ? pendingSeek.at : timelineSeconds(video.currentTime);
}
function revealTimelineTarget() {
  (timelineMedia?.journal ? $("timeline") : video).scrollIntoView({
    block: "nearest",
  });
}
function seek(sec) {
  if (!Number.isFinite(sec)) return;
  const part = partAt(sec * 1000);
  journalCursor = null;
  if (timelineMedia?.journal) {
    journalSeconds = Math.max(0, Math.min(sec, spanMs / 1000));
  } else if (part?.videoOffset === null) {
    video.pause();
    pendingSeek = null;
    journalCursor = Math.max(0, Math.min(sec, spanMs / 1000));
  } else if (!playingId) return;
  else if (!video.readyState || !Number.isFinite(video.duration)) {
    pendingSeek = { id: playingId, at: sec };
  } else {
    pendingSeek = null;
    const at = part ? sec - (part.offset - part.videoOffset) / 1000 : sec;
    video.currentTime = Math.max(0, Math.min(at, video.duration - 0.05));
  }
  if (timelineMedia) {
    moveNeedle();
    reveal(Math.min(spanMs, Math.max(0, sec * 1000)));
    saveRoute();
  }
}
function applyPendingSeek() {
  if (
    pendingSeek &&
    playingId === pendingSeek.id &&
    video.readyState &&
    Number.isFinite(video.duration)
  )
    seek(pendingSeek.at);
}
video.addEventListener("loadedmetadata", applyPendingSeek);
video.addEventListener("durationchange", applyPendingSeek);
$("events").onclick = (e) => {
  const person = e.target.closest("[data-person]");
  if (person) return showPerson(displayedPeople[Number(person.dataset.person)]);
  const button = e.target.closest(".stamp");
  if (button) {
    seek((Number(button.dataset.ms) - origin) / 1000);
    revealTimelineTarget();
  }
};
$("back").onclick = () => seek(timelineSeconds(Math.max(0, video.currentTime - 10)));
$("forward").onclick = () => seek(timelineSeconds(video.currentTime + 10));
$("speed").onchange = () => (video.playbackRate = Number($("speed").value));
$("edge").onclick = () => {
  seek(timelineSeconds(hls?.liveSyncPosition ?? video.duration - 3));
  video.play();
};
$("capture").onclick = () => {
  if (video.readyState < 2) {
    $("playStatus").textContent = "Hãy phát video trước khi chụp";
    return;
  }
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext("2d").drawImage(video, 0, 0);
  const link = document.createElement("a");
  link.href = canvas.toDataURL("image/jpeg", 0.94);
  link.download =
    id +
    "-" +
    new Date(wallTime(origin + timelineSeconds(video.currentTime) * 1000))
      .toISOString()
      .replaceAll(":", "-") +
    ".jpg";
  link.click();
};
let viewMode = "chapters",
  chapterKey = "";
function chapters() {
  const key = [id, segmentMinutes, spanMs, viewMode, parts.length].join("/");
  if (key === chapterKey) return;
  chapterKey = key;
  const list = viewMode === "sources" && parts.length ? parts : clips;
  const counts = list.map(() => 0);
  for (const e of allEvents) {
    const ms = e.ms - origin;
    if (ms < 0 || ms > spanMs) continue;
    const idx =
      viewMode === "sources"
        ? Math.max(0, parts.indexOf(partAt(ms)))
        : chapterIndex(ms);
    counts[idx]++;
  }
  $("chapters").innerHTML = list
    .map((p, i) => {
      const prev = list[i - 1];
      const gap = prev && p.elapsed - prev.elapsed - prev.length;
      return `<button data-ms="${p.offset}">
      <span>${String(i + 1).padStart(2, "0")}</span><div>${time(p.offset)} – ${time(p.offset + p.length)}
      <small>${clockAt(origin + p.offset)} · ${fmt(counts[i])} tương tác</small>
      ${gap > 0 ? '<small class="gap">Ngắt ' + time(gap) + "</small>" : ""}</div></button>`;
    })
    .join("");
  $("chapterTab").textContent = "Đoạn (" + clips.length + ")";
  $("sourceTab").textContent = "Lần ghi (" + (parts.length || 1) + ")";
  $("chapterTab").classList.toggle("active", viewMode === "chapters");
  $("sourceTab").classList.toggle("active", viewMode === "sources");
}
$("chapters").onclick = (e) => {
  const b = e.target.closest("[data-ms]");
  if (b) seek(Number(b.dataset.ms) / 1000);
};
$("chapterTab").onclick = () => {
  viewMode = "chapters";
  drawTimeline();
  saveRoute();
};
$("sourceTab").onclick = () => {
  viewMode = "sources";
  drawTimeline();
  saveRoute();
};
function updateChapter(ms) {
  const index =
    viewMode === "sources"
      ? Math.max(0, parts.indexOf(partAt(ms)))
      : chapterIndex(ms);
  const list = $("chapters");
  const next = list.children[Math.min(index, list.childElementCount - 1)];
  if (!next || next.classList.contains("current")) return;
  list.querySelector(".current")?.classList.remove("current");
  next.classList.add("current");
  list.scrollTop = next.offsetTop - list.offsetTop - 60;
}

const rail = $("rail");
let timelineMedia, spanMs, buckets, binMs;
function setupTimeline(media) {
  const quality = currentLive(id)?.quality;
  const journal = quality === "audio" || quality === "none";
  timelineMedia = journal
    ? { journal: true, frames: media?.frames ?? [], interval: 0 }
    : media?.ready && !$("studio").hidden
      ? media
      : null;
  $("timeline").classList.toggle("journal", journal);
  $("timeline").classList.toggle("hasPreviews", journal && !!media?.frames?.length);
  rail.setAttribute("aria-label", journal ? "Chọn mốc thời gian" : "Tua video");
  const lane = $("recordLaneName");
  const mode = journal ? quality : "video";
  if (lane.dataset.mode !== mode) {
    lane.dataset.mode = mode;
    lane.innerHTML =
      mode === "audio"
        ? icon("headphones") + "Âm thanh"
        : mode === "none"
          ? icon("database") + "Dữ liệu"
          : icon("video") + "Đoạn ghi";
    icons();
  }
  $("timeline").hidden = !timelineMedia;
  $("navigator").hidden = !timelineMedia;
  $("limitLabel").hidden = !timelineMedia;

  $("room").textContent = currentLive(id)?.roomId
    ? "Phòng " + currentLive(id).roomId
    : "Chi tiết phiên";
  chapterKey = "";
  if (rail.dataset.session !== id) {
    dragging = null;
    hoverX = null;
    $("guide").hidden = $("hoverTime").hidden = true;
    rail.classList.remove("dragging");
    $("zoom").value = 1;
    $("scroll").scrollLeft = 0;
    rail.dataset.session = id;
  }
}
// Media time is continuous in HLS. The visual axis includes missing footage.
let elapsedMs = 0,
  clips = [],
  gaps = [],
  allEvents = [],
  allRows = [];
function buildAxis() {
  let skipped = 0;
  gaps = [];
  for (const [i, p] of parts.entries()) {
    const prev = parts[i - 1];
    const gap = prev ? Math.max(0, p.start - prev.start - prev.length) : 0;
    if (gap)
      gaps.push({ start: p.offset + skipped, end: p.offset + skipped + gap });
    skipped += gap;
    p.elapsed = p.offset + skipped;
  }
}
function axisTime(ms) {
  const p = partAt(ms);
  return p ? p.elapsed + ms - p.offset : ms;
}
function mediaTime(axis) {
  if (!parts.length) return axis;
  const p = parts.findLast((p) => p.elapsed <= axis);
  if (!p || (p !== parts.at(-1) && axis >= p.elapsed + p.length)) return null;
  return p.offset + axis - p.elapsed;
}
function axisClock(axis) {
  return clockFormat.format(wallTime(origin) + axis);
}
function chapterIndex(ms) {
  const p = partAt(ms);
  if (!p)
    return Math.min(
      Math.max(0, clips.length - 1),
      Math.floor(ms / chapterMs()),
    );
  return (
    p.clipIndex +
    Math.floor(Math.min(p.length - 1, ms - p.offset) / chapterMs())
  );
}
function buildClips(length) {
  clips = [];
  for (const p of parts.length ? parts : [{ offset: 0, length, elapsed: 0 }]) {
    p.clipIndex = clips.length;
    for (let local = 0; local < p.length; local += chapterMs()) {
      clips.push({
        offset: p.offset + local,
        elapsed: p.elapsed + local,
        length: Math.min(chapterMs(), p.length - local),
        cut: local > 0,
      });
    }
  }
}
function recordingLane(width) {
  $("joinKey").hidden = !gaps.length;
  $("joinKey").textContent = gaps.length + " khoảng trống";
  const pct = (ms) => (100 * ms) / elapsedMs;
  const runs = [];
  for (const [i, p] of parts.entries()) {
    const last = runs.at(-1);
    if (last && p.elapsed === last.elapsed + last.length) {
      last.length += p.length;
      last.last = i + 1;
    } else runs.push({ ...p, first: i + 1, last: i + 1 });
  }
  if (!runs.length)
    runs.push({ elapsed: 0, length: spanMs, first: 1, last: 1 });
  const blocks = runs.map((r) => {
    const label =
      r.first === r.last ? "Lần " + r.first : "Lần " + r.first + "–" + r.last;
    return `<span class="run" style="left:${pct(r.elapsed)}%;width:${pct(r.length)}%">${viewMode === "sources" && (r.length * width) / elapsedMs > 68 ? label : ""}</span>`;
  });
  for (const [i, c] of clips.entries()) {
    const available = (width * c.length) / elapsedMs;
    const label =
      available >= 24 && viewMode === "chapters"
        ? (available > 72 ? "Đoạn " : "") + String(i + 1).padStart(2, "0")
        : "";
    blocks.push(
      `<span class="clipLabel${c.cut ? " cut" : ""}" style="left:${pct(c.elapsed)}%;width:${pct(c.length)}%">${label}</span>`,
    );
  }
  return `<div class="recordLane">${blocks.join("")}</div>`;
}

function drawTimeline() {
  if (!timelineMedia) return;
  const zoom = Number($("zoom").value);
  rail.style.width = zoom * 100 + "%";
  spanMs = Math.max(
    1000,
    !parts.length && !timelineMedia.journal &&
      Number.isFinite(video.duration) &&
      video.duration > 0
      ? video.duration * 1000
      : duration - origin,
  );
  elapsedMs = axisTime(spanMs);
  buildClips(spanMs);
  chapters();
  const width = rail.clientWidth || 500 * zoom;
  const pct = (ms) => (100 * ms) / elapsedMs;
  $("fit").querySelector("span").textContent = zoom + "×";
  $("zoomIn").disabled = zoom === Number($("zoom").max);
  $("zoomOut").disabled = zoom === 1;
  const steps = [
    1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 14400,
  ];
  const tick =
    (steps.find((step) => (step * 1000 * width) / elapsedMs >= 84) ??
      steps.at(-1)) * 1000;
  rail.style.setProperty("--tick", pct(tick / 5) + "%");
  let ruler = "";
  for (let ms = 0; ms < elapsedMs; ms += tick) {
    if (((elapsedMs - ms) * width) / elapsedMs < 65) break;
    ruler += `<span style="left:${pct(ms)}%">${axisClock(ms)}</span>`;
  }
  const { interval, frames } = timelineMedia;
  const selected = [];
  for (const f of frames) {
    const mediaMs = f.ms ?? parseInt(f.slice(6), 10) * interval * 1000;
    const ms = axisTime(mediaMs);
    const part = partAt(mediaMs);
    if (
      ms >= elapsedMs ||
      (selected.length &&
        selected.at(-1).part === part &&
        ms - selected.at(-1).ms < (48 * elapsedMs) / width)
    )
      continue;
    selected.push({
      ms,
      part,
      url: "/media/" + (f.id || id) + "/" + (f.file || f),
    });
  }
  const images = selected
    .map(({ ms, part, url }, i) => {
      const end = Math.min(
        selected[i + 1]?.ms ?? elapsedMs,
        part ? part.elapsed + part.length : elapsedMs,
      );
      return `<img loading="lazy" draggable="false" alt="" src="${url}" style="left:${pct(ms)}%;width:${pct(end - ms)}%">`;
    })
    .join("");
  const count = Math.max(
    1,
    Math.min(Math.ceil(elapsedMs / 1000), Math.floor(width / 5)),
  );
  binMs = elapsedMs / count;
  buckets = Array.from({ length: count }, () => [0, 0, 0, 0, 0, 0]);
  for (const e of allEvents) {
    const at = axisTime(e.ms - origin);
    const bin = buckets[at === elapsedMs ? count - 1 : Math.floor(at / binMs)];
    if (!bin) continue;
    const lane = ["chat", "like", "gift"].indexOf(e.type);
    if (lane === 2) {
      bin[4] += e.coins ?? 0;
      if (e.coins == null) bin[5] += e.repeatCount;
    }
    bin[lane < 0 ? 3 : lane] += lane === 1 ? (e.likes ?? 1) : 1;
  }
  const graphs = ["#62bbff", "#fb78a6", "#ffc56e", "#a79afa"].map(
    (color, index) => {
      const max = Math.max(1, ...buckets.map((bin) => bin[index]));
      return (
        `<div class="bars" style="color:${color}">` +
        buckets
          .map(
            (bin) =>
              `<i style="height:${bin[index] ? Math.max(9, (100 * bin[index]) / max) : 0}%"></i>`,
          )
          .join("") +
        "</div>"
      );
    },
  );
  $("layers").innerHTML = `<div class="ruler">${ruler}</div>
    ${recordingLane(width)}
    <div class="film">${images || "Không có ảnh"}</div>
    <div class="songs">${songLane()}</div>${graphs.join("")}`;
  for (const gap of gaps) {
    const blank = document.createElement("i");
    blank.className = "noVideo";
    blank.style.left = pct(gap.start) + "%";
    blank.style.width = pct(gap.end - gap.start) + "%";
    $("layers").append(blank);
  }
  syncScroll();
  paintRange();
  rail.setAttribute("aria-valuemax", spanMs / 1000);
  moveNeedle();
}
let dragging = null,
  hoverX = null,
  animation = 0;
const viewport = $("scroll");
let rangeMode = false,
  selecting = false,
  anchor = 0,
  draftRange = null,
  statsRange = null;
let statsStart = 0,
  statsSpan = 0;
function pointerAxis(x) {
  const rect = rail.getBoundingClientRect();
  return Math.max(0, Math.min(1, (x - rect.left) / rect.width)) * elapsedMs;
}
function rangeModeOn(value) {
  rangeMode = value;
  $("rangeMode").setAttribute("aria-pressed", String(value));
  rail.classList.toggle("rangeMode", value);
}
// Prefix sums let both drag handles move without scanning the live on each pointer event.
let interactionIndex = [];
function indexInteractions() {
  let chats = 0,
    coins = 0,
    unknown = 0;
  interactionIndex = allEvents.map((e) => {
    if (e.type === "chat") chats++;
    if (e.type === "gift") {
      if (e.coins == null) unknown += e.repeatCount;
      else coins += e.coins;
    }
    return { at: axisTime(e.ms - origin), chats, coins, unknown };
  });
}
function totalsBefore(at) {
  let lo = 0,
    hi = interactionIndex.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (interactionIndex[mid].at < at) lo = mid + 1;
    else hi = mid;
  }
  return { events: lo, ...interactionIndex[lo - 1] };
}
const minuteFormat = new Intl.NumberFormat("vi-VN", {
  maximumFractionDigits: 1,
});
function paintRange() {
  const region = draftRange || statsRange;
  $("region").hidden = !region;
  $("rangeSummary").hidden = !region && !rangeMode;
  $("rangeHint").hidden = !!region;
  $("rangeTotals").hidden = !region;
  $("clearRange").hidden = !region;
  if (!region) return;
  const [from, to] = region;
  const missing = gaps.reduce(
    (n, g) => n + Math.max(0, Math.min(to, g.end) - Math.max(from, g.start)),
    0,
  );
  $("region").style.left = (100 * from) / elapsedMs + "%";
  $("region").style.width = (100 * (to - from)) / elapsedMs + "%";
  const minutes = Math.max(0, to - from - missing) / 60000;
  const start = totalsBefore(from),
    end = totalsBefore(to);
  setText(
    $("rangeLabel"),
    (minutes > 0 && minutes < 0.05 ? "< 0,1" : minuteFormat.format(minutes)) +
      " phút",
  );
  $("rangeLabel").title = timelineMedia.journal
    ? "Thời lượng ghi"
    : "Thời lượng có video";
  setText($("rangeEvents"), fmt(end.events - start.events) + " tương tác");
  setText(
    $("rangeChats"),
    fmt((end.chats ?? 0) - (start.chats ?? 0)) + " bình luận",
  );
  setText(
    $("rangeCoins"),
    coinText(
      (end.coins ?? 0) - (start.coins ?? 0),
      (end.unknown ?? 0) - (start.unknown ?? 0),
    ),
  );
}
function commitRange(range) {
  draftRange = null;
  statsRange = range && range[1] - range[0] >= 1 ? range.map(Math.round) : null;
  rangeModeOn(false);
  paintRange();
  period = statsRange ? "range" : "all";
  if (statsRange) $("limitFeed").checked = false;
  $("events").scrollTop = 0;
  shown = 80;
  render(allRows);
  saveRoute();
}
$("rangeMode").onclick = () => {
  rangeModeOn(!rangeMode);
  paintRange();
};
$("clearRange").onclick = () => commitRange(null);
rail.addEventListener("keydown", (e) => {
  if (e.key === "Escape") commitRange(null);
});
const scrollBar = $("xScroll"),
  scrollThumb = $("xThumb");
function syncScroll() {
  const max = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
  const width = Math.min(
    scrollBar.clientWidth,
    Math.max(
      30,
      (scrollBar.clientWidth * viewport.clientWidth) /
        (viewport.scrollWidth || 1),
    ),
  );
  scrollThumb.style.width = width + "px";
  scrollThumb.style.left =
    (max ? (viewport.scrollLeft / max) * (scrollBar.clientWidth - width) : 0) +
    "px";
  scrollBar.setAttribute("aria-valuemax", max);
  scrollBar.setAttribute("aria-valuenow", Math.round(viewport.scrollLeft));
}
let scrollGrab = 0;
function dragScrollbar(e) {
  if (!scrollBar.hasPointerCapture(e.pointerId)) return;
  const width = scrollBar.clientWidth - scrollThumb.offsetWidth;
  if (width <= 0) return;
  viewport.scrollLeft =
    ((e.clientX - scrollBar.getBoundingClientRect().left - scrollGrab) /
      width) *
    (viewport.scrollWidth - viewport.clientWidth);
}
scrollBar.onpointerdown = (e) => {
  if (e.button !== 0) return;
  scrollGrab =
    e.target === scrollThumb
      ? e.clientX - scrollThumb.getBoundingClientRect().left
      : scrollThumb.offsetWidth / 2;
  scrollBar.setPointerCapture(e.pointerId);
  dragScrollbar(e);
};
scrollBar.onpointermove = dragScrollbar;
scrollBar.onkeydown = (e) => {
  const delta = {
    ArrowLeft: -60,
    ArrowRight: 60,
    Home: -viewport.scrollWidth,
    End: viewport.scrollWidth,
    PageDown: viewport.clientWidth,
    PageUp: -viewport.clientWidth,
  }[e.key];
  if (delta !== undefined) {
    e.preventDefault();
    viewport.scrollLeft += delta;
  }
};

function inspect(ms) {
  const index = Math.min(buckets.length - 1, Math.floor(axisTime(ms) / binMs));
  const [chat, likes, gift, other, coins, unknown] = buckets[index];
  const song = songAt(ms);
  const chapter = chapterIndex(Math.min(ms, spanMs - 1)) + 1;
  const source = Math.max(1, parts.indexOf(partAt(ms)) + 1);
  const html =
    `<strong>Đoạn ${chapter} · Lần ghi ${source}</strong>
    <time>${axisClock(index * binMs)} – ${axisClock((index + 1) * binMs)}</time>
    <span>${fmt(chat)} bình luận</span><span>${fmt(likes)} tim</span>
    <span>${fmt(gift)} lượt quà · ${coinText(coins, unknown)}</span><span>${fmt(other)} khác</span>` +
    (song
      ? '<span class="timelineSong">' + esc(songText(song)) + "</span>"
      : "");
  if ($("inspect").dataset.key !== html) {
    $("inspect").dataset.key = html;
    $("inspect").innerHTML = html;
  }
}
function reveal(ms, center = false) {
  const x = (rail.clientWidth * axisTime(ms)) / elapsedMs;
  const left = viewport.scrollLeft,
    w = viewport.clientWidth;
  if (center || x < left || x > left + w - 1)
    viewport.scrollLeft = x - w * (center ? 0.5 : 0.16);
}
function paint(ms) {
  const fraction = Math.min(1, Math.max(0, axisTime(ms) / elapsedMs));
  $("needle").style.left =
    "clamp(1px," + fraction * 100 + "%,calc(100% - 1px))";
  const text = time(ms);
  setText($("position"), text + " / " + time(spanMs));
  rail.setAttribute("aria-valuenow", Math.round(ms) / 1000);
  rail.setAttribute("aria-valuetext", text);
  if (hoverX === null) inspect(ms);
}
function moveNeedle() {
  if (!timelineMedia || dragging !== null) return;
  const ms = Math.min(cursorSeconds() * 1000, spanMs);
  updateChapter(ms);
  if ($("limitFeed").checked && feedIndex !== chapterIndex(ms))
    $("limitFeed").onchange();
  paint(ms);
  if (!video.paused && hoverX === null) reveal(ms);
}
function animateNeedle() {
  if (!timelineMedia || video.paused) return;
  if (dragging === null && !video.seeking) {
    const x =
      (axisTime(timelineSeconds(video.currentTime) * 1000) / elapsedMs) * rail.clientWidth;
    $("needle").style.left =
      Math.max(1, Math.min(rail.clientWidth - 1, x)) + "px";
  }
  animation = requestAnimationFrame(animateNeedle);
}
video.addEventListener("playing", () => {
  cancelAnimationFrame(animation);
  animateNeedle();
});
function preview(clientX) {
  if (!timelineMedia) return;
  hoverX = clientX;
  const rect = rail.getBoundingClientRect();
  if (!rect.width) return 0;
  const x = Math.min(rect.width, Math.max(0, clientX - rect.left));
  const axis = (x / rect.width) * elapsedMs;
  const ms = mediaTime(axis);
  const gap = gaps.find((g) => axis >= g.start && axis < g.end);
  if (dragging !== null && selecting) {
    draftRange = [Math.min(anchor, axis), Math.max(anchor, axis)];
    paintRange();
  } else if (dragging !== null && ms !== null) paint(ms);
  $("guide").hidden = dragging !== null && !selecting && ms !== null;
  $("guide").style.left = x + "px";
  const tip = $("hoverTime");
  tip.hidden = false;
  const track = ms === null ? null : songAt(ms);
  tip.style.maxWidth = Math.max(1, viewport.clientWidth - 6) + "px";
  tip.textContent =
    axisClock(axis) +
    (gap
      ? " · Trống " + time(gap.end - gap.start)
      : track
        ? " · " + songText(track)
        : "");
  const half = tip.offsetWidth / 2 + 2;
  tip.style.left =
    Math.min(
      viewport.scrollLeft + viewport.clientWidth - half,
      Math.max(viewport.scrollLeft + half, x),
    ) + "px";
  if (gap) {
    $("inspect").dataset.key = "";
    $("inspect").textContent =
      "Không có video · " + axisClock(gap.start) + " – " + axisClock(gap.end);
  } else if (ms !== null) inspect(ms);
  return ms;
}
function clearPreview() {
  hoverX = null;
  $("guide").hidden = $("hoverTime").hidden = true;
  moveNeedle();
}
rail.onpointerdown = (e) => {
  if (!e.isPrimary || e.button !== 0 || dragging !== null) return;
  dragging = e.pointerId;
  rail.setPointerCapture(dragging);
  selecting = rangeMode || e.shiftKey;
  anchor = pointerAxis(e.clientX);
  rail.classList.add("dragging");
  preview(e.clientX);
};
rail.onpointermove = (e) => {
  if (e.isPrimary && (dragging === null || dragging === e.pointerId))
    preview(e.clientX);
};
rail.onpointerup = (e) => {
  if (e.pointerId !== dragging) return;
  const ms = preview(e.clientX);
  dragging = null;
  rail.classList.remove("dragging");
  if (selecting) commitRange(draftRange);
  else if (ms != null) seek(ms / 1000);
  selecting = false;
  clearPreview();
};
rail.onlostpointercapture = rail.onpointercancel = (e) => {
  if (e.pointerId !== dragging) return;
  dragging = null;
  draftRange = null;
  selecting = false;
  paintRange();
  rail.classList.remove("dragging");
  clearPreview();
};
rail.onpointerleave = () => {
  if (dragging === null) clearPreview();
};
viewport.onscroll = () => {
  syncScroll();
  if (hoverX !== null) preview(hoverX);
};
rail.onkeydown = (e) => {
  const step = e.shiftKey ? 10 : 1;
  const target = {
    ArrowLeft: cursorSeconds() - step,
    ArrowRight: cursorSeconds() + step,
    ArrowDown: cursorSeconds() - step,
    ArrowUp: cursorSeconds() + step,
    Home: 0,
    End: spanMs / 1000,
  }[e.key];
  if (target !== undefined) {
    e.preventDefault();
    clearPreview();
    seek(target);
  }
};
function zoomTo(level) {
  $("zoom").value = level;
  drawTimeline();
  reveal(cursorSeconds() * 1000, true);
  saveRoute();
}
$("zoom").oninput = () => zoomTo($("zoom").value);
$("zoomIn").onclick = () => zoomTo(Number($("zoom").value) + 1);
$("zoomOut").onclick = () => zoomTo(Number($("zoom").value) - 1);
$("fit").onclick = () => zoomTo(1);
video.addEventListener("timeupdate", () => {
  moveNeedle();
  if (
    timelineMedia &&
    video.readyState &&
    Math.floor(cursorSeconds()) !== lastSavedSecond
  )
    saveRoute();
});
for (const event of ["seeking", "seeked", "pause"])
  video.addEventListener(event, () => {
    if (!timelineMedia || !video.readyState || switching) return;
    if (event !== "pause") reveal(timelineSeconds(video.currentTime) * 1000);
    moveNeedle();
    saveRoute();
  });
video.addEventListener("durationchange", drawTimeline);
new ResizeObserver(() => {
  if (!timelineMedia) return;
  drawTimeline();
  reveal(cursorSeconds() * 1000);
}).observe(viewport);

// Page changes get a history entry. Scrubbing, zoom and filters update it in place.
let routing = false,
  routeVersion = 0,
  lastSavedSecond = -1;
function saveRoute(push = false) {
  if (routing || switching) return;
  const params = new URLSearchParams();
  const put = (key, value, initial = "") => {
    if (value !== initial) params.set(key, value);
  };
  put("user", channelFilter);
  put("q", $("lookup").value);
  put("kind", $("kind").value, "all");
  put("order", $("order").value, "new");
  put("cq", $("channelLookup").value);
  put("cstate", channelState, "all");
  put("scope", $("channelScope").value, "saved");
  put("csort", $("channelSort").value, "default");
  put("cnode", channelNode);
  put("node", libraryNode);
  for (const key of channelTags) params.append("tag", key);
  if (untagged) params.set("untagged", "1");
  if (channelTags.size > 1) put("tagmatch", tagMatch, "any");
  const settings = !$("settingsPage").hidden;
  const recordings = !$("recordingsPage").hidden;
  if (settings) params.set("page", "settings");
  if (recordings) params.set("page", "recordings");
  const stats = !$("statsPage").hidden;
  if (stats) {
    params.set("page", "stats");
    put("channel", statsUser);
    put("days", String(statsDays), "0");
    put("smetric", statsMetric, "coins");
    put("sview", statsView, "channel");
    put("seg", marketSegment);
    put("ssort", marketSort, "averageViewers");
    if (marketAsc) params.set("sasc", "1");
  }
  const reviewing = !$("panel").hidden && id;
  if (reviewing) {
    params.set("live", id);
    put("view", viewMode, "chapters");
    put("search", $("search").value);
    put("filter", $("filter").value);
    put("metric", $("metric").value, "0");
    put("trendStep", $("trendStep").value, "0");
    put("period", period, statsRange ? "range" : "all");
    if (timelineMedia) {
      put("zoom", $("zoom").value, "1");
      if ($("limitFeed").checked) params.set("segment", "1");
      if (statsRange) params.set("range", statsRange.join("-"));
      if ($("music").open) params.set("music", "1");
      const at = cursorSeconds();
      if (at > 0) params.set("t", String(Math.round(at * 1000) / 1000));
      lastSavedSecond = Math.floor(at);
    }
  }
  document.title =
    (settings ? "Cài đặt" : reviewing ? "@" + name(id) : recordings ? "Đã ghi" : stats ? "Thống kê" + (statsUser ? " @" + statsUser : "") : "Kênh") + " · LiveRecorder";
  const url = location.pathname + (params.size ? "?" + params : "");
  if (url !== location.pathname + location.search)
    window.history[push ? "pushState" : "replaceState"](null, "", url);
}
function readSelect(field, params) {
  const el = $(field);
  el.value = params.get(field) ?? el.options[0].value;
  if (el.selectedIndex === -1) el.selectedIndex = 0;
}
async function restoreRoute() {
  const version = ++routeVersion;
  routing = true;
  modal.close();
  $("music").close();
  const params = new URLSearchParams(location.search);
  channelFilter = params.get("user") || "";
  $("lookup").value = params.get("q") || "";
  for (const field of ["kind", "order"]) readSelect(field, params);
  $("channelLookup").value = params.get("cq") || "";
  channelState = Object.hasOwn(channelStates, params.get("cstate")) ? params.get("cstate") : "all";
  channelNode = params.get("cnode") || "";
  libraryNode = params.get("node") || "";
  channelTags.clear();
  for (const key of params.getAll("tag")) if (key) channelTags.add(key);
  untagged = params.get("untagged") === "1" && !channelTags.size;
  tagMatch = params.get("tagmatch") === "all" ? "all" : "any";
  $("channelScope").value = params.get("scope") || "saved";
  $("channelSort").value = params.get("csort") || "default";
  for (const field of ["channelScope", "channelSort"])
    if ($(field).selectedIndex === -1) $(field).selectedIndex = 0;
  if (params.get("page") === "stats") {
    statsUser = (params.get("channel") || statsUser).toLowerCase();
    const days = Number(params.get("days") || 0);
    statsDays = statsDayOptions.includes(days) ? days : 0;
    statsMetric = Object.hasOwn(statsMetrics, params.get("smetric")) ? params.get("smetric") : "coins";
    statsView = params.get("sview") === "market" ? "market" : "channel";
    marketSegment = params.get("seg") || "";
    marketSort = marketColumns.some((c) => c.key === params.get("ssort")) ? params.get("ssort") : "averageViewers";
    marketAsc = params.get("sasc") === "1";
  }
  const key = params.get("live");
  const target =
    key === demo
      ? demo
      : state.sessions.find((s) => sourcesOf(s).some((p) => p.id === key))?.id;
  if (target) {
    await selectSession(target, params);
    if (version !== routeVersion || $("panel").hidden) {
      if (version === routeVersion) routing = false;
      return;
    }
    if (!$("panel").hidden && timelineMedia) {
      $("zoom").value = String(
        Math.min(24, Math.max(1, parseInt(params.get("zoom"), 10) || 1)),
      );
      drawTimeline();
      const range = params.get("range")?.split("-").map(Number);
      if (
        range?.length === 2 &&
        range[0] >= 0 &&
        range[1] > range[0] &&
        range[1] <= elapsedMs + 1
      ) {
        commitRange(range);
        if (params.get("segment") === "1") {
          $("limitFeed").checked = true;
          feed();
        }
      }
      const at = Number(params.get("t"));
      if (Number.isFinite(at) && at > 0) seek(at);
      if (params.has("music") && music) openMusic();
    }
    if (params.has("period")) changePeriod(params.get("period"));
  } else {
    showPage(params.get("page") || "channels");
    if (key)
      $("warning").textContent = "Không tìm thấy phiên. Kiểm tra ổ lưu trữ.";
  }
  routing = false;
  saveRoute();
}
window.addEventListener("popstate", restoreRoute);
window.addEventListener("pagehide", () => saveRoute());
for (const field of [
  "lookup",
  "kind",
  "order",
  "filter",
  "search",
  "limitFeed",
  "metric",
  "trendStep",
])
  $(field).addEventListener("input", () => saveRoute());

const initialKey = new URLSearchParams(location.search).get("live");
if (initialKey) showLoadingDesk(initialKey);
await refresh();
await restoreRoute();
setInterval(refresh, 4000);
