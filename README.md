# LiveRecorder

Công cụ dòng lệnh độc lập để phân tích TikTok LIVE. Dùng Node.js 24, ffmpeg và yt-dlp trong PATH. Chạy trong thư mục này.

```sh
npm ci
npm start -- @username
```

Có thể thay @username bằng URL TikTok LIVE. Nhấn Ctrl+C một lần để kết thúc và chờ báo cáo. Mỗi lần chạy tạo một thư mục riêng trong recordings. Chạy lại báo cáo từ nhật ký bằng lệnh sau, thay TEN_PHIEN bằng tên thư mục thực tế.

```sh
node record.js --analyze recordings/TEN_PHIEN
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

## Giao diện web

Chạy `npm run web` và mở http://127.0.0.1:7450 trên máy này. Có thể đổi cổng bằng biến PORT. Chọn **Ghi phiên mới**, nhập @username hoặc URL TikTok LIVE, rồi chọn **Dừng ghi** khi hoàn tất. Giữ máy chủ chạy trong lúc ghi. Đóng tab không dừng phiên ghi.

**Thư viện** cho phép chọn phiên cũ hoặc dữ liệu mẫu. Giao diện cập nhật mỗi 4 giây khi ghi qua web. Biểu đồ người xem và tổng tim lấy giá trị cuối mỗi khoảng, bình luận và sự kiện quà tính theo từng khoảng. Mốc thời gian trên biểu đồ, tương tác và ảnh dùng giờ Việt Nam (UTC+7). **Xuất dữ liệu** cho phép tải từng tệp, gồm cả video MKV nếu có.

Chạy `node check.mjs` khi máy chủ đang mở ở cổng mặc định để kiểm tra giao diện với Chrome trên macOS.

## Chất lượng ghi

Chọn **Chất lượng ghi** trong **Ghi phiên mới**. Mọi kênh trong cùng lượt ghi dùng chung lựa chọn. Với CLI, truyền chất lượng sau số giây giữa các ảnh, ví dụ `npm start -- @username 30 sd` hoặc `npm start -- @username 0 none`.

| Giá trị | Nội dung lưu cùng tương tác và thống kê |
|---|---|
| `best` | Video ở mức cao nhất có sẵn (mặc định) |
| `hd` | Ưu tiên luồng HD1 |
| `sd` | Ưu tiên luồng SD1 |
| `low` | Ưu tiên mức thấp nhất (SD2) |
| `audio` | Chỉ lưu âm thanh gốc vào audio.m4a, tải trong **Xuất dữ liệu** |
| `none` | Chỉ lưu dữ liệu, bỏ qua tải luồng và FFmpeg |

Ứng dụng sao chép luồng TikTok, không thay đổi độ phân giải hay mã hóa lại video và âm thanh. Khi thiếu mức đã chọn, ứng dụng ưu tiên mức thấp hơn gần nhất, sau đó mới chọn mức cao hơn có sẵn. Nếu chỉ có một nguồn, các mức video dùng chung nguồn đó. Hai chế độ không ghi video đều tắt chụp ảnh và phát lại trên web. Chế độ âm thanh vẫn có thể tải luồng chứa hình. Phiên chỉ dữ liệu kết thúc khi mất kết nối tương tác.

## Phát và chụp ảnh

Trong **Ghi phiên mới**, nhập khoảng chụp từ 1 đến 3600 giây. Mặc định là 30 giây, nhập 0 để tắt. Với CLI, chạy `npm start -- @username 15` để chụp mỗi 15 giây. Cần FFmpeg trong PATH.

- Video gốc vẫn là MKV. Trong thư mục con `media`, FFmpeg tạo danh sách phát HLS, các đoạn TS và ảnh JPEG từ khung hình đầu tiên rồi theo chu kỳ. Ảnh chỉ gồm nội dung video nguồn. Số thứ tự ảnh bắt đầu từ 0, nhân với chu kỳ để ra số giây gần đúng.
- Bản phát HLS dùng thêm dung lượng, thường xấp xỉ một bản video nữa. Bản phát cũng giữ nguyên codec. Nếu trình duyệt không hỗ trợ, tải MKV trong **Xuất dữ liệu**. Phát trực tiếp có độ trễ phụ thuộc kích thước đoạn và bộ đệm.
- Bấm ảnh hoặc thời gian tương tác để tua. **Chụp ảnh** tải khung hình hiện tại xuống máy. Dùng nút tải trên từng ảnh để lấy JPEG định kỳ.
- Với bản ghi cũ chưa có HLS, chọn **Tạo bản phát và ảnh mỗi 30 giây** khi đã ghi xong.

## Quản lý nhiều phiên trên web

- Chọn **Ghi phiên mới** rồi chọn từ **Kênh gần đây** hoặc nhập mỗi kênh trên một dòng. Danh sách ưu tiên phiên gần nhất và bỏ các kênh trùng. Các phiên bắt đầu cùng lúc dùng chung khoảng chụp đã chọn. Để đặt khoảng chụp khác nhau, mở thêm lượt ghi. Máy chủ từ chối ghi trùng kênh đang chạy.
- Mỗi thẻ hiển thị ảnh định kỳ mới nhất nếu có, thời lượng phiên, người xem, tim và dung lượng MKV. Chọn thẻ để xem chi tiết. **Dừng** chỉ kết thúc kênh đã chọn.
- Trong **Thư viện**, tìm theo tên kênh, lọc trạng thái hoặc sắp xếp theo ngày và thời lượng. Chọn **Xem lại** để mở trình phát và lịch sử tương tác. Thời lượng phiên tính cả thời gian kết nối nên có thể dài hơn video.
- Mỗi kênh chạy một tiến trình ghi riêng. Dung lượng, CPU và băng thông tăng theo số kênh. Dừng máy chủ web sẽ dừng mọi phiên do máy chủ đó khởi chạy.
- Chạy `node check-multi.mjs` để kiểm tra giao diện với hai kênh mô phỏng trên máy chủ thử nghiệm riêng.

## Ổ lưu trữ và xóa phiên

Chọn nút ổ đĩa trên màn hình Phiên ghi để đổi nơi lưu cho các phiên mới trên web và CLI. Ổ ngoài dùng thư mục LiveRecorder/recordings ở cấp gốc. Ứng dụng nhớ lựa chọn trong storage.local.json, tìm các ổ theo tên gắn trên macOS và đọc cả thư viện cũ trên máy. Nếu ổ đã chọn bị tháo, cần gắn lại hoặc đổi nơi lưu trước khi ghi. Không tháo ổ trong lúc đang ghi.

Nút thùng rác xóa một phiên. Để xóa nhiều phiên, đánh dấu từng dòng hoặc chọn tất cả kết quả đang lọc rồi nhấn Xóa đã chọn. Sau khi xác nhận, ứng dụng xóa vĩnh viễn cả thư mục phiên, gồm video, ảnh, nhật ký và báo cáo. Phiên đang ghi hoặc đang tạo bản phát được bảo vệ.

## Thời gian tuyệt đối

Tệp JSON và CSV lưu thời gian UTC theo ISO 8601 đến mili giây. Web hiển thị giờ Việt Nam. Trường `at` ghi thời điểm máy nhận tương tác hoặc lấy mẫu. Trường `ms` giữ khoảng cách từ đầu phiên để tua video. Các dòng `minuteAt` bắt đầu ở giây 00 của từng phút thực, kể cả phút đầu không đủ 60 giây.

Báo cáo tổng hợp có giờ bắt đầu, bắt đầu video, kết thúc, đỉnh người xem, cập nhật tim và danh sách ảnh. Mốc ảnh ước tính từ thời điểm bắt đầu video và số giây trong video, có thể lệch với thời điểm phát trên TikTok. Khi bật chụp định kỳ, FFmpeg ghi khung hình đầu tiên ngay từ luồng đầu vào.

## Dữ liệu người tương tác

Danh sách tương tác và hồ sơ tải ảnh đại diện từ URL HTTPS do TikTok cung cấp. Nếu thiếu ảnh hoặc URL hết hạn, giao diện hiển thị chữ cái đầu. Bấm tên trong **Lịch sử tương tác** để xem thông tin TikTok đã gửi và các lần người đó tương tác trong phiên. Bấm một dòng trong hồ sơ để tua khi có video. Tìm kiếm hỗ trợ @username, biệt danh, mã tài khoản, Sec UID, mã tin nhắn, nội dung và tên quà.

| Tệp | Nội dung |
|---|---|
| events.jsonl | Nhật ký gọn dùng cho giao diện. Có ID người gửi, vai trò, nội dung chat, câu hỏi, lượt tim, quà, lượt chia sẻ và các trường có sẵn theo loại sự kiện |
| interactions.jsonl | Mỗi dòng là một thông điệp tương tác đã giải mã kèm dữ liệu người dùng, avatar dưới dạng URL, huy hiệu, người nhận quà và dữ liệu liên quan nếu có. Bỏ các trường xác thực như signature, cookie và token. Dùng sequence để đối chiếu nhật ký gọn cùng phiên |
| participants.json | Tổng hợp khi kết thúc phiên theo ID TikTok, dùng Sec UID hoặc tên tài khoản nếu thiếu ID. Có thời gian đầu và cuối, số sự kiện từng loại, tổng lượt tim quan sát được và thông tin hồ sơ đã nhận |

Dữ liệu tùy từng thông điệp. Giá trị mặc định của giao thức có thể là 0, false hoặc chuỗi trống. Vai trò hiển thị là vai trò từng quan sát được trong phiên. Không ghép chỉ theo biệt danh. Số sự kiện quà không đồng nghĩa số món quà vì combo có thể có nhiều cập nhật. Mã định danh lớn lưu dưới dạng chuỗi. Trường sourceAt lấy từ thời điểm tạo tin phía TikTok khi có, còn at là thời điểm nhận. Hai mốc có thể khác nhau nếu máy chủ gửi lại tin cũ.

Không truy vấn trang cá nhân ngoài luồng. Các URL ảnh có thể hết hạn. Tệp chi tiết có thể lớn và chứa thông tin nhận diện, chỉ chia sẻ sau khi kiểm tra nội dung. Dữ liệu cá nhân bị thiếu trong phiên cũ không thể suy ra từ biệt danh.

## Tìm nhạc bằng ShazamKit

Tính năng này dùng macOS 13 trở lên, Xcode có Swift và SDK ShazamKit, FFmpeg và kết nối mạng. Trong tài khoản Apple Developer, [bật ShazamKit ở App Services cho App ID](https://developer.apple.com/help/account/services/shazamkit). Chọn chứng chỉ Apple Development thuộc cùng nhóm với App ID. Liệt kê chứng chỉ bằng `security find-identity -v -p codesigning`.

Cấu hình mặc định dùng Bundle ID `vn.devt.music` và chứng chỉ `Apple Development`. Chạy các lệnh sau khi thiết lập lần đầu hoặc khi đổi cấu hình. Nếu máy chủ đang ghi, hãy chờ mọi phiên kết thúc trước khi khởi động lại.

```sh
npm run build:shazam
npm run web
```

Để dùng App ID khác hoặc chọn giữa nhiều chứng chỉ, đặt biến môi trường `SHAZAM_APP_ID` và `SHAZAM_SIGN_ID` trước khi build. Giá trị ký có thể là tên hoặc mã băm chứng chỉ.

Trong **Thư viện**, mở video đã ghi xong và tạo bản phát nếu cần. Tua tới vị trí muốn tra rồi chọn **Tìm nhạc đoạn này**. Video được chia thành các đoạn 12 giây tính từ đầu. Mỗi đoạn trả tối đa một bài. Đoạn cuối dưới một giây được bỏ qua. Bấm mốc thời gian bên cạnh tên bài để nghe lại.

**Quét cả video** lấy 12 giây rồi bỏ qua 36 giây trên dòng thời gian video. Các mẫu bắt đầu ở giây 0, 48, 96… tương ứng tối đa 75 lần tra mỗi giờ video. Mẫu cuối cần ít nhất một giây âm thanh. Ứng dụng dùng lại kết quả đã lưu tại đúng mốc quét. Dùng **Tìm nhạc đoạn này** để kiểm tra thêm ở vị trí bất kỳ.

Giữ phiên mở trong khi quét. **Dừng quét** cho phép hoàn tất đoạn hiện tại. Khi quét lại, ứng dụng dùng kết quả đã lưu, kể cả đoạn không nhận diện được, và thử lại những đoạn gặp lỗi. Có thể tải music.json trong **Xuất dữ liệu**. Các khóa trong tracks là số giây từ đầu video.

FFmpeg trích âm thanh cục bộ từ video.mkv. ShazamKit gửi dấu vân tay âm thanh tới dịch vụ của Apple. Ứng dụng xóa bản WAV tạm sau mỗi lượt tìm. Nhạc nền nhỏ, lời nói chồng lên nhạc hoặc bản phối khác có thể khiến việc nhận diện thất bại.
