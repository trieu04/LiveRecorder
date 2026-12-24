# Web trên Mac, recorder trên server

Thiết kế đã duyệt: "LiveRecorder: đề xuất thiết kế luồng và UI nhiều server" (phương án C sửa đổi). Tài liệu này mô tả phần đã làm và cách dựng trên từng máy. Cơ chế đồng bộ dữ liệu vẫn như `docs/database-design.md`.

## Ba máy

| Máy | Chạy | Giữ tunnel |
|---|---|---|
| `osv` (máy chính) | `pnpm run recorder` và `pnpm run api`. Không chạy web | Không |
| `fd` (máy phụ, ổ HDD) | `pnpm run recorder`. Ưu tiên ghi kênh có hình | Recorder giữ tunnel `fd → osv` tới `sync.sock` |
| Mac mini | `pnpm run web`. Recorder chỉ chạy khi cần ghi trên Mac | Web giữ tunnel `Mac → osv` tới `api.sock` và tunnel tới `media.sock` của từng máy |

Không máy nào mở cổng TCP ra ngoài. Mọi tunnel chuyển tiếp Unix socket (`ssh -L local.sock:remote.sock`), nên không có cổng cố định để đụng nhau. Socket có quyền `0600`, ai SSH được vào máy mới dùng được.

## Socket trên mỗi máy

| Socket | Do ai mở | Dùng cho |
|---|---|---|
| `.recorder/control.sock` | recorder | web hoặc api trên cùng máy điều khiển recorder |
| `.recorder/sync.sock` | recorder máy chính | máy phụ đồng bộ (cổng TCP 7451 vẫn mở song song, chỉ `127.0.0.1`, để máy phụ cũ chạy tiếp) |
| `.recorder/media.sock` | recorder mọi máy | đọc ảnh, HLS, `events.jsonl` của phiên trên máy đó. Chỉ đọc, cần `media_token` |
| `.recorder/api.sock` | `pnpm run api` trên `osv` | web trên Mac đọc và sửa dữ liệu. Giống web cũ nhưng không có trang |

`media_token` được recorder tạo một lần, lưu trong `node.json` và gửi lên máy chính trong bảng `nodes`. Web trên Mac lấy token của mọi máy qua `GET /media-tokens` trên `api.sock`. Token không đi qua trình duyệt.

## Tunnel do tiến trình tự giữ (`src/tunnel.js`)

- Chạy `ssh -N -o BatchMode=yes -o ExitOnForwardFailure=yes -o StreamLocalBindUnlink=yes -o ServerAliveInterval=15 -L <socket ở máy này>:<socket ở máy kia> <máy>`.
- ssh thoát thì chạy lại sau 2, 4, 8 … tối đa 60 giây. Tunnel đứng được một phút thì tính lại từ 2 giây.
- Máy kia tắt `AllowStreamLocalForwarding` thì ssh báo `administratively prohibited`. Nếu cấu hình có cổng TCP ở máy kia (`remotePort`, hoặc `--tcp-port` khi chạy lệnh), tunnel chuyển sang một cổng ngẫu nhiên còn trống ở `127.0.0.1` máy này.
- macOS giới hạn đường dẫn socket 104 byte. Socket cục bộ nằm trong `.recorder/` với tên ngắn (`t-sync.sock`, `w-api.sock`, `w-m-<8 ký tự>.sock`).
- Trạng thái tunnel có trong `list` của recorder, gửi lên máy chính, và hiện trên thanh máy của web.
- Cần SSH bằng khóa, không hỏi mật khẩu (`BatchMode=yes`). Tên máy là tên trong `~/.ssh/config`.

## Web trên Mac (`src/remote-web.js`)

`pnpm run web` đọc `node.json`. Có `"web": { "api": … }` thì chạy web lấy dữ liệu từ máy chính, không thì chạy web cũ (`src/local-web.js`).

- Trang, script và font phục vụ ngay trên Mac.
- Dữ liệu JSON đi qua `api.sock`. Mỗi câu trả lời được giữ trong bộ nhớ cùng ETag. Lần sau hỏi kèm `If-None-Match`, không đổi thì `osv` trả 304 và Mac dùng bản đã giữ.
- Ảnh (bìa, avatar, ảnh chụp, ảnh xem trước) giữ trên đĩa Mac ở `.recorder/web-cache/`, tối đa 2 GB, bỏ ảnh lâu không xem trước. Ảnh lấy từ `osv`, không có thì lấy từ máy đã ghi.
- Video (HLS) đi thẳng từ máy đã ghi qua `media.sock` của máy đó, không giữ lại. Chuẩn bị HLS cho phiên trên `fd` thì `fd` làm (lệnh `prepare`).
- `osv` chỉ giữ bản sao nhật ký của phiên ghi trên máy khác, không có video, danh sách phát và phần lớn ảnh. Web trên Mac hỏi máy đã ghi (`GET /v1/files/<phiên>` trên `media.sock`) rồi bổ sung vào câu trả lời của `osv` (`src/remote-media.js`): độ dài bản phát, có video, ảnh bìa trong `/sessions`; bản phát sẵn sàng, ảnh chụp, tệp gốc trong `/data`. Phiên đang ghi hỏi lại mỗi vài giây, phiên đã xong mỗi nửa giờ, không quá 4 câu hỏi cùng lúc.
- `/live.m3u8` (phát nối các lần ghi cùng phòng, kể cả phiên đang LIVE) ghép từ `play.m3u8` của máy đang giữ từng phần. Đoạn video và tệp gốc (`/download`) lấy thẳng từ máy đó.
- Phòng xem coi phiên đang ghi trên máy khác (osv để phiên mở là `remote` và máy đó còn báo kênh trong `remoteJobs`) là đang ghi: hiện "Đang ghi", chấm LIVE ở cột trái, nút về điểm LIVE khi có video, và "Dừng ghi" dừng đúng máy đó.
- Lệnh (ghi, dừng, sửa) luôn gửi tới `osv`, không bao giờ giữ lại.
- Mất `osv`: trang hiện dữ liệu đã giữ, thanh máy báo "Mất kết nối máy chính", mọi thao tác sửa trả lỗi. Nối lại thì như cũ.

## Theo dõi LIVE

- `GET /live-now`: mọi phiên đang ghi trên mọi máy, lấy từ `/v1/status` của từng `media.sock`. Giao diện không còn bảng "Đang LIVE" riêng; thẻ kênh đã cho biết kênh nào đang ghi và trên máy nào.
- `GET /follow?id=`: bình luận, quà và số người xem của phiên đang ghi, bằng server-sent events. Web trên Mac đọc phần mới của `events.jsonl` từ máy đang ghi mỗi 2 giây (HTTP Range).
- Không tới được máy đang ghi thì đọc bản sao trên `osv` (`GET /journal`), trễ tối đa khoảng 30 giây. Sự kiện `source` cho biết đang đọc từ đâu.

## Ghi thay khi một máy mất kết nối

Ví dụ: `fd` mất điện hoặc rớt mạng khi đang ghi. Máy chính (`osv`) lo việc này trong recorder, không cần bật gì thêm.

- **Phát hiện:** máy phụ báo `/sync/status` mỗi 15 giây. Sau 45 giây không có báo cáo, máy đó hiện "ngoại tuyến". Sau 60 giây (`timing.takeover`), máy chính ghi thay mọi kênh mà báo cáo cuối của máy đó còn đang ghi.
- **Ghi thay như cũ:** cùng chất lượng (có hình nếu bản gốc có hình), cùng chu kỳ chụp ảnh, cùng chế độ thích ứng và ảnh LIVE. Máy ghi thay được chọn như "Ghi ngay": còn chỗ, xét "Ưu tiên hình" rồi tới tải, không chọn lại máy vừa mất. Thường là `osv`, có thể là máy phụ khác đang trực tuyến.
- **Hết chỗ ghi hình:** không máy nào còn chỗ cho kênh có hình thì ghi chỉ dữ liệu (bình luận, quà, người xem) và web báo "chỉ dữ liệu vì hết chỗ ghi hình". Không máy nào còn chỗ cả dữ liệu thì kênh chờ, có chỗ là ghi. `max_video` của `osv` nên chừa chỗ cho số kênh có hình `fd` hay ghi.
- **Lịch tự ghi đang ghi** chuyển sang máy ghi thay ngay lúc đó (không đợi 5 phút như lịch đang chờ). Máy nhà vẫn là `fd`, nên lịch về `fd` sau khi phiên ghi thay kết thúc.
- **Không ghi thay khi tắt có chủ đích:** Ctrl+C hay `systemctl stop` gửi báo cáo cuối không còn phiên nào. Phiên vừa bấm "Dừng ghi" trên web cũng không được ghi lại.
- **`fd` quay lại mà vẫn đang ghi đúng phiên cũ** (chỉ mất đường tới `osv`, vẫn nối được TikTok): bản của `fd` đầy đủ hơn, nên máy ghi thay dừng bản của nó và lịch (nếu có) về lại `fd`. Phần chồng lên nhau được lọc trùng theo `message_id` như D20.
- **`fd` quay lại sau khi mất điện** (không còn ghi kênh đó): máy ghi thay ghi tiếp tới hết LIVE, không cắt ngang để trả lại.
- **Trên web:** thẻ kênh và chi tiết kênh hiện "Ghi thay FD", thanh máy hiện "fd ngoại tuyến · osv ghi thay 2 kênh", nhật ký vận hành có "Ghi thay máy mất kết nối" và "Trả lại phiên ghi". `/sessions` có thêm `takeovers`.
- **Đã ghi:** phiên của `fd` (tới lúc mất) và phiên ghi thay trên `osv` cùng phòng LIVE nên gộp thành một LIVE có hai phần, mỗi phần mang nhãn máy đã ghi. Video của mỗi phần nằm trên máy ghi phần đó. Phần của `fd` lên `osv` đầy đủ khi `fd` chạy lại.
- **Chưa làm:** `osv` mất thì không máy nào ghi thay `osv`, vì máy chính là nơi quyết định (D2).

## Cài đặt từng máy

- Bảng "Máy ghi" có thêm cột "Ưu tiên hình" (`nodes.video_priority`, migration 007). Kênh có hình vào máy có số nhỏ hơn trước, rồi mới xét tải. Đặt `fd` = 1, `osv` = 2.
- "Cài đặt riêng của từng máy": chế độ ghi mặc định và ổ lưu của mỗi máy. Mỗi máy báo cài đặt của nó qua `/sync/status`. Lưu thì máy chính gửi lệnh `setLocal` cho máy đó. Máy ngoại tuyến thì không sửa được.
- Nhãn và màu máy (migration 005) hiện ở mọi nơi có tên máy.

## Dựng từng máy

Thứ tự: `osv` trước, rồi `fd`, rồi Mac. Dừng recorder trước khi chạy các lệnh `node:*`.

### `osv`

```sh
pnpm run recorder        # như cũ, đã là máy chính
pnpm run api             # thay cho pnpm run web
pnpm node:invite fd      # in lệnh node:join cho fd, token chỉ hiện một lần
pnpm node:set fd video_priority=1
pnpm node:set osv video_priority=2
```

Bản systemd: `deploy/systemd/liverecorder-recorder.service` và `deploy/systemd/liverecorder-api.service`. Tắt `liverecorder-web.service` trên `osv`.

### `fd`

```sh
pnpm node:join ssh://osv/<đường dẫn tuyệt đối>/.recorder/sync.sock <token>
pnpm run recorder
```

Recorder tự mở tunnel tới `osv`. Không cần `liverecorder-tunnel.service` nữa. Nếu `osv` tắt `AllowStreamLocalForwarding`, thêm `--tcp-port 7451`.

### Mac mini

```sh
pnpm node:web ssh://osv/<đường dẫn tuyệt đối>/.recorder/api.sock --host fd=fd
pnpm run web             # mở http://127.0.0.1:7450
```

`--host <tên máy>=<tên SSH>` khi tên máy trong LiveRecorder khác tên trong `~/.ssh/config`. Ghi mọi `--host` trong cùng một lệnh, vì lệnh mới thay cả danh sách cũ. Cổng, người dùng và `ProxyJump` đặt trong `~/.ssh/config`. Đường tới `media.sock` của máy kia do máy đó báo lên `osv`, Mac không cần biết. Máy kia phải cho `AllowStreamLocalForwarding` vì tunnel media không có đường lùi qua cổng TCP. Mac cần SSH thẳng tới `fd` để xem ảnh, video và theo dõi LIVE trên `fd`. Không có thì vẫn theo dõi được qua bản trên `osv` (trễ hơn). `pnpm node:web off` để quay về web cũ.

Mac chỉ ghi khi cần: cho Mac làm máy phụ như `fd` (`pnpm node:join ssh://osv/…/sync.sock <token>`), chạy recorder trên Mac khi muốn ghi và chọn Mac ở ô "Máy ghi". Khi recorder Mac đang chạy, "Tự chọn theo tải" cũng có thể giao việc cho Mac, nên đặt giới hạn thấp (`pnpm node:set "Mac mini" max_jobs=2 max_video=1`) và "Ưu tiên hình" lớn hơn `fd` và `osv`.

Bản launchd: `deploy/launchd/vn.devt.liverecorder.web.plist`. Bỏ `vn.devt.liverecorder.tunnel.plist` cũ.

## Khác với bản thiết kế

- ETag tính theo nội dung câu trả lời (SHA-1), không theo `meta.rev` cộng bộ đếm sự kiện. Cách này đúng cả với dữ liệu thay đổi liên tục (phiên đang ghi, thống kê) mà không phải theo dõi mọi nguồn thay đổi. Vẫn tiết kiệm băng thông vì câu trả lời không đổi chỉ tốn 304.
- Cổng TCP 7451 của máy chính vẫn mở song song với `sync.sock` để các máy phụ cũ chạy tiếp trong lúc chuyển.

## Kiểm thử

- `pnpm test`: kiểm thử đơn vị, gồm `tunnel.test.js` (ssh giả), `media-gateway.test.js`, `video-priority.test.js`, `takeover.test.js`.
- `node tests/e2e/check-takeover.mjs`: `fd` mất mạng, mất điện, tắt bằng Ctrl+C, bị dừng từ web rồi mất kết nối; `osv` ghi thay hay không và trả lại khi `fd` vẫn ghi.
- `node tests/e2e/check-sync.mjs`, thêm `SYNC_VIA=unix` hoặc `SYNC_VIA=ssh`: đồng bộ hai máy qua TCP, socket, hoặc tunnel do recorder giữ.
- `node tests/e2e/check-remote.mjs`: `osv` chạy recorder và api, `fd` chạy recorder, Mac chạy web. Kiểm tra api, ETag, ghi trên `fd` từ Mac, theo dõi LIVE khi mất và có lại `fd`, ảnh và HLS, sửa cài đặt `fd`, mất `osv` thì chỉ xem.
