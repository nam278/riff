# Riff

Luyện tiếng Anh bằng những đoạn lời nói thật, ngắn — ngay trên YouTube.

Extension Chrome: mở video → panel lấy caption và chia câu → nghe một riff → ghi âm nhắc lại → so với bản gốc. Panel luyện chạy trong **side panel Chrome** hoặc **dock ngay trong trang YouTube** (v1.24: popup → **Hiện trên trang**); cả hai là cùng một app, chỉ một surface hoạt động. Bật bản dịch EN–VI để hiểu nghĩa từng câu; chuyển sang **Xem** để phát liên tục như YouTube với transcript highlight và bấm câu để tua; chuyển sang **Nghe chép** để nghe từng câu và gõ lại, được chấm theo từ. Bôi đen một từ/cụm trong transcript hoặc trên bất kỳ trang web nào để tra nghĩa ngay tại chỗ. Phụ đề trên trang mặc định nằm dưới player; bật **Phụ đề trong video** trong Cài đặt → Phụ đề để đưa vào player như caption YouTube, đồng thời chỉnh được font/weight/italic/màu/cỡ/shadow cho EN và VI cùng nền.

![Riff trên YouTube: phụ đề song ngữ dưới player, side panel transcript và câu đang luyện](store/assets/screenshot-hero.png)

## Chế độ

- **Xem** — video phát liên tục bằng control của YouTube; side panel hiện transcript + bản dịch, highlight câu đang phát, tự cuộn theo câu (bật/tắt trong Cài đặt), bấm một câu để tua tới đó và phát tiếp. Không ghi âm, không tự lặp. Đây là chế độ mặc định.
- **Luyện** — repeat-after: nghe một riff đúng một lượt, video dừng, rồi ghi âm nhắc lại; nghe A/B/A, đánh dấu Đạt/Chưa. Không caption vẫn luyện được bằng A/B thủ công.
- **Nghe chép** — nghe một câu rồi gõ lại cả câu; chữ và bản dịch bị ẩn tới khi **Kiểm tra** hoặc **Xem đáp án**. Kết quả là word-level diff với `Đúng X/Y từ`, `gần đúng` và `từ thừa`; **Thử lại**/**Câu sau**, toggle **Bỏ qua từ thừa đầu/cuối** (mặc định bật, cho audio lọt sang câu bên cạnh) và **tổng kết** cuối video. Phiên theo video chỉ sống trong bộ nhớ panel: không lưu lịch sử/kết quả, không chấm phát âm, không AI grading.

**Hai surface:** panel luyện có thể nằm trong **side panel Chrome** hoặc **dock bên phải trang YouTube** bằng **Hiện trên trang** trong popup Cài đặt (chỉ khi tab đang mở là video `/watch`). Panel in-page dùng đúng app side panel, full chiều cao, kéo rộng 320–560px và nhớ width; đóng hoặc rời watch page thì panel tự đóng, không tự mở khi vào video. Chỉ một surface chạy tại một thời điểm: side panel Chrome chuyển sang trạng thái “Đang mở trên trang” khi panel in-page đang dùng. Nếu YouTube chặn micro trong iframe (Permissions-Policy), panel hướng dẫn **Ghi trong side panel Chrome**; on-device translation vẫn chạy trong panel in-page nhờ iframe mang `allow="microphone; translator"`.

Bản dịch EN–VI là tuỳ chọn, mặc định tắt; nguồn **Tự động / On-device / YouTube / AI**. **Tự động** thử YouTube trước — track VI có sẵn nếu bật **Ưu tiên phụ đề VI có sẵn** (mặc định bật), không có thì `tlang=vi` — rồi mới fallback on-device khi YouTube lỗi hoặc thiếu cue. Bật **Ưu tiên AI trong Tự động** (mặc định tắt) để chèn AI sau track VI có sẵn và trước `tlang=vi`/on-device; AI lỗi hoặc chưa có key sẽ fallback kèm hint, và panel ghi rõ đang dùng track VI có sẵn hay YouTube tự dịch. Nguồn AI là BYOK: dùng **OpenCode Go** với API key, hoặc preset **Tự cấu hình (OpenAI-compatible)** với Base URL + Model ID (key tuỳ chọn) trong **Cài đặt → AI**; OpenCode Go có catalog model và effort, endpoint tự cấu hình thì không. Chỉ câu đang chọn, câu trước đó làm ngữ cảnh, các câu đang thấy và tối đa 3 câu kế tiếp trong panel hoặc trên thanh phụ đề được dịch trước trong một batch được gửi tới provider đang cấu hình (ở Nghe chép, chỉ câu đã kiểm tra/xem đáp án và không gửi câu trước). Năm kiểu giao diện **Comic / Phòng thu / Sổ tay / Tạp chí / Băng từ**, chế độ **Sáng / Tối / Hệ thống**, tự cuộn, tab **Phụ đề** (bật/tắt, trong video hoặc dưới video, style EN/VI + nền, preview), bản dịch và trigger tra từ nằm trong **Cài đặt** (bánh răng ở header). Click icon extension để mở **popup Cài đặt** nhanh với cùng sáu tab; hai nút **Mở side panel** và **Hiện trên trang** chọn nơi chạy panel luyện.

**Tra từ:** bôi đen text tiếng Anh trong transcript, trong đáp án Nghe chép đã mở, hoặc trên bất kỳ trang web nào (click đúp một từ cũng tra được; bật/tắt trong Cài đặt). Từ đơn có phiên âm, definition, ví dụ và phát âm bằng TTS trên máy. Nghĩa VI lấy từ AI khi bạn chọn nguồn AI hoặc bật **Ưu tiên AI trong Tự động**, còn lại chạy on-device nếu gói đã có; không tự tải gói, không gọi AI ngầm. Kết quả cache trong phiên. Chữ đã chọn được gửi tới `dictionaryapi.dev` (và provider AI khi lookup dùng AI); có thể tắt trong Cài đặt. Tra trên mọi trang cần quyền đọc trang khi cài; tắt toggle thì card không dựng và không có yêu cầu tra nào từ trang.

**Bản dịch AI (tuỳ chọn):** khi chọn nguồn AI hoặc bật **Ưu tiên AI trong Tự động**, chỉ text của riff đang chọn, câu EN ngay trước làm ngữ cảnh, các hàng đang thấy và tối đa 3 câu kế tiếp trong panel hoặc trên thanh phụ đề được dịch trước trong một batch được gửi tới provider đang cấu hình (ở Nghe chép, chỉ câu đã kiểm tra/xem đáp án và không gửi câu trước). Provider là **OpenCode Go** hoặc endpoint **Tự cấu hình** bạn lưu; manifest chỉ xin quyền với đúng origin khi bạn bấm **Lưu endpoint**. API key (nếu có) và Base URL lưu trong `chrome.storage.local` trên máy, không sync và không mã hoá — ai mở được profile Chrome có thể đọc; không bị log. Bản dịch AI cache theo video trên máy (TTL 30 ngày, tối đa 50 video/2.000 entry mỗi video) và xoá được trong **Cài đặt → AI**. Nguồn `Tự động` chỉ dùng AI khi bật **Ưu tiên AI trong Tự động**; nguồn AI tường minh lỗi không tự fallback, còn `Tự động` chuyển bước theo thứ tự và hiện hint. OpenCode Go dành cho traffic coding-agent, dịch nhiều có thể chạm giới hạn.

**Hỏi AI bằng `/btw` (tuỳ chọn, mặc định tắt):** bật trong **Cài đặt → AI**, rồi gõ `/btw` hoặc `/btw câu hỏi` trong ô tra từ để mở chat (bottom drawer ở panel hẹp, dialog ở panel rộng). Chọn ngữ cảnh **Không / Câu này / Cả video** một lần cho cả cuộc chat; mặc định chỉ gửi câu hỏi. **System prompt `/btw`** sửa được trong **Cài đặt → AI**: mặc định là prompt tiếng Việt của Riff, có **Khôi phục mặc định**, và đóng băng theo cuộc chat (New chat mới nhận prompt mới). Hỏi nối tiếp tối đa 12 lượt gần nhất; chat giữ theo từng video trong phiên panel, đóng panel/reload là mất. Câu hỏi và câu trả lời không được lưu vào storage, không dùng cache bản dịch và không nằm trong lịch sử. Dùng đúng provider/key/model/effort AI đang cấu hình; Dừng, Cuộc trò chuyện mới hoặc đổi video sẽ huỷ request, đóng chat thì câu trả lời vẫn chạy tiếp.

Transcript, bản ghi, tiến độ, bản dịch on-device/YouTube vẫn nằm trên máy — không tài khoản Riff, không backend. Ba đường text ra ngoài — tra từ, bản dịch AI và `/btw` — đều opt-in và có disclosure (provider AI là OpenCode Go hoặc endpoint bạn tự cấu hình và cấp quyền); prompt `/btw` tuỳ chỉnh cũng được gửi cùng request và chỉ lưu local. Panel in-page là iframe extension cross-origin trên `youtube.com`: trang không đọc được nội dung panel hay `chrome.storage.local`, WAR chỉ mở `sidepanel.html` cho YouTube và không thêm permission/host permission/outbound path. Nháp và kết quả Nghe chép chỉ nằm trong bộ nhớ panel, không lưu storage và không gửi đi; bản dịch/tra từ cho câu Nghe chép chỉ chạy sau khi kiểm tra hoặc xem đáp án, và ô tra từ cố định cùng `/btw` không xuất hiện trong mode này. Không có đường text ra ngoài thứ tư.

Nói đuổi (shadowing đồng thời) vẫn ở roadmap.

## Giao diện

| **Luyện (repeat-after)** | **Nghe chép** |
| --- | --- |
| ![Phát một riff, ghi âm rồi so với bản gốc](store/assets/screenshot-drill.png) | ![Gõ lại câu đang nghe và chấm theo từng từ](store/assets/screenshot-dictation.png) |

| **Phụ đề** | **Tra từ** |
| --- | --- |
| ![Chỉnh font, weight, màu, cỡ và kiểu viền cho phụ đề EN/VI](store/assets/screenshot-style.png) | ![Tra nghĩa và bản dịch VI ngay trong video](store/assets/screenshot-lookup.png) |

## Yêu cầu

- Chrome / Edge 114+ (cần Side Panel API; **Mở side panel** và handoff mic từ panel in-page cần Chrome 116+; Chrome 141+ có thể tự đóng side panel khi mở panel in-page)
- Node 20+

## Dev

```bash
pnpm install
pnpm dev
```

Sau đó load extension unpacked từ `.output/chrome-mv3-dev`.

## Build

```bash
pnpm build
```

Load từ `.output/chrome-mv3`.

## Test

```bash
pnpm test
pnpm run compile
```

## Tài liệu

- Bắt đầu ở `docs/README.md` — bản đồ tài liệu.
- Design spec: `docs/product-truth/projects/riff/design-spec.md`.
- Workflow và gate cho agent: `AGENTS.md`.
- Handoff cũ (lịch sử): `docs/research/handoffs/2026-12-01-riff-handoff.md`.

## Chrome Web Store

Bộ package để submit lên Chrome Web Store nằm trong [`store/`](store/) — xem [`store/README.md`](store/README.md) để biết thứ tự upload.

- **Listing:** [`store/listing-en.md`](store/listing-en.md) (mặc định) và [`store/listing-vi.md`](store/listing-vi.md).
- **Privacy policy:** [`store/privacy-policy.md`](store/privacy-policy.md); bản public: <https://nam278.github.io/riff/store/privacy-policy.html>.
- **Privacy practices + quyền:** [`store/privacy-practices.md`](store/privacy-practices.md).
- **Checklist submit:** [`store/submission-checklist.md`](store/submission-checklist.md).
- **Assets:** 5 screenshot 1280×800 (dùng trong mục [Giao diện](#giao-diện) ở trên), promo tile 440×280 và icon 128×128 trong [`store/assets/`](store/assets/).

Tạo package để upload:

```bash
pnpm zip
# .output/riff-<version>-chrome.zip
```

Package hiện tại là `1.24.0`. Bản `1.17.0` đã submit Chrome Web Store và đang chờ duyệt; `1.18.0`, `1.19.0`, `1.20.0`, `1.21.0`, `1.22.0`, `1.22.1`, `1.23.0` và `1.24.0` sẽ submit sau khi bản trước được duyệt.

## License

[MIT](LICENSE) © 2026 Nam
