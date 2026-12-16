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
  const roles = [
    [p.anchor, "Chủ phòng"],
    [p.moderator, "Quản trị viên"],
    [p.subscriber, "Đăng ký"],
    [p.follower, "Theo dõi chủ phòng"],
    [p.mutual, "Theo dõi lẫn nhau"],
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
    ["Huy hiệu", p.badgeCount],
    ["Câu lạc bộ", p.fanClub],
    ["Cấp fan", p.fanLevel],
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
      row.gift ||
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
        const text =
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
      sends = 0;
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
        else coins += e.coins;
      }
    }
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
    ownerAvatar(name(id)) + ownerLabel(name(id)) +
    icon("chevron-down") +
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
  $("cards").innerHTML = [peak, t, counts.chat || 0, counts.gift || 0]
    .map((n, i) => {
      const a = current.values[i].slice(-18);
      return (
        '<article style="--c:' +
        colors[i] +
        '"><div class="line"><span class="icon">' +
        icon(["users", "heart", "message-circle", "gift"][i]) +
        "</span>" +
        [
          "Đỉnh người xem",
          statsRange ? "Tim trong vùng" : "Tổng lượt tim",
          "Bình luận",
          "Lượt tặng quà",
        ][i] +
        '</div><div class="value">' +
        fmt(n) +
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
function list(el) {
  el.innerHTML = "";
  for (const k of [...state.ids, demo]) {
    const b = document.createElement("button");
    b.innerHTML =
      "@" +
      esc(name(k)) +
      "<small>" +
      (k === demo
        ? "Dữ liệu mẫu"
        : stamp(state.sessions.find((s) => s.id === k))) +
      "</small>";
    b.onclick = () => {
      modal.close();
      $("search").value = $("filter").value = "";
      shown = 80;
      selectSession(k);
    };
    el.append(b);
  }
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
$("choose").onclick = () => {
  openBox("Chọn phiên ghi", "");
  list($("body"));
};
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
};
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
function channelChoiceLabel(user) {
  const label = displayName(user);
  return `<span>@${esc(user)}</span>${label ? `<small><bdi>${esc(label)}</bdi></small>` : ""}`;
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
    if (!$("library").hidden) library();
    for (const el of document.querySelectorAll("[data-channel] .accountName")) {
      if (el.parentElement.dataset.channel !== user) continue;
      el.innerHTML = channelChoiceLabel(user);
      el.dispatchEvent(new Event("profilechange", { bubbles: true }));
    }
  } catch {
    // Keep the handle available when TikTok cannot resolve the account.
  }
}
function ownerAvatar(user) {
  const photo = ownerPhoto(user.toLowerCase());
  const img = photo
    ? `<img loading="lazy" alt="" referrerpolicy="no-referrer" src="${esc(photo).replaceAll('"', "&quot;")}">`
    : "";
  return `<b class="owner" aria-hidden="true">${esc(user[0].toUpperCase())}${img}</b>`;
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

function deadlineText(s) {
  const end = state.deadlines?.[s.activeId || s.id];
  return end ? "Dừng lúc " + localTime(end) : "";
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
  none: "Chỉ dữ liệu", audio: "Âm thanh", best: "FULL_HD",
  hd: "HD", sd: "SD1", low: "SD2",
};
const recordingDefaults = { quality: "best", adaptive: false, interval: 30, previewMinutes: 10 };
const hasVideo = (quality) => !["audio", "none"].includes(quality);
function channelConfig(user) {
  const channels = state.recordingSettings?.channels;
  const key = user?.toLowerCase();
  return key && channels && Object.hasOwn(channels, key)
    ? { ...recordingDefaults, ...channels[key] } : recordingDefaults;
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
      <div class="facts">${icon("layers-3")}${type} ${icon("users")}Đỉnh ${fmt(s.viewers)}
        <small>${bytes(storageSize(s))}</small></div>
      ${s.roomId ? `<small class="roomNumber">Phòng ${esc(s.roomId)}</small>` : ""}
      ${joined ? `<small>Đã nối ${recordings.length} lần ghi</small>
        <div class="ribbon">${recordings.map((r, i) => `<i style="flex:${r.playMs || r.ms || 1}" title="Lần ${i + 1} · ${time(r.playMs || r.ms)}"></i>`).join("")}</div>` : ""}
    </div>
    <div class="cardActions"><button class="replay" data-open="${s.id}">${icon("play")}${title}</button>
      <button class="trash" data-remove="${s.id}" aria-label="Xóa phiên @${user}">${icon("trash-2")}</button></div>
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
const savedChannels = () => channelSet("savedChannels");
const pinnedChannels = () => channelSet("pinnedChannels");

function channelOrder(pins, saved, plans, recent = []) {
  return [...new Set([...pins, ...saved, ...plans, ...recent])];
}

function pinButton(user, pinned) {
  const label = pinned ? "Bỏ ghim" : "Ghim lên đầu";
  return `<button type="button" class="pinChannel" data-pin="${user}"
    title="${label}" aria-label="${label} @${user}" aria-pressed="${pinned}">${icon("pin")}</button>`;
}

function togglePin(user, container) {
  const pins = pinnedChannels();
  if (!pins.delete(user)) pins.add(user);
  try {
    localStorage.setItem("pinnedChannels", JSON.stringify([...pins]));
  } catch {
    const message = modal.open ? $("channelMessage") : $("warning");
    message.textContent = "Không thể lưu trạng thái ghim trên trình duyệt này.";
    return;
  }
  library();
  container.querySelector(`[data-pin="${user}"]`)?.focus();
}
const pendingActions = new Map();
const channelErrors = new Map();
function channelHTML(item) {
  const { id: key, session, recording, plan, pinned, count, pending, error } = item;
  const auto = plan?.mode === "auto";
  const disabled = pending || state.recorderOnline === false ? "disabled" : "";
  const configure = recording ? "Xem cấu hình ghi" : auto ? "Cấu hình tự ghi" : "Cấu hình ghi";
  const settings = recording || !plan || auto
    ? `<button class="settings" data-configure="${key}" title="${configure} @${key}" aria-label="${configure} @${key}" ${pending ? "disabled" : ""}>${icon("sliders-horizontal")}</button>` : "";
  const status = recording ? badge(session)
    : plan ? `<em class="scheduled">${icon(auto ? "repeat" : "calendar-clock")}${auto ? "Tự động" : "Hẹn giờ"}</em>`
    : session ? '<em class="recent">Phiên gần nhất</em>' : '<em class="idle">Chưa ghi</em>';
  const defaults = item.defaults;
  const capture = defaults.quality === "none" && defaults.previewMinutes
    ? `Kiểm tra ảnh mỗi ${defaults.previewMinutes} phút`
    : !hasVideo(defaults.quality) ? "Chỉ chụp ảnh bìa"
    : defaults.interval ? `Ảnh mỗi ${defaults.interval} giây` : "Tắt chụp ảnh";
  let details = "";
  if (plan) {
    const quality = qualityNames[plan.quality] || "Video";
    const statusText = !auto && plan.start > Date.now()
      ? "Từ " + localTime(plan.start)
      : plan.status === "retry" ? "Chờ lượt thử lại"
      : plan.status === "checking" ? "Đang kiểm tra" : "Chờ LIVE";
    details = recording ? "" : `<div class="cardLine">${icon("clock-3")}${statusText}</div>
      ${plan.end ? `<small>Đến ${localTime(plan.end)}</small>` : ""}`;
    details += `<div class="cardLine">${recording ? icon("repeat") + "Tự động · " : icon("sliders-horizontal")}<span>${quality}</span></div>`;
  } else if (!recording) {
    details = session
      ? `<div class="cardLine">${icon("calendar-days")}${stamp(session)}</div>
         <div class="cardLine">${icon("layers-3")}${count} phiên live</div>`
      : `<div class="cardLine">${icon(recordingType(null, defaults)[0])}${qualityNames[defaults.quality]}</div>
         <div class="cardLine">${icon("camera")}${capture}</div>`;
  }
  if (recording) {
    if (!plan) details = `<div class="cardLine">${icon("calendar-days")}${stamp(session)}</div>`;
    details = liveFacts(session) + details +
      `<small class="deadline">${deadlineText(session)}</small>`;
  }
  const cancel = auto ? "Tắt tự ghi" : "Hủy lịch";
  const actions = [];
  if (recording) {
    actions.push(`<button class="end" data-stop="${session.id}" ${session.status === "saving" ? "disabled" : ""}>${icon("square")}Dừng</button>`);
    if (!plan) actions.push(`<button data-open="${session.id}">${icon("eye")}Xem phiên</button>`);
  } else if (plan && session) {
    actions.push(`<button data-open="${session.id}">${icon("history")}Phiên gần nhất</button>`);
  }
  if (plan) {
    actions.push(`<button data-cancel="${key}" aria-label="${cancel} @${key}" ${disabled}>${pending ? "Đang xử lý…" : cancel}</button>`);
  } else if (!recording) {
    const start = state.recorderOnline === false ? "Bộ ghi tắt" : pending === "now" ? "Đang bật…" : "Ghi ngay";
    actions.push(`<button data-start="${key}" aria-label="${start} @${key}" ${disabled}>${icon("circle-dot")}${start}</button>
      <button data-auto="${key}" aria-label="Tự động ghi @${key} khi LIVE" ${disabled}>${icon("repeat")}${pending === "auto" ? "Đang bật…" : "Tự động"}</button>
      <button data-timer="${key}" aria-label="Hẹn giờ ghi @${key}" ${disabled}>${icon("calendar-clock")}Hẹn giờ</button>`);
  }
  const card = document.createElement("article");
  card.className = "mediaCard" + (recording ? " channel" : "");
  card.dataset.layout = item.layout;
  card.setAttribute("aria-busy", String(!!pending));
  card.innerHTML = `
    ${cardHeader(key, settings + pinButton(key, pinned), session)}
    ${cardPreview(session, status, item.recordingType)}
    <div class="cardDetails">${details}${error ? `<small role="alert">${esc(error)}</small>` : ""}</div>
    <div class="cardActions">${actions.join("")}</div>`;
  return card;
}
function renderFavorites(users) {
  const plans = new Map((state.plans || []).map((p) => [p.name.toLowerCase(), p]));
  const pins = pinnedChannels();
  const active = new Map(state.active.map((id) => [name(id).toLowerCase(), currentLive(id)]));
  const latest = new Map();
  for (const s of state.sessions) {
    const key = name(s.id).toLowerCase();
    if (!latest.has(key)) latest.set(key, s);
  }
  const keys = channelOrder(pins, savedChannels(), plans.keys(), active.keys());
  $("favoriteCount").textContent = keys.length;
  const items = keys.map((id) => {
    if (!active.has(id)) void fetchAccount(id);
    const session = active.get(id) || latest.get(id);
    const recording = !!active.get(id);
    const item = {
      defaults: channelConfig(id),
      recordingType: recordingType(session, recording ? null : plans.get(id)),
      id, recording, plan: plans.get(id), pinned: pins.has(id), count: users.get(id) || 0,
      pending: pendingActions.get(id), error: channelErrors.get(id),
    };
    // Ticks and live thumbnails update in place, preserving focus and decoded photos.
    const layout = JSON.stringify([item, displayName(id), ownerPhoto(id), state.recorderOnline,
      recording ? [session.id, session.status, session.quality, deadlineText(session)] : session?.id,
      !recording && session?.thumb, session?.started]);
    return { ...item, session, layout };
  });
  syncRows($("favoriteGrid"), items, channelHTML, updateChannel);
  $("noChannels").hidden = !!items.length;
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

function renderChannelLists() {
  const list = $("channelLists");
  if (!modal.open || !list) return;
  const saved = savedChannels();
  const pins = pinnedChannels();
  const users = channelOrder(pins, saved,
    (state.plans || []).map((plan) => plan.name.toLowerCase()),
    state.ids.map((id) => name(id).toLowerCase()),
  );
  const rows = users.map((user) => {
    const remove = saved.has(user);
    const action = remove ? "Bỏ lưu" : "Lưu";
    return `<section>
      ${ownerAvatar(user)}
      <div>${ownerLabel(user)}</div>
      ${pinButton(user, pins.has(user))}
      <button class="border" ${remove ? "data-forget" : "data-save"}="${user}"
        aria-label="${action} @${user}">${action}</button>
    </section>`;
  }).join("");
  const html = users.length ? `<h3>Kênh <em>${users.length}</em></h3>${rows}` : "";
  if (list.dataset.key !== html) {
    list.dataset.key = html;
    list.innerHTML = html;
    icons();
  }
}
$("manageChannels").onclick = () => {
  openBox("Quản lý kênh", $("channelTemplate").innerHTML);
  $("heading").insertAdjacentHTML("afterbegin", icon("bookmark"));
  icons();
  const input = $("newChannels");
  const message = $("channelMessage");
  function notify(text, error = false) {
    message.textContent = text;
    message.classList.toggle("error", error);
  }
  function persist(saved, text) {
    try {
      localStorage.setItem("savedChannels", JSON.stringify([...saved]));
    } catch {
      notify("Không thể lưu danh sách trên trình duyệt này.", true);
      return false;
    }
    notify(text);
    library();
    return true;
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
    const before = saved.size;
    for (const key of selected.keys()) saved.add(key);
    const count = saved.size - before;
    if (!count) return notify("Các kênh này đã được lưu.");
    if (persist(saved, `Đã lưu thêm ${count} kênh.`)) input.value = "";
  };
  $("channelLists").onclick = (e) => {
    const { save, forget, pin } = e.target.closest("button")?.dataset || {};
    if (pin) return togglePin(pin, $("channelLists"));
    if (!save && !forget) return;
    const saved = savedChannels();
    if (save) saved.add(save);
    else saved.delete(forget);
    persist(saved, save ? "Đã lưu @" + save : "Đã bỏ lưu @" + forget);
  };
  renderChannelLists();
};
$("bookmarks").onclick = async (event) => {
  const button = event.target.closest("button");
  if (!button || button.disabled) return;
  const { configure, timer, cancel, auto, start, pin } = button.dataset;
  if (pin) return togglePin(pin, $("favoriteGrid"));
  if (configure) {
    const active = state.active.find((id) => name(id).toLowerCase() === configure);
    if (active) {
      const session = currentLive(active);
      const config = state.recordingConfigs?.[session.activeId || active];
      if (!config) return openBox("Cấu hình ghi", "<p>Chưa tải được cấu hình của lần ghi này.</p>");
      return openRecorder(configure, config.mode, config, true);
    }
    const plan = state.plans?.find((p) => p.name.toLowerCase() === configure && p.mode === "auto");
    return openRecorder(configure, plan ? "auto" : "now", plan);
  }
  if (timer) return openRecorder(timer, "timer");
  const key = cancel || auto || start;
  if (!key || pendingActions.has(key)) return;
  const action = cancel ? "cancel" : auto ? "auto" : "now";
  pendingActions.set(key, action);
  channelErrors.delete(key);
  library();
  try {
    const config = channelConfig(key);
    if (!cancel && config.adaptive && !state.supportsAdaptive)
      throw Error(adaptiveUnavailable);
    const path = cancel ? "/cancel?id=" + encodeURIComponent(key)
      : "/start?" + new URLSearchParams({ name: key, when: action, ...config });
    const result = await api(path, true);
    if (result.warning) channelErrors.set(key, result.warning);
    await refresh();
  } catch (err) {
    channelErrors.set(key, err.message);
  } finally {
    pendingActions.delete(key);
    library();
  }
};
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
  renderChannelLists();
  if (!users.has(channelFilter)) channelFilter = "";
  const html = [["", state.sessions.length], ...users]
    .map(
      ([user, n]) =>
        `<button data-user="${user}" class="${channelFilter === user ? "chosen" : ""}">${user ? ownerAvatar(user) : icon("layout-grid")}<span>${user ? ownerLabel(user) : "Tất cả kênh"}</span><small>${n}</small></button>`,
    )
    .join("");
  if ($("users").dataset.key !== html) {
    $("users").dataset.key = html;
    $("users").innerHTML = html;
  }
}
$("users").onclick = (e) => {
  const b = e.target.closest("[data-user]");
  if (!b) return;
  channelFilter = b.dataset.user;
  $("lookup").value = "";
  $("kind").value = "all";
  showLibrary();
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
  const list = state.sessions.filter(
    (s) => !channelFilter || name(s.id).toLowerCase() === channelFilter,
  );
  const past = list.filter((s) => !state.active.includes(s.id));
  $("libraryName").textContent = channelFilter
    ? "@" + channelFilter
    : "Phiên live";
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
$("library").onclick = (e) => {
  const b = e.target.closest("button");
  if (b?.dataset.open) selectSession(b.dataset.open);
  if (b?.dataset.remove) removeSessions([b.dataset.remove]);
  if (b?.dataset.stop) confirmStop(b.dataset.stop);
};
$("sample").onclick = () => selectSession(demo);
let switching = false;
function showLoadingDesk(k) {
  $("settingsPage").hidden = true;
  $("settingsTab").classList.remove("on");
  $("library").hidden = true;
  $("panel").hidden = false;
  $("panel").setAttribute("aria-busy", "true");
  $("loadingChannel").textContent = "@" + name(k);
  document.title = "@" + name(k) + " · LiveRecorder";
  $("loadingDesk").hidden = false;
  $("archive").classList.remove("on");
  $("dash").classList.add("on");
  $("warning").textContent = "";
  document.body.classList.add("reviewing");
  window.scrollTo(0, 0);
  icons();
}
function hideLoadingDesk() {
  $("panel").removeAttribute("aria-busy");
  $("loadingDesk").hidden = true;
}
function showLibrary() {
  showPage(false);
}
$("settingsTab").onclick = () => {
  if ($("settingsPage").hidden) showPage(true);
};
function showPage(settings) {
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
  $("library").hidden = settings;
  $("settingsPage").hidden = !settings;
  $("panel").hidden = true;
  $("archive").classList.toggle("on", !settings);
  $("settingsTab").classList.toggle("on", settings);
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
  } else library();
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
    $("library").hidden = true;
    $("panel").hidden = false;
    document.body.classList.add("reviewing");
    drawTimeline();
    saveRoute();
    window.scrollTo(0, 0);
  } catch {
    if (request !== revision) return;
    $("warning").textContent = "Không tải được phiên.";
    showLibrary();
  }
}
$("archive").onclick = showLibrary;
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
function openRecorder(initialChannel, when = "now", plan, readOnly = false) {
  const title = readOnly ? "Cấu hình đang ghi @" + initialChannel
    : plan ? "Cấu hình tự ghi @" + initialChannel : "Ghi TikTok LIVE";
  openBox(title, $("recordTemplate").innerHTML);
  $("heading").insertAdjacentHTML("afterbegin", icon("radio"));
  icons();
  const form = $("recordForm"),
    quality = $("quality");
  form.elements.when.value = when;
  $("recordDisk").textContent = $("disk").textContent || "Trên máy";
  $("recordDisk").title = $("storage").title;
  function fillConfig(config) {
    const videoMode = hasVideo(config.quality);
    form.elements.mode.value = videoMode ? "video" : config.quality;
    quality.value = videoMode ? config.quality : "best";
    $("adaptive").checked = !!config.adaptive;
    $("previewMinutes").value = config.quality === "none" ? config.previewMinutes ?? 10 : recordingDefaults.previewMinutes;
    $("interval").value = videoMode ? config.interval : recordingDefaults.interval;
    updateMode();
  }
  quality.onchange = updateMode;
  let selectedUser = initialChannel?.toLowerCase();
  fillConfig(plan || channelConfig(selectedUser));
  if (plan) {
    form.classList.add(readOnly ? "viewRecording" : "editAuto");
    for (const key of ["start", "end"]) {
      if (!plan[key]) continue;
      if (key === "end") $("limitTime").checked = true;
      const date = new Date(plan[key]);
      $(key + "At").value = new Date(plan[key] - date.getTimezoneOffset() * 60000)
        .toISOString().slice(0, 16);
    }
    $("recordDisk").textContent = plan.disk || "Trên máy";
    $("recordDisk").title = plan.folder || plan.disk || "Trên máy";
    form.querySelector("footer button i, footer button svg").outerHTML = icon("check");
    icons();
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
  for (const radio of form.elements.mode) radio.onchange = updateMode;
  const input = $("accounts");
  if (initialChannel) input.value = "@" + initialChannel;
  input.readOnly = !!plan;
  const submit = form.querySelector('[type="submit"]');
  const channels = new Map();
  const active = new Set(state.active.map((k) => name(k).toLowerCase()));
  const modes = new Map((state.plans || []).map((p) => [p.name.toLowerCase(), p.mode]));
  const pins = pinnedChannels();
  for (const channel of [
    ...pins,
    ...savedChannels(),
    ...(state.plans || []).map((p) => p.name),
    ...state.ids.map(name),
  ]) {
    const key = channel.toLowerCase();
    if (!channels.has(key)) channels.set(key, channel);
  }
  const quickChannels = $("quickChannels");
  function renderChannels() {
    const choices = [...channels].map(([key, channel]) => {
      const busy = active.has(key) || modes.has(key);
      const label = active.has(key) ? "Đang ghi"
        : modes.get(key) === "auto" ? "Tự động" : "Có lịch";
      return `<button type="button" data-channel="${key}" ${busy ? "disabled" : ""}>${pins.has(key) ? icon("pin") : ""}<span class="accountName">${channelChoiceLabel(channel)}</span>${busy ? `<span class="channelStatus">${label}</span>` : ""}</button>`;
    }).join("");
    quickChannels.innerHTML = choices
      ? `<div class="channelChoices">${choices}</div><p role="status" hidden>Không có kênh phù hợp trong danh sách.</p>`
      : "";
    icons();
  }
  function recorderAccount() {
    const value = input.value.trim();
    const url = value.match(/^https:\/\/(?:www\.|m\.)?tiktok\.com\/@?(\w[\w.]{0,63})(?:\/live)?\/?(?:[?#]\S*)?$/i);
    return url ? "@" + url[1] : value;
  }
  input.onblur = () => {
    input.value = recorderAccount();
  };
  function searchText(text) {
    return text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d");
  }
  let query = "";
  function selectAccount() {
    const key = recorderAccount().match(accountPattern)?.[1].toLowerCase();
    if (key !== selectedUser) {
      const config = channelConfig(key);
      // Preserve manual choices when entering a new name without a saved config.
      if (config !== recordingDefaults || channelConfig(selectedUser) !== recordingDefaults)
        fillConfig(config);
      selectedUser = key;
    }
    updateSelection();
  }
  function updateSelection() {
    const key = recorderAccount().match(accountPattern)?.[1].toLowerCase();
    let found = false;
    for (const button of quickChannels.querySelectorAll("[data-channel]")) {
      const user = button.dataset.channel;
      button.hidden = !user.includes(query) && !searchText(displayName(user)).includes(query);
      button.setAttribute("aria-pressed", key === user);
      if (!button.hidden) found = true;
    }
    const empty = quickChannels.querySelector('[role="status"]');
    if (empty) empty.hidden = found;
  }
  quickChannels.addEventListener("profilechange", updateSelection);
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
    query = searchText(recorderAccount().replace(/^@/, ""));
    selectAccount();
    quickChannels.scrollTop = 0;
  };
  quickChannels.onclick = (e) => {
    const channel = e.target.closest("button")?.dataset.channel;
    if (!channel) return;
    input.value = "@" + channels.get(channel);
    $("err").textContent = "";
    query = "";
    selectAccount();
  };
  function timing() {
    const mode = form.elements.when.value;
    $("startField").hidden = $("startAt").disabled = mode !== "timer";
    $("endField").hidden = $("endAt").disabled = !$("limitTime").checked;
    submit.querySelector("span").textContent = plan ? "Lưu cấu hình" : {
      now: "Bắt đầu ghi",
      timer: "Đặt lịch ghi",
      auto: "Bật tự ghi",
    }[mode];
  }
  for (const radio of form.elements.when) radio.onchange = timing;
  $("limitTime").onchange = timing;
  if (!plan) {
    renderChannels();
    updateSelection();
  }
  timing();
  if (readOnly) {
    $("timingHint").textContent = "Chỉ xem cấu hình trong khi đang ghi.";
    $("intervalHelp").hidden = true;
    for (const field of form.querySelectorAll("input, select, button")) field.disabled = true;
    form.onsubmit = (event) => event.preventDefault();
    $("closeDialog").focus();
    return;
  }
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = submit;
    if (btn.disabled) return;
    const mode = form.elements.mode.value;
    const selectedQuality = mode === "video" ? quality.value : mode;
    const adaptive = !$("adaptive").disabled && $("adaptive").checked;
    if (adaptive && !state.supportsAdaptive) {
      $("err").textContent = adaptiveUnavailable;
      return;
    }
    if (selectedQuality !== "best" && !state.supportsQuality) {
      $("err").textContent =
        "Máy chủ chưa hỗ trợ chọn chất lượng. Khi các phiên đã kết thúc, hãy khởi động lại máy chủ và tải lại trang.";
      return;
    }
    if (!state.plans) {
      $("err").textContent =
        "Máy chủ chưa hỗ trợ bộ ghi riêng. Chờ các phiên cũ kết thúc, chạy lại pnpm run web rồi tải lại trang.";
      return;
    }
    const timingParams = new URLSearchParams({
      when: form.elements.when.value,
    });
    for (const key of ["start", "end"]) {
      const field = $(key + "At");
      if (!field.disabled)
        timingParams.set(key, new Date(field.value).getTime());
    }
    const account = recorderAccount();
    const user = account.match(accountPattern)?.[1];
    if (!user) {
      $("err").textContent = invalidChannel;
      input.focus();
      return;
    }
    btn.disabled = true;
    form.querySelector(".recordFields").inert = true;
    btn.querySelector("span").textContent = plan ? "Đang lưu…" : "Đang bắt đầu…";
    $("err").textContent = "";
    timingParams.set("name", account);
    timingParams.set("interval", $("interval").disabled ? "0" : $("interval").value);
    if (mode === "none") timingParams.set("previewMinutes", $("previewMinutes").value);
    timingParams.set("quality", selectedQuality);
    timingParams.set("adaptive", adaptive);
    try {
      const result = await api((plan ? "/updateAuto?" : "/start?") + timingParams, true);
      if (result.warning) channelErrors.set(user.toLowerCase(), result.warning);
      else channelErrors.delete(user.toLowerCase());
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
        form.querySelector(".recordFields").inert = false;
        btn.disabled = false;
        timing();
        if (!plan) input.focus();
      }
    }
    refresh();
  };
}
let tick = 0;
async function refresh() {
  const token = ++tick;
  try {
    const prev = state;
    const next = await api("/sessions");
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
    applyDefaults(next.recordingSettings?.defaults);
    state = next;
    updateStorage();
    $("checksOffline").hidden = state.recorderOnline !== false;
    if (!switching) $("warning").textContent = importWarning;
    $("recorderNotice").hidden = state.recorderOnline !== false;
    $("status").classList.toggle("offline", state.recorderOnline === false);
    $("status").textContent =
      state.recorderOnline === false
        ? "Bộ ghi đang tắt"
        : state.active.length
          ? state.active.length + " đang ghi"
          : "Sẵn sàng";
    if (!$("library").hidden) {
      if (JSON.stringify(prev) !== JSON.stringify(state)) library();
    } else if (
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
  const settings = !$("settingsPage").hidden;
  if (settings) params.set("page", "settings");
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
    (settings ? "Cài đặt" : reviewing ? "@" + name(id) : "Thư viện") + " · LiveRecorder";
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
    showPage(params.get("page") === "settings");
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
