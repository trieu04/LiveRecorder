# Nghiên cứu UI/UX trang Thống kê: phân tích kênh và phân tích thị trường

Trạng thái: đã triển khai bước 1–2 (xem "Đã triển khai"). Các bước sau còn là đề xuất. Cập nhật 2026-12-18.

## Hiện trạng

Trang Thống kê (`public/app.js` `renderStats`, `src/channel-stats.js`) chỉ xem **một kênh mỗi lần**:

- 6 ô số: phiên, giờ ghi, người xem TB, xu, người tương tác, bình luận.
- Biểu đồ cột theo phiên (đổi chỉ số), biểu đồ cột 24 khung giờ.
- 4 bảng xếp hạng: người tặng, quà, người bình luận, người quay lại.
- Tìm bình luận, bảng các phiên.

Chưa có so sánh giữa các kênh, chưa dùng nhãn, chưa dùng kết quả kiểm tra LIVE, chưa có so sánh với kỳ trước.

## Dữ liệu đang có (đo trên `.recorder/` ngày 2026-12-18)

| Nguồn | Quy mô | Dùng được cho |
|---|---|---|
| `recordings` | 96 lần ghi, 50 phiên (room), 21 kênh | Mọi chỉ số theo phiên |
| `events` | 161k member, 131k like, 61k chat, 31k gift, 3,1k follow, 2,8k share | Tương tác, quà, theo dõi mới |
| `users` | 131k người, 29k xuất hiện nhiều lần | Khán giả quay lại |
| Người xem ở ≥ 2 kênh | 8.251 | **Khán giả chung giữa các kênh** |
| `samples` | 381k mẫu viewers/hearts, 162k có `total_user`, `popularity` | Đường người xem trong phiên |
| `system_events` `check` | 32 kênh, `{live: true/false}` mỗi vòng 15–20 phút | **Lịch LIVE kể cả phiên không ghi**, độ phủ ghi |
| `member.extra.profile.followStatus` | Có trên sự kiện vào phòng | Tỉ lệ người đã theo dõi / người mới |
| `channel_tags` | 17 nhãn: thể loại (Music, Talk, Dance, Game), hình thức (PK, Group, NPC), agency (HP Media, VH Entertainment, New World) | **Phân khúc thị trường** |

Ba đặc điểm dữ liệu quyết định thiết kế:

1. **Mẫu nhỏ.** Mỗi kênh trung bình 2–3 phiên. Đường xu hướng, phần trăm và trung vị trên vài điểm dễ gây hiểu sai.
2. **Chỉ tính phần đã ghi.** Kênh ghi 10 giờ và kênh ghi 1 giờ không so được bằng tổng. So giữa kênh phải dùng **tỉ lệ theo giờ** và luôn hiện **độ phủ**.
3. **Không tốn thêm yêu cầu TikTok.** Mọi phân tích dùng dữ liệu đã ghi và kết quả kiểm tra LIVE sẵn có, không thêm vòng gọi (xem ghi chú ngân sách yêu cầu).

## Tham khảo từ sản phẩm cùng loại

| Sản phẩm | Mẫu hình đáng học | Áp dụng |
|---|---|---|
| TikTok LIVE Center / Studio | Mỗi phiên có thẻ tóm tắt, đường người xem theo thời gian, người tặng hàng đầu, theo dõi mới | Đã có phần lớn. Thêm theo dõi mới và đường người xem chuẩn hóa |
| Streams Charts, TwitchTracker | Bảng xếp hạng kênh: giờ phát, người xem TB, đỉnh, giờ xem, hạng thay đổi | Bảng xếp hạng thị trường |
| SullyGnome | "Khung giờ tốt": số người xem chia số kênh đang phát theo giờ | Bản đồ cung–cầu theo giờ |
| Social Blade | Sparkline cạnh mỗi dòng, mũi tên tăng giảm so với kỳ trước | Sparkline và delta trong bảng |
| FastMoss, Kalodata (TikTok Shop) | Lọc theo ngành hàng, so phân khúc, xếp hạng theo doanh thu ước tính | Lọc theo nhãn, xu/giờ thay cho doanh thu |

Điểm chung: trang thị trường **bắt đầu bằng bảng xếp hạng sắp xếp được**, biểu đồ chỉ để trả lời câu hỏi cụ thể, và mọi dòng bấm vào được để đi sâu.

## Cấu trúc thông tin đề xuất

```
Thống kê
├─ [Kênh]      Rail: danh sách kênh (giữ như hiện tại)
│   Tổng quan · Lịch LIVE · Khán giả · Quà · Các phiên
└─ [Thị trường] Rail: phân khúc (Tất cả, từng nhãn, nhóm nhãn)
    Bảng xếp hạng · Bản đồ vị thế · Khung giờ · Khán giả chung · Phân khúc
```

- Nút chuyển `Kênh | Thị trường` (segmented) ở đầu trang, cạnh tiêu đề. Bộ chọn khoảng thời gian dùng chung cho hai chế độ.
- Rail trái đổi nội dung theo chế độ, cùng kiểu với rail Xem lại hiện có. Màn hẹp vẫn dùng dropdown.
- Hai chế độ nối với nhau: bấm một kênh trong Thị trường mở Kênh. Trong Kênh có dòng "So với phân khúc" mở Thị trường đã lọc theo nhãn của kênh.
- URL giữ trạng thái (`#stats/market?tag=music&days=30&sort=coinsPerHour`) để quay lại và chia sẻ.

Thứ tự nội dung đi theo câu hỏi người dùng thường hỏi, không theo loại dữ liệu:

| Câu hỏi | Nơi trả lời |
|---|---|
| Kênh này đang mạnh lên hay yếu đi? | Kênh → Tổng quan (delta với kỳ trước) |
| Kênh LIVE lúc nào, đều không? | Kênh → Lịch LIVE |
| Khán giả là ai, có giữ chân được không? | Kênh → Khán giả |
| Tiền đến từ đâu, có phụ thuộc vài người không? | Kênh → Quà |
| Ai đang dẫn đầu phân khúc? | Thị trường → Bảng xếp hạng |
| Kênh nào đông người nhưng ít quà, hoặc ngược lại? | Thị trường → Bản đồ vị thế |
| Giờ nào nhiều người xem mà ít kênh LIVE? | Thị trường → Khung giờ |
| Kênh nào chung khán giả, ai là đối thủ trực tiếp? | Thị trường → Khán giả chung |

## Phân tích kênh

### Phác thảo

```
┌ @sela.cotam  [Music] [HP Media]                     [Kênh|Thị trường] [7|30|90|Tất cả] ┐
│ Độ phủ: đã ghi 9/12 lần LIVE quan sát được · 14,3 giờ · 30 ngày gần nhất              │
├──────────────┬──────────────┬──────────────┬──────────────┬──────────────┬─────────────┤
│ Người xem TB │ Xu / giờ     │ Người tương  │ Quay lại     │ Theo dõi mới │ Giờ LIVE    │
│ 142  ▲18%    │ 3,2 N  ▼5%   │ tác 1.204    │ 31%          │ 86           │ 14,3 h      │
│ P70 Music    │ P85 Music    │              │              │ 6/giờ        │             │
├──────────────┴──────────────┴──────────────┴──────────────┴──────────────┴─────────────┤
│ Tổng quan · Lịch LIVE · Khán giả · Quà · Các phiên        (tab, nhớ trong URL)         │
```

### Ô số (KPI)

- Giữ 6 ô nhưng đổi thứ tự theo giá trị phân tích: người xem TB, xu/giờ, người tương tác, tỉ lệ quay lại, theo dõi mới, giờ LIVE.
- Thêm **delta so với kỳ trước cùng độ dài** (7 ngày so 7 ngày trước). Chỉ hiện khi cả hai kỳ có ≥ 2 phiên, nếu không ghi "Chưa đủ phiên để so".
- Thêm **vị trí trong phân khúc** dạng chữ ("cao hơn 7/10 kênh Music"), dễ hiểu hơn "P70". Chỉ hiện khi phân khúc có ≥ 5 kênh có dữ liệu.
- Dòng **độ phủ** trên cùng: số lần LIVE quan sát được từ `check` so với số đã ghi. Người dùng biết ngay con số đáng tin đến đâu.

### Tab Tổng quan

- Giữ biểu đồ theo phiên (đã tốt: bấm cột mở phiên, đường trung bình). Khi có < 4 phiên, đổi sang thẻ từng phiên thay vì biểu đồ.
- Thêm **đường người xem chuẩn hóa**: trục X là phút kể từ lúc bắt đầu, mỗi phiên một đường mờ, đường đậm là trung vị. Trả lời "đỉnh thường ở phút thứ mấy, sau bao lâu thì rơi". Dữ liệu từ `samples`.

### Tab Lịch LIVE

Thay biểu đồ 24 cột bằng **heatmap 7 ngày × 24 giờ** (giờ Việt Nam):

- Ô đậm: tỉ lệ lần kiểm tra thấy kênh đang LIVE trong khung đó (từ `check`, kể cả phiên không ghi).
- Viền ô: có phiên đã ghi.
- Bên cạnh: "Thường LIVE: T2–T6, 20h–23h", "Độ đều: 4/5 tuần có LIVE tối thứ Sáu".
- Lý do: lịch LIVE của đối thủ là thông tin thị trường quan trọng nhất mà không cần thêm yêu cầu TikTok. Hiện dữ liệu `check` chỉ dùng cho trạng thái tức thời.

### Tab Khán giả

- **Mới và quay lại theo phiên**: cột chồng 2 màu (người lần đầu thấy ở kênh này, người đã gặp ở phiên trước).
- **Giữ chân**: "Trong người xem phiên trước, 23% quay lại phiên này". Một con số mỗi phiên, vẽ thành chuỗi điểm, không cần bảng cohort đầy đủ khi mỗi kênh chỉ vài phiên.
- **Tỉ lệ đã theo dõi**: từ `followStatus` khi vào phòng. Tỉ lệ thấp nghĩa là kênh đang hút người lạ (tốt cho tăng trưởng).
- **Kênh chung khán giả**: 5 kênh có nhiều người xem chung nhất, kèm số người. Bấm mở Thị trường → Khán giả chung.
- Giữ "Bình luận nhiều nhất", "Quay lại nhiều phiên".

### Tab Quà

- **Mức tập trung**: "Top 1 người tặng chiếm 42% xu, top 10 chiếm 81%". Thanh ngang 100% chia 3 khúc (top 1, top 2–10, còn lại). Kênh phụ thuộc một "đại gia" là rủi ro.
- **Xu theo giờ trong ngày**: xu/giờ ghi ở từng khung giờ, cho biết giờ nào kiếm tốt.
- Giữ "Tặng quà nhiều nhất", "Quà được tặng".
- Người tặng có ghi chú "cũng tặng ở @kênh khác", lấy từ dữ liệu chung.

### Tab Các phiên

- Bảng hiện có, thêm cột xu/giờ, theo dõi mới, và sparkline người xem trong ô.
- Tìm bình luận chuyển vào đây (hoặc thành tab riêng). Đó là công cụ tra cứu, không phải thống kê, nên không đặt giữa các biểu đồ.

## Phân tích thị trường

### Phác thảo

```
┌ Rail ───────────┐┌ Thị trường · Music (10 kênh, 8 có dữ liệu)       [7|30|90|Tất cả] ┐
│ Tất cả      21  ││ 128 giờ ghi · 34 phiên · 41 N người tương tác · độ phủ TB 72%      │
│ Thể loại        │├────────────────────────────────────────────────────────────────────┤
│  Music      10  ││ Bảng xếp hạng · Bản đồ vị thế · Khung giờ · Khán giả chung · Phân khúc │
│  Talk        3  │├────────────────────────────────────────────────────────────────────┤
│  Dance       2  ││ #  Kênh            Giờ  Người xem TB  Xu/giờ   Quay lại  Độ phủ  ~  │
│ Hình thức       ││ 1  @sela.cotam   14,3h   142 ▲      3,2 N    31%      75%   ╱╲╱  │
│  PK          2  ││ 2  @llnhvyyyy    10,8h    96 ▼      2,1 N    28%      90%   ─╱─  │
│  Group       8  ││ …                                                                │
│ Agency          ││ ── Ít dữ liệu (< 2 phiên hoặc < 1 giờ) ──                        │
│  HP Media    5  ││ 9  @pewpewgame    0,6h    …                                     │
└─────────────────┘└────────────────────────────────────────────────────────────────────┘
```

### Rail phân khúc

- Nhãn hiện là danh sách phẳng, nhưng thực tế có 3 loại: thể loại, hình thức, agency. Đề xuất cho phép **nhóm nhãn** (một trường `group` trên nhãn, sửa trong trang nhãn), rail hiện theo nhóm. Chưa có nhóm thì hiện danh sách phẳng sắp theo số kênh.
- Chọn nhiều nhãn: mặc định **hoặc** (Music hoặc Dance). Bấm giữ Shift để thành **và** (Music và HP Media). Hiện rõ điều kiện trên tiêu đề.
- "Tất cả" luôn ở đầu. Số kênh bên cạnh mỗi nhãn.

### Bảng xếp hạng (mặc định)

Đây là trung tâm của trang thị trường.

- Cột mặc định: giờ ghi, người xem TB, đỉnh, xu/giờ, bình luận/giờ, người tương tác, tỉ lệ quay lại, độ phủ, sparkline người xem TB theo phiên.
- Bấm tiêu đề cột để sắp xếp. Cột đang sắp được tô đậm, có mũi tên.
- Delta và hạng thay đổi so với kỳ trước, chỉ khi đủ dữ liệu.
- Kênh **ít dữ liệu** (< 2 phiên hoặc < 1 giờ ghi) xuống nhóm riêng cuối bảng, chữ mờ, không xếp hạng. Không để một phiên may mắn đứng đầu bảng.
- Bấm dòng mở phân tích kênh. Chọn 2–4 dòng (checkbox) để hiện **so sánh đối đầu**: các đường người xem chuẩn hóa chồng lên nhau, lịch LIVE chồng lên nhau.
- Màn hẹp: bảng thành danh sách thẻ, giữ cột đang sắp và 2 cột chính.

### Bản đồ vị thế (scatter)

- X: người xem TB. Y: xu/giờ. Kích thước chấm: giờ ghi. Cả hai trục log vì chênh lệch giữa kênh lớn.
- Hai đường trung vị chia 4 ô, có nhãn chữ trong góc: "Đông người, nhiều quà", "Đông người, ít quà" (chưa khai thác được quà), "Ít người, nhiều quà" (khán giả trung thành chi mạnh), "Ít người, ít quà".
- Đổi trục được (ví dụ tỉ lệ quay lại × xu/giờ). Kênh đang chọn trong rail Kênh được tô màu nhấn.
- Có tên trực tiếp cạnh chấm khi ≤ 15 kênh, không dùng chú giải màu.

### Khung giờ (cung – cầu)

Heatmap 7 × 24 cho toàn phân khúc, chọn được 3 lớp:

| Lớp | Ý nghĩa | Nguồn |
|---|---|---|
| Cung | Số kênh đang LIVE | `check` |
| Cầu | Tổng người xem trên các phiên đã ghi | `samples` |
| Cơ hội | Người xem trên mỗi kênh đang LIVE | Cầu ÷ cung |

- Lớp Cơ hội trả lời "giờ nào ít đối thủ mà nhiều người xem".
- Ô có quá ít quan sát thì gạch chéo, không tô màu. Ghi chú: "Cầu chỉ tính phiên đã ghi".

### Khán giả chung

- **Ma trận** kênh × kênh, ô đậm theo tỉ lệ trùng (Jaccard hoặc "% khán giả của hàng cũng xem cột"). Sắp hàng theo cụm để các kênh chung khán giả đứng cạnh nhau. Với khoảng 20 kênh, ma trận vẫn đọc được. Không dùng chord diagram, khó đọc và khó bấm.
- Màn hẹp hoặc nhiều kênh: danh sách "cặp kênh chung khán giả nhiều nhất".
- Bấm ô: hiện những người xem chung (sắp theo số xu đã tặng), mở lịch sử người xem đã có (`personButton`).
- **Đại gia đa kênh**: người tặng xu ở ≥ 2 kênh trong phân khúc, kèm phân bổ xu theo kênh. Đây là thông tin cạnh tranh trực tiếp.

### Phân khúc

- So sánh các nhãn với nhau: dot plot trung vị xu/giờ và người xem TB của từng nhãn, kèm khoảng từ kênh thấp nhất đến cao nhất. Hiện `n` kênh bên cạnh. Ẩn nhãn có < 3 kênh có dữ liệu.
- Quà phổ biến nhất trong phân khúc.

## Nguyên tắc chung

1. **Trung thực về độ phủ.** Mọi số so sánh giữa kênh dùng tỉ lệ theo giờ ghi. Luôn có dòng độ phủ. Chữ "Chỉ tính phần đã ghi" chuyển thành con số cụ thể.
2. **Chặn theo cỡ mẫu.** Delta cần ≥ 2 phiên mỗi kỳ. Vị trí trong phân khúc cần ≥ 5 kênh. Đường xu hướng cần ≥ 4 phiên. Dưới ngưỡng thì nói rõ lý do, không vẽ.
3. **Mỗi biểu đồ trả lời một câu hỏi**, ghi câu hỏi hoặc kết luận ngắn làm tiêu đề ("Đỉnh thường ở phút 25"), không chỉ ghi tên chỉ số.
4. **Bấm được mọi thứ.** Dòng, chấm, cột, ô đều dẫn tới kênh, phiên hoặc người xem. Giữ cách tooltip và `aria-label` hiện có.
5. **Thống nhất định dạng.** Số rút gọn kiểu Việt (`3,2 N`, `1,4 Tr`), giờ Việt Nam, xu có biểu tượng, dấu "—" khi chưa rõ giá quà.
6. **Màu theo vai trò, không theo kênh.** Một màu nhấn cho kênh đang chọn, xám cho phần còn lại. Màu tăng/giảm cố định. Heatmap một sắc độ. Không phải nhớ chú giải 20 màu.
7. **Nhiều máy.** Thống kê thị trường chạy đúng nhất trên máy chính (có phiên của mọi máy). Trên máy phụ ghi rõ "Chỉ gồm phiên của máy này".

## Ảnh hưởng tới backend

- `channelStats` hiện đọc lại từng lần ghi và tổng hợp mỗi lần gọi. Trang thị trường làm vậy cho 20+ kênh sẽ chậm. Đề xuất thêm bảng tổng hợp theo phiên (`live_stats`: kênh, room, bắt đầu, ms, người xem TB, đỉnh, xu, số người, số người quay lại, theo dõi mới…). Ghi khi nạp sự kiện, tính lại khi phiên đóng. Trang thị trường chỉ cần `GROUP BY`.
- Khán giả chung: bảng `channel_audience (channel, user_id, lives, coins)` cập nhật khi nạp. Ma trận trùng là một self-join trên bảng này, đủ nhanh với khoảng 130k người.
- Lịch LIVE: tổng hợp `system_events` loại `check` theo (kênh, thứ, giờ). Lưu ý dữ liệu `check` mới có từ vài ngày gần đây.
- API mới: `GET /api/market?tags=&days=` (bảng xếp hạng và dữ liệu khung giờ), `GET /api/market/overlap?tags=&days=`.

## Lộ trình đề xuất

| Bước | Nội dung | Giá trị | Công sức |
|---|---|---|---|
| 1 | Nút Kênh/Thị trường, rail phân khúc, bảng xếp hạng (chưa có delta, sparkline) | Cao: lần đầu so được các kênh | Trung bình, cần `live_stats` |
| 2 | Dòng độ phủ, chỉ số theo giờ, nhóm "ít dữ liệu" | Cao: số liệu đáng tin | Thấp |
| 3 | Heatmap lịch LIVE cho kênh và khung giờ cho thị trường | Cao, không tốn yêu cầu TikTok | Trung bình |
| 4 | Bản đồ vị thế | Trung bình | Thấp |
| 5 | Khán giả chung, đại gia đa kênh | Cao, khác biệt so với công cụ khác | Trung bình, cần `channel_audience` |
| 6 | Tab trong trang kênh: đường chuẩn hóa, giữ chân, tập trung quà, delta kỳ trước | Trung bình | Trung bình |
| 7 | Nhóm nhãn, so sánh đối đầu, URL giữ trạng thái | Trung bình | Thấp đến trung bình |

## Đã triển khai (bước 1–2)

- `GET /market-stats?days=` (`src/channel-stats.js` `marketStats`): mỗi kênh một dòng, gồm phiên, giờ ghi, người xem TB, đỉnh, xu, chỉ số theo giờ, tỉ lệ quay lại, độ phủ và người xem TB từng phiên. Có cả kênh mà lần kiểm tra thấy LIVE nhưng chưa ghi phiên nào.
- Chưa có bảng `live_stats`. Thay vào đó là bộ nhớ đệm `recordingData` theo lần ghi, khóa theo số dòng đã nạp, giờ kết thúc và số lần ghi cùng phòng. Lần đầu tổng hợp 96 lần ghi mất khoảng 1,8 giây trên Mac, các lần sau khoảng 70 ms. Khi số lần ghi lớn hơn nhiều mới cần bảng tổng hợp.
- Độ phủ (`coverage`): vòng kiểm tra bỏ qua kênh đang ghi, nên một lần thấy LIVE nằm trong một phiên đã ghi (nới 20 phút hai đầu) được tính là đã ghi. Các lần thấy LIVE còn lại cách nhau dưới 45 phút được gộp thành một phiên bị lỡ. Chỉ đếm từ lần kiểm tra đầu tiên trong khoảng thời gian.
- Giao diện: nút `Kênh | Thị trường`, rail phân khúc theo nhãn (chọn một nhãn, "Tất cả kênh", "Chưa gắn nhãn"), ô số tổng hợp phân khúc, bảng xếp hạng sắp xếp được, nhóm "Ít dữ liệu" (dưới 2 phiên hoặc dưới 1 giờ), sparkline người xem TB theo phiên, bấm kênh mở thống kê kênh (Back quay lại bảng). Trạng thái nằm trong URL: `sview`, `seg`, `ssort`, `sasc`.
- Trang kênh: ô "Phiên live" hiện độ phủ, ô "Xu quà" và "Bình luận" hiện thêm chỉ số theo giờ.
- Chưa làm: chọn nhiều nhãn, delta so với kỳ trước, thẻ thay bảng trên màn hẹp (hiện bảng cuộn ngang, cột kênh dính bên trái).

## Câu hỏi còn mở

- Nhãn agency (HP Media, VH Entertainment) có nên là một loại phân khúc riêng, ví dụ để so agency với agency?
- Có cần thêm kênh "chỉ theo dõi lịch LIVE, không ghi" để mở rộng dữ liệu thị trường mà không tốn dung lượng? Phải cân với ngân sách yêu cầu TikTok.
- Xu/giờ có nên quy ra tiền (VND) không? Tỉ giá xu thay đổi, nên chỉ hiện như ước tính.
