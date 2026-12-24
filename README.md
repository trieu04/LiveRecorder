# LiveRecorder

Công cụ dòng lệnh độc lập để phân tích TikTok LIVE. Dùng Node.js 24, pnpm 12.29.0, ffmpeg và yt-dlp trong PATH. Chạy trong thư mục này.

```sh
pnpm install --frozen-lockfile
pnpm start @username
```

Có thể thay @username bằng URL TikTok LIVE. Lệnh `pnpm start @username` ghi trực tiếp một kênh trong terminal hiện tại, độc lập với giao diện web. Nhấn Ctrl+C một lần để dừng và chờ báo cáo. Mỗi lần chạy tạo một thư mục riêng trong recordings. Chạy lại báo cáo từ nhật ký bằng lệnh sau, thay TEN_PHIEN bằng tên thư mục thực tế.

```sh
pnpm start --analyze recordings/TEN_PHIEN
```

| Tệp | Nội dung |
|---|---|
| video.mkv | Video và âm thanh nếu nguồn có, giữ nguyên codec |
| events.jsonl | Mỗi dòng là một sự kiện, gồm thời gian UTC, ms từ lúc bắt đầu phiên, thông tin người tương tác và nội dung nếu có |
| stats.csv | Người xem hiện tại và tổng tim khi có cập nhật và mỗi 5 giây. Ô trống là chưa biết |
| minutes.csv | Phút tính từ 0, đỉnh người xem, tổng tim gần nhất, lượt tim quan sát được và số sự kiện từng loại |
| summary.json | Đỉnh người xem, tổng tim gần nhất và thống kê tương tác cả phiên |

Để tìm đoạn video, lấy ms của tương tác trừ ms của videoStart rồi chia 1000. Đây là ước lượng vì thời gian nhận sự kiện và độ trễ video có thể khác nhau.

observedLikes cộng số tim trong các sự kiện nhận được. lastTotalHearts có thể gồm tim trước khi ghi. gift đếm thông báo, một chuỗi tặng quà có thể phát nhiều thông báo. Dùng groupId, repeatCount và repeatEnd khi phân tích chuỗi.

Công cụ dùng tiktok-live-connector với dịch vụ ký mặc định bên ngoài. Nếu mất kết nối sự kiện, video vẫn ghi khi còn tín hiệu, số liệu chuyển sang trống và phiên trả mã lỗi khi kết thúc. Chưa tự kết nối lại. Nhật ký có tên tài khoản và nội dung bình luận, cần bảo quản riêng tư.

## Cấu trúc thư mục

- `src/` chứa mã Node.js cho CLI, bộ quản lý phiên ghi và máy chủ web.
- `public/` chứa giao diện chạy trong trình duyệt.
- `native/` chứa mã Swift và lệnh biên dịch ShazamKit.
- `tests/unit/` chứa kiểm thử đơn vị. Chạy bằng `pnpm test`.
- `tests/e2e/` chứa các kịch bản kiểm tra giao diện bằng Chrome.
- `docs/` chứa tài liệu thiết kế, gồm `database-design.md` cho database và đồng bộ nhiều máy.

Chạy các lệnh từ thư mục gốc của dự án. Bản ghi mặc định nằm trong `recordings/`, lịch ghi trong `.recorder/` và cấu hình ổ lưu trong `storage.local.json`. Biến `LIVE_RECORDER_HOME` chuyển cả ba sang thư mục khác. Kết hợp với `PORT`, có thể chạy hai bản song song trên một máy, ví dụ `LIVE_RECORDER_HOME=/tmp/lr2 PORT=7460 pnpm run web`.

Recorder chép sự kiện của mọi phiên vào `.recorder/events.sqlite` (SQLite có sẵn trong Node 24). Lần đầu chạy, recorder nạp toàn bộ phiên cũ. Sau đó nó nạp phiên đang ghi mỗi 10 giây. JSONL vẫn là dữ liệu gốc. `pnpm db:rebuild` xóa và dựng lại database từ JSONL khi recorder đang tắt. Không đặt `.recorder/` trên ổ exFAT.

Khi phiên kết thúc, recorder nén `interactions.jsonl` thành `interactions.jsonl.zst` (zstd, còn khoảng 1/35). Trang web vẫn cho tải tệp này dưới tên `interactions.jsonl` và tự giải nén khi tải. `pnpm interactions:pack` nén các phiên cũ. Lệnh bỏ qua phiên đang ghi và phiên có thay đổi trong 10 phút gần nhất.

Kênh đã lưu, ghim, nhãn, ghi chú, cấu hình từng kênh, lịch ghi và tên, avatar kênh nằm trong `.recorder/state.sqlite`. Lần đầu chạy, LiveRecorder nhập các tệp JSON cũ (`saved-channels.json`, `channel-notes.json`, `recording-settings.json`, `checks.json`, `plans.json`). Sau đó các tệp này vẫn được ghi lại sau mỗi thay đổi, để quay về bản cũ không mất dữ liệu. Ghim kênh không còn lưu trong trình duyệt: lần mở trang đầu tiên chuyển ghim cũ lên máy chủ. Sự kiện vận hành (kiểm tra LIVE, bắt đầu và kết thúc ghi, chuyển lịch, lỗi) ghi vào `.recorder/system-events.jsonl`.

## Nhiều máy

Một máy chính (ví dụ `osv`) và các máy phụ cùng nhận việc ghi và kiểm tra LIVE, chia theo sức chứa từng máy. Máy phụ vẫn ghi, đặt lịch, sửa dữ liệu và xem thống kê khi mất kết nối, rồi gửi phần thay đổi lên khi nối lại. Chi tiết thiết kế ở `docs/database-design.md`.

1. Trên máy chính, dừng bộ ghi rồi chạy `pnpm node:invite "Mac mini" --self osv`. Máy đang chạy một mình sẽ thành máy chính. Lệnh in token cho máy phụ, token chỉ hiện một lần.
2. Trên máy phụ, dừng bộ ghi rồi chạy lệnh `pnpm node:join ssh://osv/…/sync.sock <token>` mà lệnh mời in ra. Bộ ghi của máy phụ tự giữ SSH tunnel tới socket đồng bộ của máy chính, không cần tunnel riêng. Kênh, nhãn, ghi chú, lịch và mọi phiên đã ghi của máy phụ sẽ được gửi lên máy chính.
3. Chạy lại bộ ghi trên cả hai máy. Trang Cài đặt có bảng "Máy ghi": số kênh đang ghi trên số tối đa, tách riêng kênh chỉ dữ liệu (`none`, `audio`) và kênh có hình, số lịch, và ô sửa hai giới hạn này (chỉ sửa trên máy chính, hoặc `pnpm node:set "Mac mini" max_jobs=12 max_video=4`; `max_video=0` là không ghi hình).

Khi chạy nhiều máy:

- Ghi ngay và tạo lịch có ô "Máy ghi". "Tự chọn theo tải" chọn máy còn nhiều chỗ nhất. Mỗi lịch có ô chuyển máy. Chuyển bằng tay thì máy mới thành máy nhà của lịch.
- Máy giữ lịch đã ghi đủ số phiên tối đa mà kênh LIVE thì lịch chuyển sang máy còn chỗ, máy đó ghi ngay. Máy giữ lịch ngoại tuyến 5 phút thì máy chính chuyển lịch đi. Máy nhà trực tuyến lại và còn chỗ thì lịch về nhà.
- Máy phụ mất kết nối 1 phút (mất điện, mất mạng) thì máy chính ghi thay các kênh máy đó đang ghi, cùng chất lượng (có hình nếu còn chỗ ghi hình, không thì chỉ dữ liệu). Máy phụ quay lại và vẫn đang ghi phiên đó thì máy chính dừng phần ghi thay. Tắt bộ ghi bằng Ctrl+C hoặc bấm Dừng thì không ghi thay. Chi tiết ở `docs/multi-server-web.md`.
- Vòng kiểm tra kênh đã lưu do máy chính chia đều cho các máy trực tuyến. Máy kiểm tra lỗi 3 lần liên tiếp thì được nghỉ 30 phút.
- Trang web hiện cả phiên của máy phụ (nhật ký, thống kê, ảnh bìa). Web trên Mac xem được cả video của máy phụ, lấy thẳng từ máy đó. Xóa phiên trên máy phụ thì bản sao trên máy chính cũng bị xóa.
- Máy chính sao lưu `state.sqlite` mỗi ngày vào `.recorder/backups/`, giữ 7 bản. `pnpm db:rebuild` trên máy chính dựng lại `events.sqlite` từ phiên của chính nó và `.recorder/archive/`.
- `pnpm node:list` liệt kê các máy. `pnpm node:revoke <tên>` thu hồi token của một máy, lịch của máy đó chuyển sang máy khác.

Web chạy trên Mac và lấy dữ liệu từ máy chính: trên máy chính chạy `pnpm run api` (thay cho web), trên Mac chạy `pnpm node:web ssh://osv/…/api.sock` một lần rồi `pnpm run web`. Thanh máy ở đầu trang Kênh, cài đặt từng máy ở mục "Máy ghi" trong Cài đặt. Chi tiết và cách dựng từng máy ở `docs/multi-server-web.md`. Kênh có hình vào máy có "Ưu tiên hình" nhỏ hơn trước (`pnpm node:set fd video_priority=1`).

Trên Linux, recorder và api chạy bằng systemd (`deploy/systemd/`). Linux không có ShazamKit, nên tìm nhạc chỉ chạy trên Mac. Web chỉ nghe `127.0.0.1`, api chỉ nghe socket `.recorder/api.sock`.

## Giao diện web

Mở hai terminal trong thư mục dự án. Có thể chạy hai lệnh theo bất kỳ thứ tự nào.

1. Chạy `pnpm run recorder` để quản lý các phiên ghi và lịch chờ. Giữ terminal này mở. Ctrl+C dừng và lưu tất cả phiên do bộ ghi quản lý. Lịch chờ được giữ lại cho lần chạy sau.
2. Chạy `pnpm run web` để mở giao diện tại http://127.0.0.1:7450. Có thể đổi cổng bằng biến PORT. Dừng hoặc khởi động lại web không ảnh hưởng tới bộ ghi.

Web vẫn cho xem Thư viện khi bộ ghi tắt và tự kết nối khi bộ ghi chạy lại. Để ghi, chọn **Ghi phiên mới**, nhập @username hoặc URL TikTok LIVE, rồi chọn **Bắt đầu ghi**. Chọn **Dừng** để kết thúc và lưu riêng một kênh.

**Thư viện** cho phép chọn phiên cũ hoặc dữ liệu mẫu. Giao diện cập nhật mỗi 4 giây khi ghi qua web. Biểu đồ người xem và tổng tim lấy giá trị cuối mỗi khoảng, bình luận và sự kiện quà tính theo từng khoảng. Mốc thời gian trên biểu đồ, tương tác và ảnh dùng giờ Việt Nam (UTC+7). **Tệp gốc** cho phép tải từng tệp, gồm cả video MKV nếu có.

Chạy `node tests/e2e/check.mjs` khi máy chủ đang mở ở cổng mặc định để kiểm tra giao diện với Chrome trên macOS.

## Cài đặt

Trong **Cài đặt → Ghi và xem lại**, chọn nội dung mặc định, chu kỳ chụp ảnh và độ dài mỗi đoạn, rồi bấm **Lưu mặc định**. LiveRecorder lưu mặc định và cấu hình từng kênh trong `.recorder/recording-settings.json` trên máy chạy ứng dụng. Mọi trình duyệt kết nối tới cùng máy chủ dùng chung các cấu hình này. Ban đầu ứng dụng chọn video chất lượng cao nhất, chụp ảnh mỗi 30 giây và chia đoạn xem lại mỗi 10 phút.

Khi bộ ghi nhận yêu cầu ghi hoặc cập nhật tự ghi, LiveRecorder nhớ nội dung ghi, chất lượng, tự điều chỉnh và chu kỳ ảnh tương ứng theo từng @username. **Ghi ngay**, **Tự động** và **Cấu hình ghi** dùng lại lựa chọn gần nhất của kênh. Nhập tên hoặc dán liên kết kênh trong **Ghi phiên mới** cũng điền cấu hình này. Đóng hộp thoại mà chưa xác nhận sẽ giữ cấu hình cũ.

Khi mở giao diện mới lần đầu, cấu hình cũ của trình duyệt được nhập vào ứng dụng nếu chưa có cấu hình tương ứng. Sau khi máy chủ xác nhận, trình duyệt xóa các khóa cấu hình ghi cũ.

Kênh chưa có cấu hình riêng dùng mặc định chung. Mỗi lần ghi mới dùng ổ lưu đang chọn và giờ hẹn mới. Đổi mặc định giữ nguyên cấu hình riêng, phiên đang ghi và lịch đã tạo. Độ dài đoạn áp dụng cho cả thư viện khi xem lại, giữ nguyên tệp gốc.

## Chất lượng ghi

Chọn **Chất lượng video** trong **Ghi phiên mới**. Mọi kênh trong cùng lượt ghi dùng chung lựa chọn. Với CLI, truyền chất lượng sau số giây giữa các ảnh, ví dụ `pnpm start @username 30 sd` hoặc `pnpm start @username 0 none`.

| Giá trị | Nội dung lưu cùng tương tác và thống kê |
|---|---|
| `best` | Ưu tiên FULL_HD (mặc định) |
| `hd` | Ưu tiên HD |
| `sd` | Ưu tiên luồng SD1 |
| `low` | Ưu tiên SD2 |
| `audio` | Chỉ lưu âm thanh gốc vào audio.m4a, tải trong **Tệp gốc** |
| `none` | Lưu tương tác và thống kê, không ghi video hay âm thanh |

Ứng dụng sao chép luồng TikTok, không thay đổi độ phân giải hay mã hóa lại video và âm thanh. Khi thiếu mức đã chọn, ứng dụng ưu tiên mức thấp hơn gần nhất, sau đó mới chọn mức cao hơn có sẵn. Nếu chỉ có một nguồn, các mức video dùng chung nguồn đó. Hai chế độ không ghi video đều tắt phát lại trên web. Chế độ âm thanh vẫn có thể tải luồng chứa hình. Phiên chỉ dữ liệu kết thúc khi mất kết nối tương tác.

**Tự điều chỉnh chất lượng** mặc định tắt. Bật khi ghi hoặc trong cài đặt mặc định, hoặc dùng `pnpm start @username 30 best --adaptive`. Bộ ghi chỉ đổi giữa các URL FLV riêng biệt có sẵn lúc kết nối, theo thứ tự FULL_HD → HD → SD1 → SD2, bắt đầu từ mức đã chọn. Nếu có ít hơn hai mức phù hợp, bộ ghi dùng cách chọn nguồn thông thường. Tên luồng không đảm bảo độ phân giải cụ thể.

Sau giai đoạn khởi động, nếu tốc độ ghi dưới 80% thời gian thực trong hai lần đo 10 giây liên tiếp, bộ ghi hạ một mức. Khi không có tiến triển trong 15 giây hoặc FFmpeg thoát, bộ ghi hạ mức hoặc kết nối lại ở mức cuối, tối đa 5 lần liên tiếp. Sau ít nhất 90 giây ổn định, bộ ghi thử tăng một mức. Mỗi lần đổi tạo tệp riêng trong cùng LIVE và có thể mất vài giây nội dung. Kết nối tương tác vẫn được giữ nếu còn hoạt động.

Khi kết nối, ứng dụng lưu tên hiển thị và avatar chủ kênh nếu TikTok cung cấp. Bạn có thể tìm phiên theo tên hiển thị, @username hoặc ID phòng. Web và bộ ghi dùng chung bộ nhớ đệm tên và avatar theo @username trong `.recorder/accounts/` trên máy, kể cả khi lưu bản ghi trên ổ ngoài. Dữ liệu được dùng lại trong 7 ngày sau khi tải, kể cả khi khởi động lại ứng dụng. Khi kết nối LIVE, bộ ghi cập nhật tên từ thông tin phòng mà không cần gọi thêm TikTok và sao chép avatar vào phiên ghi. Mỗi phiên giữ ảnh bìa riêng.

Khi cần hiển thị kênh đã lưu, ghim hoặc có lịch ghi, web tra cứu TikTok nếu bộ nhớ đệm thiếu hoặc hết hạn. Nếu tra cứu thất bại, web giữ dữ liệu cũ và chờ ít nhất 15 phút trước khi thử lại. Nếu chưa có tên, ứng dụng hiện @username. Thời hạn 7 ngày là mốc làm mới, dữ liệu cũ không tự xóa khi hết hạn.

Trong **Thư viện → Quản lý kênh**, nhập một hoặc nhiều @username hoặc URL LIVE rồi chọn **Lưu kênh**. Bạn cũng có thể chọn **Lưu** cạnh một kênh gần đây hoặc đang có lịch. Chọn **Bỏ lưu** để gỡ kênh khỏi danh sách đã lưu trên trình duyệt. Thao tác này giữ nguyên lịch và bản ghi. Mục **Kênh** hiển thị chung các kênh đã lưu, đang có lịch, đang ghi hoặc được ghim. Bấm biểu tượng ghim trên thẻ hoặc trong **Quản lý kênh** để đưa kênh lên đầu danh sách. Bấm lại để bỏ ghim. Trạng thái ghim được lưu riêng trên trình duyệt, giữ nguyên khi tải lại trang và không thay đổi lịch ghi.

Với **Âm thanh** hoặc **Chỉ dữ liệu** đã tắt lưu ảnh định kỳ, FFmpeg mở nhanh luồng video chất lượng thấp để lấy một khung hình làm ảnh bìa. Nếu không lấy được khung hình, ứng dụng thử dùng ảnh bìa của phòng. Thao tác này dùng thêm một ít băng thông và không lưu video. Biểu tượng tai nghe hoặc tài liệu vẫn hiển thị trên thẻ phiên. Phiên cũ không có video không thể chụp lại hình sau khi live kết thúc.

## Phát và chụp ảnh

Với **Chỉ dữ liệu**, chọn **Kiểm tra ảnh LIVE mỗi (phút)** trong **Cài đặt → Ghi và xem lại** hoặc **Ghi phiên mới**. Mặc định là 10 phút. Nhập số nguyên từ 1 đến 1440 hoặc 0 để chỉ lưu ảnh bìa. Ví dụ CLI `pnpm start @username 0 none --preview-minutes=15` kiểm tra mỗi 15 phút.

Bộ ghi lấy `square_cover_img` khi kết nối và kiểm tra lại thông tin cùng phòng theo chu kỳ. Khi mã ảnh thay đổi, FFmpeg tải ảnh từ CDN và lưu JPEG trong `media/preview-*.jpg` mà không mở luồng video. Nếu phòng thiếu ảnh lúc kết nối, bộ ghi thử dùng ảnh bìa phòng cho thẻ phiên. Nếu ảnh chưa thay đổi, thiếu hoặc tải lỗi, bộ ghi bỏ qua lượt đó và tiếp tục thu thập tương tác. Mốc trên timeline và trong `summary.json` là thời điểm lấy thông tin ảnh. TikTok có thể cập nhật ảnh chậm hơn diễn biến LIVE.

Với **Video**, trong **Ghi phiên mới**, nhập khoảng chụp từ 1 đến 3600 giây. Mặc định là 30 giây, nhập 0 để tắt. Với CLI, chạy `pnpm start @username 15` để chụp mỗi 15 giây. Cần FFmpeg trong PATH.

- Video gốc vẫn là MKV. Trong thư mục con `media`, FFmpeg tạo danh sách phát HLS, các đoạn TS và ảnh JPEG từ khung hình đầu tiên rồi theo chu kỳ. Ảnh chỉ gồm nội dung video nguồn. Số thứ tự ảnh bắt đầu từ 0, nhân với chu kỳ để ra số giây gần đúng.
- Bản phát HLS dùng thêm dung lượng, thường xấp xỉ một bản video nữa. Bản phát cũng giữ nguyên codec. Nếu trình duyệt không hỗ trợ, tải MKV trong **Tệp gốc**. Phát trực tiếp có độ trễ phụ thuộc kích thước đoạn và bộ đệm.
- Bấm trên dải ảnh của timeline hoặc thời gian tương tác để tua. **Chụp ảnh** tải khung hình hiện tại xuống máy.
- Với bản ghi cũ chưa có HLS, chọn **Tạo bản phát** khi đã ghi xong. Chu kỳ chụp ảnh lấy từ cài đặt mặc định của LiveRecorder.

## Ghi ngay và tự ghi

Trong **Ghi phiên mới**, nhập tên hoặc dán liên kết kênh; tên TikTok và trạng thái của kênh hiện ngay bên dưới. Chọn nội dung ghi rồi bấm một nút ở cuối hộp thoại:

- **Ghi ngay** kết nối một lần, kể cả khi chưa biết kênh có LIVE hay không.
- **Tự động** kiểm tra ngay và tiếp tục theo dõi sau khi mỗi phiên kết thúc. **Tắt tự ghi** giữ phiên hiện tại và ngừng theo dõi các phiên sau. **Dừng** kết thúc cả phiên đang ghi và chế độ tự ghi.
- **Lưu** chỉ giữ cấu hình của kênh, không ghi.

Kênh đang ghi vẫn bật được **Tự động** cho lần LIVE sau. Mở **Cấu hình** từ thẻ kênh hoặc popup chi tiết kênh thì kênh cố định, không đổi được @username. Khi đang ghi, hộp thoại chỉ cho xem thông số của lần ghi hiện tại. Khi kênh tự ghi đang chờ LIVE, bạn có thể chỉnh nội dung ghi, chất lượng và chu kỳ chụp. Mỗi kênh chỉ có một lịch tự ghi hoặc phiên ghi. Lịch sử dụng ổ lưu của máy nhận lịch.

### Khoảng kiểm tra LIVE

Trong **Cài đặt → Kiểm tra LIVE**, chỉnh các giá trị rồi bấm **Lưu lịch kiểm tra**. Cấu hình được lưu trong `.recorder/checks.json` và áp dụng ngay cho lịch đang chờ. Nếu bộ ghi đang tắt, cấu hình có hiệu lực khi bộ ghi khởi động.

- Khi bật **Tự động** cho kênh mới, bộ ghi kiểm tra ngay cả khi vừa kiểm tra kênh khác. Sửa lịch hoặc khởi động lại bộ ghi không kích hoạt thêm lượt này.
- Các lượt tiếp theo dùng chung hàng đợi. Mặc định mỗi kênh chờ ít nhất **5 phút** kể từ lần kiểm tra trước hoặc khi kết thúc ghi. Bạn có thể tăng thời gian này.
- Khoảng cách giữa hai lượt mặc định **60 giây**, độ lệch ngẫu nhiên **±2 giây** (58–62 giây). Nhập độ lệch 0 để dùng khoảng cách cố định. Với 6 kênh đang chờ, mỗi vòng mất khoảng 6 phút. Kênh đang ghi không chiếm lượt.
- Đây là mức khuyến nghị của ứng dụng. [Bảng giới hạn API của TikTok](https://developers.tiktok.com/docs/en/tiktok-api-v2-rate-limit) không nêu hạn mức cho cách kiểm tra LIVE của `tiktok-live-connector`. Một lượt có thể gửi nhiều yêu cầu. Nếu gặp HTTP 429, hãy tăng khoảng cách giữa các lượt và chu kỳ mỗi kênh.

Việc kiểm tra định kỳ có thể bỏ lỡ phần đầu hoặc phiên rất ngắn. Giữ máy thức, kết nối mạng và ổ lưu. Khi tắt máy, phiên đang ghi sẽ gián đoạn. Chạy lại `pnpm run recorder` để khôi phục lịch còn hiệu lực từ `.recorder/plans.json`.

## Quản lý nhiều phiên trên web

- Trong **Ghi phiên mới**, gõ @username hoặc tên hiển thị để lọc danh sách ngay khi nhập. Bạn có thể gõ tiếng Việt không dấu. Các kênh đã ghim hiện ở đầu. Khi dán link trang cá nhân hoặc link LIVE có @username, ứng dụng tự tách @username khi bạn rời ô nhập hoặc gửi biểu mẫu. Chọn kênh khác để thay thế kênh đang chọn. Để ghi thêm kênh cùng lúc, mở **Ghi phiên mới** lần nữa hoặc bấm **Ghi ngay** trên thẻ kênh đã lưu.
- Khi bắt đầu ghi, thẻ kênh cập nhật tại chỗ với ảnh xem trước, thời lượng, số người xem và lượt thích. Bấm ảnh để mở phiên. Sau khi ghi, thẻ kênh hiển thị phiên gần nhất. Mục **Đã ghi** giữ từng phiên để xem lại, chọn hoặc xóa. **Dừng** chỉ kết thúc kênh đã chọn.
- Trong **Thư viện**, tìm theo tên kênh, lọc trạng thái hoặc sắp xếp theo ngày và thời lượng. Chọn **Xem lại** để mở trình phát và lịch sử tương tác. Thời lượng video dựa trên bản phát HLS khi có.
- Mỗi kênh chạy một tiến trình ghi riêng. Dung lượng, CPU và băng thông tăng theo số kênh.
- Chạy `node tests/e2e/check-multi.mjs` để kiểm tra giao diện với hai kênh mô phỏng trên máy chủ thử nghiệm riêng. Chạy `node tests/e2e/check-live.mjs` để kiểm tra ghép phiên, chia đoạn và tua qua điểm nối.

## Thống kê theo kênh

Mở tab **Thống kê** hoặc bấm biểu tượng biểu đồ trên thẻ kênh. Chọn kênh và khoảng **7 ngày**, **30 ngày**, **90 ngày** hoặc **Tất cả**. Khoảng thời gian tính theo giờ bắt đầu phiên live.

- Thẻ tổng hợp gồm số phiên live và lần ghi, thời gian ghi, người xem trung bình và đỉnh, tổng xu quà, số người tương tác và số bình luận. Người xem trung bình của kênh lấy trung bình từng phiên theo thời gian ghi.
- **Theo từng phiên** vẽ một cột cho mỗi phiên theo chỉ số đã chọn, kèm đường trung bình. Bấm cột hoặc giờ bắt đầu trong bảng **Các phiên** để mở phiên trong Phòng xem.
- **Khung giờ LIVE** đếm số phiên có ghi trong từng giờ theo giờ Việt Nam, giúp chọn giờ hẹn ghi.
- Các danh sách xếp hạng người tặng quà, quà, người bình luận và người xuất hiện ở nhiều phiên. Người tương tác được nhận diện theo ID TikTok, Sec UID hoặc tên tài khoản, giống Phòng xem.
- **Tìm bình luận** tìm trong kênh đang chọn, hoặc mọi kênh khi bật **Mọi kênh**. Gõ không dấu vẫn khớp, ví dụ "dep qua" khớp "Đẹp quá". Bấm nút phát để mở phiên với danh sách tương tác lọc sẵn tới bình luận đó.
- Bấm tên một người để xem **Lịch sử người xem**: số phiên, bình luận, tim và xu quà theo từng kênh, các phiên người đó tham gia và bình luận gần đây.

Số liệu chỉ gồm phần đã ghi, không gồm thời gian LIVE trước khi kết nối hoặc khi mất kết nối. Xu quà dùng cùng cách gộp combo và bảng giá như Phòng xem. Quà chưa rõ giá được đếm riêng. Trang không gửi yêu cầu tới TikTok. Số liệu lấy từ `events.sqlite`, và web tự nạp phần recorder chưa chép. Một bình luận nhận được ở hai lần ghi của cùng phiên live chỉ được tính một lần. Khi kênh đang ghi, trang tự cập nhật mỗi phút. Bấm **Làm mới** để cập nhật ngay.

## Ổ lưu trữ và xóa phiên

Trong **Cài đặt → Lưu trữ → Nơi lưu**, chọn ổ ngoài, nhập **Thư mục trên ổ** rồi bấm **Lưu cấu hình**. Nhập đường dẫn tính từ gốc ổ, ví dụ `ProgramData/LiveRecorder`. Ứng dụng tự thêm thư mục con `recordings` và hiển thị đường dẫn đầy đủ trước khi lưu.

Web và CLI dùng chung cấu hình trong `storage.local.json`. Mỗi ổ có thư mục riêng. Đổi thư mục chỉ áp dụng cho các phiên và lịch mới. Thư viện vẫn đọc các thư mục đã dùng trên ổ và các bản ghi trên máy. Nếu ổ đã chọn bị tháo, cần gắn lại hoặc đổi nơi lưu trước khi ghi. Không tháo ổ trong lúc đang ghi.

Nút thùng rác xóa một phiên. Để xóa nhiều phiên, đánh dấu từng dòng hoặc chọn tất cả kết quả đang lọc rồi nhấn Xóa đã chọn. Sau khi xác nhận, ứng dụng xóa vĩnh viễn cả thư mục phiên, gồm video, ảnh, nhật ký và báo cáo. Phiên đang ghi hoặc đang tạo bản phát được bảo vệ.

## Thời gian tuyệt đối

Tệp JSON và CSV lưu thời gian UTC theo ISO 8601 đến mili giây. Web hiển thị giờ Việt Nam. Trường `at` ghi thời điểm máy nhận tương tác hoặc lấy mẫu. Trường `ms` giữ khoảng cách từ đầu phiên để tua video. Các dòng `minuteAt` bắt đầu ở giây 00 của từng phút thực, kể cả phút đầu không đủ 60 giây.

Báo cáo tổng hợp có giờ bắt đầu, bắt đầu video, kết thúc, đỉnh người xem, cập nhật tim và danh sách ảnh. Mốc ảnh ước tính từ thời điểm bắt đầu video và số giây trong video, có thể lệch với thời điểm phát trên TikTok. Khi bật chụp định kỳ, FFmpeg ghi khung hình đầu tiên ngay từ luồng đầu vào.

## Dữ liệu người tương tác

Danh sách tương tác và hồ sơ tải ảnh đại diện từ URL HTTPS do TikTok cung cấp. Nếu thiếu ảnh hoặc URL hết hạn, giao diện hiển thị chữ cái đầu. Bấm tên trong **Lịch sử tương tác** để xem thông tin TikTok đã gửi và các lần người đó tương tác trong phiên. Bấm một dòng trong hồ sơ để tua khi có video. Tìm kiếm hỗ trợ @username, biệt danh, mã tài khoản, Sec UID, mã tin nhắn, nội dung và tên quà.

| Tệp | Nội dung |
|---|---|
| events.jsonl | Nhật ký gọn dùng cho giao diện. Có ID người gửi, vai trò, nội dung chat, câu hỏi, lượt tim, quà, lượt chia sẻ và các trường có sẵn theo loại sự kiện |
| interactions.jsonl(.zst) | Mỗi dòng là một thông điệp tương tác đã giải mã kèm dữ liệu người dùng, avatar dưới dạng URL, huy hiệu, người nhận quà và dữ liệu liên quan nếu có. Bỏ các trường xác thực như signature, cookie và token. Dùng sequence để đối chiếu nhật ký gọn cùng phiên |
| participants.json | Tổng hợp khi kết thúc phiên theo ID TikTok, dùng Sec UID hoặc tên tài khoản nếu thiếu ID. Có thời gian đầu và cuối, số sự kiện từng loại, tổng lượt tim quan sát được và thông tin hồ sơ đã nhận |

Dữ liệu tùy từng thông điệp. Giá trị mặc định của giao thức có thể là 0, false hoặc chuỗi trống. Vai trò hiển thị là vai trò từng quan sát được trong phiên. Không ghép chỉ theo biệt danh. Số sự kiện quà không đồng nghĩa số món quà vì combo có thể có nhiều cập nhật. Mã định danh lớn lưu dưới dạng chuỗi. Trường sourceAt lấy từ thời điểm tạo tin phía TikTok khi có, còn at là thời điểm nhận. Hai mốc có thể khác nhau nếu máy chủ gửi lại tin cũ.

Ứng dụng không truy vấn thêm hồ sơ người xem. Các URL ảnh có thể hết hạn. Tệp chi tiết có thể lớn và chứa thông tin nhận diện, chỉ chia sẻ sau khi kiểm tra nội dung. Dữ liệu cá nhân bị thiếu trong phiên cũ không thể suy ra từ biệt danh.

## Tìm nhạc bằng ShazamKit

Tính năng này dùng macOS 13 trở lên, Xcode có Swift và SDK ShazamKit, FFmpeg và kết nối mạng. Trong tài khoản Apple Developer, [bật ShazamKit ở App Services cho App ID](https://developer.apple.com/help/account/services/shazamkit). Chọn chứng chỉ Apple Development thuộc cùng nhóm với App ID. Liệt kê chứng chỉ bằng `security find-identity -v -p codesigning`.

Cấu hình mặc định dùng Bundle ID `vn.devt.music` và chứng chỉ `Apple Development`. Chạy các lệnh sau khi thiết lập lần đầu hoặc khi đổi cấu hình.

```sh
pnpm run build:shazam
pnpm run web
```

Để dùng App ID khác hoặc chọn giữa nhiều chứng chỉ, đặt biến môi trường `SHAZAM_APP_ID` và `SHAZAM_SIGN_ID` trước khi build. Giá trị ký có thể là tên hoặc mã băm chứng chỉ.

Mở video đã ghi xong, tạo bản phát nếu cần rồi bấm **ShazamKit** trên timeline. Chọn **Tìm tại đây** để tra một mẫu hoặc quét hàng loạt trên **Toàn phiên**, **Từ con trỏ đến cuối** hay **Vùng đã chọn**. Nếu bạn đã kéo chọn vùng, hộp thoại ưu tiên vùng đó. Quét vẫn chạy khi đóng hộp thoại và ở lại phiên.

Mỗi mẫu dài tối đa 12 giây, căn theo mốc 12 giây của từng lần ghi. Mẫu đầu chứa điểm bắt đầu quét nên có thể bao gồm vài giây ngoài vùng chọn. Các mức nhanh, vừa và kỹ lấy mẫu cách nhau 48, 24 và 12 giây. Mẫu cuối dưới một giây được bỏ qua. Kết quả được lưu theo từng tệp ghi gốc và mốc 12 giây, kể cả mẫu không khớp bài nào. Khi đổi tần suất, chọn vùng khác hoặc tải lại trang, ShazamKit hiển thị số mẫu đã lưu và chỉ quét các mốc còn thiếu. Ví dụ, quét mức Vừa từ giây 29 trong video 2 phút lưu các mốc 24, 48, 72 và 96. Quét Kỹ toàn phiên sau đó chỉ cần thêm 6 mẫu.

Bấm **Dừng quét** để dừng sau mẫu hiện tại. **Tiếp tục quét** xử lý phần còn lại trong phiên đang mở. Nếu một mẫu gặp lỗi, các mẫu sau vẫn được xử lý. Sau ba lỗi liên tiếp, ứng dụng tạm dừng. Dùng **Thử lại mốc lỗi** để chỉ quét lại các mẫu bị lỗi.

Timeline gom các lần nhận diện cùng tên bài và nghệ sĩ cách nhau tối đa 48 giây, trừ khi có bài khác hoặc khoảng trống giữa các lần ghi. Đây là khoảng thời gian ước tính theo mẫu. Rê chuột để xem tên bài và nghệ sĩ. Lịch sử gom mỗi bài thành một dòng, bấm từng khoảng thời gian để nghe lại.

FFmpeg trích âm thanh cục bộ từ video.mkv. ShazamKit gửi dấu vân tay âm thanh tới dịch vụ của Apple. Ứng dụng xóa bản WAV tạm sau mỗi lượt tìm. Nhạc nền nhỏ, lời nói chồng lên nhạc hoặc bản phối khác có thể khiến việc nhận diện thất bại.

### Quản lý phiên live bị gián đoạn

- Thư viện gộp các lần ghi cùng tài khoản và ID phòng TikTok thành một phiên ngay khi nhận sự kiện `connected`, kể cả khi đang ghi, chỉ ghi âm hoặc chỉ ghi dữ liệu. Mỗi lần ghi vẫn có thư mục riêng và có thể nằm trên ổ khác. Các lần ghi thiếu ID phòng hoặc có ID phòng khác nhau được hiển thị riêng.
- Trong **Phòng xem**, trình phát nối các lần ghi theo thứ tự bắt đầu, bỏ qua thời gian không có video. Chọn **Lần ghi** để xem từng mốc nối và khoảng thời gian bị thiếu. Hàng **Đoạn ghi** hiển thị các mốc chia đoạn hoặc các lần ghi theo tab đang chọn. Những lần ghi liền nhau tạo thành một dải liên tục. Khoảng thiếu hình được để trống theo thời gian thực, ước tính từ giờ bắt đầu ghi và thời lượng HLS. Rê chuột vào khoảng trống để xem thời gian bị thiếu. Nếu chưa có bản phát, dùng nút tạo bản phát trong trình xem.
- **Đoạn** chia riêng từng lần ghi thành các phần 10 phút. Nét đứt ngắn trên hàng Đoạn ghi phân cách các phần trong cùng một lần ghi. Vào **Cài đặt → Ghi và xem lại** để đổi từ 1 đến 999 phút cho toàn thư viện. Mỗi đoạn có mốc phát, giờ thực và số tương tác. Có thể lọc lịch sử theo đoạn đang xem.
- Timeline dùng chung trục thời gian cho ảnh, các mẫu nhạc ShazamKit và tương tác. Mỗi hàng biểu đồ có thang riêng. Rê chuột để xem trước mốc thời gian, bấm hoặc kéo để tua. Phím trái/phải dịch một giây, giữ Shift để dịch 10 giây. Dùng nút thu phóng để xem chi tiết và bấm số lần phóng để xem lại toàn bộ phiên.
- Phiên **Chỉ dữ liệu** và **Âm thanh** có timeline theo nhật ký, gồm các đoạn ghi và các hàng tương tác. Bấm mốc tương tác hoặc biểu đồ để di chuyển con trỏ. Với phiên âm thanh, tệp M4A nằm trong **Tệp gốc**. Di chuyển con trỏ trên timeline không phát âm thanh.
- Bấm **Chọn vùng** rồi kéo theo một trong hai hướng, hoặc giữ Shift và kéo để lọc thẻ thống kê, biểu đồ và lịch sử tương tác. Tổng tim trong vùng là tổng số tim quan sát được qua các sự kiện. Combo quà tính tại mốc bắt đầu. **Bỏ chọn** hoặc phím Esc khi đang ở timeline sẽ khôi phục toàn phiên.
- Thanh cuộn ngang luôn hiển thị. Khi phóng to, có thể kéo thanh cuộn hoặc dùng phím trái/phải khi thanh được chọn.
- Ghép và chia đoạn chỉ thay đổi cách duyệt và phát lại. **Tệp gốc** cho phép tải dữ liệu theo từng lần ghi. Nếu xác nhận xóa một phiên, tất cả bản ghi trong danh sách xác nhận sẽ bị xóa.

URL lưu phiên đang xem, mốc phát, vùng thống kê, bộ lọc, mức thu phóng và tab Đoạn hoặc Lần ghi. Khi tải lại, trình phát mở ở mốc đã lưu và chờ bạn bấm phát. Quá trình quét nhạc dừng khi tải lại, các kết quả đã lưu vẫn còn.

### Diễn biến phiên live

Có thể chọn từng loại tương tác trong nhật ký để xem số lượt theo thời gian. **Thả tim** cộng số tim phát sinh trong từng khoảng. **Tổng tim** hiển thị số tích lũy. **Vào phòng** tính cả lượt quay lại của cùng một người.

Chọn **Toàn live**, **2 giờ trước**, **1 giờ trước**, **30 phút trước** hoặc **Vùng chọn**. Các khoảng gần nhất tính đến cuối phiên đã lưu hoặc mốc dữ liệu mới nhất khi đang ghi. Kéo chọn một vùng trên timeline sẽ chuyển biểu đồ sang vùng đó. Đổi khoảng thời gian của biểu đồ vẫn giữ vùng chọn cho thẻ thống kê và lịch sử tương tác.

Chọn chỉ số **Quà tặng · Lượt và xu** để xem biểu đồ hai trục. Đường tím biểu thị lượt tặng (trục trái), đường cam nét đứt biểu thị số xu (trục phải). Chọn độ dài khoảng, rê chuột để xem chi tiết hoặc bấm để tua đến lượt tặng đầu tiên trong khoảng. Tất cả biểu đồ dùng chung khoảng gom dữ liệu tự động hoặc 1, 5, 10, 15, 30, 60 phút. URL ghi nhớ lựa chọn này.

- Giao diện gộp các cập nhật cùng người gửi, quà, người nhận và nhóm combo thành một lượt tại mốc đầu tiên. Số món là giá trị tích lũy cao nhất của combo. Các bản tin trùng mã và số lượng chỉ tính một lần. Nhật ký và báo cáo gốc vẫn giữ số thông báo.
- Giá mỗi món ưu tiên giá trị TikTok ghi nhận trong `diamondsPerGift`, sau đó đến giá thống nhất theo mã quà trong cùng phiên. Khi thiếu dữ liệu, ứng dụng tra theo mã hoặc tên có giá duy nhất trong bản danh mục rút gọn từ `devT-Live/minelive/config/gift_catalog.json` ngày 10/12/2026.
- Tổng xu là tổng số món nhân với đơn giá của từng quà. Nếu thiếu giá, ứng dụng ghi rõ số món chưa tính và hiển thị tổng xu đã xác định.
