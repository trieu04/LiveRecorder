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
const clockAt = (ms) => clockFormat.format(sessionStart + ms);
const fullAt = (ms) => dayFormat.format(sessionStart + ms) + " " + clockAt(ms);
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
const metrics = ["Người xem", "Tổng tim", "Bình luận", "Sự kiện quà"];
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
let state = { ids: [], sessions: [], active: [] },
  id,
  events = [],
  series = [],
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
      gift: "Hoa hồng",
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
async function api(path, post = false) {
  const r = await fetch(
    path,
    post ? { method: "POST", headers: { "X-Recorder": "1" } } : {},
  );
  const data = await r.json();
  if (!r.ok) throw Error(data.error || "Không tải được phiên");
  return data;
}
function pathOf(arr, w, h, max, offset = 0) {
  const dx = w / Math.max(1, arr.length - 1);
  let d = "";
  arr.forEach((n, i) => {
    if (n == null) return;
    const y = h - (n / max) * h,
      x = offset + i * dx;
    if (arr[i - 1] == null) d += "M" + x + " " + y;
    else
      d +=
        " C" +
        (x - dx / 2) +
        " " +
        (h - (arr[i - 1] / max) * h) +
        " " +
        (x - dx / 2) +
        " " +
        y +
        " " +
        x +
        " " +
        y;
  });
  return d;
}
function curve(a, w, h, max, i, key, offset = 0) {
  const c = colors[i],
    d = pathOf(a, w, h, max, offset);
  return (
    '<defs><linearGradient id="' +
    key +
    '" x2="0" y2="1"><stop stop-color="' +
    c +
    '" stop-opacity=".24"/><stop offset="1" stop-color="' +
    c +
    '" stop-opacity=".01"/></linearGradient></defs>' +
    (a.every((v) => v != null)
      ? '<path d="' +
        d +
        " L" +
        (w + offset) +
        " " +
        h +
        " H" +
        offset +
        ' Z" fill="url(#' +
        key +
        ')"/>'
      : "") +
    '<path d="' +
    d +
    '" stroke="' +
    c +
    '" stroke-width="2.6" fill="none" stroke-linecap="round"/>'
  );
}
function chart() {
  const box = $("graph"),
    i = +$("metric").value,
    a = series[i];
  if (!a || !box.clientWidth) return;
  box.onpointermove = box.onpointerleave = null;
  if (!a.some((v) => v != null)) {
    box.textContent = "Chưa có dữ liệu";
    return;
  }
  const w = box.clientWidth - 65,
    h = box.clientHeight - 34;
  const peak = Math.max(...a, 1),
    step = 10 ** Math.max(0, Math.floor(Math.log10(peak)) - 1);
  const max = Math.ceil(peak / (4 * step)) * 4 * step;
  let svg = "";
  for (let j = 0; j <= 4; j++) {
    const y = (h * j) / 4;
    svg +=
      '<text x="0" y="' +
      (y + 4) +
      '">' +
      fmt((max * (4 - j)) / 4) +
      '</text><path d="M47 ' +
      y +
      "h" +
      w +
      '" stroke="#dedfeb" stroke-dasharray="4 4"/>';
  }
  const ticks = Math.max(
    1,
    Math.min(6, Math.floor(w / 75), Math.floor(duration / 1000)),
  );
  for (let j = 0; j <= ticks; j++)
    svg +=
      '<text text-anchor="middle" x="' +
      (47 + (w * j) / ticks) +
      '" y="' +
      (h + 26) +
      '">' +
      clockAt((duration * j) / ticks) +
      "</text>";
  box.innerHTML =
    '<svg role="img" aria-label="' +
    metrics[i] +
    ", cao nhất " +
    fmt(peak) +
    '" font-size="12" fill="#747b90">' +
    svg +
    curve(a, w, h, max, i, "fill", 47) +
    '<g id="marker"></g></svg><output hidden></output>';
  const tip = box.querySelector("output");
  box.onpointermove = (e) => {
    const j = Math.round(
      Math.max(
        0,
        Math.min(1, (e.clientX - box.getBoundingClientRect().left - 47) / w),
      ) *
        (a.length - 1),
    );
    const x = 47 + (w * j) / (a.length - 1);
    $("marker").innerHTML =
      '<path d="M' +
      x +
      " 0v" +
      h +
      '" stroke="#b4aecb" stroke-dasharray="4"/>' +
      (a[j] == null
        ? ""
        : '<circle cx="' +
          x +
          '" cy="' +
          (h - (a[j] * h) / max) +
          '" r="5" fill="' +
          colors[i] +
          '" stroke="white" stroke-width="2"/>');
    tip.hidden = false;
    tip.textContent =
      fullAt((duration * j) / (a.length - 1)) + " · " + fmt(a[j]);
    tip.style.left = Math.min(x + 6, box.clientWidth - tip.offsetWidth) + "px";
  };
  box.onpointerleave = () => {
    tip.hidden = true;
    $("marker").innerHTML = "";
  };
}
$("metric").onchange = chart;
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
  const initials = name.trim().split(/\s+/).slice(0, 2)
    .map((word) => Array.from(word)[0]).join("").toUpperCase();
  const url = avatars.get(userKey(e)) || e.profile?.avatarUrl;
  const image = typeof url === "string" && /^https:\/\//i.test(url)
    ? '<img loading="lazy" referrerpolicy="no-referrer" alt="" src="' +
      esc(url).replaceAll('"', "&quot;") + '">'
    : "";
  return '<span class="avatar" aria-hidden="true" style="--c:' + color +
    '">' + esc(initials) + image + "</span>";
}
document.addEventListener("error", (event) => {
  if (event.target.matches?.(".avatar img")) event.target.remove();
}, true);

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
    item.disabled = playingId !== id;
    item.onclick = () => {
      modal.close();
      seek((row.ms - origin) / 1000);
      video.scrollIntoView({ block: "nearest" });
    };
    list.append(item);
  }
}

function feed() {
  const q = $("search").value.trim().toLowerCase(),
    f = $("filter").value;
  const filtered = events.filter(
    (e) =>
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
            gift: "Đã tặng " + (e.gift || "quà") + " × " + (e.repeatCount || 1),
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
          (playingId === id
            ? '<button class="stamp" data-ms="' +
              e.ms +
              '" title="Tua video">' +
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
$("search").oninput = $("filter").onchange = () => {
  shown = 80;
  $("events").scrollTop = 0;
  feed();
};
function render(rows) {
  const legacyZero = rows.some((e) => e.type === "connected" && e.hearts === 0);
  if (legacyZero) for (const e of rows) if (e.hearts === 0) e.hearts = null;
  duration = rows.at(-1)?.ms || 0;
  const date = new Date(sessionStart);
  $("choose").innerHTML =
    "@" +
    esc(name(id)) +
    icon("chevron-down") +
    "<em>" +
    (id === demo
      ? "Dữ liệu mẫu"
      : state.active.includes(id)
        ? "Đang ghi"
        : available.includes("video.mkv")
          ? "Đã lưu"
          : labels[state.sessions.find((s) => s.id === id)?.status] ?? "Chưa có video") +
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
  events = rows.filter((e) => Object.hasOwn(kinds, e.type)).reverse();
  const counts = {};
  avatars.clear();
  for (const e of events) {
    counts[e.type] = (counts[e.type] || 0) + 1;
    const key = userKey(e);
    if (key && e.profile?.avatarUrl && !avatars.has(key))
      avatars.set(key, e.profile.avatarUrl);
  }
  const bins = Math.max(1, Math.min(180, Math.ceil(duration / 60000)));
  series = [[], [], [], []];
  let ptr = 0,
    v = null,
    t = null;
  for (let j = 0; j <= bins; j++) {
    let chats = 0,
      gifts = 0;
    while (ptr < rows.length && rows[ptr].ms <= (duration * j) / bins) {
      const e = rows[ptr++];
      if (e.viewers !== undefined) v = e.viewers;
      if (e.hearts !== undefined) t = e.hearts;
      if (e.type === "chat") chats++;
      if (e.type === "gift") gifts++;
    }
    [v, t, chats, gifts].forEach((n, i) => series[i].push(n));
  }
  if (state.active.includes(id))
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
      const a = series[i].slice(-18);
      return (
        '<article style="--c:' +
        colors[i] +
        '"><div class="line"><span class="icon">' +
        icon(["users", "heart", "message-circle", "gift"][i]) +
        "</span>" +
        ["Đỉnh người xem", "Tổng lượt tim", "Bình luận", "Sự kiện quà"][i] +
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
  chart();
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
let revision = 0;
async function load(k) {
  const r = ++revision;
  const result =
    k === demo
      ? { rows: sampleRows, available: [] }
      : await api("/data?id=" + k);
  if (r !== revision) return;
  id = k;
  $("stopOne").hidden = !state.active.includes(id);
  available = result.available;
  const first = result.rows.find((r) => r.at);
  sessionStart = first ? Date.parse(first.at) - first.ms : Date.now();
  updateMedia(result.media, result.rows);
  render(result.rows);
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
      "Xuất dữ liệu",
      available
        .map(
          (f) =>
            '<a href="/download?id=' +
            id +
            "&file=" +
            f +
            '">' +
            f +
            icon("download") +
            "</a>",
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
const bytes = (n) =>
  n >= 1073741824
    ? (n / 1073741824).toFixed(2) + " GB"
    : (n / 1048576).toFixed(1) + " MB";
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
const thumb = (s) =>
  '<div class="preview">' +
  (s.thumb
    ? '<img loading="lazy" alt="" src="/media/' + s.id + "/" + s.thumb + '">'
    : icon(s.quality === "audio" ? "headphones" : s.quality === "none" ? "file-text" : s.size ? "video" : "video-off")) +
  "</div>";
const selected = new Set();
function selection() {
  const boxes = [...document.querySelectorAll("#history input[data-pick]")];
  for (const el of boxes) el.checked = selected.has(el.dataset.pick);
  $("all").checked = boxes.length > 0 && boxes.every((el) => el.checked);
  $("all").indeterminate = !$("all").checked && boxes.some((el) => el.checked);
  $("all").disabled = !boxes.length;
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
  openBox(
    "Xóa " + items.length + " phiên ghi?",
    '<p>Thao tác này xóa vĩnh viễn video, ảnh, nhật ký và báo cáo của các phiên sau.</p><div class="eraseList">' +
      items
        .map(
          (s) =>
            "<p>@" +
            esc(name(s.id)) +
            " · " +
            stamp(s) +
            "<br><small>" +
            esc(s.disk || "Trên máy") +
            " · " +
            bytes(s.size) +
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
    for (const s of items) {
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
    if (errors.length) openBox("Chưa xóa được phiên", esc(errors.join("\n")));
    else modal.close();
    await refresh();
  };
}
$("remove").onclick = () => removeSessions([...selected]);
$("storage").onclick = () => {
  const cfg = state.storage;
  if (!cfg) return;
  openBox(
    "Nơi lưu phiên mới",
    '<p>Video, ảnh, nhật ký và báo cáo sẽ được lưu cùng nhau. Phiên đang ghi và bản ghi cũ giữ nguyên vị trí.</p><select id="volume" aria-label="Ổ lưu trữ">' +
      cfg.options
        .map(
          (o, i) =>
            '<option value="' +
            i +
            '" ' +
            (o.name === cfg.disk ? "selected " : "") +
            (o.online ? "" : "disabled") +
            ">" +
            esc(o.name || "Trên máy") +
            " · " +
            (o.online ? "còn " + bytes(o.free) : "Chưa kết nối") +
            "</option>",
        )
        .join("") +
      '</select><p id="folder"></p><div id="err"></div><button id="applyStorage" class="primary">Lưu cấu hình</button>',
  );
  const current = () => cfg.options[Number($("volume").value)];
  $("volume").onchange = () => {
    $("folder").textContent = current().path;
    $("applyStorage").disabled = !current().online;
  };
  $("volume").onchange();
  $("applyStorage").onclick = async () => {
    try {
      await api("/storage?disk=" + encodeURIComponent(current().name), true);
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
      const template = document.createElement("template");
      template.innerHTML = html(item).trim();
      el = template.content.firstElementChild;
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
  const src = "/media/" + s.id + "/" + s.thumb;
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
      if (preview.dataset.pending === src) preview.replaceChildren(next);
    })
    .catch(() => {
      /* Keep the last good thumbnail until the next poll. */
    })
    .finally(() => {
      if (preview.dataset.pending === src) delete preview.dataset.pending;
    });
}

function channelHTML(s) {
  if (s.id === "add")
    return `<button id="addChannel">${icon("circle-plus")}<span></span><small>Nhập một hoặc nhiều kênh TikTok LIVE</small></button>`;
  return `<article class="channel">
    <button data-open="${s.id}" class="screen">${thumb(s)}${badge(s)}<time>${time(s.ms)}</time></button>
    <section><button data-open="${s.id}">@${name(s.id)}</button>
    <button class="end" data-stop="${s.id}" ${s.status === "saving" ? "disabled" : ""}>${icon("square")} Dừng</button></section>
    <div class="facts">${icon("users")}<span>${fmt(s.viewers)}</span> ${icon("heart")}<span>${fmt(s.hearts)}</span> <small>${s.quality === "none" ? "Chỉ dữ liệu" : bytes(s.size)}</small></div>
    </article>`;
}
function updateChannel(el, s) {
  if (s.id === "add") return;
  updatePreview(el, s);
  const status = el.querySelector("em");
  if (status.className !== s.status) {
    status.className = s.status;
    setText(status, labels[s.status]);
    el.querySelector(".end").disabled = s.status === "saving";
  }
  setText(el.querySelector("time"), time(s.ms));
  const [viewers, hearts] = el.querySelectorAll(".facts span");
  setText(viewers, fmt(s.viewers));
  setText(hearts, fmt(s.hearts));
  setText(el.querySelector("small"), s.quality === "none" ? "Chỉ dữ liệu" : bytes(s.size));
}
function historyHTML(s) {
  if (s.id === "empty") return "<p>Không có phiên phù hợp.</p>";
  if (s.id === "heading")
    return `<div class="entry headings"><span>Kênh / Thời gian</span><span>Trạng thái</span><span>Thời lượng</span><span>Đỉnh người xem</span><span>Dung lượng</span><span></span></div>`;
  return `
    <div class="entry"><div class="pick"><input type="checkbox" data-pick="${s.id}" aria-label="Chọn @${name(s.id)} ${stamp(s)}"><button class="identity" data-open="${s.id}">${thumb(s)}<span>@${name(s.id)}<small>${stamp(s)} · ${esc(s.disk || "Trên máy")}</small></span></button></div>
    ${badge(s)}<time>${time(s.ms)}</time><span class="peak">${icon("users")} <span>${fmt(s.viewers)}</span></span><small class="size">${s.size ? bytes(s.size) : "—"}</small>
    <div class="actions"><button class="replay" data-open="${s.id}">${icon(s.size && s.quality !== "audio" ? "circle-play" : "file-text")}${s.size && s.quality !== "audio" ? "Xem lại" : "Nhật ký"}</button><button class="trash" data-remove="${s.id}" aria-label="Xóa @${name(s.id)}" title="Xóa phiên">${icon("trash-2")}</button></div></div>`;
}
let lastHistory = "";
function library() {
  const running = state.sessions.filter((s) => state.active.includes(s.id));
  const past = state.sessions.filter((s) => !state.active.includes(s.id));
  $("running").textContent = running.length;
  $("saved").textContent = past.length;
  const cfg = state.storage;
  if (cfg) {
    const dest = cfg.options.find((o) => o.name === cfg.disk);
    $("disk").textContent =
      (cfg.disk || "Trên máy") +
      " · " +
      (dest?.online ? "Còn " + bytes(dest.free) : "Chưa kết nối");
    $("storage").title = dest?.path || "";
  }
  syncRows(
    $("channels"),
    [...running, { id: "add" }],
    channelHTML,
    updateChannel,
  );
  setText(
    $("addChannel").querySelector("span"),
    running.length ? "Thêm kênh" : "Thêm kênh để ghi",
  );
  icons();
  $("addChannel").onclick = () => $("record").click();
  const q = $("lookup").value.trim().toLowerCase().replace(/^@/, "");
  const filtered = past.filter(
    (s) =>
      name(s.id).toLowerCase().includes(q) &&
      ($("kind").value === "all" || s.status === $("kind").value),
  );
  if ($("order").value === "old") filtered.reverse();
  if ($("order").value === "long") filtered.sort((a, b) => b.ms - a.ms);
  const historyKey = JSON.stringify(filtered);
  if (historyKey === lastHistory) return;
  lastHistory = historyKey;
  const rows = filtered.length
    ? [{ id: "heading" }, ...filtered]
    : [{ id: "empty" }];
  syncRows($("history"), rows, historyHTML, (el, s) => {
    if (s.id === "heading" || s.id === "empty") return;
    updatePreview(el, s);
    const status = el.querySelector("em");
    if (status.className !== s.status) {
      status.className = s.status;
      setText(status, labels[s.status]);
    }
    setText(el.querySelector("time"), time(s.ms));
    setText(el.querySelector(".peak span"), fmt(s.viewers));
    setText(el.querySelector(".size"), s.size ? bytes(s.size) : "—");
  });
  for (const k of selected)
    if (!filtered.some((s) => s.id === k)) selected.delete(k);
  selection();
}
$("lookup").oninput = $("kind").onchange = $("order").onchange = library;
$("library").onclick = (e) => {
  const b = e.target.closest("button");
  if (b?.dataset.open) selectSession(b.dataset.open);
  if (b?.dataset.remove) removeSessions([b.dataset.remove]);
  if (b?.dataset.stop) confirmStop(b.dataset.stop);
};
$("sample").onclick = () => selectSession(demo);
let switching = false;
function showLibrary() {
  setupMusic(null);
  revision++;
  switching = false;
  video.pause();
  if (playingId) {
    hls?.destroy();
    hls = null;
    video.removeAttribute("src");
    video.load();
    playingId = null;
  }
  $("library").hidden = false;
  $("panel").hidden = true;
  $("archive").classList.add("on");
  $("dash").classList.remove("on");
  library();
}
async function selectSession(k) {
  $("search").value = $("filter").value = "";
  shown = 80;
  switching = true;
  $("archive").classList.remove("on");
  $("dash").classList.add("on");
  try {
    await load(k);
    if (!switching || id !== k) return;
    switching = false;
    $("library").hidden = true;
    $("panel").hidden = false;
    window.scrollTo(0, 0);
  } catch {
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
      await api("/stop?id=" + k, true);
      modal.close();
      refresh();
    } catch (err) {
      $("err").textContent = err.message;
    }
  };
}
$("record").innerHTML = icon("plus") + "Ghi phiên mới";
$("record").onclick = () => {
  openBox(
    "Ghi TikTok LIVE",
    `<form><label for="recent">Kênh gần đây</label><select id="recent"><option value="">Chọn kênh từ lịch sử…</option></select><label for="accounts">Tài khoản hoặc URL · mỗi dòng một kênh</label><textarea id="accounts" required autofocus rows="4" placeholder="@username&#10;@username_2"></textarea>
    <label for="quality">Chất lượng ghi</label>
    <select id="quality">
      <option value="best">Cao nhất có sẵn</option>
      <option value="hd">Ưu tiên HD</option>
      <option value="sd">Ưu tiên SD</option>
      <option value="low">Thấp nhất có sẵn</option>
      <option value="audio">Chỉ âm thanh và dữ liệu</option>
      <option value="none">Không ghi video · Chỉ dữ liệu</option>
    </select>
    <div id="captureSettings"><label for="interval">Chụp ảnh mỗi (giây)</label><input id="interval" type="number" min="0" max="3600" required value="30"><small>Chụp ngay đầu phiên, sau đó theo chu kỳ. Nhập 0 để tắt.</small></div>
    <small id="qualityHint" hidden></small><div id="err" role="alert"></div><button class="primary">Bắt đầu ghi</button></form>`,
  );
  const quality = $("quality");
  quality.onchange = () => {
    const audio = quality.value === "audio";
    const noVideo = audio || quality.value === "none";
    $("captureSettings").hidden = $("interval").disabled = noVideo;
    $("qualityHint").hidden = !noVideo;
    $("qualityHint").textContent = audio
      ? "Tải âm thanh M4A trong Xuất dữ liệu. Không chụp ảnh."
      : "Chỉ lưu tương tác và thống kê, không ghi hình, âm thanh hay ảnh.";
  };
  const recent = $("recent"),
    input = $("accounts");
  const seen = new Set();
  const active = new Set(state.active.map((k) => name(k).toLowerCase()));
  for (const k of state.ids) {
    const channel = name(k),
      key = channel.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    recent.add(
      new Option(
        "@" + channel + (active.has(key) ? " · Đang ghi" : ""),
        channel,
      ),
    );
  }
  if (!seen.size) {
    recent.options[0].text = "Chưa có lịch sử ghi";
    recent.disabled = true;
  }
  recent.onchange = () => {
    const channel = recent.value;
    if (!channel) return;
    const exists = input.value.split(/[\n,]+/).some(
      (line) =>
        line
          .trim()
          .replace(/^https?:\/\/(?:www\.)?tiktok\.com\//i, "")
          .replace(/^@/, "")
          .split("/")[0]
          .toLowerCase() === channel.toLowerCase(),
    );
    if (!exists)
      input.value = [input.value.trimEnd(), "@" + channel]
        .filter(Boolean)
        .join("\n");
    recent.value = "";
    input.focus();
    input.scrollTop = input.scrollHeight;
  };
  $("body").firstChild.onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector("button");
    if (quality.value !== "best" && !state.supportsQuality) {
      $("err").textContent =
        "Máy chủ chưa hỗ trợ chọn chất lượng. Khi các phiên đã kết thúc, hãy khởi động lại máy chủ và tải lại trang.";
      return;
    }
    const accounts = [
      ...new Set(
        $("accounts")
          .value.split(/[\n,]+/)
          .map((v) => v.trim())
          .filter(Boolean),
      ),
    ];
    if (!accounts.length) {
      $("err").textContent = "Nhập ít nhất một kênh";
      return;
    }
    btn.disabled = true;
    const interval = $("interval").disabled ? "0" : $("interval").value;
    const errors = [];
    await Promise.all(
      accounts.map(async (a) => {
        try {
          await api(
            "/start?name=" + encodeURIComponent(a) + "&interval=" + interval + "&quality=" + quality.value,
            true,
          );
        } catch (err) {
          errors.push([a, err.message]);
        }
      }),
    );
    if (errors.length !== accounts.length) showLibrary();
    if (errors.length) {
      $("accounts").value = errors.map((r) => r[0]).join("\n");
      $("err").textContent = errors.map((r) => r.join(" — ")).join("\n");
      btn.disabled = false;
    } else modal.close();
    refresh();
  };
};
let tick = 0;
async function refresh() {
  const token = ++tick;
  try {
    const prev = state;
    const next = await api("/sessions");
    if (token !== tick) return;
    state = next;
    $("warning").textContent = "";
    $("status").textContent = state.active.length
      ? state.active.length + " đang ghi"
      : "Sẵn sàng";
    if (!$("library").hidden) {
      if (JSON.stringify(prev) !== JSON.stringify(state)) library();
    } else if (
      id &&
      !switching &&
      (state.active.includes(id) || prev.active?.includes(id) || busy)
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
    fullAt(origin + video.currentTime * 1000) + " (UTC+7)";
});
let playingId,
  hls,
  busy = false,
  origin = 0,
  frameKey = "",
  frameNames = [];
let music;
function setupMusic(data) {
  $("music").hidden = !data;
  if (data && music?.id === id && music.source === data.source) return;
  music = data && { ...data, id };
  $("musicStatus").textContent = "";
  $("tracks").replaceChildren();
  if (music) {
    for (const [start, track] of Object.entries(music.tracks))
      if (track) addTrack(Number(start), track);
    updateMusic();
  }
}
function addTrack(start, track) {
  const row = document.createElement("div");
  row.dataset.start = start;
  const jump = document.createElement("button");
  jump.textContent = time(start * 1000);
  jump.title = "Tua đến đoạn nhạc";
  jump.onclick = () => seek(start);
  const title = document.createElement("span");
  title.textContent = [track.title, track.artist].filter(Boolean).join(" · ");
  row.append(jump, title);
  if (/^https:\/\//i.test(track.url)) {
    const link = document.createElement("a");
    link.href = track.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "Mở ↗";
    row.append(link);
  }
  const list = $("tracks");
  const next = Array.from(list.children).find((el) => Number(el.dataset.start) > start);
  list.insertBefore(row, next ?? null);
}
function currentStart() {
  return Math.floor(video.currentTime / music.seconds) * music.seconds;
}
function updateMusic() {
  if (!music) return;
  const start = currentStart();
  const track = music.tracks[start];
  const ready = Number.isFinite(video.duration) && video.duration > 0;
  $("identify").disabled = !ready || !!music.running;
  $("scan").disabled = !ready || music.running === "single" || !!music.stop;
  $("scan").textContent = music.stop ? "Đang dừng…" :
    music.running === "all" ? "Dừng quét" : "Quét cả video";
  $("nowMusic").textContent = !ready ? "Đang tải thời lượng…" :
    time(start * 1000) + " – " + time(Math.min(start + music.seconds, video.duration) * 1000) +
    " · " + (track === undefined ? "Chưa tìm" : track === null ? "Không nhận diện được" :
      [track.title, track.artist].filter(Boolean).join(" · "));
}
function musicSamples(job, duration) {
  const starts = [];
  const skipSeconds = 36;
  for (let start = 0; start + 1 <= duration; start += job.seconds + skipSeconds) {
    if (!Object.hasOwn(job.tracks, start)) starts.push(start);
  }
  return starts;
}
async function scanMusic(all) {
  const job = music;
  if (!job || job.running) return;
  job.running = all ? "all" : "single";
  updateMusic();
  const status = $("musicStatus");
  const starts = all ? musicSamples(job, video.duration) : [currentStart()];
  try {
    for (const [index, start] of starts.entries()) {
      if (job.stop) break;
      if (Object.hasOwn(job.tracks, start)) continue;
      const progress = all ? (index + 1) + "/" + starts.length + " · " : "";
      status.textContent = progress + "Đang tìm từ " + time(start * 1000) + "…";
      const { track } = await api("/music?id=" + job.id + "&start=" + start, true);
      if (music !== job) return;
      job.tracks[start] = track;
      if (!available.includes("music.json")) available.push("music.json");
      if (track) addTrack(start, track);
      updateMusic();
    }
    status.textContent = job.stop ? "Đã dừng quét" : all ?
      "Đã quét xong · " + $("tracks").childElementCount + " đoạn có nhạc được nhận diện" :
      time(starts[0] * 1000) + " · " + (job.tracks[starts[0]]?.title ?? "Không nhận diện được bài hát");
  } catch (error) {
    if (music === job) status.textContent = error.message;
  } finally {
    job.running = null;
    job.stop = false;
    updateMusic();
  }
}
$("identify").onclick = () => scanMusic(false);
$("scan").onclick = () => {
  if (music.running) {
    music.stop = true;
    updateMusic();
  } else scanMusic(true);
};
video.addEventListener("timeupdate", updateMusic);
video.addEventListener("durationchange", updateMusic);

function updateMedia(media, rows) {
  setupMusic(media?.ready && !media.busy ? media.music : null);
  const active = state.active.includes(id);
  origin = rows.find((e) => e.type === "videoStart")?.ms || 0;
  playbackClock.textContent =
    fullAt(origin + (playingId === id ? video.currentTime : 0) * 1000) +
    " (UTC+7)";
  busy = media?.busy;
  if (playingId && playingId !== id) {
    hls?.destroy();
    hls = null;
    video.pause();
    video.removeAttribute("src");
    video.load();
    playingId = null;
  }
  const quality = state.sessions.find((s) => s.id === id)?.quality;
  $("studio").hidden = ["none", "audio"].includes(quality) ||
    (!available.includes("video.mkv") && !active);
  if ($("studio").hidden) return;
  const base = "/media/" + id + "/";
  $("prepare").hidden = media.ready || active || busy;
  $("player").hidden = !media.ready;
  $("edge").hidden = !active;
  $("playStatus").textContent = media.failed
    ? "Không tạo được bản phát"
    : media.ready
      ? active
        ? "Đang ghi · Phát trễ vài giây"
        : "Phát lại"
      : active || busy
        ? "Đang chuẩn bị video…"
        : "Chưa có bản phát";
  if (media.ready && playingId !== id) {
    playingId = id;
    const source = base + "play.m3u8";
    if (Hls.isSupported()) {
      hls = new Hls({ maxBufferLength: 25 });
      hls.on(Hls.Events.ERROR, (_, data) => {
        if (data.fatal)
          $("playStatus").textContent =
            "Không phát được video. Bạn có thể tải MKV trong Xuất dữ liệu.";
      });
      hls.loadSource(source);
      hls.attachMedia(video);
    } else video.src = source;
    video.defaultPlaybackRate = Number($("speed").value);
  }
  $("shotTitle").hidden = !media.interval;
  $("count").textContent =
    media.frames.length + " ảnh · mỗi " + media.interval + " giây";
  const key = id + ":" + media.interval + ":" + origin;
  if (frameKey !== key || !frameNames.every((f, i) => media.frames[i] === f)) {
    $("frames").replaceChildren();
    frameNames = [];
    frameKey = key;
  }
  if (media.frames.length > frameNames.length) {
    const appended = media.frames
      .slice(frameNames.length)
      .map((f) => {
        const sec = parseInt(f.slice(6), 10) * media.interval;
        return (
          '<div><button data-sec="' +
          sec +
          '"><img loading="lazy" src="' +
          base +
          f +
          '" alt="Tua đến"><span>' +
          fullAt(origin + sec * 1000) +
          '</span></button><a download="' +
          id +
          "-" +
          f +
          '" href="' +
          base +
          f +
          '" aria-label="Tải ảnh ' +
          fullAt(origin + sec * 1000) +
          '">' +
          icon("download") +
          "</a></div>"
        );
      })
      .join("");
    $("frames").insertAdjacentHTML("beforeend", appended);
    frameNames = media.frames;
  }
}
$("prepare").onclick = async () => {
  $("prepare").disabled = true;
  try {
    await api("/prepare?id=" + id, true);
    await load(id);
  } catch {
    $("playStatus").textContent = "Không tạo được bản phát";
  } finally {
    $("prepare").disabled = false;
  }
};
function seek(sec) {
  if (!playingId) return;
  if (video.readyState === 0) {
    const target = playingId;
    video.addEventListener(
      "loadedmetadata",
      () => {
        if (playingId === target) seek(sec);
      },
      { once: true },
    );
    return;
  }
  video.currentTime = Math.min(
    Math.max(0, sec),
    Math.max(0, video.duration - 0.05),
  );
}
$("frames").onclick = (e) => {
  const button = e.target.closest("button");
  if (button) seek(Number(button.dataset.sec));
};
$("events").onclick = (e) => {
  const person = e.target.closest("[data-person]");
  if (person) return showPerson(displayedPeople[Number(person.dataset.person)]);
  const button = e.target.closest(".stamp");
  if (button) {
    seek((Number(button.dataset.ms) - origin) / 1000);
    video.scrollIntoView({ block: "nearest" });
  }
};
$("back").onclick = () => seek(video.currentTime - 10);
$("forward").onclick = () => seek(video.currentTime + 10);
$("speed").onchange = () => (video.playbackRate = Number($("speed").value));
$("edge").onclick = () => {
  seek(hls?.liveSyncPosition ?? video.duration - 3);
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
    new Date(sessionStart + origin + video.currentTime * 1000)
      .toISOString()
      .replaceAll(":", "-") +
    ".jpg";
  link.click();
};
await refresh();
setInterval(refresh, 4000);
