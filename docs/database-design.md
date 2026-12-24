# Thiết kế database và đồng bộ nhiều máy

Trạng thái: đã triển khai bước 0–9. `osv` là máy chính, Mac mini là máy phụ (xem "Các bước triển khai"). Cập nhật 2026-12-18.

## Mục tiêu

- Quản lý dữ liệu tập trung trên máy chính: danh sách kênh, nhãn, ghi chú, cấu hình kênh, lịch ghi, sự kiện tương tác và sự kiện vận hành của mọi máy.
- Chia việc nhận dữ liệu từ TikTok (kiểm tra LIVE và ghi) cho các máy theo sức chứa từng máy. Mỗi IP và mỗi máy chịu ít tải hơn. Ví dụ: `osv` ghi 6/16 luồng, máy 1/8 OCPU ghi 2/6, Mac ghi 5/15.
- Máy phụ vẫn tự hoạt động khi mất kết nối: ghi, đặt lịch, xem lại, thống kê và sửa dữ liệu.
- Thay việc quét lại JSONL bằng truy vấn SQL cho thống kê kênh, lịch sử người xem và tìm bình luận.
- Không thêm dịch vụ cần vận hành riêng và không thêm thư viện phụ thuộc.

## Quy mô

Hệ thống có vài máy và một người dùng. Thiết kế ưu tiên ít thành phần. Phần nào chỉ cần khi có nhiều người dùng hoặc hàng chục máy thì để sau. Trước mắt có hai máy: `osv` và Mac mini. Thêm máy chỉ cần `node:invite`, không phải sửa thiết kế.

| Máy | Phần cứng | Vai trò |
|---|---|---|
| `osv` | Oracle A1, aarch64, 1 OCPU, 5,9 GB RAM, ext4 96 GB (trống 90 GB). Có ffmpeg 8.0.1, chưa có Node và yt-dlp | Máy chính, nhận một phần việc ghi và kiểm tra |
| Mac mini | Ổ ghi KIOXIA480 (exFAT), ShazamKit, IP gia đình | Máy phụ, ghi video và nhận diện nhạc. Không chạy 24/7 |
| Máy 1/8 OCPU | Chưa có. Loại này thường có 1 GB RAM | Máy phụ sau này, chỉ ghi dữ liệu tương tác hoặc âm thanh |

## Các quyết định

| # | Quyết định | Lý do |
|---|---|---|
| D1 | Dùng SQLite qua `node:sqlite` có sẵn trong Node 24 | Không cần máy chủ DB và không thêm gói. Node 24.23 có SQLite 3.54.1 và FTS5, không còn cảnh báo thử nghiệm |
| D2 | Một máy chính và các máy phụ. Máy chính là `osv` | Có một nơi quyết định duy nhất |
| D3 | Mọi máy chạy recorder và đều nhận việc ghi. Web tùy chọn trên máy phụ | Chia tải nhận dữ liệu TikTok. Máy yếu không cần web, quản lý từ máy chính |
| D4 | Hai tệp DB: `state.sqlite` cho dữ liệu dùng chung, `events.sqlite` cho sự kiện | Nạp sự kiện không giữ khóa ghi của dữ liệu dùng chung. Dựng lại `events.sqlite` riêng được |
| D5 | Mỗi máy có `events.sqlite` chứa phiên của chính nó. Bản trên máy chính chứa phiên của mọi máy | Máy phụ vẫn thống kê được khi mất mạng |
| D6 | JSONL vẫn là dữ liệu gốc. DB dựng lại được từ JSONL | Ghi nối thêm an toàn khi tiến trình chết |
| D7 | Máy chính giữ bản nén zstd của `events.jsonl` và `interactions.jsonl` của mọi máy | Dựng lại DB trung tâm không cần máy phụ. Khoảng 16 GB mỗi năm, `osv` còn 90 GB |
| D8 | `interactions.jsonl` không đưa vào DB, nén zstd khi phiên kết thúc | Bản gốc 4,87 GB, nén còn khoảng 1/33. Dùng `node:zlib` |
| D9 | DB đặt trên ổ có journaling, mặc định trong `.recorder/` | Ổ ghi KIOXIA480 là exFAT, không an toàn cho SQLite |
| D10 | Máy phụ sửa được dữ liệu dùng chung khi mất kết nối. Máy chính áp theo thứ tự nhận, thao tác gửi sau thắng. Riêng lịch ghi có kiểm tra máy giữ lịch | Một người dùng nên hiếm khi xung đột. Bỏ được luồng từ chối và giao diện xử lý xung đột |
| D11 | Máy phụ kết nối tới máy chính qua SSH tunnel. Cổng đồng bộ trên `osv` chỉ nhận `127.0.0.1` | Dùng lại khóa SSH sẵn có, không mở cổng ra Internet |
| D12 | Đồng bộ chạy trong recorder (`pnpm run recorder`) | Recorder chạy liên tục, kể cả khi web tắt |
| D13 | Ghim kênh chuyển từ `localStorage` vào dữ liệu dùng chung | Mọi trình duyệt và máy thấy cùng danh sách ghim |
| D14 | Cấu hình mặc định, lịch kiểm tra LIVE và ổ lưu giữ riêng từng máy | Phụ thuộc băng thông, ổ đĩa và IP của từng máy |
| D15 | Không dùng ORM. SQL viết tay qua lớp bọc mỏng `src/db/sqlite.js` | Đổi sang `better-sqlite3` được mà không sửa nơi gọi |
| D16 | Đồng bộ dùng cột `rev` trên từng bảng, không có bảng nhật ký thay đổi | Kéo thay đổi bằng `WHERE rev > ?`. Không cần thu gọn nhật ký, không cần ảnh chụp riêng |
| D17 | Máy chính phân việc. Lượt kiểm tra kênh đã lưu được chia đều cho các máy trực tuyến. Lịch ghi được gán cho máy còn nhiều chỗ nhất | Tổng số yêu cầu tới TikTok không tăng nhưng trải ra nhiều IP |
| D18 | Mỗi máy có hai sức chứa: `max_jobs` (số kênh chỉ dữ liệu ghi cùng lúc) và `max_video` (số kênh có hình). Đây là giới hạn cứng | Máy yếu không bị quá tải. Người dùng chỉnh trên web máy chính |
| D19 | Lịch có máy nhà (`home`) và máy đang giữ (`owner`). Máy giữ đầy thì chuyển lịch cho máy khác. Máy giữ ngoại tuyến 5 phút thì máy chính chuyển lịch đi. Máy nhà trực tuyến lại thì lịch về nhà | Mac tắt hoặc ngủ không làm lỡ LIVE. Lịch không dồn hết về `osv` sau mỗi đêm |
| D20 | Chấp nhận hai máy ghi trùng một LIVE trong lúc mất kết nối | Lọc trùng theo `message_id` đã xử lý được. Đơn giản hơn khóa phân tán |
| D21 | Web chạy trên Mac, lấy dữ liệu từ `api.sock` của máy chính. Server chỉ chạy recorder và api. Tunnel do recorder và web tự giữ, chuyển tiếp Unix socket | Dữ liệu tập trung trên `osv`, không mở cổng, không trùng cổng. Xem `docs/multi-server-web.md` |
| D22 | `nodes.video_priority`: kênh có hình vào máy có số nhỏ hơn trước | `fd` có ổ HDD, nên ghi video ở đó trước `osv` |
| D23 | Máy phụ im lặng 60 giây khi đang ghi thì máy chính cho máy khác ghi thay, cùng chất lượng và chu kỳ ảnh. Máy cũ quay lại vẫn ghi phiên đó thì máy ghi thay dừng | Mất điện hay rớt mạng không làm mất phần còn lại của LIVE. Xem `docs/multi-server-web.md` mục "Ghi thay" |

## Mô hình

```
                ┌──────────── osv (máy chính) ─────────────────────┐
                │ recorder + đồng bộ (sync.sock, :7451 127.0.0.1)  │
                │ api (api.sock, từ D21 thay cho web)              │
                │ state.sqlite   (bản chính, cấp rev)              │
                │ events.sqlite  (mọi máy)                          │
                │ archive/<node>/<phiên>/  (.jsonl.zst)            │
                └───────────────▲──────────────────────────────────┘
                                │ SSH tunnel do recorder máy phụ tự giữ
                                │ ssh -N -L t-sync.sock:<osv>/sync.sock osv
                ┌───────────────┴──────── Máy phụ (Mac mini, sau này máy 1/8) ┐
                │ recorder + đồng bộ (máy khách), web tùy chọn          │
                │ state.sqlite   (bản sao + hàng chờ thay đổi)          │
                │ events.sqlite  (phiên của máy này)                    │
                │ recordings/    (JSONL, video, media)                  │
                └───────────────────────────────────────────────────────┘
```

Vai trò ghi trong `.recorder/node.json`:

```json
{ "id": "6f1c…", "name": "fd", "role": "secondary", "primary": "tunnel:sync", "token": "…",
  "tunnels": [{ "name": "sync", "host": "osv", "remote": "/home/…/.recorder/sync.sock", "for": ["recorder"] }] }
```

Máy phụ cũ với `"primary": "http://127.0.0.1:7451"` và tunnel riêng vẫn chạy như trước.

`role` nhận `standalone`, `primary` hoặc `secondary`. Không có tệp này thì máy chạy `standalone`, hoạt động như hiện tại nhưng dùng SQLite.

Thư mục dữ liệu lấy từ biến `LIVE_RECORDER_HOME`, mặc định là thư mục dự án. Thư mục này chứa `.recorder/`, `recordings/` và `storage.local.json`. Cổng web lấy từ `PORT` như hiện tại. Nhờ vậy chạy được hai bản trên cùng một máy để kiểm thử đồng bộ.

## Phân loại dữ liệu

| Dữ liệu | Hiện ở | Sau khi chuyển | Phạm vi |
|---|---|---|---|
| Kênh đã lưu, ghim | `saved-channels.json`, `localStorage` | `state.channels` | Dùng chung |
| Nhãn, ghi chú | `channel-notes.json` | `state.channel_tags`, `state.channels.note` | Dùng chung |
| Cấu hình riêng từng kênh | `recording-settings.json` → `channels` | `state.channel_settings` | Dùng chung |
| Lịch ghi (phần cấu hình) | `plans.json` | `state.plans` | Dùng chung, có máy giữ lịch |
| Lịch ghi (phần chạy) | `plans.json` | `state.plan_runtime` | Riêng máy giữ lịch. Máy nhận lịch chuyển tới dùng ổ lưu của chính nó |
| Tên, avatar kênh | `.recorder/accounts/` | `state.accounts` + tệp ảnh theo mã băm | Dùng chung |
| Sức chứa từng máy | — | `state.nodes` (`max_jobs`, `max_video`) | Dùng chung, sửa trên web máy chính |
| Số phiên đang ghi, kết quả kiểm tra LIVE | Bộ nhớ manager | Bộ nhớ máy chính, gửi lên qua `/sync/status` | Không lưu DB |
| Cấu hình mặc định | `recording-settings.json` → `defaults` | `state.local_settings` | Riêng |
| Lịch kiểm tra LIVE | `checks.json` | `state.local_settings` | Riêng |
| Ổ lưu | `storage.local.json` | Giữ nguyên tệp | Riêng |
| Sự kiện, mẫu số liệu, phiên | `events.jsonl`, `stats.csv` | `events.*` | Máy ghi và máy chính |
| Sự kiện vận hành | Console | `system-events.jsonl` + `events.system_events` | Máy ghi và máy chính |
| Bản gốc tương tác | `interactions.jsonl` | `interactions.jsonl.zst` | Máy ghi và bản sao trên máy chính |
| Video, HLS, ảnh | `recordings/` | Giữ nguyên | Máy ghi |

Giai đoạn chuyển tiếp: `src/shared-state.js` vẫn xuất các tệp JSON cũ sau mỗi thay đổi, để code chưa chuyển vẫn chạy.

## `state.sqlite`

Cùng cấu trúc trên mọi máy. Trên máy chính đây là bản chính. Trên máy phụ đây là bản sao, cộng phần thay đổi đang chờ gửi.

```sql
PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 5000;              -- web và recorder cùng ghi

CREATE TABLE meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
) STRICT;
-- node_id, schema_version. Máy chính: rev (rev đã cấp cuối cùng). Máy phụ: synced_rev

CREATE TABLE nodes (
  id          TEXT PRIMARY KEY,           -- UUID
  name        TEXT NOT NULL,
  role        TEXT NOT NULL CHECK (role IN ('primary', 'secondary')),
  token_hash  TEXT,                       -- chỉ trên máy chính, SHA-256 của token ngẫu nhiên 32 byte
  max_jobs    INTEGER NOT NULL DEFAULT 4, -- số kênh chỉ dữ liệu (none, audio) ghi cùng lúc tối đa
  max_video   INTEGER NOT NULL DEFAULT 2, -- số kênh có hình ghi cùng lúc tối đa, 0 = không ghi hình
  last_seen   INTEGER,
  revoked_at  INTEGER,
  rev         INTEGER NOT NULL
) STRICT;

-- Mọi bảng dùng chung có cột rev. Máy chính tăng meta.rev và gán vào dòng
-- trong cùng transaction. Dòng bị xóa giữ lại với deleted = 1 để máy phụ biết.
CREATE TABLE channels (
  name    TEXT PRIMARY KEY,               -- @username viết thường
  saved   INTEGER NOT NULL DEFAULT 0,
  pinned  INTEGER NOT NULL DEFAULT 0,
  note    TEXT NOT NULL DEFAULT '',
  rev     INTEGER NOT NULL
) STRICT;

CREATE TABLE channel_tags (
  name     TEXT NOT NULL,
  tag      TEXT NOT NULL,                 -- khóa so sánh, toLocaleLowerCase('vi')
  label    TEXT NOT NULL,                 -- cách viết hiển thị
  deleted  INTEGER NOT NULL DEFAULT 0,
  rev      INTEGER NOT NULL,
  PRIMARY KEY (name, tag)
) STRICT;

CREATE TABLE channel_settings (
  name             TEXT PRIMARY KEY,
  quality          TEXT,
  adaptive         INTEGER,
  interval         INTEGER,
  preview_minutes  INTEGER,
  node             TEXT,                  -- máy ghi kênh này; NULL = máy chính chọn theo tải (migration 003)
  rev              INTEGER NOT NULL
) STRICT;

CREATE TABLE plans (
  name             TEXT PRIMARY KEY,      -- mỗi kênh tối đa một lịch trên toàn hệ thống
  home             TEXT NOT NULL,         -- nodes.id, máy được gán khi tạo lịch
  owner            TEXT NOT NULL,         -- nodes.id, máy đang chạy lịch. Thường bằng home
  mode             TEXT NOT NULL CHECK (mode IN ('timer', 'auto')),
  quality          TEXT NOT NULL,
  adaptive         INTEGER NOT NULL,
  interval         INTEGER NOT NULL,
  preview_minutes  INTEGER,
  start            INTEGER NOT NULL,
  end              INTEGER NOT NULL,
  deleted          INTEGER NOT NULL DEFAULT 0,
  rev              INTEGER NOT NULL
) STRICT;

CREATE TABLE accounts (
  name          TEXT PRIMARY KEY,
  display_name  TEXT,
  avatar_sha    TEXT,                     -- tệp .recorder/blobs/<sha>
  fetched_at    INTEGER,
  rev           INTEGER NOT NULL
) STRICT;

CREATE TABLE settings (
  key    TEXT PRIMARY KEY,                -- cấu hình dùng chung về sau, hiện chưa có khóa nào
  value  TEXT NOT NULL,
  rev    INTEGER NOT NULL
) STRICT;

-- Riêng từng máy, không đồng bộ.
CREATE TABLE local_settings (
  key    TEXT PRIMARY KEY,                -- defaults, checks
  value  TEXT NOT NULL
) STRICT;

CREATE TABLE plan_runtime (
  name        TEXT PRIMARY KEY,
  status      TEXT,
  last_check  INTEGER,
  disk        TEXT,
  folder      TEXT
) STRICT;

-- Máy phụ: thay đổi chưa được máy chính xác nhận.
CREATE TABLE outbox (
  op_id       TEXT PRIMARY KEY,           -- UUID, chống áp hai lần
  created_at  INTEGER NOT NULL,
  entity      TEXT NOT NULL,              -- channel | tag | setting | plan | account
  key         TEXT NOT NULL,
  op          TEXT NOT NULL,              -- set | delete | create | transfer
  payload     TEXT NOT NULL               -- JSON các trường được sửa
) STRICT;

-- Máy chính: thao tác đã áp. Không xóa, mỗi dòng vài chục byte.
CREATE TABLE applied_ops (
  op_id   TEXT PRIMARY KEY,
  result  TEXT NOT NULL,
  at      INTEGER NOT NULL
) STRICT;
```

Mỗi bảng dùng chung có chỉ mục trên `rev`.

### Ghi trên máy chính

Mỗi thay đổi là một transaction: tăng `meta.rev`, cập nhật dòng và gán `rev` mới. Xóa nhãn hoặc lịch thì đặt `deleted = 1`. Máy phụ kéo mọi dòng có `rev` lớn hơn `synced_rev` của nó. Máy mới kéo từ `since=0`.

### Ghi trên máy phụ

1. Áp thay đổi vào bảng cục bộ và thêm vào `outbox` trong cùng một transaction. Giao diện và recorder dùng được ngay.
2. Vòng đồng bộ gửi `outbox` theo thứ tự `created_at`. Máy chính trả về dòng kết quả kèm `rev` cho từng `op_id`.
3. Máy phụ ghi dòng kết quả vào bảng rồi xóa thao tác khỏi `outbox`.
4. Khi kéo thay đổi, máy phụ bỏ qua các khóa còn thao tác trong `outbox`. Như vậy thay đổi cục bộ đang chờ không bị ghi đè. Sau khi máy chính xác nhận, dòng kết quả có `rev` mới hơn và sẽ về ở lần kéo sau.

### Quy tắc áp của máy chính

| Thao tác | Quy tắc |
|---|---|
| Sửa `saved`, `pinned`, `note`, cấu hình kênh | Áp theo thứ tự nhận. Nếu ghi chú bị ghi đè bởi bản gửi từ máy khác, ghi sự kiện vận hành `noteOverwritten` kèm giá trị cũ để khôi phục được |
| Thêm hoặc bỏ nhãn | Áp theo thứ tự nhận. Thêm nhãn đã có hoặc bỏ nhãn đã mất không làm gì. Vượt 12 nhãn thì bỏ thao tác thêm và ghi sự kiện vận hành |
| Thông tin kênh (`accounts`) | Nhận bản có `fetched_at` mới hơn |
| Tạo lịch | Từ chối nếu kênh đã có lịch. Không ghi máy nhận thì máy chính chọn theo mục "Chia việc" |
| Chuyển lịch (`transfer`) | Chỉ nhận nếu `owner` vẫn là giá trị máy gửi thấy |
| Xóa lịch | Chỉ nhận nếu `owner` là máy gửi hoặc thao tác đến từ web máy chính |

Máy chính tự chuyển lịch khi máy giữ đầy, khi máy giữ ngoại tuyến, và khi lịch về máy nhà. Những lần chuyển này không qua `outbox` và luôn được áp.

Lịch ghi là trường hợp duy nhất bị từ chối. Máy chính trả về dòng lịch hiện tại để máy phụ ghi đè bản cục bộ. Web máy phụ báo "Kênh đã có lịch trên máy khác".

Các hàm kiểm tra hiện có (`normalizeChannelNote`, `checkSettings`, `schedule`, …) dùng chung trên mọi máy, nên máy phụ kiểm tra trước khi xếp hàng chờ.

Web ghi `channel_settings` ngầm mỗi lần bắt đầu ghi, nên áp theo thứ tự nhận là đủ. Không cần so và đặt. Thao tác không gửi `node` (sửa lịch tự ghi, máy chạy bản cũ) giữ nguyên máy đã lưu.

### Khi lịch bị từ chối hoặc bị chuyển đi

Recorder của máy mất quyền bỏ lịch và ghi sự kiện vận hành `planLost`. Nếu đang ghi kênh đó, recorder ghi nốt phiên hiện tại, không cắt ngang. Máy chính không chuyển lịch đang được ghi, trừ khi máy giữ đã ngoại tuyến.

Manager hiện đọc `plans.json` một lần lúc khởi động. Sau khi chuyển, manager đọc lại lịch của mình từ `state.sqlite` mỗi khi vòng đồng bộ áp xong thay đổi.

## `events.sqlite`

Cùng cấu trúc trên mọi máy. Máy phụ chỉ chứa `node_id` của chính nó. Máy chính chứa mọi máy.

```sql
PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 5000;

CREATE TABLE recordings (
  id              INTEGER PRIMARY KEY,
  node_id         TEXT NOT NULL,
  folder          TEXT NOT NULL,          -- tên thư mục phiên
  channel         TEXT NOT NULL,
  room_id         TEXT,
  quality         TEXT,
  disk            TEXT,
  started         INTEGER,
  ended           INTEGER,
  max_ms          INTEGER NOT NULL DEFAULT 0,   -- ms lớn nhất, là thời lượng ghi
  video_started   INTEGER,
  closed          INTEGER NOT NULL DEFAULT 0,
  ingested_bytes  INTEGER NOT NULL DEFAULT 0,   -- vị trí đã nạp, luôn ngay sau một \n
  ingested_lines  INTEGER NOT NULL DEFAULT 0,
  skipped_lines   INTEGER NOT NULL DEFAULT 0,   -- dòng có \n nhưng không đọc được
  uploaded_bytes  INTEGER NOT NULL DEFAULT 0,   -- máy phụ: vị trí máy chính đã xác nhận
  files_dirty     INTEGER NOT NULL DEFAULT 0,   -- máy phụ: có tệp phụ cần gửi lại
  summary         TEXT,                         -- JSON summary.json
  UNIQUE (node_id, folder)
) STRICT;
CREATE INDEX recordings_channel ON recordings (channel, started);
CREATE INDEX recordings_room ON recordings (room_id);

CREATE TABLE users (
  id          INTEGER PRIMARY KEY,
  key         TEXT NOT NULL UNIQUE,       -- personKey(): id:…, sec:…, name:…
  tiktok_id   TEXT,
  sec_uid     TEXT,
  username    TEXT,
  nickname    TEXT,
  avatar_url  TEXT,                       -- URL mới nhất, hết hạn sau vài ngày
  profile     TEXT,                       -- JSON trường chung: followers, following, giftLevel, verified, bio
  first_at    INTEGER NOT NULL,
  last_at     INTEGER NOT NULL            -- chỉ ghi đè hồ sơ khi sự kiện mới hơn last_at
) STRICT;
CREATE INDEX users_username ON users (username COLLATE NOCASE);

CREATE TABLE event_types (
  id    INTEGER PRIMARY KEY,
  name  TEXT NOT NULL UNIQUE
) STRICT;

CREATE TABLE events (
  id            INTEGER PRIMARY KEY,
  recording_id  INTEGER NOT NULL REFERENCES recordings (id) ON DELETE CASCADE,
  line          INTEGER NOT NULL,         -- số dòng trong events.jsonl
  at            INTEGER NOT NULL,         -- ms, đồng hồ máy ghi
  ms            INTEGER NOT NULL,         -- ms từ đầu phiên, dùng để tua video
  source_at     INTEGER,                  -- createTime của TikTok
  type          INTEGER NOT NULL REFERENCES event_types (id),
  user_id       INTEGER REFERENCES users (id),
  message_id    TEXT,
  sequence      INTEGER,
  likes         INTEGER,
  gift_id       TEXT,
  gift_name     TEXT,
  diamonds      INTEGER,                  -- diamondsPerGift
  repeat_count  INTEGER,
  repeat_end    INTEGER,
  combo_count   INTEGER,
  group_id      TEXT,
  recipient_id  TEXT,
  text          TEXT,                     -- bình luận, câu hỏi
  extra         TEXT,                     -- JSON các trường còn lại, gồm cờ quan hệ với chủ kênh
  UNIQUE (recording_id, line)
) STRICT;
CREATE INDEX events_recording ON events (recording_id, at);
CREATE INDEX events_user ON events (user_id, at);
CREATE INDEX events_type ON events (type, at);
CREATE INDEX events_message ON events (message_id) WHERE message_id IS NOT NULL;

-- connected, roomUser, like, disconnected, sample: thay cho stats.csv khi truy vấn.
CREATE TABLE samples (
  recording_id  INTEGER NOT NULL REFERENCES recordings (id) ON DELETE CASCADE,
  line          INTEGER NOT NULL,         -- số dòng trong events.jsonl, giữ thứ tự mẫu
  at            INTEGER NOT NULL,
  ms            INTEGER NOT NULL,
  viewers       INTEGER,
  hearts        INTEGER,
  total_user    INTEGER,
  popularity    INTEGER
) STRICT;
CREATE INDEX samples_recording ON samples (recording_id, line);

CREATE TABLE system_events (
  id       INTEGER PRIMARY KEY,
  node_id  TEXT NOT NULL,
  seq      INTEGER NOT NULL,              -- số dòng trong system-events.jsonl của máy đó
  at       INTEGER NOT NULL,
  type     TEXT NOT NULL,                 -- check, recordStart, recordEnd, qualityChange, ffmpegError, planLost…
  channel  TEXT,
  folder   TEXT,
  data     TEXT,
  UNIQUE (node_id, seq)
) STRICT;
CREATE INDEX system_events_channel ON system_events (channel, at);

-- rowid = events.id. Trình nạp chèn vào đây cùng transaction với events, không
-- dùng trigger. Không lưu nội dung nên xóa chỉ cần rowid.
CREATE VIRTUAL TABLE events_fts USING fts5 (
  text, content = '', contentless_delete = 1,
  tokenize = 'unicode61 remove_diacritics 2'
);
```

Quy ước:

- `events` chứa mọi dòng trừ `roomUser` và `sample`. Hai loại này chỉ mang số liệu nên chỉ vào `samples`. `connected`, `like` và `disconnected` vào cả hai bảng.
- `unicode61` bỏ dấu nhưng giữ `đ`. Trình nạp và câu tìm đổi `đ` thành `d` trước (`searchText()`), nên "dep" khớp "Đẹp".

- ID 64 bit của TikTok lưu `TEXT` để không mất chính xác trong JavaScript. Thời gian lưu `INTEGER` ms UTC. Trình nạp chuyển `at` và `sourceAt` từ chuỗi ISO, chuyển `followers` và `following` từ chuỗi số.
- `users.profile` chỉ giữ trường không phụ thuộc kênh. Các cờ `anchor`, `moderator`, `subscriber`, `follower`, `mutual`, `giftGiver`, `fanClub`, `fanLevel`, `fanInactive`, `topGifterRank`, `newGifter`, `guardian`, `mystery` là quan hệ với một chủ kênh nên ở trong `events.extra`. `giftLevel` và các cờ tim đội đọc từ `badgeList` vì `payGrade.level` và `fansClub` của TikTok luôn rỗng. Không lưu `avatarUrl` vào `extra` vì URL hết hạn sau vài ngày.
- Bật `PRAGMA foreign_keys = ON` để xóa phiên kéo theo sự kiện và mẫu số liệu.

### Nạp `events.jsonl`

- Ai nạp: manager. Phiên đang ghi được nạp mỗi 10 giây. Phiên kết thúc được nạp nốt khi tiến trình `record.js` đóng. Khi khởi động, manager quét các phiên có kích thước tệp lớn hơn `ingested_bytes`. Lần đầu sẽ nạp toàn bộ phiên cũ.
- Chỉ đọc tới ký tự `\n` cuối cùng. Dòng cuối chưa có `\n` có thể đang ghi dở nên để lần sau. Dòng đã có `\n` nhưng không đọc được JSON thì bỏ qua, ghi sự kiện vận hành.
- Mỗi lô tối đa 500 dòng trong một transaction, cập nhật `ingested_bytes` trong cùng transaction. Giữa hai lô nhường lại vòng lặp sự kiện (`setImmediate`). `node:sqlite` chạy đồng bộ, nên không được chặn tick 1 giây và socket điều khiển của manager.
- Chấp nhận định dạng cũ (thiếu `quality`, thiếu `sequence`). Bỏ qua tệp `._*` và `*.before-*`.
- Web cũng nạp, để thống kê và tìm kiếm đủ dữ liệu khi recorder tắt: thống kê kênh nạp bù các phiên của kênh đó, tìm bình luận và lịch sử người xem nạp bù mọi phiên (tối đa mỗi 10 giây một lần). Mỗi lô kiểm tra `ingested_bytes` trong transaction. Nếu tiến trình kia đã nạp tới đâu thì lần nạp này dừng và đọc tiếp từ vị trí mới, nên không chèn trùng.

### Xóa phiên

Xóa một phiên trên web nghĩa là xóa ở mọi nơi. Máy ghi xóa thư mục và dòng trong `events.sqlite` của mình, rồi gửi `POST /sync/delete` lên máy chính. Máy chính xóa dòng trong DB và `archive/` của phiên đó. Nếu đang ngoại tuyến, yêu cầu xóa được xếp vào `outbox`.

### Đếm và gộp

- Một LIVE có thể có nhiều phiên: khi đổi chất lượng, và khi nhiều máy cùng ghi. Gom theo `room_id`.
- Tương tác: lọc trùng theo cặp (`message_id`, loại) trong các phiên cùng `room_id`, giữ bản nạp trước. Khảo sát 66 phiên cho thấy mọi dòng tương tác đều có `messageId`. 84 cặp trùng đều là `chat` và `roomPin` ở hai lần ghi khác nhau của cùng một phòng. Quà không lọc theo cách này, vì `giftEvents()` đã gộp chuỗi combo và bỏ bản lặp.
- Mẫu số liệu (người xem, tim): mỗi LIVE chỉ lấy mẫu của một máy, là máy có tổng thời gian ghi dài nhất. Các phiên cùng máy do đổi chất lượng nối tiếp nhau, không chồng lên nhau, nên lấy hết.
- Quà: lấy các dòng `gift` của kênh bằng SQL rồi gộp chuỗi bằng `giftEvents()` ở `public/gifts.js`, như giao diện hiện tại. Không cộng thẳng bằng `SUM`, vì một chuỗi combo có nhiều dòng. Nếu đo thấy chậm hơn 200 ms mỗi kênh, thêm bảng `gift_streaks` được tính sẵn khi nạp.

## Giao thức đồng bộ

HTTP/1.1 JSON qua `node:http`. Máy chủ đồng bộ trên máy chính nghe `127.0.0.1:7451`. Máy phụ đi qua SSH tunnel và gửi `Authorization: Bearer <token>` trong mọi yêu cầu, kèm phiên bản giao thức. Máy chính từ chối máy phụ không tương thích kèm thông báo cần cập nhật.

| Yêu cầu | Chiều | Nội dung |
|---|---|---|
| `POST /sync/hello` | phụ → chính | `node_id`, phiên bản, nền tảng. Trả `rev` hiện tại và giờ máy chính để đo độ lệch |
| `GET /sync/poll?since=&wait=25` | chính → phụ | Chờ tối đa 25 giây. Trả các dòng có `rev > since` của mọi bảng dùng chung và các lệnh tức thời |
| `POST /sync/ops` | phụ → chính | Lô thao tác từ `outbox`. Trả dòng kết quả hoặc lý do từ chối cho từng `op_id` |
| `POST /sync/handoff` | phụ → chính | Máy giữ đầy chỗ xin chuyển một lịch. Trả máy nhận, hoặc báo không có máy nào |
| `POST /sync/start` | phụ → chính | "Ghi ngay" từ web máy phụ khi để tự chọn máy. Máy chính chọn máy rồi gửi lệnh `start` |
| `POST /sync/events` | phụ → chính | `{file, folder, from_byte, text}` cho `events.jsonl` hoặc `system-events.jsonl`. Trả vị trí đã xác nhận |
| `PUT /sync/files/:folder/:name` | phụ → chính | `summary.json`, `music.json`, ảnh bìa, avatar phiên, `interactions.jsonl.zst` |
| `POST /sync/delete` | phụ → chính | Xóa phiên |
| `POST /sync/status` | phụ → chính | Mỗi 15 giây: phiên đang ghi, trạng thái lịch, kết quả kiểm tra LIVE, lỗi kiểm tra, kết quả lệnh. Trả bảng LIVE gộp và tải của mọi máy |
| `GET/PUT /sync/blobs/:sha` | hai chiều | Avatar kênh theo mã băm |

Chi tiết:

- Máy phụ luôn tự gọi tới máy chính, nên máy chính không cần biết địa chỉ máy phụ.
- Lệnh tức thời gồm: `start` (ghi ngay), `stop` (dừng ghi), `checkSaved` (kiểm tra danh sách kênh). Lệnh có thời hạn 60 giây.
- Máy chính cũng là một máy nhận việc. Lệnh cho chính nó đi thẳng qua `control.sock`, không qua HTTP. Máy phụ ngoại tuyến thì web báo ngay, không thực hiện muộn.
- Máy phụ gửi sự kiện từ JSONL, không từ DB, để máy chính nhận đúng dữ liệu gốc. Máy chính nối vào `.recorder/archive/<node_id>/<folder>/events.jsonl`, nạp vào `events.sqlite`, rồi nén zstd khi phiên kết thúc.
- Đang ghi thì gửi sự kiện mỗi 30 giây. Khi phiên kết thúc thì gửi phần còn lại và các tệp.
- Tệp phụ thay đổi sau khi phiên kết thúc (`music.json` khi nhận diện nhạc, `summary.json` khi phân tích lại) sẽ đặt `files_dirty = 1`. Web báo recorder qua `control.sock`, vòng đồng bộ sau gửi lại.
- `/sync/files` và `/sync/delete` chỉ nhận `folder` khớp mẫu tên phiên hiện có. Không nhận `/`, `.` hoặc `..`.

## Chia việc

Mọi việc gọi TikTok gồm hai loại: kiểm tra LIVE (vài yêu cầu HTTP) và ghi (một kết nối WebSocket cùng một luồng video hoặc âm thanh suốt phiên). Máy chính quyết định máy nào làm việc gì. Các máy chỉ quyết định khi mất kết nối với máy chính.

### Tải và sức chứa

- Mỗi máy gửi danh sách phiên đang ghi qua `/sync/status` mỗi 15 giây. Máy chính giữ trong bộ nhớ, không lưu DB.
- Tải của máy là `số phiên đang ghi / max_jobs`. Web máy chính hiện tải từng máy, ví dụ `osv 6/16`, `Mac 5/15`, cùng ô sửa `max_jobs` và `max_video`.
- Máy nhận được việc ghi khi thỏa hai điều kiện: đang trực tuyến (có `/sync/status` trong 45 giây), và còn chỗ cho loại kênh đó: số kênh chỉ dữ liệu (`none`, `audio`) đang ghi nhỏ hơn `max_jobs`, hoặc số kênh có hình đang ghi nhỏ hơn `max_video`. Hai giới hạn đếm riêng (migration `002-max-video.sql` thay cờ `video` cũ: `video = 0` thành `max_video = 0`, `video = 1` thành `max_video = max_jobs`).
- `max_jobs` là giới hạn cứng. Recorder từ chối bắt đầu phiên thứ `max_jobs + 1`, kể cả khi người dùng bấm "Ghi ngay" trên chính máy đó.

### Chọn máy

| Tình huống | Cách chọn |
|---|---|
| Tạo lịch tự ghi (`auto`; `timer` đã bỏ ở migration 004) | Trong các máy nhận được việc, chọn máy có ít lịch nhất so với `max_jobs`. Gán cả `home` và `owner` cho máy đó. Người dùng có thể chọn máy cụ thể |
| Ghi ngay | Chọn máy có tải thấp nhất. Người dùng có thể chọn máy cụ thể |
| Kênh có hình | Xét `video_priority` trước (số nhỏ hơn trước), rồi mới tới tải |
| Hòa | Ưu tiên máy có nhiều chỗ trống hơn, rồi tới máy chính |
| Máy phụ mất kết nối | Tạo lịch và ghi ngay đều dùng chính máy đó. Ghi ngay không vượt `max_jobs` |

Không tự cân bằng lại khi thêm máy mới. Web có nút "Chuyển máy" cho từng lịch.

### Chuyển lịch

- **Máy giữ đầy:** máy giữ phát hiện LIVE nhưng đã đủ `max_jobs` thì gọi `/sync/handoff`. Máy chính chuyển `owner` cho máy nhận được việc có tải thấp nhất. Máy mới thấy kết quả LIVE vừa kiểm tra (trong `recentCheck`) nên ghi ngay, không hỏi lại TikTok. Không có máy nào nhận được thì lịch tiếp tục chờ, và máy chính ghi sự kiện vận hành `noCapacity` để web cảnh báo.
- **Máy giữ ngoại tuyến 5 phút:** máy chính chuyển các lịch của máy đó sang máy khác theo cùng cách chọn. Lịch đang được ghi trên máy ngoại tuyến cũng chuyển, vì máy chính không còn biết trạng thái của nó.
- **Về máy nhà:** khi `home` trực tuyến lại và còn chỗ, các lịch đang không ghi được chuyển về `home`. Lịch đang ghi về nhà sau khi phiên kết thúc.

Máy phụ chỉ mất kết nối mà vẫn chạy sẽ tiếp tục chạy lịch của nó. Trong lúc đó, máy được chuyển lịch cũng ghi kênh đó, nên có thể có hai phiên trùng một LIVE. Lọc trùng theo `message_id` xử lý được, chỉ tốn thêm yêu cầu tới TikTok trong thời gian mất kết nối. Khi kết nối lại, máy phụ nhận `owner` mới, bỏ lịch và ghi nốt phiên đang ghi.

### Kiểm tra LIVE

- Kênh có lịch: máy giữ lịch tự kiểm tra theo `local_settings.checks` như hiện tại. Lịch đã chia theo máy nên việc kiểm tra cũng được chia.
- Vòng kiểm tra kênh đã lưu (bấm tay, và mỗi 15–20 phút) do máy chính khởi động. Máy chính bỏ các kênh vừa kiểm tra trong `recentCheck` hoặc đang được ghi ở bất kỳ máy nào. Phần còn lại chia đều cho các máy trực tuyến qua lệnh `checkSaved {names}`. Hàm `checkSaved(names)` trong manager đã nhận danh sách tên.
- Mọi máy gửi kết quả kiểm tra qua `/sync/status`. Máy chính gộp lại và trả bảng LIVE cho mọi máy.
- Máy phụ mất kết nối không tự chạy vòng định kỳ, chỉ kiểm tra khi người dùng bấm.
- Máy kiểm tra lỗi 3 lần liên tiếp (thường do bị giới hạn) thì báo trong `/sync/status`. Máy chính không giao lượt kiểm tra cho máy đó trong 30 phút.

## Khi mất kết nối

| Việc | Máy phụ | Máy chính |
|---|---|---|
| Ghi, lịch đã có, tự ghi | Chạy theo bản cục bộ, trong giới hạn `max_jobs` | Đánh dấu máy phụ ngoại tuyến sau 45 giây không có `/sync/status`. Sau 60 giây, ghi thay các kênh máy đó đang ghi (D23). Sau 5 phút, chuyển các lịch còn lại của máy đó đi |
| Vòng kiểm tra kênh đã lưu | Chỉ khi người dùng bấm | Chia cho các máy còn trực tuyến |
| Sửa kênh, nhãn, ghi chú, cấu hình, lịch, xóa phiên | Áp cục bộ, xếp vào `outbox`. Lịch mới gán cho chính máy này | — |
| Thống kê, tìm kiếm | Trên `events.sqlite` cục bộ | Thiếu phần chưa gửi lên, hiện mốc dữ liệu mới nhất của từng máy |
| Kết nối lại | Gửi `outbox`, rồi sự kiện từ `uploaded_bytes`, rồi kéo thay đổi. Bỏ các lịch đã bị chuyển đi | Áp theo thứ tự nhận. Trả lịch về máy nhà nếu còn chỗ |

Web máy phụ hiện trạng thái đồng bộ: trực tuyến, số thao tác đang chờ, lần đồng bộ cuối.

## Bảo mật

- Web mọi máy vẫn chỉ nhận `127.0.0.1`. Cổng đồng bộ trên `osv` cũng chỉ nhận `127.0.0.1`.
- Mỗi máy phụ có token ngẫu nhiên 32 byte riêng, tạo bằng `pnpm node:invite <tên>` trên máy chính. Máy chính chỉ lưu SHA-256 của token. Token đủ dài nên không cần scrypt. Thu hồi được từng máy.
- `state.sqlite`, `events.sqlite`, `archive/` có quyền `0600` hoặc `0700`. Dữ liệu chứa username và nội dung bình luận.

## Vận hành

- SSH tunnel do recorder của máy phụ tự giữ (`src/tunnel.js`, `pnpm node:join ssh://…`), tự chạy lại khi rớt. Không còn unit tunnel riêng.
- Trên máy Linux, recorder và api chạy bằng systemd. Web chạy trên Mac (D21).
- Thêm máy mới: `pnpm node:invite <tên>` trên máy chính, chép `node.json` sang máy mới, đặt `max_jobs` và `max_video` trên web máy chính.
- Sao lưu: máy chính chạy `VACUUM INTO` cho `state.sqlite` mỗi ngày, giữ 7 bản trong `.recorder/backups/`. `events.sqlite` không cần sao lưu vì dựng lại được từ `archive/`.
- `pnpm db:rebuild`: xóa và dựng lại `events.sqlite` từ JSONL (máy phụ) hoặc từ `archive/` (máy chính).
- Nếu `osv` hỏng hẳn, chuyển một máy phụ thành máy chính bằng tay: sửa `node.json`, đặt `meta.rev` bằng `synced_rev`, mời lại các máy còn lại. Ba máy không cần lệnh riêng cho việc này.
- Migration: `src/db/migrations/<db>/NNN-*.sql` (`events/`, sau này `state/`), theo dõi bằng `PRAGMA user_version`. Mã cũ gặp DB có phiên bản mới hơn sẽ báo lỗi thay vì ghi sai.

## Chạy trên Linux

- `src/storage.js` dò ổ trong `/Volumes`. Trên Linux cấu hình đường dẫn lưu trực tiếp trong `storage.local.json`.
- Nhận diện nhạc dùng ShazamKit (`native/`), chỉ có trên macOS. Trên Linux tắt tính năng này. Mac vẫn nhận diện được cho phiên của chính nó.
- `osv` cần cài thêm Node 24 (bản arm64) và yt-dlp. ffmpeg 8.0.1 đã có.

### Giới hạn tài nguyên

- Ghi video chỉ chép luồng (`-c copy`), tốn ít CPU. Phần trích ảnh theo chu kỳ (`select` trong `src/media.js`) phải giải mã mọi khung hình nên tốn CPU nhiều nhất.
- Mỗi phiên là một tiến trình Node riêng (khoảng 50–80 MB) cộng ffmpeg nếu ghi video hoặc âm thanh. `max_jobs` đặt theo RAM và CPU đo được, không theo con số ví dụ.
- `osv` (1 OCPU, 5,9 GB RAM): chạy thêm máy chủ đồng bộ, nạp sự kiện của mọi máy và web. Trước khi nâng `max_jobs`, đo tải khi ghi đồng thời. Ghi video có trích ảnh tốn CPU nhất. Video cũng làm đầy ổ nhanh: dữ liệu khảo sát cho khoảng 0,3 GB mỗi giờ mỗi luồng, nên 90 GB chỉ chứa khoảng 300 giờ-luồng video. Nên giữ `max_video` của `osv` thấp hoặc dọn video định kỳ.
- Mac mini: máy duy nhất ghi video lâu dài trên ổ KIOXIA480. Không chạy 24/7 nên lịch được chuyển đi khi Mac tắt (D19).
- Máy 1/8 OCPU khi có: `video = 0`, không bật web.
- Thống kê kênh hiện dùng 326 MB RAM sau 2 kênh. Chuyển sang SQL là điều kiện để chạy web trên máy chủ.

### Dung lượng trên `osv`

| Phần | Mỗi năm (ước tính) |
|---|---|
| `events.sqlite` | 6–8 GB |
| `archive/` `events.jsonl.zst` (nén 1/8,8) | khoảng 2,5 GB |
| `archive/` `interactions.jsonl.zst` (nén 1/33) | khoảng 13,5 GB |
| Tổng | khoảng 22–24 GB, `osv` còn 90 GB |

Video của máy phụ không đưa lên máy chính. Video do chính `osv` ghi tính riêng, xem mục trên.

## Các bước triển khai

| Bước | Nội dung | Điều kiện hoàn thành |
|---|---|---|
| 0 ✅ | `LIVE_RECORDER_HOME` cho mọi đường dẫn (`.recorder/`, `control.sock`, `accounts/`, `storage.local.json`, `recordings/`). Tạo `node_id` | Hai bản chạy song song trên một máy với hai thư mục và hai cổng web |
| 1 ✅ | `src/db/` gồm lớp bọc, migration, trình nạp `events.jsonl` chạy trong manager. Lệnh `db:rebuild` | Số liệu từ SQL khớp `channelStats` hiện tại trên 66 phiên. Lệch chỉ được phép ở phần lọc trùng `message_id` |
| 2 ✅ | Chuyển `channel-stats.js` sang SQL. Thêm tìm bình luận, lịch sử người xem | Kiểm thử đơn vị với DB trong bộ nhớ, kiểm tra e2e |
| 3 ✅ | Nén `interactions.jsonl` khi phiên kết thúc, lệnh nén phiên cũ, đọc `.zst` trong web | Tải tệp gốc và khôi phục avatar vẫn đúng |
| 4 ✅ | `state.sqlite` và `shared-state.js`, chuyển các tệp JSON và ghim kênh vào, vẫn xuất tệp cũ. Lịch cũ có `home` và `owner` là máy hiện tại. `system-events.jsonl` do manager ghi, `record.js` gửi qua IPC | Chế độ `standalone` chạy như trước |
| 5 ✅ | Máy chủ đồng bộ, `node.json`, `node:invite`, `/sync/poll`, `outbox` | Hai bản trên cùng máy đồng bộ đúng, kể cả khi ngắt giữa chừng |
| 6 ✅ | Gửi sự kiện, tệp và lệnh xóa lên máy chính, `archive/`, thư viện và thống kê toàn hệ thống trên máy chính | Phiên của máy phụ xuất hiện trên `osv`. Xóa trên máy phụ thì mất trên `osv` |
| 7 ✅ | Chia việc: `max_jobs`, `max_video`, chọn máy khi tạo lịch và ghi ngay, lệnh tức thời, chia vòng kiểm tra, hiện tải trên web | Hai bản trên cùng máy nhận lịch theo tải. Bản đầy chỗ chuyển được lịch cho bản kia |
| 8 ✅ | Chuyển lịch khi máy ngoại tuyến và trả về máy nhà | Tắt một bản 5 phút thì lịch sang bản kia. Bật lại thì lịch về. Thử hai máy cùng tạo lịch một kênh khi mất kết nối |
| 9 ✅ | Chạy trên Linux, systemd, SSH tunnel tự khởi động lại, sao lưu tự động | Triển khai thật với `osv` và Mac mini |

Bước 0–4 có ích ngay cả khi chỉ có một máy. Bước 5 trở đi mới cần `osv`.

Kết quả bước 0–2 (2026-12-17, Mac mini):

- Bước 0: `src/paths.js` là nơi duy nhất tính đường dẫn dữ liệu. `src/node.js` tạo `.recorder/node.json` (`role: standalone`) lần đầu chạy. Đã chạy hai bản song song, mỗi bản một thư mục và một cổng web.
- Bước 1: `src/db/sqlite.js`, `src/db/migrations/events/001-init.sql`, `src/db/events.js` (trình nạp, `recordingData()`), `pnpm db:rebuild`. Lần đầu recorder khởi động sẽ nạp toàn bộ phiên cũ. `tests/e2e/check-db.mjs` so SQL với `reduceRecording()` và `stats.csv`: 67/67 phiên khớp hoàn toàn. 510 nghìn dòng nạp trong 11,8 giây, ra tệp 150 MB.
- Bước 2: `channelStats()` đọc từ SQL, `summarize()` và `giftEvents()` giữ nguyên. Thống kê 17 kênh mất 0,6 giây, so với 1,5 giây khi đọc JSONL. RSS 216 MB, so với 480 MB. Kết quả chỉ lệch ở phần lọc trùng `message_id`. Thêm `GET /comments` (FTS5) và `GET /viewer` (lịch sử một người xem qua mọi kênh). Trên trang Thống kê có ô tìm bình luận, và bấm vào tên người sẽ mở hộp lịch sử. Kiểm tra e2e ở `tests/e2e/check-search.mjs`.

Kết quả bước 3 (2026-12-17, Mac mini):

- `src/interactions.js` nén bằng `node:zlib` (zstd mức 3, có checksum). Tệp được ghi ra `.zst.<pid>.partial` rồi đổi tên, xóa bản gốc sau cùng. Vì vậy dừng giữa chừng không mất dữ liệu, và chạy lại không gây hại.
- `record.js` nén mỗi đoạn sau `analyze()`, cả khi kết thúc lẫn khi đổi chất lượng. Manager nén lại các đoạn khi tiến trình con đóng, để xử lý trường hợp tiến trình bị giết.
- `pnpm interactions:pack` nén các phiên cũ. Lệnh bỏ qua phiên manager đang ghi, và phiên có `events.jsonl` hoặc `interactions.jsonl` thay đổi trong 10 phút gần nhất (trường hợp `pnpm start` chạy ngoài manager).
- Web vẫn hiện `interactions.jsonl` trong danh sách tệp và giải nén khi tải. Khôi phục avatar đọc được `.zst`. Kiểm tra e2e ở `tests/e2e/check-pack.mjs`.
- Thử trên bản sao phiên lớn nhất: 905 MB còn 23 MB (1/38,9), nén mất 0,6 giây. Giải nén ra đúng từng byte (SHA-256 khớp). Chưa chạy lệnh trên dữ liệu thật trong `KIOXIA480`.

Kết quả bước 4–8 (2026-12-17, Mac mini, hai bản chạy song song):

- Bước 4: `src/db/state.js` (quy tắc áp, đọc, `outbox`, kéo theo `rev`), `src/shared-state.js` (ghi cục bộ, nhập tệp JSON cũ một lần, xuất lại tệp cũ sau mỗi thay đổi), `src/system-events.js`. Manager đọc lịch của mình từ `state.sqlite` mỗi 5 giây và ngay sau mỗi lần đồng bộ. Ghim kênh chuyển từ `localStorage` lên máy chủ khi mở trang. Nhập thử dữ liệu thật (12 lịch, 17 nhãn, cấu hình 16 kênh) trên bản sao: khớp hoàn toàn. Kiểm tra e2e ở `tests/e2e/check-state.mjs`.
- Bước 5: `src/sync/server.js` (máy chủ trong recorder máy chính, cổng `LIVE_RECORDER_SYNC_PORT`, mặc định 7451), `src/sync/client.js` (máy phụ), `src/node-admin.js` (`node:invite`, `node:join`, `node:list`, `node:set`, `node:revoke`). Long poll trên máy chính kiểm tra `meta.rev` mỗi 250 ms, vì web sửa dữ liệu trong tiến trình khác. Máy phụ ngắt long poll khi `outbox` có thao tác mới.
- Bước 6: máy phụ gửi `events.jsonl` và `system-events.jsonl` theo vị trí byte (tối đa 1 MB mỗi lần, luôn cắt ở cuối dòng), rồi gửi tệp phụ và báo kết thúc. Máy chính nạp vào `events.sqlite` với `node_id` của máy phụ và nén `events.jsonl` khi phiên kết thúc. Thư viện, phòng xem nhật ký và thống kê trên máy chính có phiên của máy phụ. Tên và avatar kênh dùng chung qua `accounts` và `.recorder/blobs/<sha>`: máy nào vừa lấy thì máy khác dùng lại, không hỏi TikTok.
- Bước 7: `max_jobs` là giới hạn cứng trong manager. Máy chính chọn máy theo tải, gửi lệnh `start`, `stop`, `checkSaved`, `recordPlan`. Web có ô "Máy ghi", ô chuyển máy trên từng lịch, bảng "Máy ghi" trong Cài đặt và nhật ký vận hành gần đây.
- Bước 8: máy chính chạy `rebalance()` mỗi 5 giây: chuyển lịch khỏi máy ngoại tuyến quá 5 phút và trả lịch về máy nhà. Kiểm tra e2e ở `tests/e2e/check-sync.mjs`. Máy phụ đi qua một proxy TCP mà kịch bản cắt được, giống SSH tunnel bị đứt. Kịch bản gồm sửa hai chiều, sửa khi mất kết nối, hai máy cùng tạo lịch một kênh khi mất kết nối, xóa phiên, ghi trên máy khác, chuyển lịch khi đầy, chuyển bằng tay, chuyển khi ngoại tuyến rồi về nhà, chia vòng kiểm tra, sao lưu và `db:rebuild` từ `archive/`. `LIVE_RECORDER_TIME_SCALE=0.02` thu mọi khoảng thời gian đồng bộ để chạy trong khoảng 1 phút. Giao diện kiểm tra ở `tests/e2e/check-sync-ui.mjs`.
- Bước 9 (đã làm một phần): `deploy/systemd/` (recorder, web, SSH tunnel cho máy Linux), `deploy/launchd/` (SSH tunnel cho Mac), sao lưu tự động. Tìm nhạc báo rõ là chỉ chạy trên macOS. Kiểm thử đơn vị và các e2e `check-pack`, `check-state`, `check-sync` đã chạy đạt trong container Linux `node:24`. Có 6 bài kiểm thử đơn vị không chạy được trong container, vì container không có ffmpeg. Còn lại: cài Node 24 và yt-dlp trên `osv`, triển khai thật và đo tải.
- Bước 9, triển khai thật (2026-12-17):
  - `osv` (Ubuntu 26.04, aarch64, Node 26.15 qua vite-plus) đã chạy LiveRecorder bản cũ trong tmux với 19 lịch. Dừng bộ ghi, kéo code mới, `pnpm node:invite "Mac mini" --self osv`, rồi chạy lại trong các pane tmux cũ. Chưa chuyển sang systemd: các unit trong `deploy/systemd/` dùng `/usr/bin/env node`, nên khi dùng phải trỏ tới Node của vite-plus.
  - Tệp JSON cũ của `osv` nhập đủ: 20 kênh đã lưu, 19 lịch, 15 ghi chú.
  - Giới hạn tách thành hai loại: `max_jobs` cho kênh chỉ dữ liệu, `max_video` cho kênh có hình (migration `002-max-video.sql` thay cờ `video`). `osv` đặt 12/4, Mac mini tạm đặt 12/4.
  - Mac mini: tunnel tới cổng 7451 chạy bằng devt-tunnel (mục `liverecorder-sync`, nhóm `devt-music`, tự bật khi mở app) thay cho `deploy/launchd`. Recorder và web chạy bằng các mục devt-tunnel `pnpm-run-recorder` và `npm-run-web` sẵn có. Mac không chạy bộ ghi lúc tham gia nên không có phiên nào bị ngắt.
  - Lần tham gia đầu, Mac gửi 86 phiên cũ (khoảng 340 MB nhật ký sự kiện) lên `osv` trong khoảng 8 phút. Bản đầu tiên gửi hết phần tồn rồi mới kéo dữ liệu về. Đã sửa: mỗi vòng chỉ gửi tối đa 10 giây (`timing.uploadSlice`). Bản sửa có hiệu lực ở lần chạy lại tiếp theo của bộ ghi trên Mac.
  - Sau khi đồng bộ, hai máy thấy cùng 31 lịch và 31 kênh đã lưu. Thư viện của `osv` có 87 phiên của Mac. Tải của `osv` khi ghi 5 kênh dữ liệu khoảng 0,2–0,3.

Chỗ khác so với thiết kế ban đầu:

- `channels` có thêm `saved_at`, `pinned_at`. `channel_tags` có thêm `added_at`. Các cột này giữ thứ tự người dùng thêm.
- `plans.owner = ''` khi máy phụ trực tuyến tạo lịch mà không chọn máy. Máy phụ chưa chạy lịch đó cho tới khi máy chính chọn máy.
- Lời mời là dòng `nodes` có `id = 'pending-…'` và `rev = 0`, nên chưa được đồng bộ. Lần `/sync/hello` đầu tiên đổi `id` thành mã máy phụ đang có, nên `node_id` của các phiên cũ giữ nguyên.
- Sửa và xóa lịch từ máy khác chỉ được nhận nếu `owner` vẫn đúng như máy gửi thấy. Như vậy web máy phụ vẫn hủy được lịch của máy khác.
- Xóa phiên đi qua `outbox` như một thao tác (`entity = 'recording'`), không cần `/sync/delete` riêng.
- Thêm `/sync/command` (máy phụ dừng phiên trên máy khác qua máy chính) và `/sync/check` (máy phụ bấm "Kiểm tra LIVE" thì máy chính chia vòng).
- `events.sqlite` có thêm bảng `system_files` (migration 002) lưu vị trí nạp và vị trí đã gửi của `system-events.jsonl`.

## Việc cần kiểm tra

- Tải của `osv` khi ghi đồng thời nhiều luồng (`none`, `audio`, video không trích ảnh), để đặt `max_jobs` và `max_video`.
- IP Oracle của `osv` có bị TikTok giới hạn chặt hơn IP gia đình hay không. Nếu có, giảm phần kiểm tra giao cho `osv`.
- Máy 1/8 OCPU khi có: RAM, dung lượng trống, hệ thống tệp, kiến trúc CPU, Node, ffmpeg, yt-dlp.

## Phụ lục A: khảo sát dữ liệu ngày 2026-12-17

Nguồn: `/Volumes/KIOXIA480/ProgramData/LiveRecorder/recordings` (exFAT), dữ liệu từ 14 đến 17/12/2026.

| Chỉ số | Giá trị |
|---|---|
| Phiên, kênh, LIVE | 66, 17, 34 (12 LIVE nhiều phiên) |
| Giờ ghi | 90,8 giờ |
| Sự kiện | 463.032, trung bình 5.100 mỗi giờ, đỉnh 61 mỗi giây trong một phiên |
| Tỷ lệ loại | `roomUser` + `sample` 40%, `member` 25%, `like` 20%, `chat` 9%, `gift` 5% |
| Người tương tác | 95.090, trong đó 5.787 người ở nhiều kênh |
| `messageId` | Có ở mọi dòng tương tác. 74 trùng trên 277.678 |
| `events.jsonl` | 249 MB, trung bình 770 byte mỗi dòng do lặp `profile`. zstd mức 3 còn 1/8,8 |
| `interactions.jsonl` | 4,87 GB, 12–29 KB mỗi sự kiện. zstd mức 3 còn 1/33, mức 19 còn 1/50 |
| URL avatar | Có chữ ký `x-expires`, hết hạn sau khoảng 2 ngày |
| Video MKV | 27,5 GB |
| `media` | 29 GB, 42.841 tệp |

Thử nhập vào SQLite (`node:sqlite`, SQLite 3.54, Mac mini):

| Hạng mục | Kết quả |
|---|---|
| Nhập 279 nghìn sự kiện và 184 nghìn mẫu số liệu | 2,2 giây. Thêm chỉ mục và FTS5: 0,3 giây |
| Kích thước | 91 MB (bảng `users` 42 MB do URL avatar dài) |
| Top người tặng quà một kênh | 2,8 ms. Cần đo lại khi gộp chuỗi combo bằng `giftEvents()` |
| Top người bình luận mọi kênh | 12,5 ms |
| Các LIVE một người đã tham gia | 13,7 ms |
| Tìm "xin chao" | 1,4 ms, khớp cả "Xin chào" |
| `channelStats` hiện tại | 120–180 ms mỗi kênh khi chưa có bộ nhớ đệm, 326 MB RAM sau 2 kênh |

Ước tính khoảng 42 triệu sự kiện và 6–8 GB `events.sqlite` mỗi năm, dựa trên 4 ngày đầu nên sai số lớn. Trên `osv` (1 OCPU ARM), thời gian nạp có thể chậm hơn Mac mini vài lần nhưng vẫn trong mức giây.
