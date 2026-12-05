---
title: Riff Project
status: current
last_updated: 2026-12-05
document_type: project-readme
---

# Riff Project

Repo duy nhất của sản phẩm: extension Chrome MV3 xây bằng WXT, React 18, TypeScript, Tailwind CSS v4, shadcn/ui (Base UI), zustand, zod và sonner.

## 1. Project sở hữu gì

- Toàn bộ extension: content script (isolated + MAIN world), content script host panel in-page, background service worker, side panel, panel in-page, toolbar popup, mic permission page.
- Toàn bộ logic drill, transcript, loop, ghi âm và lưu trữ local.
- Không có backend, không có tài khoản Riff. Ba đường text ra ngoài đều opt-in và có disclosure: tra từ gọi hai API công khai không key khi người học bôi đen; bản dịch AI dùng provider BYOK (OpenCode Go trước) khi người học chọn nguồn AI hoặc bật **Ưu tiên AI trong Tự động**; `/btw` gửi câu hỏi + ngữ cảnh người học chọn (và system prompt tuỳ chỉnh nếu có) tới cùng provider đó. API key và prompt AI lưu local, không sync.

## 2. Surface

| Surface | Entrypoint | Vai trò |
| --- | --- | --- |
| Side panel | `app/sidepanel/` + `features/` | Surface mặc định của app: UI shell, recording, drill orchestration, storage; dormant (không poll/loop/record) khi surface là in-page |
| Panel in-page | `entrypoints/in-page-panel.content.ts` + iframe `sidepanel.html?surface=in-page` | Cùng app `sidepanel.html` dock bên phải YouTube watch page trong closed Shadow DOM; full height, kéo 320–560px, nút đóng, không auto-open |
| Toolbar popup | `app/popup/` + `features/settings/` | Cài đặt sáu tab dùng chung với dialog; hai nút **Mở side panel** / **Hiện trên trang**; tab Dịch readiness read-only, resolve đúng nguồn Tự động (không có drill state) |
| Content script — isolated | `entrypoints/content.ts` | Điều khiển `#movie_player video`, phát một lượt riff, báo video state/events |
| Content script — in-page host | `entrypoints/in-page-panel.content.ts` | Host fixed + closed Shadow DOM + iframe panel; resize/close; mount theo lệnh `OPEN_IN_PAGE_PANEL`, không đọc/điều khiển player |
| Page subtitle | `entrypoints/page-subtitle.content.tsx` | Strip phụ đề trong Shadow DOM: mặc định row dưới player, bật **Phụ đề trong video** thì overlay trong player; tự fetch caption, theo dõi player, dịch, áp style EN/VI (font/weight/italic/màu/cỡ/kiểu viền + độ đậm) + nền và tra từ trong thanh |
| Content script — MAIN world | `entrypoints/youtube-main.content.ts` | Đọc player response + `getAudioTrack`, gửi caption track/metadata |
| Background | `entrypoints/background.ts` | Message router, resolve tab, fallback fetch transcript, route open/close panel in-page, relay surface/width settings |
| Mic permission | `entrypoints/mic-permission/` | Xin quyền micro một lần, disclosure; handoff khi iframe bị Permissions-Policy chặn dùng lại side panel |

## 3. Domain

Các domain dưới đây là vùng trách nhiệm, chưa phải thư mục tài liệu riêng. Domain page chỉ được tạo khi hành vi của nó chín và cần canonical riêng.

| Domain | Sở hữu | Không sở hữu |
| --- | --- | --- |
| **transcript** | Capture caption (runtime pot/ANDROID fallback), parse srv3/json3, gộp event thành segment, chọn track | Loop, recording |
| **playback** | Đồng bộ video state, phát một riff một lượt, phát lại thủ công, tốc độ phát, ads/visibility/SPA | Nội dung câu, lưu trữ |
| **modes** | Chế độ Xem/Luyện/Nghe chép: capability, chuyển mode sạch, seek/highlight khi Xem, phiên chép theo video | Parse transcript, recorder |
| **drill** | Repeat-after, recording, A/B/A, rating Đạt/Chưa | Transcript, playback timing |
| **translation** | Bản dịch EN–VI: source resolution, on-device Translator, YouTube track VI có sẵn + `tlang=vi`, AI consumer, căn cue, danh sách EN+VI + thanh trạng thái, cache per-video cho AI | Loop, drill state |
| **page subtitle** | Strip đọc-only: row dưới player (mặc định) hoặc overlay trong player khi bật **Phụ đề trong video**; tự fetch caption qua background, theo player clock, EN + VI từ YouTube/on-device/AI, style EN/VI + kiểu viền + nền toàn cục, tra từ trong thanh, ẩn ở Nghe chép/ads/không câu | Playback/loop, transcript parse, chọn nguồn dịch |
| **ai** | Adapter OpenAI-compatible dùng chung: provider preset (OpenCode Go), model catalog/usage, API key/model/effort, failure mapping; translation và `/btw` chỉ là consumer | Prompt dịch, transcript parsing, UI bản dịch |
| **lookup** | Tra từ/cụm từ: selection trigger (panel + mọi trang), Free Dictionary API cho definition, gloss VI qua AI/on-device theo nguồn dịch, TTS, card, cache/error | Loop, drill, storage transcript |
| **panel surface** | Hai container của app panel (Chrome side panel / in-page iframe), `Settings.panelSurface` + `inPagePanelWidth`, chỉ một surface hoạt động, dormant/handoff, mount lifecycle và WAR YouTube | Player content, drill state, mode |
| **settings** | Cài đặt sáu tab dùng chung cho dialog trong side panel và popup từ icon: kiểu Comic/Phòng thu/Sổ tay/Tạp chí/Băng từ, sáng/tối, tự cuộn, phụ đề trên trang + placement + style EN/VI + nền, bản dịch, AI provider/key/model/effort/usage, trigger lookup; popup thêm hai nút surface và readiness dịch read-only; persist `Settings` | Loop, drill, live translation state của panel |
| **library** | `chrome.storage.local`: video, progress, loop mark, riff status | UI, playback |

## 4. Nguyên tắc

- **`lib/` thuần TypeScript**, không import `chrome.*` trừ `lib/storage.ts` — để test bằng Vitest và port sau này.
- **Panel luyện có hai surface, một controller**: Chrome side panel (mặc định) và panel in-page dock trên watch page; cả hai render cùng `sidepanel.html`, chỉ mặt đang chọn được poll/loop/ghi âm, mặt kia dormant. Popup từ icon mirror Cài đặt, là chrome chọn surface và có readiness dịch read-only (không có drill/live riff state); **Hiện trên trang** chỉ mở trên tab `/watch`. Trên trang YouTube còn strip phụ đề đọc-only (row dưới mặc định, overlay khi bật **Phụ đề trong video**), tự chạy theo player và vẫn hiện khi panel đóng; panel in-page không sửa DOM player.
- **WAR chỉ mở `sidepanel.html` cho YouTube** để host nhúng panel; iframe cross-origin nên trang không đọc được nội dung/storage, host nằm trong closed Shadow DOM và chỉ mount từ thao tác rõ ràng. Tradeoff clickjacking đã biết; không thêm permission/host permission/outbound path.
- **Content script chỉ phụ thuộc** `#movie_player video` + `getVideoData()`; ad state class là ngoại lệ có tài liệu.
- **Transcript là best-effort**; luôn có manual A/B. Caption lấy qua MAIN world/runtime pot, fallback ANDROID 20.x.
- **Bản dịch là tuỳ chọn**: on-device không gửi text ra ngoài; nguồn YouTube dùng track VI có sẵn trước, không có mới thêm `tlang=vi` vào caption hiện có; nguồn AI là BYOK opt-in, chỉ gửi text của riff hoặc câu đang hiện, kèm câu EN ngay trước làm ngữ cảnh và tối đa 3 câu kế tiếp trong panel hoặc trên thanh phụ đề (một batch; panel gọi trực tiếp, thanh phụ đề qua background); nguồn AI tường minh không tự fallback, còn `Tự động` + **Ưu tiên AI trong Tự động** chuyển bước có hint.
- **Tra từ, bản dịch AI và `/btw` là ba ngoại lệ outbound**: tra từ chỉ gửi chữ đã chọn khi người học chủ động tra, có toggle + disclosure, không lưu kết quả vào storage; AI chỉ gửi text riff/câu đang hiện + câu EN ngay trước làm ngữ cảnh + tối đa 3 câu kế tiếp dịch trước trong panel hoặc trên thanh phụ đề trong một batch khi chọn nguồn AI hoặc bật **Ưu tiên AI trong Tự động**, key local, cache trên máy và xoá được; `/btw` chỉ gửi câu hỏi + ngữ cảnh người học chọn + system prompt tuỳ chỉnh khi toggle bật; chat chỉ trong phiên panel, không lưu storage.
- **Không giữ state trong service worker**; state ở `chrome.storage.local` và side panel.
- **UI dùng shadcn copy-ins** (Base UI, `base-nova`); state UI bằng zustand, logic thuần vẫn ở `lib/`.

## 5. Trạng thái

V1 đã có code sản phẩm: side panel, transcript runtime + Android fallback, drill/loop, recorder, rating và storage. V1.1 bổ sung theme Sáng/Tối/Hệ thống (ADR-0001) và sửa luồng quyền micro. V1.2 chuyển riff sang phát một lượt + phát lại thủ công, bỏ countdown ghi âm và thêm bản dịch EN–VI bật/tắt với ba nguồn. V1.3 (issue #25) thêm chế độ **Xem / Luyện** (mặc định Xem, Xem đứng đầu picker) với tự cuộn câu đang phát bật/tắt được, bỏ card bản dịch lặp câu, cho panel kéo giãn theo chiều rộng Chrome và thêm license MIT. V1.4 (issue #28) gom theme/tự cuộn/bản dịch/trigger tra từ vào dialog **Cài đặt** và thêm tra từ/cụm từ bằng bôi đen với API công khai không key. V1.5 thêm kiểu **Comic/Gọn**, tra từ trên mọi trang bằng content script Shadow DOM, nút **Phát** riêng trên từng row và phát âm TTS trên máy. V1.6 (spec #31, tickets #32–#37) thêm **AI adapter dùng chung** trong `lib/ai/`, cấu hình OpenCode Go (provider/key/model/effort/usage) trong **Cài đặt → AI**, nguồn dịch **AI** opt-in cho câu active + các hàng đang thấy, cache bản dịch theo video (TTL 30 ngày, cap 50 video/2.000 entry, nút xoá), và disclosure privacy. `auto` vẫn chỉ chọn on-device/YouTube. V1.7 (issue #39) thêm ô tra từ nhập tay và tra từ lồng nhau trong panel/page. V1.8 (spec #41–#42) thêm `/btw` chat AI nối tiếp theo từng video từ ô tra từ, toggle riêng mặc định tắt, ngữ cảnh Không/Câu này/Cả video chọn một lần, lịch sử tối đa 12 lượt chỉ trong phiên panel, không lưu storage. V1.9 (issue #44) thêm system prompt tuỳ chỉnh cho `/btw` với mặc định + khôi phục mặc định, đóng băng theo cuộc chat, lưu local. V1.10 (spec #46, tickets #47–#52) thêm chế độ **Nghe chép**: queue tuần tự, ẩn đáp án, word-level diff, reveal/retry, toggle từ thừa đầu/cuối và summary; phiên LRU 10 trong bộ nhớ panel, không lưu storage. V1.11 (2026-12-03) thêm **thanh phụ đề trên trang**: strip đọc-only, EN + VI theo bản dịch đang bật, toggle trong **Cài đặt → Học** (`Settings.pageSubtitle`, mặc định bật), ẩn ở Nghe chép/ads/không câu. V1.12 (2026-12-03) làm thanh này **độc lập với panel**: content script tự fetch caption qua background, theo player clock, dịch YouTube/on-device/AI (AI qua background, key không rời storage) và tra từ được ngay trong thanh; đóng panel không remove bar. V1.16 (2026-12-03) từng đặt thanh **trong player** như caption YouTube; V1.17 (2026-12-03, version 1.17.0) đổi **mặc định placement về row dưới player** cho profile mới/thiếu setting, giữ overlay trong video làm opt-in và bảo toàn profile v1.16 đã lưu `true`, thêm tab **Phụ đề** với style EN/VI + nền dùng chung cho cả hai surface, preview theo placement/theme, reset từng dòng/tất cả, debounce và persistence toàn cục; Cài đặt còn sáu tab và thanh tab cuộn ở panel hẹp. V1.18 (2026-12-04, version 1.18.0) thay footer + thẻ take bằng **Guided drill card** ba bước, nghe riêng bản ghi, khoá Đạt/Luyện lại sau khi nghe take, bỏ auto-play; thanh phụ đề AI dịch trước tối đa 3 câu. V1.19 (2026-12-04, version 1.19.0) đưa câu EN ngay trước vào cache key v2 + prompt, gửi tối đa 3 câu kế tiếp trong một batch cho cả panel lẫn thanh phụ đề (fallback từng câu khi batch lỗi), và để background dedup request in-flight theo cache key giữa các tab. V1.20 (2026-12-05, version 1.20.0) đổi `Tự động` sang thử YouTube trước rồi mới fallback on-device, áp cho cả panel lẫn thanh phụ đề; list giữ cue YouTube cho câu có cue và chỉ dịch on-device phần thiếu cue. V1.21 (2026-12-05, version 1.21.0) thêm toggle **Ưu tiên AI trong Tự động**: track VI có sẵn → AI → `tlang=vi` → on-device, AI lỗi/không key fallback có hint, panel phân biệt track VI có sẵn với YouTube `tlang=vi`, thanh phụ đề không tự tải gói on-device; tắt toggle giữ nguyên v1.20. V1.22 (2026-12-05, version 1.22.0) đổi click icon extension sang **popup Cài đặt** dùng chung sáu tab với dialog, thêm nút **Mở side panel** (Chrome 116+), giữ nguyên side panel và toàn bộ UI luyện. V1.23 (2026-12-05, version 1.23.0) thêm **kiểu viền** YouTube cho từng dòng phụ đề EN/VI (Tự động/Không/Đổ bóng/Nổi/Chìm/Viền) + **độ đậm viền**; mặc định overlay dùng Drop Shadow và row dưới phẳng, profile cũ nhận `auto`. V1.24 (2026-12-05, version 1.24.0, spec #87, tickets #88–#92) thêm **panel luyện trong trang**: popup có **Hiện trên trang** cạnh **Mở side panel**, app `sidepanel.html` nhúng iframe trong closed Shadow DOM dock phải watch page (full height, 320–560px, mặc định 360, nhớ width), chỉ một surface hoạt động (side panel Chrome dormant, Chrome 141+ đóng best-effort), không auto-open, rời watch tự đóng; iframe mang `allow="microphone; translator"` để on-device translation giữ parity, và Permissions-Policy chặn micro có fallback **Ghi trong side panel Chrome**; WAR chỉ thêm `sidepanel.html` cho YouTube, không thêm permission/host permission/outbound path. Checklist thủ công và go/no-go caption vẫn là điều kiện phát hành. V1.25 (2026-12-05, version 1.25.0) thay kiểu Gọn bằng bộ năm skin **Comic / Phòng thu / Sổ tay / Tạp chí / Băng từ**, mỗi skin override token + typography + border/shadow/radius cho cả sáng/tối, giữ nguyên shadcn copy-ins; profile cũ lưu `minimal` tự chuyển sang Phòng thu, `theme-init.js` và mirror localStorage nhận đủ năm giá trị.

## 6. Đọc tiếp

- [`roadmap.md`](roadmap.md) — v1, thứ tự làm, vùng để sau.
- [`design-spec.md`](design-spec.md) — hành vi, kiến trúc, contract.
- [`../../flows/drill-loop.md`](../../flows/drill-loop.md) — luồng drill.
- [`../../glossary.md`](../../glossary.md) — thuật ngữ.
