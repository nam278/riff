---
title: Riff Design Spec v1.27.0
status: current
last_updated: 2026-12-05
document_type: reference
---

# Riff — Design Spec

**Ngày:** 2026-12-01
**Phiên bản:** 1.27.0 — Provider AI tự cấu hình (OpenAI-compatible endpoint + Model ID, key tuỳ chọn, quyền theo origin); giữ lookup v1.26.0, panel trong trang v1.24.0 và bộ năm skin v1.25.0
**Trạng thái:** Đã duyệt (2026-12-01); bổ sung theme Sáng/Tối/Hệ thống theo ADR-0001 (2026-12-02); v1.2 theo issue #14 (2026-12-02); v1.3 theo issue #25 (2026-12-02); v1.4 theo issue #28 (2026-12-02); v1.5 bổ sung kiểu Comic/Gọn và tra từ toàn trang (2026-12-02); v1.6 theo issue #31 (2026-12-02) thêm AI adapter dùng chung, nguồn dịch AI BYOK và cache bản dịch theo video; tối ưu nhịp poll thích ứng và tự cuộn giữa (2026-12-02); v1.7 theo issue #39 (2026-12-02) thêm ô nhập tay, sửa query tại card và tra từ lồng nhau; v1.8 theo issues #41–#42 (2026-12-02) thêm `/btw`: chat AI nối tiếp theo từng video, chỉ trong phiên panel; v1.9 theo issue #44 (2026-12-02) thêm system prompt tuỳ chỉnh cho `/btw`, mặc định + khôi phục mặc định, đóng băng theo cuộc chat; v1.10 theo issues #46–#52 (2026-12-02) thêm chế độ thứ ba **Nghe chép**: chép câu theo video, ẩn đáp án, chấm word-level diff, phiên chỉ trong bộ nhớ panel; v1.11 (2026-12-03) thêm **thanh phụ đề trên trang** dưới player; v1.12 (2026-12-03) làm thanh này **độc lập với panel**: tự fetch caption, theo dõi player, dịch đủ nguồn (kể cả AI qua background), style full-width theo theme YouTube và tra từ được trong thanh; v1.13 (2026-12-03) bật **click đúp tra từ** làm mặc định; v1.14 (2026-12-03) ưu tiên **track phụ đề VI có sẵn** trước bản dịch tự động của YouTube; v1.15 (2026-12-03) ổn định thanh phụ đề và panel khi chuyển video bằng SPA: retry có backoff cho lỗi tải tạm thời, không cache lỗi VI vĩnh viễn, và không coi player đang chuyển là “không có caption”; v1.16 (2026-12-03) thêm **Phụ đề trong video**: overlay đọc-only trong player như caption YouTube, chữ trắng, bóng đen mềm, tự hiện trong fullscreen; v1.17 (2026-12-03) thêm **tab Phụ đề** với style EN/VI + nền dùng chung cho cả hai surface, preview theo placement, reset từng dòng/tất cả; đổi **mặc định placement sang thanh dưới player** cho profile mới hoặc thiếu setting (profile đã lưu `pageSubtitleInVideo: true` vẫn giữ overlay), nên overlay trong video trở thành opt-in; Cài đặt còn **sáu tab**, thanh tab cuộn ở panel hẹp; v1.18 (2026-12-03) thay transport + thẻ take rời bằng **Guided drill card** sticky ba bước **Nghe mẫu → Nói lại → So sánh**, thêm nghe riêng **Bản của bạn** / **Nghe mẫu** / **Nghe lần lượt** + chip B1/B2, mở khoá Đạt/Luyện lại sau khi nghe active take, bỏ mọi auto-play sau thu/Đạt/Luyện lại, và cho thanh phụ đề **dịch trước tối đa 3 câu kế tiếp** khi nguồn là AI; v1.19 (2026-12-04) đưa **ngữ cảnh câu EN ngay trước** vào cache key v2 và prompt, gửi tối đa 3 câu kế tiếp trong **một batch** cho cả thanh phụ đề lẫn panel (fallback từng câu khi batch lỗi), và để background **dedup request in-flight** theo cache key giữa các tab; panel↔subtitle in-flight vẫn ngoài phạm vi; v1.20 (2026-12-05) đổi **Tự động** sang thử YouTube trước (track VI có sẵn → `tlang=vi`), chỉ fallback on-device khi YouTube lỗi hoặc thiếu cue, áp cho cả panel và thanh phụ đề; v1.21 (2026-12-05) thêm toggle **Ưu tiên AI trong Tự động** (mặc định tắt): track VI có sẵn → AI → `tlang=vi` → on-device, AI lỗi/không key fallback kèm hint, thanh phụ đề không tự tải gói on-device, và panel có hint phân biệt track VI có sẵn với YouTube `tlang=vi`; v1.22 (2026-12-05) đổi click icon sang **popup Cài đặt** dùng chung sáu tab với dialog trong side panel, thêm nút **Mở side panel** trong popup; side panel Chrome và toàn bộ UI luyện vẫn như cũ. v1.22.1 (2026-12-05) cho tab Dịch trong popup tự probe **readiness read-only** (video đang mở, AI key, gói on-device) và hiện status/label/hint ngay trong popup, không cần mở side panel; không tải gói/Thử lại, không gửi text. v1.23.0 (2026-12-05) thêm **kiểu viền** YouTube cho từng dòng EN/VI (Tự động/Không/Đổ bóng/Nổi/Chìm/Viền) + **độ đậm viền** auto/custom 0–100; `auto` dùng Drop Shadow trong player và Không ở thanh dưới, chọn kiểu cụ thể tự seed 60 để thấy trên cả hai surface; profile cũ thiếu `edge` nhận `auto`; không thêm permission, storage per-video hay outbound path. v1.24.0 (2026-12-05) thêm **panel luyện trong trang** trên watch page: surface toàn cục `panelSurface`/`inPagePanelWidth`, popup có thêm **Hiện trên trang** cạnh **Mở side panel**, host iframe `sidepanel.html?surface=in-page` trong closed Shadow DOM (dock phải, full height, 320–560px, mặc định 360), chỉ một surface hoạt động (side panel Chrome thành dormant khi in-page), không auto-open, rời watch tự đóng, và fallback **Ghi trong side panel Chrome** khi Permissions-Policy chặn micro; iframe mang `allow="microphone; translator"` để on-device translation giữ parity; WAR chỉ thêm `sidepanel.html` cho YouTube, không thêm permission, host permission, storage per-video hay outbound path. v1.25.0 (2026-12-05) thay kiểu Gọn bằng bộ **năm skin** Comic / Phòng thu / Sổ tay / Tạp chí / Băng từ: mỗi skin override token màu, typography, border/shadow và radius cho cả sáng/tối, không fork component; profile cũ lưu `minimal` tự chuyển sang Phòng thu. v1.26.0 (2026-12-05, #93) đổi lookup sang dictionary công khai + gloss VI on-device/AI: gloss đi theo AI tường minh → `auto` + Ưu tiên AI → on-device `available` → hint; không tự tải gói/gọi AI ngầm, card ghi nguồn gloss, host permission chỉ còn dictionaryapi.dev. v1.27.0 (2026-12-05, #94) thêm preset **Tự cấu hình (OpenAI-compatible)**: Base URL + Model ID + key tuỳ chọn, xin optional host permission đúng origin khi lưu, không catalog/usage/effort, đổi endpoint xoá key manual; key vẫn tách theo provider id.

> **Riff** — luyện tiếng Anh bằng cách lặp lại những đoạn lời nói thật, ngắn.
> Một *riff* là đơn vị học: một đoạn **4–12 giây** (target 4–8 giây) lấy từ video YouTube. **Luyện** dạy **Nhắc lại (repeat-after)**: nghe hết riff → video pause → nói lại → ghi âm → so với bản gốc; riff phát **một lượt**, người học tự bấm Phát lại. Từ v1.18, một card sticky duy nhất dẫn ba bước **Nghe mẫu → Nói lại → So sánh**; bản ghi chỉ mở khoá chấm điểm sau khi người học đã nghe ít nhất một lần. **Xem** phát video liên tục như YouTube, highlight câu đang phát và bấm câu để tua. Thanh **phụ đề trên trang** (v1.12) mặc định nằm dưới player; bật **Phụ đề trong video** (v1.17) để đưa nó vào player như caption YouTube; style EN/VI + nền chỉnh trong **Cài đặt → Phụ đề** và áp cho cả hai surface, tự cập nhật kể cả khi panel đóng; nó chỉ đọc, không điều khiển player. Bôi đen từ/cụm trong transcript hoặc trong thanh phụ đề để tra nghĩa (API ngoài, tuỳ chọn). Nói đuổi (shadow đồng thời) để sau.

---

## 1. Vấn đề

Một vòng luyện nói theo mẫu hiệu quả cần rất ngắn: nghe một câu → nói lại → nghe lại giọng mình → so với bản gốc → lặp. Làm thủ công trên YouTube phải tua bằng chuột, bấm space, không có chỗ ghi âm, không đánh dấu được câu nào đã tập.

Thị trường **không còn trống** ở phần “record & compare”: eJOY, Deep Shadow, Enjoy Echo, Sada, Trancy, Lingopie đều đã làm một phần. Nhưng nó **bị phân mảnh**:

- Subtitle suite (Language Reactor, Trancy, asbplayer) mạnh về hiểu và tra từ, nhưng thường thiếu vòng nói hoặc ghi âm.
- Drill app (eJOY, Enjoy, ShadowEcho) mạnh về nói nhưng thường cần account/cloud/AI score.
- Chưa app nào làm đủ tổ hợp: **local + không account + nhớ trạng thái từng câu + UI tiếng Việt + chạy trên video YouTube tự chọn + fallback A/B khi không có caption**.

Riff nhắm vào tổ hợp đó, không nhắm vào “app shadowing đầu tiên”.

## 2. Mục tiêu v1

V1 làm **một kỹ thuật drill**: **Nhắc lại (repeat-after)** trong chế độ **Luyện**, cộng thêm chế độ **Xem** để đọc–nghe video liên tục; v1.10 thêm chế độ thứ ba **Nghe chép** (nghe một câu rồi gõ lại, không ghi âm). Hạ tầng vẫn thiết kế quanh *riff* để thêm kỹ thuật mới sau này chỉ là thêm một chế độ drill.

Cụ thể:

1. Cài unpacked là dùng được trên video YouTube watch page có caption tiếng Anh.
2. Vòng drill hoàn chỉnh: chia câu → phát một lượt → ghi âm → nghe A/B/A → đánh dấu Đạt/Chưa → next; nghe lại bằng nút Phát lại.
3. Không server Riff, không tài khoản, không chi phí vận hành cho các nguồn miễn phí. Transcript, bản ghi và bản dịch on-device/YouTube nằm trên máy. Ba đường text ra ngoài đều opt-in, có disclosure và nêu tên provider: tra từ gửi chữ đã chọn tới API công khai; bản dịch AI gửi text của riff tới provider BYOK (OpenCode Go, hoặc endpoint tự cấu hình mà người học đã cấp quyền); `/btw` gửi câu hỏi + ngữ cảnh người học chọn + system prompt tuỳ chỉnh (nếu có) tới cùng provider đó.
4. Không caption vẫn drill được bằng manual A/B; đây là mode hạng nhất, không phải màn lỗi.
5. Chế độ **Xem** phát liên tục bằng control YouTube, highlight câu đang phát, bấm câu để tua + phát; không ghi âm.
6. Mục tiêu trải nghiệm: **time-to-first-loop < 60 giây**; người dùng tự chọn một phiên 5–8 phút (session-lite 8–10 phút ở v1.1); không chấm điểm phát âm.
7. “Đủ tốt” = người nghe hiểu câu ngay lần đầu và mục tiêu của riff có mặt (đuôi/trọng âm/nối), **không** phải giống accent native.
8. Nguồn dịch **AI** là tuỳ chọn BYOK: key OpenCode Go lưu local (key manual là tuỳ chọn), chỉ text của riff đi ra ngoài, lỗi hiện rõ và không tự fallback. Preset **Tự cấu hình** chỉ gửi tới endpoint người học lưu và origin đã được cấp quyền; không có catalog/usage hay `reasoning_effort`. `Tự động` đi track VI có sẵn → `tlang=vi` → on-device; bật **Ưu tiên AI trong Tự động** thì chèn AI sau track VI có sẵn và trước `tlang=vi`, với fallback có hint.
9. Thanh **phụ đề trên trang** hiện câu đang phát trong player như caption YouTube khi bật **Phụ đề trong video**, hoặc thành row dưới player (mặc định cho profile mới/thiếu setting), EN + VI nếu bật dịch; nó tự fetch caption và theo dõi player nên vẫn chạy khi panel đóng. Style EN/VI + nền chỉnh trong **Cài đặt → Phụ đề**, áp cho cả hai surface. Thanh chỉ đọc, không điều khiển player; chọn từ trong thanh để tra như transcript.
10. Từ v1.24, panel luyện có **hai surface**: **side panel Chrome** (mặc định) hoặc **panel trong trang** dock bên phải watch page YouTube; cả hai render cùng app `sidepanel.html`, chỉ một surface chạy controller tại một thời điểm, và nhớ surface + width đã dùng.

## 3. Không nằm trong v1

- **Nói đuổi (shadow đồng thời)** — cần tai nghe, run 20–60s, không thu hoặc thu có cảnh báo; sau v1.3.
- **Session 8–10 phút** (queue 3 mới + 2 ôn, summary) — v1.1.
- **Lưu bản ghi** — v1 chỉ giữ 2 take trong memory/session; persist 1 take mốc ở v1.1.
- Các kỹ thuật drill khác: ngữ điệu, cụm từ (dictation đã thành chế độ **Nghe chép** ở v1.10, §19).
- Chấm điểm phát âm tự động (word-level hoặc phoneme-level).
- IPA/phiên âm; dịch sang ngôn ngữ đích khác tiếng Việt; dịch eager toàn bộ danh sách riff bằng on-device (YouTube vẫn map một lần).
- Đồng bộ đám mây, tài khoản, chia sẻ.
- Mobile / Safari.
- Tải video hoặc tách audio khỏi YouTube.
- Live stream; Shorts chỉ best-effort, không nằm trong tiêu chí v1.
- Overlay điều khiển tự do trên trang YouTube ngoài panel in-page (v1.24): thanh phụ đề chỉ đọc, không nhận click-to-seek hay điều khiển player; panel in-page là iframe extension nguyên vẹn, không reflow trang, chỉ mount trên `/watch` từ thao tác **Hiện trên trang** và không có trên Shorts/embeds/non-YouTube. Chọn từ trong thanh phụ đề là lookup, không phải điều khiển player.
- Panel in-page trong fullscreen, đồng bộ take đang thu giữa hai surface, auto-open khi vào watch page.
- Video age-restricted: best-effort; nếu không lấy được caption thì manual A/B.

## 4. Kiến trúc

Extension Manifest V3, các context chính và một trang phụ:

| Context | Trách nhiệm | Không được làm |
|---|---|---|
| **Content script — YouTube isolated** (chạy trên `youtube.com`) | Tìm `#movie_player video`, đọc `currentTime`, ra lệnh play/pause/seek/rate, chạy loop, phát hiện đổi video/ads/tab ẩn | Không chứa UI, không chứa logic drill |
| **Content script — page subtitle** (`page-subtitle.content.tsx`, watch page) | Dựng thanh phụ đề đọc-only trong Shadow DOM, mặc định row dưới player (overlay trong player khi bật **Phụ đề trong video**); tự fetch caption qua background, theo dõi player, dịch EN→VI, áp style toàn cục và tra từ trong thanh | Không đọc storage, không điều khiển player, không lưu câu/bản dịch |
| **Content script — page lookup** (`lookup.content.tsx`, mọi trang) | Bắt selection ngoài extension, dựng card tra từ trong Shadow DOM | Không điều khiển video, không lưu kết quả, không đụng DOM YouTube ngoài host Shadow DOM |
| **Content script — MAIN world** (`youtube-main.content.ts`) | Đọc `ytInitialPlayerResponse`, `#movie_player.getAudioTrack()`, gửi track list qua `window.postMessage` | Không dùng `chrome.*`; không `eval`/`new Function` |
| **Background service worker** | Message router, resolve tab, fallback fetch transcript, route open/close in-page panel, relay surface/width settings (content scripts cannot read trusted storage) | Không giữ state lâu dài (SW bị kill bất kỳ lúc nào) |
| **Side panel** (React app) | Toàn bộ UI luyện: danh sách riff, loop, ghi âm, review, lưu trữ; gọi AI provider trực tiếp khi nguồn dịch là AI. Từ v1.24 app này chạy trong Chrome side panel hoặc iframe in-page; side panel Chrome ở trạng thái dormant khi surface là `in-page` | Không gọi thẳng `document` của trang YouTube |
| **Content script — in-page panel host** (`in-page-panel.content.ts`, watch page) | Dựng host cố định bên phải trong closed Shadow DOM, iframe `sidepanel.html?surface=in-page`, nút đóng, kéo width 320–560; mount/unmount theo lệnh rõ ràng và SPA | Không đọc/điều khiển player, không chứa drill logic, không tự mở |
| **Toolbar popup** (React app, `popup.html`) | Mirror **Cài đặt** sáu tab của side panel; hai nút chọn surface: **Mở side panel** gọi `chrome.sidePanel.open()` trong gesture, **Hiện trên trang** ghi surface rồi route lệnh mount; tab Dịch tự probe readiness read-only (video đang mở, AI key, gói on-device) | Không có video/drill session, không tải gói/Thử lại, không gửi text và không tự mở surface ngoài gesture |
| **AI adapter** (`lib/ai/` + `features/ai/`) | Transport OpenAI-compatible, provider preset (OpenCode Go + manual endpoint), model/usage parsing, failure mapping; Settings UI cho key/model/effort/Base URL | Không `chrome.*`, không React, không prompt/type của translation |
| **Mic permission page** (`mic-permission.html`) | Xin quyền micro một lần từ extension origin | Không chứa drill UI |

**Vì sao panel in-page vẫn là iframe extension, không phải UI chèn thẳng vào DOM YouTube:**

- Không tranh layout với YouTube, không vỡ khi họ A/B test DOM: host nằm trong **closed Shadow DOM**, iframe là extension origin; trang không đọc/đè CSS hay DOM của panel.
- Dùng lại đúng app `sidepanel.html` nên parity 100% (Luyện/Xem/Nghe chép, ghi âm, tra từ, `/btw`, Cài đặt); không fork component và không truyền state UI qua `postMessage`.
- Có origin riêng (`chrome-extension://`) nên quyền micro gắn với extension origin, không phụ thuộc page; iframe mang `allow="microphone; translator"` để mic và Translator API hoạt động.
- Host chỉ mount trên `/watch` từ thao tác **Hiện trên trang**; rời watch tự đóng. WAR chỉ mở `sidepanel.html` cho YouTube, cross-origin nên trang không đọc được storage/nội dung panel (tradeoff ở §21).

Trên trang YouTube, v1.24 có hai UI của extension: **panel in-page** (iframe, chỉ mount khi người học chọn **Hiện trên trang**) và **thanh phụ đề đọc-only** (§20). Cả hai không điều khiển trực tiếp DOM player; mọi thao tác drill nằm trong app panel dùng chung. Popup Cài đặt (v1.22) là cửa sổ Chrome riêng, không nằm trên trang và không điều khiển video.

**Vì sao không cần server:** content script chạy trên `youtube.com` nên fetch `/youtubei/v1/player` và `/api/timedtext` là **same-origin**, tự gửi cookie. Background có `host_permissions` chỉ là fallback cross-origin. Câu cũ “content script không bị CORS” là sai: content script vẫn chịu same-origin policy; nó chỉ thuận lợi vì đang ở đúng origin.

### 4.1. Popup, side panel và panel in-page mở thế nào

- `action.default_popup` trỏ tới `popup.html`; bấm icon Riff mở **popup Cài đặt**, không mở surface nào. Background đặt `chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false })` để giá trị cũ không giành click.
- Popup render **cùng component sáu tab** với dialog Cài đặt trong side panel. Header có hai nút chọn surface: **Mở side panel** gọi `chrome.sidePanel.open({ windowId })` ngay trong click gesture (Chrome 116+; 114–115 hiện thông báo cần cập nhật), rồi đóng popup; **Hiện trên trang** chỉ bật khi tab đang mở là YouTube `/watch`, ghi `panelSurface = 'in-page'`, đóng side panel Chrome best-effort (Chrome 141+), route `OPEN_IN_PAGE_PANEL` tới tab và đóng popup khi host xác nhận. Side panel Chrome vẫn là một surface luyện đầy đủ và mở được từ nút này.
- Popup **không** giữ video/drill session: tab Dịch chỉ probe readiness read-only cho nguồn đang chọn (tab YouTube đang mở có video, AI key đã cấu hình, gói on-device available/downloadable/…), rồi hiện status/label/hint ngay trong popup; không tải gói, không Thử lại, không gửi text. Mọi thay đổi ghi ngay vào `chrome.storage.local` như dialog.
- Panel **global** (không tab-specific) khi ở Chrome side panel. Background re-resolve active tab cho **mỗi command**; side panel poll `GET_VIDEO_STATE` thích ứng (1s khi video đang phát và tab hiển thị, 2s khi pause, 5s khi tab YouTube hoặc panel bị ẩn) và reset khi `videoId`/`tabId` đổi hoặc không còn video. Không cần `tabs.onActivated` listener trong background; panel tự nghe `chrome.tabs.onActivated` để poll ngay khi quay lại tab và sở hữu việc hiển thị EmptyState khi tab không phải YouTube.
- Nếu extension vừa cài/reload mà tab YouTube đang mở, cần reload tab một lần để content script inject.
- **Panel in-page** (v1.24): tab đang mở phải là YouTube `/watch`; popup ghi `panelSurface = 'in-page'` rồi route `OPEN_IN_PAGE_PANEL` tới tab. Host content script dựng iframe `sidepanel.html?surface=in-page`; **không tự mở** khi vào watch, kể cả khi surface đã nhớ là `in-page`. Nút đóng host hoặc chuyển surface về `side` unmount iframe; rời `/watch` unmount, quay lại watch chờ mở lại. Side panel Chrome đọc setting và ở trạng thái dormant (không poll/loop/record) khi surface là `in-page`; Chrome 141+ đóng side panel best-effort, Chrome cũ hơn để dormant. Chi tiết §21.

### 4.2. Tab resolution

Side panel không nhận được `sender.tab`; background resolve tab YouTube đang active bằng `chrome.tabs.query({ active: true, lastFocusedWindow: true })` (hoặc `windowId` của panel), cache `tabId`, refresh khi tab đổi. Mọi message command mang `tabId` hoặc được background gắn tabId trước khi route. Không gửi lệnh mù vào tab cũ.

### 4.3. Luồng dữ liệu

```
[Side panel] --GET_VIDEO_STATE / PLAY_RIFF / STOP--> [Background] --route--> [Content script isolated]
       |                                                    |                        |
       |                                                    |                   [#movie_player video]
       |                                                    |
       |<--LOOP_PHASE / VIDEO_CHANGED / LOOP_STOPPED--------|
       |
       |--FETCH_TRANSCRIPT(videoId)--> [Background] --route--> [Content script isolated]
                                                                     |
                                                          [MAIN world: player response + tracks]
                                                                     |
                                                          fetch timedtext (same-origin, srv3)
```

Side panel nghe event; không poll 100ms. Fallback poll `GET_VIDEO_STATE` thích ứng (1s khi đang phát, 2s khi pause, 5s khi tab YouTube hoặc panel ẩn) để không đánh thức service worker liên tục khi màn hình không đổi.

**AI path (opt-in):**

```
[Side panel: translation + /btw consumer] --fetch + x-opencode-session--> [opencode.ai chat/completions]
        │
        └── key: chrome.storage.local `ai:key:<providerId>` (không sync, không log)
```

Side panel gọi thẳng provider dưới `https://opencode.ai/*` trong `host_permissions`, hoặc dưới origin của endpoint manual đã được cấp qua `optional_host_permissions`; extension fetch không bị CORS của trang. Background không tham gia, không giữ key. `x-opencode-session` là id ngẫu nhiên mỗi panel, không lấy từ video/transcript.

**Page subtitle path (v1.12):**

```
[page-subtitle content script] --GET settings--> [background: index settings slice]
        │ --FETCH_TRANSCRIPT--> [background router] --> [content script / Android fallback]
        │ --TRANSLATE_AI--> [background: key + cache] --> [opencode.ai chat/completions]
        └── Shadow DOM row dưới #below (mặc định) / overlay trong #movie_player (khi bật placement)
```

Content script tự chạy theo `Settings.pageSubtitle`; `Settings.pageSubtitleInVideo` quyết định overlay trong player (opt-in) hay row dưới (mặc định cho profile mới/thiếu field; profile đã lưu `true` giữ overlay). `Settings.pageSubtitleStyle` là style toàn cục cho cả hai surface. Side panel không nằm trên đường dữ liệu, nên đóng panel không remove thanh. Background chỉ giữ vai trò trusted: đọc settings slice, route caption theo `sender.tab`, và gọi AI hộ khi nguồn dịch là AI (key không rời storage). Mọi thay đổi index được broadcast tới tab YouTube.

**In-page panel path (v1.24):**

```
[Popup: Hiện trên trang] --write panelSurface=in-page--> [chrome.storage.local]
        │ --OPEN_IN_PAGE_PANEL(tabId)--> [background router] --strict /watch--> [in-page host content script]
        │                                                                              │
        │                                                          closed Shadow DOM host + iframe
        │                                                          sidepanel.html?surface=in-page
        │                                                                              │
        │<--SET_IN_PAGE_PANEL_WIDTH (debounced) / GET settings-------------------------┘
        └── sidepanel.html (iframe app) --same router commands--> [background] --> [video content script]
```

Host không đọc storage trực tiếp: lúc mở nó xin slice `panelSurface`/`inPagePanelWidth`/`theme`/`themeStyle` qua background, rồi theo broadcast `IN_PAGE_PANEL_SETTINGS_CHANGED` (đóng khi surface đổi, không bao giờ mở).

## 5. Hợp đồng message

```ts
// lib/messages.ts
export type Msg =
  | { type: 'GET_VIDEO_STATE'; tabId?: number }
  | {
      type: 'PLAY_RIFF';
      tabId?: number;
      startMs: number;
      endMs: number;
      rate: number;
      repeats: number;   // engine vẫn hỗ trợ 1..9; v1.2 luôn gửi 1
      gapMs: number;     // engine vẫn hỗ trợ gap; v1.2 luôn gửi 0
    }
  | { type: 'STOP'; tabId?: number }
  | { type: 'SET_RATE'; tabId?: number; rate: number }
  | {
      type: 'SEEK_TO';     // v1.3 Xem: tua tới câu, không chạy loop
      tabId?: number;
      timeMs: number;
      play?: boolean;      // mặc định true
    }
  | {
      type: 'FETCH_TRANSCRIPT';
      tabId?: number;
      videoId: string;
      translateTo?: 'vi';   // v1.2: bản dịch YouTube, không đổi contract tiếng Anh
      preferNativeVi?: boolean; // v1.14: track VI có sẵn trước tlang=vi
    }
  // v1.24: mount/unmount panel in-page. Chỉ OPEN tường minh mới mount; host
  // kiểm tra lại surface và /watch, không có auto-open.
  | { type: 'OPEN_IN_PAGE_PANEL'; tabId?: number }
  | { type: 'CLOSE_IN_PAGE_PANEL'; tabId?: number };

export type VideoState = {
  tabId: number;
  videoId: string | null;
  currentTime: number;
  duration: number;
  paused: boolean;
  hasVideo: boolean;
  isLive: boolean;
  isAd: boolean;
  tabVisible: boolean; // tab YouTube đang foreground; ẩn thì poll chậm lại
};

export type Segment = {
  id: string;        // seg_<startMs>, ổn định qua re-fetch
  startMs: number;
  endMs: number;
  text: string;
};

export type TranscriptResult =
  | {
      ok: true;
      videoId: string;
      title: string;
      channel: string;
      durationMs: number;
      thumbnailUrl: string;
      track: 'manual' | 'asr';
      lang: string;
      format: 'srv3' | 'json3';
      segments: Segment[];
      parserVersion: number;
    }
  | {
      ok: false;
      reason:
        | 'no-captions'
        | 'no-video'
        | 'blocked'
        | 'login-required'
        | 'live-unsupported'
        | 'empty-track'
        | 'parse-failed'
        | 'fetch-failed'
        | 'not-translatable';
    };

export type LoopEvent =
  | { type: 'LOOP_PHASE'; phase: 'playing' | 'gap' | 'done'; repeatIndex: number; repeats: number }
  | { type: 'LOOP_STOPPED'; reason: 'user' | 'ended' | 'video-changed' | 'hidden' | 'ad' | 'autoplay-blocked' }
  | { type: 'VIDEO_CHANGED'; videoId: string | null };
```

- `PLAY_RIFF` mang đủ `repeats` và `gapMs`; content script sở hữu loop. v1.2 luôn gửi `repeats: 1, gapMs: 0`.
- `LOOP_PHASE` báo để side panel hiện “Đang phát / Đã dừng”; không còn đếm lượt.
- `STOP` dừng loop và pause video.
- `SET_RATE` áp dụng giữa chừng; content script re-apply sau seek/ad.
- `SEEK_TO` chỉ dùng ở chế độ Xem: dừng loop cũ nếu còn, clamp theo duration, đặt `currentTime`, rồi phát nếu `play !== false`; lỗi `autoplay-blocked`/`play-failed` để panel hướng dẫn bấm Play trên YouTube.
- `FETCH_TRANSCRIPT` do content script xử lý; background chỉ route/fallback. `translateTo` trả một kết quả riêng với `lang: 'vi'`, không ghi đè transcript tiếng Anh.
- `OPEN_IN_PAGE_PANEL`/`CLOSE_IN_PAGE_PANEL` (v1.24) dùng **strict watch resolution** trong router: tab phải là YouTube `/watch`, nếu không trả `no-youtube-tab` hoặc `not-watch-page`; host trả `CommandResponse` và tự kiểm tra lại surface. `OPEN` chỉ đến từ popup **Hiện trên trang**, không từ page load/SPA. Content scripts không đọc được storage trusted nên host xin slice `GET_IN_PAGE_PANEL_SETTINGS` (surface, width, theme, themeStyle) và ghi width qua `SET_IN_PAGE_PANEL_WIDTH` (background clamp lại); broadcast `IN_PAGE_PANEL_SETTINGS_CHANGED` repaint host theo theme và chỉ đóng host khi surface đổi, không mở.

**Page subtitle transport (v1.12).** Thanh phụ đề không dùng port và không nằm trong `Msg`: nó gửi bốn loại message content→background — `GET_PAGE_SUBTITLE_SETTINGS` (settings slice vì content script không đọc được storage), `PAGE_SUBTITLE_TRANSCRIPT` (background route `FETCH_TRANSCRIPT` tới `sender.tab` và giữ Android fallback), `PAGE_SUBTITLE_TRANSLATE_AI` (câu đang hiện, một request riêng) và `PAGE_SUBTITLE_TRANSLATE_AI_BATCH` (tối đa 3 câu kế tiếp trong một request khi nguồn là AI; background đọc key/cache và gọi provider, lỗi batch fallback từng câu). Background broadcast `PAGE_SUBTITLE_SETTINGS_CHANGED` khi index đổi. `lib/page-subtitle.ts` là nguồn duy nhất cho settings slice, request/response type và validate; content script tự theo dõi player.

## 6. Lấy transcript

### 6.1. Đường lấy (layered)

Không hardcode một client/version. Thứ tự:

1. **Runtime player (tốt nhất, khi video đã play):** MAIN-world đọc `#movie_player.getAudioTrack()?.captionTracks`. Sau khi video play, track có `pot`. Fetch same-origin với `fmt=srv3`, `c=WEB`, giữ `pot`/`potc` nếu có. Thiếu `c=WEB` thì có `pot` vẫn có thể trả 0 byte.
2. **ANDROID 20.x (khi video pause hoặc runtime fail):** gọi `POST /youtubei/v1/player` với client `ANDROID`, version còn sống (test hiện tại: `20.03.25`, `20.10.38`; **không** dùng `19.09.37` — trả HTTP 400). Đặt version trong một constant `lib/youtube.ts`, có test phát hiện 400 và track rỗng.
3. **Page response:** `ytInitialPlayerResponse` chỉ dùng để lấy metadata + track list. URL trong response có thể có `exp=xpe` và trả 200 rỗng nếu thiếu `pot`; không dùng làm nguồn nội dung chính.
4. **Transcript panel:** scrape `Show transcript` là fallback tuỳ chọn, **chưa triển khai**; nếu làm thì cô lập trong `lib/youtube-dom.ts`, chấp nhận vỡ khi YouTube đổi.
5. **Manual A/B:** luôn có; không coi là lỗi hiếm.

### 6.2. URL và format

- Luôn dùng `URL`/`URLSearchParams`; không nối chuỗi.
- `baseUrl` thường đã có `fmt=srv3`; `baseUrl + "&fmt=json3"` bị bỏ qua và trả XML. Dùng `u.searchParams.set('fmt', 'srv3')`.
- Ưu tiên **srv3** vì ASR json3 là rolling window, overlap, `aAppend`, dễ lặp text.
- Resolve `baseUrl` relative với `https://www.youtube.com`; giải mã HTML entity (`&amp;`).
- Kiểm tra `response.ok`, `content-type`, `text.length === 0`. **HTTP 200 body rỗng không phải thành công.**

### 6.3. Chọn track

1. `languageCode` bắt đầu bằng `en` và `kind !== 'asr'` và `vssId` không bắt đầu `a.` (bản người làm).
2. `languageCode` bắt đầu bằng `en` (kể cả `asr`).
3. Không có → `no-captions` + manual A/B.

Đọc cả `name.simpleText` và `name.runs[0].text`. Nhiều track `en`/`en-US`/`en-GB`: chọn manual trước, default track nếu có. Live không có track ổn định → `live-unsupported`.

### 6.4. Gộp thành câu

- Parse srv3 `<p t d>`; bỏ `<p a="1">` rỗng; `end = next.t` (hoặc `min(t+d, next.t)`); chỉ dùng `t+d` cho cue cuối.
- Fallback json3: bỏ event `aAppend`/newline, dedupe overlap; `end = next start`; **không dùng `dDurationMs` làm end** — đó là thời gian hiển thị.
- Cắt câu khi: gap > 700ms, buffer > 90 ký tự, hoặc gặp `.?!`; dấu phẩy chỉ là soft boundary khi buffer > 60 ký tự hoặc > 8 giây.
- Target 4–8s; min 2,5s; max 12s. Merge mảnh < 1,5s; split câu > 12s tại event boundary/pause > 250ms, không cắt giữa từ.
- **Ngoại lệ đã chốt (implementation fact):** một cue đơn dài hơn 12s được giữ nguyên thay vì cắt giữa từ; đoạn bị chặn hai đầu bởi gap có thể ngắn hơn 2,5s. Cả hai có test riêng trong `tests/lib/youtube.test.ts`.
- ASR 2026 có thể có dấu câu; thuật toán phải xử lý cả có và không.
- Pre-roll 150ms + tail padding 200ms khi play; timestamp lưu vẫn là gốc.

### 6.5. Thất bại thì sao

`no-captions`, `no-video`, `blocked`, `login-required`, `live-unsupported`, `empty-track`, `parse-failed`, `fetch-failed` → side panel hiện thông báo riêng và **vẫn cho drill** bằng manual A/B (trừ `no-video`: hiện EmptyState). Đây là đường lui bắt buộc. `not-translatable` chỉ ảnh hưởng nguồn YouTube; transcript tiếng Anh và drill vẫn dùng bình thường.

Panel thử lại `FETCH_TRANSCRIPT` tối đa 3 lần, cách nhau 800ms, khi content script chưa sẵn sàng (`content-unavailable`). Lỗi tải tạm thời (`empty-track`, `parse-failed`, `fetch-failed`) được thử lại một lần nữa; trong khi ad thì không thử mà để vòng poll tải lại khi ad kết thúc. `no-captions`/`blocked`/`login-required`/`live-unsupported` vẫn là câu trả lời cuối. Không tải transcript khi đang quảng cáo; khi ad kết thúc mà chưa có segment thì tự tải lại. Fallback `manual` không bị reset bởi ad.

Content script chỉ trả `no-captions` khi đã đọc được player data đúng video và thật sự không có track tiếng Anh; player chưa sẵn sàng, đang là video cũ, hoặc thiếu `#movie_player video` trả `fetch-failed` để panel/thanh phụ đề retry hoặc rơi xuống Android fallback. Nhờ vậy một lần đọc hụt giữa lúc SPA chuyển video không bị cache thành “video không có caption”.

**Spike gate trước khi build UI:** chạy trên 20–30 video (manual en, ASR only, không caption, age-restricted, live, Shorts, video dài, nhiều track). Đo 200-có-data / 200-rỗng / 400/403. Nếu < 70–80% lấy được, đổi chiến lược (A/B-first hoặc transcript là bonus).

### 6.6. Bản dịch EN–VI (v1.2)

Bản dịch là tuỳ chọn, mặc định tắt; bật và chọn **Nguồn dịch** (`Tự động` / `On-device` / `YouTube` / `AI`) trong **Cài đặt → Bản dịch**, kèm toggle **Ưu tiên phụ đề VI có sẵn** (mặc định bật, áp dụng cho nguồn `Tự động`/`YouTube`) và toggle **Ưu tiên AI trong Tự động** (v1.21, mặc định tắt, chỉ hiện khi nguồn `Tự động`). Khi có trạng thái cần chú ý (đang kiểm tra/tải, lỗi, hint, nút Thử lại), một **thanh trạng thái dịch** mảnh nằm dưới `VideoHeader`; với `Tự động`, thanh cũng hiện hint nguồn YouTube (`track VI có sẵn` vs `YouTube tự dịch tlang=vi`) và hint fallback khi AI lỗi/không key. Ngoài các hint đó, khi mọi thứ ổn danh sách tự hiện EN + VI mà không cần thanh. Không có card lặp câu: trong panel, danh sách riff là nơi duy nhất hiện bản dịch (trừ đáp án Nghe chép đã mở, §19); thanh phụ đề trên trang là surface đọc-only riêng (§20).

Khi bật, **danh sách riff** hiện VI ngay dưới EN (màu muted, nhỏ hơn); trong panel, đây là nơi duy nhất hiện bản dịch của câu (thanh phụ đề trên trang là surface đọc-only riêng, §20). YouTube map toàn bộ cue của track VI đã chọn (native hoặc `tlang=vi`) trong một lần fetch. Với `Tự động`, list dùng track VI có sẵn cho mọi câu có cue; nếu **Ưu tiên AI trong Tự động** bật, các câu không có cue native đi qua AI trước, rồi mới dùng `tlang=vi` (sau khi AI lỗi) và on-device cho phần còn thiếu. Khi tắt toggle, list giữ hành vi v1.20: cue YouTube (native hoặc `tlang`) trước, on-device cho phần thiếu cue. Nguồn `YouTube` tường minh không fallback từng câu. Với `On-device` (và phần thiếu cue), các câu đang thấy được dịch theo thứ tự tài liệu, câu active do controller dịch và seed vào list, hàng đợi tuần tự và cache text đã chuẩn hoá trong session — controller và list dùng chung cache nên không dịch lại cùng một câu. Riêng AI, sau khi câu active xong, panel gửi **một batch** tối đa 3 câu kế tiếp kể cả ngoài viewport (bỏ qua câu đã dịch, đang chờ hoặc đang thấy), rồi hàng đợi visible bỏ qua các id đã prefetch; với `Tự động` + ưu tiên AI, prefetch chờ track VI có sẵn được xác định và chỉ nhắm các câu chưa được track đó phủ, không đốt token cho câu đã có track VI. Cuộn tới đâu dịch tới đó; dòng đang dịch hiện “Đang dịch…”, lỗi giữ EN và không spam lỗi từng dòng.

- **Tự động:** mặc định thử YouTube trước (track VI có sẵn nếu bật ưu tiên, ngược lại `tlang=vi`); chỉ khi YouTube lỗi hoặc riff không có cue mới fallback on-device, và chỉ dịch khi `availability()` trả `available`. Bật **Ưu tiên AI trong Tự động** thì thứ tự là **track VI có sẵn → AI → `tlang=vi` → on-device**: track VI native thắng AI, AI thắng bản dịch máy của YouTube, và AI lỗi/không key chuyển sang `tlang=vi` rồi on-device (có hint, không âm thầm). Panel chỉ nhớ lỗi track chết (`no-captions`/`not-translatable`/`blocked`/`login-required`/`live-unsupported`) theo video/source/preference để mỗi riff không refetch; lỗi tạm (`empty-track`/`parse-failed`/`fetch-failed`/`route-failed`) và câu thiếu cue vẫn thử YouTube ở riff sau; **Thử lại** hoặc đổi nguồn/ưu tiên xoá memo. Không tự chọn AI khi toggle tắt; không tự tải gói ngôn ngữ.
- **On-device:** `Translator.availability/create({ sourceLanguage: 'en', targetLanguage: 'vi' })` trong side panel. Gói cần tải chỉ tải khi người học chọn On-device hoặc bấm nút tải; hiện tiến độ. Một translator + cache text dùng chung cho câu active và list trong session; sequence token bỏ kết quả muộn. Không gửi text/audio ra ngoài.
- **YouTube:** nếu `preferVietnameseCaptions` bật và video có track VI (manual trước, ASR sau), fetch chính track VI đó; không có track VI hoặc track VI tải lỗi/rỗng thì mới thêm/thay `tlang=vi` trên URL timedtext của đúng track EN đã chọn. Chỉ đường `tlang` mới cần `isTranslatable: true`; track VI có sẵn không cần. Content script và Android fallback dùng cùng quy tắc. Kết quả có `lang` bắt đầu bằng `vi` (track VI có thể là `vi-VN`) và cờ `translated` (`false` = track VI có sẵn, `true` = `tlang=vi`), giữ `track` nguồn, không ghi cache/`VideoRecord`/drill. Với nguồn **YouTube** tường minh, track VI thiếu cue cho câu nào thì câu đó `missing`/“Chưa khớp”, không fallback từng câu; `Tự động` thay vào đó fallback theo thứ tự đã chọn. Không có track VI và track EN `not-translatable` thì không fallback Android.
- **Ưu tiên phụ đề VI có sẵn (v1.14):** toggle trong **Cài đặt → Bản dịch**, chỉ hiện khi bật dịch và nguồn là `Tự động`/`YouTube`; mặc định bật. Với `Tự động`, đây là bước đầu tiên trước AI/`tlang`/on-device. Track VI chọn manual trước, ASR sau; nếu không fetch được track VI thì chuyển bước tiếp theo (`tlang=vi` hoặc AI tùy toggle v1.21).
- **Ưu tiên AI trong Tự động (v1.21):** toggle trong **Cài đặt → Bản dịch**, chỉ hiện khi bật dịch và nguồn `Tự động`; mặc định tắt. Bật thì `Tự động` chạy **track VI có sẵn → AI → `tlang=vi` → on-device**. AI chỉ chạy khi có provider/key/model; lỗi hoặc thiếu key chuyển sang `tlang=vi`/on-device và thanh dịch hiện hint giải thích (không fallback âm thầm). AI prefetch chỉ cho câu không có track VI. Nguồn AI tường minh vẫn giữ lỗi + **Thử lại**, không tự fallback.
- **AI:** gọi AI adapter dùng chung tới provider BYOK đã cấu hình; chỉ gửi text của từng riff, không gửi title/transcript xung quanh. Cache theo video + config, lỗi có copy riêng và **Thử lại**, không tự fallback. Chi tiết ở §6.7.
- **Căn thời gian:** `translationForRange` lấy cue dịch chồng lấn `[startMs, endMs]`, ghép theo thứ tự và dedupe; không overlap thì lấy cue gần nhất trong 500ms; vẫn không có thì trả `null` và thanh dịch hiện hint. `segmentTranslationsFromCues` áp cùng quy tắc cho mọi riff trong danh sách.
- **Cache/lỗi:** cache YouTube theo `videoId + lang + preference` trong session; `empty-track`/`fetch-failed` retry tự động một lần rồi hiện nút Thử lại. Nguồn tường minh không tự đổi; `Tự động` fallback theo thứ tự đã chọn và **Thử lại** xoá memo để thử YouTube lại.

### 6.7. AI adapter dùng chung + nguồn dịch AI (v1.6, issue #31)

**Adapter dùng chung.** `lib/ai/` là TypeScript thuần: không `chrome.*`, React, hay type của translation/drill. Public shape gồm `AiProvider` (`id`, `label`, `modelsUrl`, `chatBaseUrl`, `usageUrl?`, `sessionHeader?`, `reasoningOffModels?`, `note?`, `requiresKey`), `AiModel` (`id`, `name`, `providerId`, `efforts`, `baseUrl`, `inputPrice`, `outputPrice`), `AiMessage`/`AiCompletion`/`AiUsage` và `AiError`/`AiFailureKind`. Hàm thuần nhận `fetch` inject: `listModels`, `complete`, `getUsage`. Preset đầu tiên `opencode-go` dùng catalog `https://opencode.ai/inference/go/v1/models`, chat fallback `.../openai/v1`, usage `.../v1/usage`, `requiresKey: true`. Preset thứ hai **`manual`** (“Tự cấu hình (OpenAI-compatible)”) có `requiresKey: false`, không catalog/usage/session header; `resolveAiProvider(settings)` thay `chatBaseUrl` bằng `Settings.aiManualBaseUrl`. `normalizeManualBaseUrl` chỉ nhận HTTPS (hoặc HTTP với `localhost`/`127.0.0.1`), bỏ `/` cuối và `/chat/completions` bị dán kèm, từ chối credential/query/hash; `permissionPattern` dùng protocol + hostname (Chrome match pattern không nhận port). Catalog lọc `type === 'chat'` và model có output text; `efforts` đọc `capabilities.reasoning.effort`; `baseUrl` ưu tiên `api['chat-completions'].base_url`; giá đọc `cost.text`. Với model trong `reasoningOffModels` (DeepSeek V4.1 Flash/V4 Pro), adapter thêm `none` vào đầu `efforts` dù catalog chỉ quảng bá `low/high/max`, vì API DeepSeek nhận `reasoning_effort: "none"` để tắt thinking.

**Cấu hình.** `Settings` thêm `aiProvider` (mặc định `opencode-go`), `aiModel`, `aiEffort`, và từ v1.27 `aiManualBaseUrl` (mặc định rỗng); zod default để index cũ vẫn đọc được. API key nằm riêng ở `ai:key:<providerId>`, không nằm trong `Index.settings`, không sync, không log; storage đặt `TRUSTED_CONTEXTS` để content script không đọc key. **Cài đặt → AI** gồm provider, key (masked, lưu/xoá), model kèm giá input/output, mức suy luận theo model, usage Go và disclosure. Với **Tự cấu hình**: ô **Base URL** + nút **Lưu endpoint** xin `chrome.permissions.request({ origins: [origin/*] })` trong gesture (từ chối → hint, không lưu), ô **Model ID** free text luôn hiện, key là tuỳ chọn, ẩn select/catalog/refresh/usage/effort. Đổi endpoint đã lưu sẽ xoá key `manual` trước khi ghi URL mới để credential cũ không đi sang host khác. Key vẫn lưu theo `provider.id` nên OpenCode và manual không đè nhau; chuyển qua lại chỉ đổi `aiProvider`, key từng bên còn nguyên. Mức `none` hiện là **Tắt** kèm hint “không thinking, dịch nhanh hơn; chất lượng có thể giảm”. Catalog lỗi/rỗng vẫn cho nhập model ID thủ công (không gửi effort vì không biết capabilities); catalog/usage timeout 15s. Mặc định `deepseek-v4.1-flash`, effort `low` khi model hỗ trợ; người học tự chọn `Tắt` nếu ưu tiên tốc độ. Model không có `low` (ví dụ V4 Pro chỉ có high/max) giữ mức đầu tiên còn thinking; `Tắt` không bao giờ là fallback ngầm.

**Request.** `TranslationSource` thêm `'ai'` (generic). `auto` chỉ resolve sang AI khi bật **Ưu tiên AI trong Tự động** (v1.21); nguồn AI tường minh lỗi vẫn không tự fallback. Prompt ở translation layer: system dặn dịch EN→VI tự nhiên, chỉ trả bản dịch, giữ tên/số/thuật ngữ; user là text của riff kèm **câu EN ngay trước làm ngữ cảnh** (context không được dịch hay hiển thị), hoặc một batch tối đa 3 câu kế tiếp với mỗi câu mang câu trước. Không gửi title, full transcript hay metadata. `complete` gọi chat completions, map effort thành `reasoning_effort` khi model khai báo; `none` gửi nguyên giá trị để tắt thinking, còn effort lạ bị bỏ thay vì gửi bừa. Gửi `x-opencode-session` chỉ khi provider khai báo `sessionHeader` (OpenCode); manual không gửi. Manual không gửi `reasoning_effort` vì `efforts: []`. `complete` chỉ chặn khi `provider.requiresKey` và key rỗng; manual vẫn gửi `Authorization: Bearer` nếu có key. Active riff request trước; sau khi active settle, panel gửi thêm **một batch** tối đa 3 câu kế tiếp (kể cả ngoài viewport; batch lỗi fallback từng câu); hàng đợi visible vẫn chạy và bỏ qua id đã dịch/đang chờ/đã prefetch; active lỗi non-fatal không chặn hàng đợi. Lỗi fatal dừng cả hàng đợi visible lẫn prefetch tới khi active retry thành công hoặc đổi config. Đổi provider/model/effort hoặc key làm tăng revision; đổi video/source reset generation và abort request cũ (batch stale bị bỏ, kể cả khi unmount).

**Lỗi.** Map `not-configured` / `unauthorized` / `forbidden` / `rate-limited` / `no-model` / `server` / `network` / `empty` / `failed`. Copy tiếng Việt + **Thử lại** trên thanh dịch; lỗi fatal dừng hàng đợi để không spam, khi active retry thành công thì hàng đợi chạy lại. Không tự fallback sang YouTube/on-device, không tự đổi nguồn.

**Cache.** Key `provider|model|effort|baseUrl|fnv1a(context chuẩn hoá + separator + text chuẩn hoá)`; baseUrl tách manual endpoint cùng model id trên host khác; context là câu EN ngay trước, separator là NUL (không có trong caption); value chỉ là bản dịch tiếng Việt, không lưu text EN. Cache session dùng chung cho active + rows. Cache bền theo video `ai-translation:<videoId>` shape `{ version: 1, updatedAt, entries }`; TTL 30 ngày, tối đa 2.000 entry/video và 50 video (LRU), ghi debounce 1s cho hàng visible, câu active flush ngay sau khi dịch xong, flush thêm khi `pagehide`/`visibilitychange`; xoá khi xoá video hoặc bằng **Xoá cache** trong **Cài đặt → AI**. Mỗi context seed session một lần, nhưng session miss đọc lại document của video trước khi gọi AI để thấy entry context kia vừa ghi; load cũ bị sequence/generation loại; entry hết hạn/bản ghi hỏng bị bỏ. Background giữ thêm **một promise in-flight theo v2 cache key** cho các tab page-subtitle, nên hai tab cùng câu dùng chung một request; entry bị xoá khi settle (kể cả lỗi) để lần sau retry. Panel gọi provider trực tiếp nên panel↔subtitle in-flight dedup nằm ngoài phạm vi. Xoá cache tăng generation để response đang bay không ghi lại; xoá video xoá cache hiện có và session cache. Request bắt đầu **sau** khi video bị xoá vẫn có thể tạo lại document nếu panel còn mở video đó; đóng/reload panel sẽ dừng.

**Privacy.** Bản dịch AI là một trong ba đường text ra ngoài, chỉ chạy khi người học chủ động chọn nguồn AI và đã cấu hình provider (OpenCode cần key; manual cần endpoint + Model ID, key tuỳ chọn). `/btw` dùng cùng provider/key nhưng chỉ gửi khi toggle bật và người học bấm Gửi; chat giữ theo video trong phiên panel, câu hỏi/trả lời không lưu storage. Key và Base URL manual lưu `chrome.storage.local` không mã hoá; cảnh báo rõ, không sync. OpenCode Go dành cho traffic coding-agent; dịch nhiều có thể chạm rate limit — nếu cần ổn định lâu dài, thêm preset Console sau.

**Thêm provider.** Provider mới là một preset dữ liệu trong `lib/ai/providers.ts` (models URL, chat base URL, usage URL nếu có, session header nếu cần) + option trong selector. Không fork client, không sửa translation; consumer chỉ nhận `AiProvider`/`AiModel`. Manual là preset động: `resolveAiProvider` đọc Base URL từ settings; consumer nào cần key dùng `resolveAiProvider` chứ không `getAiProvider` trực tiếp.

**Không làm ở v1.6:** streaming token, dịch cả transcript, provider khác trong UI, sync key/cache, local OpenCode server, retry tự động không báo.

**v1.8 — `/btw`:** dùng lại adapter/provider/key/model/effort này cho chat hỏi đáp nối tiếp theo video từ ô tra từ (spec [#41](https://github.com/nam278/riff/issues/41), [#42](https://github.com/nam278/riff/issues/42)); không đổi shape adapter hay đường dịch. Toggle riêng, mặc định tắt; câu hỏi + ngữ cảnh người học chọn, lịch sử tối đa 12 lượt chỉ trong phiên panel, không lưu.

**v1.9 — prompt `/btw`:** system prompt tuỳ chỉnh cho `/btw` (issue [#44](https://github.com/nam278/riff/issues/44)), mặc định là prompt hiện tại, có **Khôi phục mặc định**; lưu `Settings.aiBtwSystemPrompt` local, gửi làm system message đầu mỗi request và đóng băng theo cuộc chat. Không đổi prompt dịch, cache bản dịch hay shape adapter.

## 7. Loop engine

### 7.1. State machine

```
idle → playing → gap(0) → done        (v1.2: một lượt)
         │        │
         └────────┴── stop → idle
```

- `playing`: phát từ `startMs - 150ms` đến `endMs + 200ms`.
- `gap`: pause tại `end`. v1.2 luôn dùng `gapMs: 0`, nên tick kế tiếp vào `done`; engine vẫn giữ khả năng gap/repeats cho tương lai.
- `done`: pause tại `startMs`, phát `LOOP_PHASE done`; người học bấm **Phát lại** để chạy thêm một lượt.
- `repeats`: engine vẫn hỗ trợ 1–9; v1.2 luôn gửi `1`.
- Ghi âm là **take riêng sau lượt phát**; `LOOP_DONE` chỉ arm nút Ghi âm, không tự thu.
- Phát lại khi drill đang ở `recording` giữ nguyên phase và trạng thái arm; phát lại từ `idle`/`next`/`rated`/`error` bắt đầu lại `listening → loop → recording`.

`lib/loop.ts` giữ reducer thuần (`start`, `tick`, `stop`, `setRate`); content script gọi reducer và thực thi action lên video. Test bằng Vitest, không cần Chrome.

### 7.2. Cách chạy

- Không dùng `playerVars.end`.
- Content script giữ `requestAnimationFrame`; khi `currentTime >= end - safety` thì pause, seek `start`, chờ `seeked`. Với một lượt, phát `done` và dừng; không tự play lại. Nếu engine nhận `repeats > 1` (không dùng ở v1.2), chờ hết gap rồi play lại.
- `safety` động theo frame và `playbackRate`, không cố định `0.03`. `-0.03` luôn cắt 30ms cuối và không bù được seek async.
- Giữ cờ `seeking`; bỏ qua tick khi `video.seeking`.
- `video.play()` trả Promise; catch `NotAllowedError` (autoplay) và hướng dẫn user bấm play trên YouTube một lần hoặc dùng nút “Bật phát” trên page.
- `playbackRate` cap 0.5–2.0; pitch preserved mặc định; `ratechange` → re-apply sau ad/SPA.

### 7.3. Guard bắt buộc

- **Tab ẩn:** Chrome không gọi rAF khi tab background, nhưng video vẫn phát. Nghe `visibilitychange`, pause video + loop, phát `LOOP_STOPPED reason:'hidden'`.
- **Video selection:** dùng `#movie_player video` + `getVideoData().video_id`; fallback video visible lớn nhất. Không dùng `document.querySelector('video')` trơn vì có thể trúng ad/miniplayer/preview.
- **Ads:** `#movie_player` state class `ad-showing`/`ad-interrupting` là ngoại lệ có tài liệu của hard rule “không bám class”; hoặc so `duration` với `videoDetails.lengthSeconds`. Khi ad: pause loop; sau ad: seek lại start.
- **SPA:** nghe `yt-navigate-finish`/`yt-page-data-updated`; fallback poll `location.href` + videoId mỗi 1s khi tab hiển thị; reset state, clear loop, refetch transcript. Kiểm tra `videoId` trước khi render.
- **Shorts/live:** live → `live-unsupported`; `isLive` lấy từ `duration === Infinity` **hoặc** `#movie_player.getVideoData().isLive` (stream có DVR báo duration hữu hạn). Shorts best-effort, nếu không chắc thì báo “Shorts chưa hỗ trợ” thay vì loop sai.
- **Video đổi khi đang record:** dừng recorder, huỷ take, reset panel.

## 8. Ghi âm

### 8.1. Quyền micro

Side panel có thể bị Chrome suppress prompt và trả `Permission dismissed`. Luồng đúng:

1. Lần đầu bấm Record → `navigator.permissions.query({ name: 'microphone' })`.
2. Nếu `prompt`, mở `mic-permission.html` trong **tab thường** (không dùng `windows.create` popup) với nút “Cho phép micro”; page gọi `getUserMedia`, `track.stop()`, đóng tab. Implementation fact 2026-12-02: Chrome 145 đóng popup `windows.create` ngay sau khi mở, trước khi người học kịp Allow; tab giữ prompt ổn định.
3. Nếu `denied`, deep-link `chrome://settings/content/siteDetails?site=chrome-extension://<id>/`.
4. Sau khi grant, side panel mới gọi `getUserMedia`; quyền bền theo extension origin.

Trước prompt, hiện disclosure: “Riff ghi giọng bạn để nghe lại; bản ghi chỉ nằm trên máy, không gửi đi.” CWS yêu cầu prominent disclosure + consent dù chỉ lưu local.

### 8.2. Constraint

```ts
getUserMedia({
  audio: {
    echoCancellation: false,
    noiseSuppression: false,
    autoGainControl: false,
    channelCount: 1,
    sampleRate: 48000,
  },
})
```

Chromium mặc định bật cả AEC/NS/AGC; set cả ba `false` khi so sánh giọng. Đọc `track.getSettings()` để kiểm tra. Chỉ bật “call mode” nếu sau này làm shadow mode.

### 8.3. MediaRecorder

- Đợi sự kiện `pause` của video **+ ~150ms**; không chỉ gọi `video.pause()`.
- Pre-warm stream sau lần grant đầu; giữ stream trong session; `track.stop()` khi panel đóng.
- `start(1000)`; mime `audio/webm;codecs=opus` (fallback `audio/webm`), `audioBitsPerSecond: 128000`.
- Đợi `onstart` rồi thu **ngay**, không countdown/beep; `MediaRecorder.start()` có thể trễ 0,5–1s nên trạng thái “Đang thu” chỉ hiện khi recorder thật sự chạy.
- Lần đầu cấp quyền: đóng tab quyền ngay, chờ tab YouTube active lại (tối đa ~0,8s), settle 150ms rồi thu — không bắt người học bấm Nói lại lần nữa.
- Auto-stop: `min(15s, max(6s, segmentDuration + 2s))`; cho stop sớm.
- Giữ **2 take** trong session; take 1 chẩn đoán, take 2 sau khi take 1 đã được nghe. Take 2 là tùy chọn: người dùng có thể chấm Đạt/Luyện lại ngay sau take 1 đã nghe, hoặc ghi thêm bản 2 rồi mới chấm.
- Đóng panel khi đang thu sẽ mất take; cảnh báo trước. Offscreen document là v2. Cảnh báo hiện là copy tĩnh + `beforeunload`; Chrome side panel có thể bỏ qua `beforeunload`, nên coi đây là biện pháp nhắc nhở, không phải chặn tuyệt đối.
- Đọc `getSettings()` của stream take thật; nếu thiết bị bỏ qua mono/48 kHz thì hiện cảnh báo nhỏ nhưng vẫn thu.
- Không auto-play bản ghi sau khi dừng thu. Card có **Bản của bạn** (nghe take đang chọn), **Nghe mẫu** (một lượt video) và **Nghe lần lượt** (original → 0,4s → take → 0,4s → original); mỗi lệnh có **Dừng** khi đang phát và chỉ một nguồn audio tại một thời điểm (§8.4).
- **Đạt** / **Luyện lại** chỉ mở sau khi active take đã được nghe ít nhất một lần; nghe hết B trong **Nghe lần lượt** cũng mở khoá. Đổi take reset khoá cho take mới.
- Hiển thị duration delta (“bạn nói dài hơn 1,4s”); chỉ là tín hiệu, không phải điểm.
- Không persist audio v1; revoke object URL cũ.

### 8.4. Guided drill card (v1.18)

**Vị trí.** `PanelFooter` render `GuidedDrillCard` sticky ở đáy khi mode Luyện; đây là **card duy nhất** trong drill mode. `TakeReview` không còn nằm trong vùng scroll; manual A/B vẫn là panel hạng nhất trong vùng scroll khi video không có caption, và mở được từ **Chỉnh A/B** trong **Tuỳ chọn** ở video có caption. Card `shrink-0`, transcript `ScrollArea` lấp phần còn lại; dùng được ở panel ~320px, **Tuỳ chọn** đóng mặc định và card gọn khoảng ≤200px khi đóng.

**Cấu trúc.**

- **Context row:** `Câu N/M` (hoặc `A/B thủ công` / `Chưa chọn câu`), range `0:04–0:08 · 4s`, nút **Tuỳ chọn**.
- **Sentence preview:** EN 1–2 dòng, VI 1 dòng khi bản dịch sẵn sàng; manual range không gắn câu nên không preview.
- **Step indicator:** ba bước **Nghe mẫu → Nói lại → So sánh**; bước hiện tại có `aria-current="step"`, bước đã qua tô secondary.
- **Action area:** tối đa hai nút một hàng; chỉ một CTA chính mỗi bước.
- **Status line:** luôn hiện, `aria-live="polite"`; ưu tiên trạng thái thu → phát → lý do video bị chặn (ads/live/không tab) → hướng dẫn bước. Lý do disabled là chữ thấy được, không tooltip-only.
- **So sánh:** duration delta và cue hint (đuôi / trọng âm / nối) ngay dưới chip take, trước hàng nút.
- **Tuỳ chọn:** tốc độ, **Chỉnh A/B**, **Ghi thêm bản 2** (khi đủ điều kiện), reason toggles khi đã chọn Luyện lại, cảnh báo audio/lỗi phát, nhắc bản ghi chỉ ở trong phiên.

**Bước và CTA.**

| Step | Khi nào | CTA chính | CTA phụ |
| --- | --- | --- | --- |
| `choose-riff` | Chưa có range | **Đặt A/B** | **Chỉnh A/B** trong Tuỳ chọn |
| `listen` | `idle`/`next`/`listening`/`loop` | **Nghe mẫu** (đang phát thì **Dừng**) | — |
| `record` | `recording`/`take2` | **Nói lại** (đang thu thì **Dừng thu**/Huỷ) | **Nghe lại** |
| `compare` | `reviewing` | **Bản của bạn** (highlight tới khi nghe) | **Nghe mẫu**, **Nghe lần lượt**, chip B1/B2, **Đạt**, **Luyện lại** |
| `rated` | `rated` + Đạt | **Câu tiếp** | — |
| `rated` | `rated` + Luyện lại | **Luyện lại** (về bước 1) | reason toggles trong Tuỳ chọn |
| `error` | mic denied | **Mở cài đặt micro** / **Thử lại** | — |

**Step model.** `lib/drill-steps.ts` là nguồn duy nhất map `DrillPhase` + range thành step; card và test dùng helper này, không lặp mapping trong JSX. `rated` vẫn nằm ở đoạn So sánh của indicator; `choose-riff` và `error` không có bước hiện tại.

**Playback.** `useDrillPlayback` là owner của `<audio>` take, A/B/A và một lượt range (`session.playRangeOnce`); không hai nguồn phát cùng lúc. **Nghe mẫu** vẫn đi qua drill machine (`session.playRiff`) vì `LOOP_PHASE` dẫn bước; `handlePlay` chặn khi `aba.running` nên sample không chồng lên take/A-B/A. `playTake` dừng video vô điều kiện trước khi phát take; `playSequence` preempts take-only thay vì im lặng bỏ qua. Nghe hết take trong `playTake` hoặc hết stage B của `playSequence` phát `TAKE_HEARD` cho active take. **Dừng** gọi `aba.cancel()` + `STOP`; panel ẩn (`visibilitychange`) cũng dừng sample/take/A-B/A đang chạy trong Luyện (Xem không bị ảnh hưởng). Không auto-play sau thu, sau **Đạt**, sau **Luyện lại** hay **Câu tiếp**; **Luyện lại**/`Câu tiếp` chỉ chọn câu (`focusRiff`).

**Active take.** Mặc định là take mới nhất; chip B1/B2 chọn take, nút play riêng phát take đó. Đổi take dispatch `TAKE_SELECTED` để reset khoá nghe; **Bản của bạn** và **Nghe lần lượt** luôn dùng active take. Xoá take/đổi câu/đổi video reset lựa chọn.

**Copy.** Primary UI dùng **câu**, **Nghe mẫu**, **Nói lại**, **Bản của bạn**, **Nghe lần lượt**, **Đạt / Luyện lại**; bỏ “riff”, “A/B/A”, “Đánh giá”, “Chưa” khỏi card. “Riff” chỉ còn là ngôn ngữ brand/docs. Rating disabled đọc rõ “nghe bản của bạn trước khi chấm”.

**Accessibility.** Mỗi bước dùng `aria-current="step"`; thu/lưu và lý do disabled nằm trong status line `aria-live`; nút có `aria-label` đầy đủ. Không dùng tooltip làm lý do disabled duy nhất; không tự ép focus sang control mới, người dùng bàn phím Tab tới hành động kế tiếp. Không thêm React Testing Library/DOM harness: test step/copy ở `tests/lib/drill-steps.test.ts`.

**Không đổi.** Storage, progress semantics, quyền, outbound path, Xem/Nghe chép và hợp đồng `PLAY_RIFF` một lượt.

## 9. Lưu trữ

`chrome.storage.local`, tách key để không rewrite cả kho mỗi 500ms:

```ts
type RiffState = {
  status: 'new' | 'again' | 'good';
  repeats: number;          // legacy; v1.2 ghi 1, flow không đọc
  attempts: number;
  goodCount: number;
  lastAt: number;
};

type VideoRecord = {
  videoId: string;
  title: string;
  channel: string;
  durationMs: number;
  thumbnailUrl: string;
  transcript: {
    segments: Segment[];
    track: 'manual' | 'asr';
    format: 'srv3' | 'json3';
    lang: string;
    fetchedAt: number;
    parserVersion: number;
  };
};

type Progress = {
  activeSegmentId: string | null;
  loopMarks: { id: string; startMs: number; endMs: number; label?: string }[];
  riffState: Record<string, RiffState>;
  lastOpenedAt: number;
};

type AiTranslationCache = {
  version: 1;
  updatedAt: number;
  entries: Record<
    string, // provider|model|effort|baseUrl|fnv1a(context + separator + text)
    { translation: string; at: number }
  >;
};

type PageSubtitleStyle = {
  en: {
    fontFamily: 'youtube' | 'nunito' | 'bangers' | 'serif' | 'mono';
    fontWeight: number;          // 300–900
    italic: boolean;
    color: 'auto' | string;      // auto hoặc #rrggbb
    sizePercent: number;         // 75–160
    shadow: 'auto' | number;     // 0–100, luôn màu đen
  };
  vi: { /* cùng shape, mặc định weight 400 */ };
  background: {
    mode: 'auto' | 'custom';
    color: string;               // #rrggbb
    opacity: number;             // 0–100
  };
};

type Index = {
  version: 1;
  videoIds: string[];
  settings: {
    defaultRepeats: number;   // legacy; v1.2 không đọc
    defaultRate: number;      // 1.0
    gapMode: 'short' | 'normal' | 'long'; // legacy; v1.2 không đọc
    uiLang: 'vi' | 'en';
    theme: 'light' | 'dark' | 'system'; // system
    themeStyle: 'comic' | 'studio' | 'notebook' | 'editorial' | 'cassette';   // comic
    translationEnabled: boolean;        // false
    translationSource: 'auto' | 'on-device' | 'youtube' | 'ai'; // auto
    preferVietnameseCaptions: boolean; // true; track VI có sẵn trước tlang=vi
    preferAiOverOnDevice: boolean;     // false; Tự động: track VI có sẵn → AI → tlang=vi → on-device
    aiProvider: string;                // 'opencode-go'
    aiModel: string;                   // 'deepseek-v4.1-flash'
    aiEffort: string;                  // 'low' hoặc '' nếu model không có effort
    aiBtwEnabled: boolean;             // false; /btw chat AI nối tiếp theo video
    aiBtwSystemPrompt: string;         // '' = prompt mặc định; /btw only
    practiceMode: 'watch' | 'practice' | 'dictation'; // watch
    autoScroll: boolean;               // true; Xem tự cuộn theo câu đang phát
    pageSubtitle: boolean;             // true; thanh phụ đề độc lập trên watch page
    pageSubtitleInVideo: boolean;      // false cho profile mới/thiếu field; true = overlay trong player, false = row dưới
    pageSubtitleStyle: PageSubtitleStyle; // toàn cục; en/vi + background dùng chung hai surface
    panelSurface: 'side' | 'in-page';   // v1.24; side panel Chrome hoặc panel trong trang
    inPagePanelWidth: number;           // v1.24; 320–560px, mặc định 360
    lookupEnabled: boolean;            // true
    lookupSelection: boolean;          // true; bôi đen để tra
    lookupDoubleClick: boolean;        // true; click đúp một từ
    lookupAutoOpen: boolean;           // true; tắt thì hiện nút Tra
    lookupPage: boolean;               // true; bôi đen trên mọi trang
  };
};

// keys:
//   video:<videoId>          -> VideoRecord
//   progress:<videoId>       -> Progress
//   index                    -> Index
//   ai:key:<providerId>      -> string (API key; không nằm trong index)
//   ai-translation:<videoId> -> AiTranslationCache
```

- `id = seg_<startMs>`; ổn định qua re-fetch. Không dùng `segmentIndex` làm key stats.
- `defaultRepeats`, `gapMode`, `RiffState.repeats` giữ trong schema để index cũ đọc được; v1.2 không dùng để điều khiển playback.
- Bản dịch on-device/YouTube là **session-only**: không thêm field vào `VideoRecord`/`TranscriptRecord`, không persist text dịch. Bản dịch AI dùng key riêng `ai-translation:<videoId>` (`AiTranslationCache`), chỉ lưu bản dịch tiếng Việt, không lưu text EN.
- API key AI lưu ở `ai:key:<providerId>` ngoài index; không sync, không log, không mã hoá. Base URL manual là `Settings.aiManualBaseUrl`; manifest chỉ khai báo `optional_host_permissions` cho `https://*/*`, `http://localhost/*`, `http://127.0.0.1/*`, và extension chỉ xin đúng origin khi người học bấm **Lưu endpoint**. `setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' })` để content script không đọc được.
- Cache AI: TTL 30 ngày, tối đa 2.000 entry/video và 50 video (LRU); ghi debounce 1s cho hàng visible, câu active flush ngay sau khi dịch xong, flush thêm `pagehide`/`visibilitychange`; mỗi context seed session một lần, session miss đọc lại document của video để thấy entry context kia vừa ghi (load cũ bị sequence/generation loại); entry hết hạn/bản ghi hỏng bị xoá. Xoá cache khi xoá video, khi vượt quota, hoặc bằng nút **Xoá cache** trong **Cài đặt → AI**.
- `practiceMode` và `autoScroll` là preference toàn cục từ v1.3, không thuộc video; đổi video không reset. Mặc định `watch` + `autoScroll: true`; index cũ thiếu field nhận default qua zod. `practiceMode` nhận thêm `dictation` từ v1.10 nhưng phiên Nghe chép (câu hiện tại, draft, entry, rate, toggle) chỉ nằm trong bộ nhớ panel, không thêm field vào `Progress`/`VideoRecord` và mất khi đóng/reload panel (§19).
- `pageSubtitle` là preference toàn cục từ v1.11, mặc định bật; tắt thì content script remove bar ngay cả khi panel đóng. `pageSubtitleInVideo` (v1.16; mặc định đổi ở v1.17): profile mới hoặc thiếu field nhận `false` → host là first child của `#below` như v1.12 (row full-width, theo theme YouTube). Giá trị `true` đã lưu từ v1.16 được giữ nguyên — không có migration lật placement; bật **Phụ đề trong video** đưa host vào `#movie_player`, canh giữa, cách đáy 64px, tự hiện trong fullscreen. Thanh phụ đề tự fetch caption và giữ câu/bản dịch trong bộ nhớ content script; không ghi câu/bản dịch vào storage. `practiceMode = dictation` ẩn bar vì mode này che đáp án.
- `pageSubtitleStyle` (v1.17) là style toàn cục cho thanh phụ đề, không theo video: `en`/`vi` line style + `background` dùng chung. Zod default từng field nên index cũ/partial nhận đúng look v1.17 (font YouTube, EN 500 / VI 400, italic tắt, màu/edge/intensity/nền auto, size 100%; overlay edge là Drop Shadow từ v1.23); ghi full style (không patch nửa object), guard/equality broadcast so sánh cả nested style. Reset từng dòng/tất cả chỉ đổi style, không đụng `pageSubtitle`/`pageSubtitleInVideo`; không thêm field per-video, permission hay đường text ra ngoài. Chi tiết auto/custom và preview ở §20.1.
- `panelSurface`/`inPagePanelWidth` (v1.24) là preference toàn cục, không theo video: surface `side` (mặc định cho profile cũ/thiếu field) hoặc `in-page`, width 320–560px mặc định **360**. Width do host clamp khi kéo và background clamp lại ở biên storage; ghi debounce ~300ms khi kéo, flush khi đóng host/unmount. Surface đổi qua popup hoặc handoff mic; đóng host không xoá surface/width, nên mở lại dùng đúng lựa chọn. Host chrome đọc thêm `theme`/`themeStyle` để bar/gutter khớp panel ở cả sáng/tối và năm skin. Không thêm permission, host permission, outbound path hay storage per-video.
- `lookup*` là preference toàn cục từ v1.4; mặc định bật bôi đen, click đúp, tự mở card. Đổi video/mode không reset. Không lưu kết quả tra vào storage (chỉ cache session trong bộ nhớ). `lookupPage` mặc định bật từ v1.5.
- `themeStyle` là preference toàn cục từ v1.5, tách khỏi `theme` (Sáng/Tối/Hệ thống); mặc định `comic`, mirror `localStorage` để tránh nháy skin. Từ v1.25 có năm giá trị `comic`/`studio`/`notebook`/`editorial`/`cassette`; giá trị `minimal` cũ được migrate sang `studio` khi đọc index và khi đọc mirror.
- `done` suy ra từ `status === 'good'`; progress bar tính theo số riff **đã có ít nhất 1 take**, không theo `good`.
- `parserVersion` tăng mỗi lần đổi merge; cache chỉ dùng nếu khớp.
- Cache transcript 7 ngày; mở panel dùng cache ngay, refresh nền.
- `chrome.storage.local` ~10MB; cap 50 video hoặc 5MB, LRU + nút xoá; xử lý `QUOTA_BYTES`.
- Chỉ debounce ghi `progress:<id>`; flush khi `pagehide`/`visibilitychange`/click riff; serialize write queue.
- `setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' })` nếu content script không cần đọc.
- Không persist audio v1.

## 10. Cấu trúc file

```
riff/
├── wxt.config.ts                # manifest; WAR chỉ sidepanel.html cho YouTube (v1.24)
├── vitest.config.ts             # @/ alias cho test
├── components.json
├── entrypoints/
│   ├── background.ts            # message router + tab resolution + fallback fetch
│   ├── background/ai-translation.ts # AI dịch hộ thanh phụ đề (key/cache ở background)
│   ├── content.ts               # video controller + loop + SPA/ads/visibility
│   ├── content/transcript.ts    # runtime caption fetch + srv3 parse
│   ├── youtube-main.content.ts  # MAIN world: player response + getAudioTrack
│   ├── lookup.content.tsx       # page-wide lookup Shadow DOM (mọi trang)
│   ├── in-page-panel.content.ts # host panel trong trang: closed Shadow DOM, iframe, resize/close (v1.24)
│   ├── page-subtitle.content.tsx # thanh phụ đề độc lập (row dưới mặc định / overlay khi bật, watch page)
│   ├── mic-permission/          # extension page xin quyền micro
│   │   ├── index.html
│   │   ├── main.tsx
│   │   └── page.css
│   ├── sidepanel/
│   │   ├── index.html
│   │   └── main.tsx
│   └── popup/                   # Cài đặt từ icon + nút mở side panel (v1.22)
│       ├── index.html
│       ├── main.tsx
│       └── popup.css
├── app/popup/
│   ├── App.tsx                  # khung popup + hai nút Mở side panel / Hiện trên trang
│   ├── rules.ts                 # gate watch, plan surface, copy lỗi (thuần, v1.24)
│   └── use-popup-controller.ts  # compose preference hooks, không có video state
├── app/sidepanel/
│   ├── App.tsx                  # nối controller, render PanelView
│   ├── panel-view.tsx           # composition shell
│   ├── use-panel-controller.ts  # state + drill + hành động liên feature
│   ├── use-panel-state.ts       # store view, prefs, session, lookup, translation
│   ├── use-panel-drill.ts       # nối drill/recorder/playback + hành động transport
│   ├── components/              # panel-{header,content,footer,dialogs}, dormant-panel, loading-riffs
│   ├── store/                   # một zustand store dùng chung, tách theo slice
│   ├── rules/                   # thuần: range, drill, copy, guard, panel-surface — tách theo nhóm
│   ├── guards.ts                # runtime reply guards
│   ├── progress.ts              # đọc/ghi progress debounce
│   ├── messaging.ts             # sendRouteMessage
│   ├── apply-theme.ts           # áp .dark, mirror localStorage
│   ├── fonts.css                # @fontsource, panel only
│   ├── style.css
│   └── hooks/                   # usePracticeModePreference, usePanelSurface, useMicPolicyHandoff
├── features/
│   ├── ai/{btw.ts,components,hooks} # /btw parser+prompt, BtwDialog, useBtwChat · useAiSettings, useAiConfig, useBtwPreference
│   ├── drill/{components,hooks} # GuidedDrillCard, LoopBar, ManualAbPanel · drill-playback-policy, useDrill, useDrillPlayback, useRecorder + hooks/recorder/
│   ├── dictation/{components,hooks} # DictationCard, DictationSummary, DictationEmptyState · useDictation
│   ├── lookup/{components,hooks} # LookupCard, LookupStack, PanelLookupInput, PageLookupOverlay · useTextLookup, useLookupPreference
│   ├── page-subtitle/{components,hooks} # PageSubtitleBar, PageSubtitlePreview, PageSubtitleSettings · usePageSubtitlePreference, usePageSubtitleStylePreference; page-subtitle-settings-view.ts (thuần)
│   ├── session/{components,hooks} # VideoHeader, SavedVideosDialog · useRiffSession + hooks/riff-session/, useProgressPersistence
│   ├── settings/{components,hooks,popup-settings-view.ts,settings-types.ts} # SettingsDialog + SettingsContent (dùng chung popup) · useSettingsTabs, useThemePreference · readiness state cho popup
│   ├── transcript/{components,hooks} # SegmentList · useAutoScrollPreference
│   └── translation/{ai-translation.ts,ai-translation-cache.ts,popup-translation-readiness.ts,hooks/} # active/visible/prefetch lifecycle, prompt/cache key, per-video persistence, popup readiness probe
├── lib/
│   ├── ai/{client,providers,types}.ts # OpenAI-compatible adapter (không chrome/React/translation type)
│   ├── messages.ts              # contract
│   ├── in-page-panel.ts         # surface/width/lifecycle + message contract (thuần, v1.24)
│   ├── page-subtitle.ts         # settings slice + request/response contract/validate (pure)
│   ├── page-subtitle-style.ts   # style defaults/guard/equality + resolver auto/custom (pure)
│   ├── background-router.ts     # stateless command router (ports)
│   ├── background-transcript.ts # ANDROID fallback + parse in background
│   ├── player-relay.ts          # MAIN ↔ isolated relay protocol
│   ├── youtube.ts               # URL, track, srv3/json3 parse, merge, errors
│   ├── youtube-dom.ts           # video selection, visible layout, ad/live helpers
│   ├── loop.ts                  # state machine + gap (engine)
│   ├── drill.ts                 # drill state machine
│   ├── drill-steps.ts           # guided card step/context/status mapping (thuần)
│   ├── dictation.ts             # Nghe chép engine: tokenize, LCS diff, session/queue (thuần)
│   ├── lru.ts                   # LRU map dùng chung cho phiên /btw + Nghe chép
│   ├── modes.ts                 # practice mode capabilities + playing-segment helper
│   ├── cues.ts                  # cue nghe đuôi/trọng âm/nối
│   ├── lookup.ts                # external dictionary/translation fetch + cache
│   ├── lookup-stack.ts          # pure root/child card chain (max 3)
│   ├── translation.ts           # source resolution, range alignment, copy, Translator port
│   ├── recorder.ts              # recorder/ABA state machines + pure policy
│   ├── storage.ts               # wrapper chrome.storage.local
│   ├── format.ts                # mm:ss, truncate
│   ├── theme.ts                 # resolve/cycle Sáng-Tối-Hệ thống (pure)
│   └── utils.ts                 # cn
├── components/
│   ├── ui/                      # shadcn copy-ins (Base UI, base-nova)
│   ├── EmptyState.tsx
│   ├── ModeToggle.tsx
│   ├── PreferenceToggle.tsx     # toggle bật/tắt dùng chung cho các tab Cài đặt
│   └── TranslationBar.tsx       # dùng chung bởi panel + SettingsDialog
├── public/theme-init.js         # áp theme + skin trước paint (CSP-safe)
├── styles/page-lookup.css       # token/utility dùng chung cho card trên trang
├── styles/page-subtitle.css     # page subtitle tokens + CSS vars style (row dưới mặc định + overlay, theme YouTube)
├── docs/
└── tests/
    ├── app/popup/rules.test.ts
    ├── app/sidepanel/{apply-theme,guards,polling,store,takes,panel-surface}.test.ts
    ├── entrypoints/content/transcript.test.ts
    ├── features/ai/{copy,settings-view}.test.ts
    ├── features/drill/drill-playback-policy.test.ts
    ├── features/page-subtitle/settings-view.test.ts
    ├── features/settings/popup-settings-view.test.ts
    ├── features/translation/{ai-translation,ai-translation-cache,popup-translation-readiness}.test.ts
    ├── lib/ai/{client,providers,manual-endpoint}.test.ts
    ├── lib/{youtube,loop,drill,drill-steps,modes,cues,dictation,lru,lookup,lookup-settings,lookup-stack,recorder,storage,format,transcript-retry,background-transcript,background-router,translation,shared-translator,utils,page-subtitle,page-subtitle-style,in-page-panel}.test.ts
    └── fixtures/youtube.ts
```

**Nguyên tắc:** `lib/` không được import `chrome.*` (trừ `storage.ts`). Nhờ vậy unit test chạy bằng Vitest thuần, và sau này port sang web/mobile chỉ cần thay lớp playback.

## 11. Tech stack

- **WXT 0.21** — framework extension, sinh manifest, HMR, side panel + action popup, content script `world: 'MAIN'`.
- **React 18 + TypeScript**
- **Tailwind CSS v4** — CSS-first, `@theme`, plugin `@tailwindcss/vite`.
- **shadcn/ui (Base UI, style `base-nova`)** — **mọi primitive UI copy từ shadcn**, không tự viết design system. Kiểu mặc định **Comic**: giấy ấm, viền mực, hard offset shadow; font Bangers + Nunito local. Bốn kiểu còn lại (**Phòng thu**, **Sổ tay**, **Tạp chí**, **Băng từ**) thay token màu, typography, border/shadow và radius, giữ nguyên component; **Gọn** đã bỏ từ v1.25 và profile cũ chuyển sang Phòng thu. Chế độ **Sáng / Tối / Hệ thống** ([ADR-0001](../../../adr/0001-light-dark-system-theme.md)) áp class `.dark` lên `<html>`, lưu ở `settings.theme` (mặc định `system`); kiểu lưu ở `settings.themeStyle` (mặc định `comic`); cả hai mirror `localStorage` để không nháy khi mở panel.
- **zustand** — state UI dùng chung cho side panel: video, transcript, drill, recorder, progress. Logic thuần vẫn ở `lib/*.ts`; store chỉ là glue, không chứa business rule.
- **AI adapter tự viết** — OpenAI-compatible transport bằng `fetch` inject trong `lib/ai/`; không SDK provider, không `chrome.*`/React. Thêm provider là thêm preset dữ liệu.
- **zod** — validate storage/message/transcript ở boundary; hỗ trợ `parserVersion` + migration. Không dùng để parse srv3.
- **sonner** — toast lỗi mic/caption/ads/lưu; dùng component `sonner` của shadcn.
- **Vitest** cho unit test `lib/`.
- **pnpm**.
- Không state library nặng, không TanStack Query/Router/Table, không axios, không react-hook-form, không i18next, không date-fns, không dnd-kit, không recharts, không firebase, không react-player/hls.js, không SDK AI/provider.
- `@tanstack/react-virtual` chỉ thêm ở v1.1 nếu transcript > 200–300 dòng; chưa thêm v1.
- Không thêm dependency parser XML; parse srv3 bằng `DOMParser` ở content script/side panel hoặc parser `<p>` nhỏ trong `lib/`.

**Component shadcn dùng trong v1:** `button`, `slider` (đã có), `card`, `badge`, `separator`, `progress`, `skeleton`, `scroll-area`, `tooltip`, `toggle`, `toggle-group`, `textarea`, `select`, `alert`, `alert-dialog`, `dialog`, `sonner`. Không tự viết primitive mới nếu shadcn có.

**Pattern zustand:** VMS (`/home/vms2/Vms/vms_app_frontend`) dùng `zustand/vanilla` + provider cho từng feature. Riff chỉ có một side panel, nên dùng **một store `create()` với slices**; không cần provider. Nếu cần test store, tách `createRiffStore()` và test bằng `createStore`.

**Spike đã xác nhận (2026-12-01):** `shadcn init` không nhận WXT; dùng `components.json` thủ công + `pnpm dlx shadcn@latest add`; override `baseUrl`/`paths` trong `tsconfig.json` gốc. Chi tiết: [`docs/research/spikes/2026-12-01-wxt-tailwind-shadcn.md`](../../../research/spikes/2026-12-01-wxt-tailwind-shadcn.md).

## 12. Testing

### 12.1. Unit (Vitest, không Chrome)

| File | Test |
|---|---|
| `lib/youtube.ts` | 6 dạng URL; chọn track manual→asr; parse srv3 `<p>` (bỏ `a="1"` rỗng); json3 ASR rolling dedupe; `end = next.t`; `dDurationMs` thiếu; `baseUrl` relative/escaped/đã có `fmt`; 200 body rỗng; client version cutoff; `pot` + `c=WEB`; live/age-restricted; min/max duration; pre-roll/tail; dấu phẩy soft boundary; `isYouTubeWatchUrl` cho `/watch` (loại Shorts/embed/trang chủ) |
| `lib/in-page-panel.ts` | default surface `side`, width 360; clamp 320–560, NaN; zod/slice defaults cho profile cũ; mount chỉ khi explicitOpen + surface `in-page` + `/watch`; lifecycle đóng khi rời watch/surface `side`, không auto-mount khi quay lại; surface transition ghi side/in-page và close không đổi; message guard settings/width |
| `app/popup/rules.ts` | `Hiện trên trang` chỉ enabled cho tab YouTube `/watch` (kể cả URL bị ẩn), hint theo tab; plan mở ghi `panelSurface` trước message, plan side gửi close đúng tab; reply malformed/không reply không phải thành công; copy lỗi `not-watch-page`/`no-youtube-tab`/`settings-unavailable` |
| `app/sidepanel/rules/panel-surface.ts` | nhận `?surface=in-page`; side panel dormant khi index `in-page`, active khi `side`, loading khi chưa đọc; handoff mic chỉ trong iframe, Chrome <116 unsupported, thứ tự open → write → close |
| `lib/background-router.ts` | route mọi command tới đúng tab; `OPEN/CLOSE_IN_PAGE_PANEL` strict `/watch` (`no-youtube-tab`, `not-watch-page`), ack/route lỗi; không đổi route player/transcript |
| `lib/recorder.ts` | `classifyMicFailure` tách policy-blocked khỏi denied: policy API false thắng, fallback rejection tức thời khi prompt/granted và thiếu policy API, denial chậm giữ `denied`; hardware/unknown giữ nguyên |
| `lib/loop.ts` | một lượt `gapMs: 0` đi `playing → gap → done`, không chạy lượt hai; engine vẫn đúng với 3 lượt/gap; stop giữa chừng; đổi rate giữa chừng; dynamic safety/`stopAtMs`; end clamp; stop reason; repeat 1 và 9; invalid config |
| `lib/translation.ts` | resolve Auto/On-device/YouTube/AI theo availability; `translationForRange` overlap/không overlap/ngưỡng 500ms; copy lỗi; cache key + retry predicate |
| `lib/ai/client.ts` | parse catalog `type: chat` + output text; effort/base URL/giá; thêm `none` cho model tắt được thinking; build chat request + `reasoning_effort` (kể cả `none`, bỏ khi model không khai báo); extract text/usage; map 401/402/403/404/429/5xx/network/abort |
| `lib/ai/manual-endpoint.ts` | normalize Base URL HTTPS/localhost, bỏ `/chat/completions`, từ chối credential/query, sinh origin + Chrome permission pattern không port |
| `features/translation/ai-translation.ts` | prompt EN→VI + context câu trước; chuẩn hoá output; cache key `provider\|model\|effort\|baseUrl\|fnv1a(context + separator + text)`; empty result → `null`; session cache |
| `features/translation/ai-translation-cache.ts` | seed mỗi context + refresh khi session miss; load cũ bị sequence/generation loại; debounce rows + flush active ngay; clear/delete tăng generation và chặn write cũ; session cache không bị stale; helper request→cache dùng chung cho active + rows |
| `lib/drill.ts` | select→listen→loop→record→review→rate→next; `TAKE_HEARD` mở khoá `RATE`/`TAKE_2`; `TAKE_READY`/`TAKE_SELECTED` reset; cancel giữa; video change; take 2; mic denied/granted |
| `lib/drill-steps.ts` | phase + range → step; `choose-riff` khi thiếu range; `rated` vẫn ở bước So sánh; context `Câu N/M`/A/B; range summary; status ưu tiên thu → phát → blocked → copy từng bước |
| `features/drill/drill-playback-policy.ts` | take/sequence loại trừ nhau; cùng lệnh ignore; retry/next chỉ focus; chọn lại active take không reset khoá nghe |
| `lib/dictation.ts` | chuẩn hoá/tokenize (NFKC, hoa thường, dấu câu, apostrophe, hyphen); LCS + correct/missing/wrong/extra; near-miss distance 1 với từ ≥4 ký tự, không tính đúng; `ignoreEdgeExtras` bỏ qua từ thừa đầu/cuối, giữa câu luôn strict, no-match; check rỗng no-op; entry checked/revealed/skipped; reveal/retry/select/move/skip; summary (attempted = checked + revealed, accuracy/near chỉ từ checked) + complete; session mặc định rate 1 + edge on; LRU 10 qua `lruSet`; row label ẩn chữ |
| `lib/lookup.ts` | chuẩn hoá text; word vs phrase; gọi dictionary + translation; dictionary 404 vẫn giữ VI; translation lỗi vẫn giữ definition; rate-limit; cache session |
| `lib/page-subtitle.ts` | settings slice (pageSubtitle/pageSubtitleInVideo/mode/theme/translation/lookup + v1.17 style); validate settings broadcast/response; equality thấy mọi thay đổi nested style; validate transcript + AI request/response; default settings vẫn bật thanh |
| `lib/page-subtitle-style.ts` | defaults v1.16 (EN 500 / VI 400, auto); auto/custom colour, edge, intensity, background trên cả hai surface; custom background ép auto text trắng; row light/dark; size scale; weight/italic; hex→rgba; edge auto (overlay Drop Shadow / row None); intensity 0/60/100; font stack; guard/equality |
| `features/page-subtitle/page-subtitle-settings-view.ts` | label/bounds/preset; patch giữ sibling + background; auto↔custom seed màu/intensity; edge select + seed 60; reset từng dòng/tất cả; hint Bangers; hex draft; preview size/border |
| `lib/lookup-stack.ts` | root/push/replace/back/close/closeAll; max 3; push cắt nhánh con; settle đúng generation; id cũ không mở lại card |
| `lib/storage.ts` | id ổn định khi re-parse; key tách; migration (kể cả `translationEnabled`/`translationSource`/`ai*`/`lookup*`/`themeStyle`/`pageSubtitleStyle`, placement mới mặc định dưới, `panelSurface`/`inPagePanelWidth` mặc định `side`/360); partial nested style nhận default; quota eviction; cache transcript TTL; key AI theo provider; cache AI round-trip/TTL/caps/hỏng; serialize/flush |
| `lib/cues.ts` | đuôi /s,z,t,d/; từ ≥3 âm tiết; cụm phụ âm + nguyên âm; priority; false-positive cases |

### 12.2. Manual checklist

1. Video manual caption → danh sách câu có dấu câu.
2. Video chỉ ASR → câu hợp lý, không lặp text.
3. Video không caption → manual A/B vẫn drill được.
4. Click riff → phát đúng một lượt, dừng đúng; Phát lại chạy thêm một lượt; Ghi âm arm nhưng không tự thu.
5. Đổi video (SPA) → panel reset, load transcript mới.
6. Ghi âm khi video pause → bản ghi sạch, không bleed.
7. Đóng/mở panel → vẫn nhớ riff/tiến độ.
8. Ads giữa riff → loop dừng, resume đúng sau ad.
9. Chuyển tab khi loop → loop dừng, không overshoot.
10. Mic denied/lần đầu → onboarding page, thông báo đúng.
11. Live/Shorts/age-restricted → thông báo đúng, không crash.
12. Storage đầy → thông báo + xoá bớt.
13. Content script: seek tay khi loop → không double-advance; `play()` bị reject (autoplay) → hướng dẫn; visibility → loop dừng. (Thuộc #5, không phải unit `lib/loop`.)
14. Bật/tắt Bản dịch trong Cài đặt, nhớ giữa video và lần mở panel; VI trong danh sách đổi đúng khi đổi riff, reset khi đổi video; thanh trạng thái chỉ hiện khi cần.
15. Nguồn Tự động/On-device/YouTube: Tự động mặc định track VI có sẵn → `tlang=vi` → on-device (khi available) cho cả panel và thanh phụ đề; bật **Ưu tiên AI trong Tự động** thì chèn AI sau track VI có sẵn và trước `tlang`, AI lỗi/không key fallback có hint; Chrome có/không có Translator, video có/không có track VI và `tlang`, tải gói ngôn ngữ, lỗi `not-translatable`; nguồn tường minh không đổi.
16. Manual A/B không hiện thanh dịch; A/B/A, Đạt/Chưa, mic flow không đổi.
17. Mở Cài đặt bằng bánh răng; đổi theme/kiểu/tự cuộn/nguồn dịch/lookup trigger, đóng mở lại panel vẫn giữ; dialog cao cố định khi đổi tab. Click icon extension mở popup Cài đặt cùng sáu tab; sửa toggle trong popup rồi mở side panel thấy giá trị mới; tab Dịch hiện badge nguồn thật (**YouTube** kèm provenance native/`tlang=vi`, **AI**, **On-device**) + hint, không có trạng thái tải/Thử lại giả; nút **Mở side panel** mở panel và đóng popup; xoá cache AI trong popup có toast xác nhận/lỗi.
18. Bôi đen một từ và một cụm trong transcript → card đúng vị trí, nghĩa VI; từ đơn có definition/phát âm; click thường hoặc nút Phát vẫn phát câu; click đúp chỉ mở card khi bật trigger; API lỗi có Thử lại.
19. Bôi đen trên một trang không phải YouTube → card hiện trong Shadow DOM đúng vị trí, không vỡ CSS trang; chọn trong input/contenteditable không kích hoạt; tắt “Tra từ trên mọi trang” thì không còn card.
20. Đổi giữa năm skin ở cả sáng/tối → token, typography, border, shadow và radius đổi đúng; profile cũ lưu `minimal` tự chuyển Phòng thu; reload panel không nháy skin.
21. Nhập key OpenCode Go trong **Cài đặt → AI** → catalog model tải được, chọn model/mức suy luận, usage hiện; DeepSeek có mức **Tắt** kèm hint tốc độ; key sai → copy `unauthorized` + **Thử lại**, không fallback.
22. Chọn nguồn **AI**, dịch active riff rồi **prefetch một batch 3 câu kế tiếp** (kể cả ngoài viewport) và các hàng đang thấy không trùng id; batch lỗi fallback từng câu; đổi model/mức suy luận (kể cả `Tắt`/`low`) → cache không trộn; đóng/mở panel → bản dịch AI tải từ cache, không gọi API.
23. Xoá cache AI trong Cài đặt → cache biến mất, session cache reset; xoá video → cache của video đó cũng bị xoá.
24. Tắt mạng hoặc để key trống → lỗi rõ, không gọi API khi chưa có key; chuyển lại YouTube/on-device không dính trạng thái AI.
25. Panel: ô nhập tay tra ngay không cần selection; sửa query trong card giữ card cha và đóng card con; bôi đen/click đúp trong card mở card con đè lên, card cha vẫn thấy và X đóng đúng nhánh; tắt lookup thì ô nhập biến mất.
26. Page: card con lệch 12px/lớp, tối đa 3 card, không tràn viewport; quá 3 thì thay card trên cùng; click/selection trong card không đóng; ngoài/scroll/Escape/navigation đóng đúng luật.
27. `/btw`: panel hẹp mở bottom drawer, panel rộng mở dialog; chat theo video còn khi đóng/mở chat hoặc đổi video; ngữ cảnh khoá sau câu trả lời đầu, New chat reset; đóng chat không huỷ request, Stop/New chat/đổi video huỷ; lỗi có Thử lại; không lưu storage.
28. `/btw` system prompt: sửa + Lưu → chat mới dùng prompt mới; Khôi phục mặc định → dùng lại prompt gốc; chat đang có câu trả lời không đổi; prompt trống = mặc định; prompt lưu local, không ảnh hưởng bản dịch.
29. Nghe chép — hàng đợi ẩn chữ: trước khi kiểm tra/xem, row chỉ có số câu, timestamp và trạng thái; không thấy English, bản dịch, nút Phát hay lookup hook; screen reader không đọc được chữ; bấm row vẫn chọn + phát đúng câu; card chỉ hiện đáp án/diff sau khi kiểm tra hoặc xem; card nhập cố định ở đáy panel, hàng đợi cuộn phía trên không kéo card đi.
30. Nghe chép — playback + rate: vào câu/mode tự phát đúng một lượt, dừng cuối câu; **Phát lại** và Ctrl/Cmd+Enter phát lại; 0.75x/1x chỉ đổi audio Nghe chép, rate Luyện đã lưu không đổi; câu đã kiểm tra/xem không tự phát khi resume/ad/visibility, recap cuối queue không tự phát (điều hướng chủ động vẫn phát); ad dừng và retry khi hết; tab/panel ẩn dừng lượt đang chạy, chỉ lần phát chưa start được mới retry khi hiện lại.
31. Nghe chép — kiểm tra/diff: gõ cả câu, Enter kiểm tra, input rỗng không đánh dấu; Enter lúc IME đang ghép không kiểm tra; sau kiểm tra textarea khoá; diff từ đúng/thiếu/sai/gần đúng, `Đúng X/Y từ`, từ thừa; gần đúng không tính là đúng; không có gate 100%, không auto-advance.
32. Nghe chép — xem đáp án/Thử lại/Bỏ qua: xem với draft rỗng (đáp án trơn) và có draft (diff, không accuracy); đã xem khoá kiểm tra; Thử lại xoá draft/entry và phát lại một lượt; Bỏ qua đánh dấu skipped, không tính done, không đè câu đã kiểm tra/xem.
33. Nghe chép — toggle **Bỏ qua từ thừa đầu/cuối**: bật mặc định; audio lọt sang câu bên cạnh tạo từ thừa đầu/cuối → dòng muted “Ngoài câu (bỏ qua)”, không vào `Đúng`, near/missing/wrong hay summary; từ thừa giữa câu vẫn đỏ/gạch; tắt toggle thì strict; toggle khoá sau khi kiểm tra/xem, Thử lại giữ giá trị, Làm lại từ đầu bật lại.
34. Nghe chép — summary/restart: summary chỉ hiện khi mọi câu có entry, nằm cuối vùng cuộn ngay trên card cố định và queue vẫn thấy; `Đã chép X/Y`, `Đúng A/B từ`, gần đúng, đã xem, bỏ qua đúng; câu đã xem/bỏ qua không vào accuracy; **Làm lại từ đầu** tạo phiên mới ở câu đầu, rate 1, toggle on.
35. Nghe chép — mode/video resume: chuyển sang Xem/Luyện rồi quay lại giữ câu, draft, kết quả; đổi video mở phiên riêng, quay lại video cũ còn phiên trong LRU 10; đóng/reload panel mất phiên nhưng mode preference vẫn `dictation`; video không caption hiện “Nghe chép cần phụ đề” + nút chuyển sang Luyện, không panel trống.
36. Thanh phụ đề trên trang: profile mới/mở video có caption (kể cả đi từ trang chủ bằng SPA) → row full-width ngay dưới player, EN màu text-primary, VI text-secondary, viền dưới 1px theo theme sáng/tối của YouTube; bật **Phụ đề trong video** → overlay trong player ở đáy như caption YouTube, chữ trắng, viền Drop Shadow kiểu YouTube, tự hiện trong fullscreen; đóng panel → bar vẫn tự cập nhật; bật Bản dịch → VI hiện dưới EN khi sẵn sàng với YouTube/on-device/AI (AI qua background, key không rời storage, dịch trước tối đa 3 câu kế tiếp trong một batch); tắt setting/Nghe chép/ads/không caption → không có chữ; đổi video SPA → không sót câu cũ; bôi đen hoặc click đúp từ trong EN → card tra từ mở trong bar (top layer), page-wide lookup không mở card trùng; vùng trống click xuyên qua play/pause. Profile cũ đã lưu `pageSubtitleInVideo: true` vẫn mở bằng overlay, không bị migration lật về row.
37. Ưu tiên phụ đề VI có sẵn: bật mặc định trong Cài đặt → Bản dịch; video có track VI manual/ASR dùng track đó (panel + thanh phụ đề); video không có track VI hoặc track VI tải lỗi/rỗng fallback `tlang=vi`; track VI thiếu cue cho câu nào thì câu đó “Chưa khớp”; tắt toggle thì luôn dùng `tlang=vi`; đổi toggle khi panel mở refetch đúng, không trộn cache native/auto.
38. Guided drill card (v1.18): Luyện chỉ còn **một card sticky** ở đáy, không còn thẻ take trong vùng scroll; indicator ba bước đổi đúng **Nghe mẫu → Nói lại → So sánh**; nghe mẫu xong hiện **Nói lại** + **Nghe lại**; thu xong sang So sánh, **không auto-play**; **Bản của bạn**, **Nghe mẫu**, **Nghe lần lượt** và chip B1/B2 phát riêng, chỉ một nguồn audio, có **Dừng**; Đạt/Luyện lại disabled tới khi nghe active take, lý do hiện trong status line (không tooltip-only); Đạt → **Câu tiếp**, Luyện lại → về bước 1, không auto-play; **Tuỳ chọn** đóng mặc định chứa tốc độ, **Chỉnh A/B**, **Ghi thêm bản 2**, reason toggles; panel ~320px không tràn ngang; copy dùng “câu”, bỏ “riff” khỏi primary UI; manual A/B vẫn dùng được khi không caption.
39. Phụ đề — style (v1.17; edge v1.23): Cài đặt có **sáu tab** (Giao diện, Học, Phụ đề, AI, Dịch, Tra từ); tab **Phụ đề** mở preview **Dưới video** với profile mới và giữ tab active trong tầm nhìn khi thanh tab cuộn ở panel ~280px; đổi font (YouTube/Nunito/Bangers/Serif/Mono), weight 300–900, italic, màu auto/custom (picker + hex), size 75–160%, **kiểu viền** (Tự động/Không/Đổ bóng/Nổi/Chìm/Viền) + độ đậm viền auto/custom 0–100 cho EN và VI → preview đổi ngay, page đổi sau debounce ~150ms; **Tự động** cho overlay Drop Shadow, row Không; chọn kiểu cụ thể tự seed 60 để cả hai surface thấy viền, `Không`/`Tự động` giữ intensity đã lưu; nền custom áp cả hai surface, chữ auto thành trắng, row mất viền, màu dòng đã chọn vẫn thắng; **Khôi phục mặc định** từng dòng và **Khôi phục tất cả** chỉ đổi style, không đổi master/placement; hint Bangers; profile cũ thiếu `edge` nhận `auto`; reload panel và đổi video giữ style; không thêm permission, text ra ngoài hay storage per-video.
40. Popup Cài đặt (v1.22/v1.22.1): click icon mở popup ~420×580 cùng theme/font, sáu tab render đúng control; tab Dịch tự hiện status/label/hint readiness mà không cần mở side panel: video YouTube đang mở (hoặc **Chưa có video**), **Tự động** resolve đúng nguồn như panel (badge **YouTube** + hint native VI/`tlang=vi`, **AI** khi ưu tiên AI có key, **On-device** khi fallback; chỉ fallback với lỗi không loại trừ track EN (`not-translatable`, `empty-track`, `parse-failed`, `fetch-failed`), video không có phụ đề hiện **Không có nguồn dịch**), nguồn YouTube tường minh hiện provenance, AI key (hoặc **Thiếu API key**), gói on-device (sẵn sàng/cần tải/đang tải/không hỗ trợ), probe lỗi tạm thời hiện **Chưa rõ nguồn**; không có nút tải gói/Thử lại giả, không gửi text; sửa setting trong popup rồi mở side panel đọc đúng giá trị; nút **Mở side panel** mở đúng cửa sổ hiện tại và đóng popup; Chrome < 116 hiện thông báo thay vì fail im lặng; popup đóng không mất style đang debounce; không thêm permission, outbound path hay storage.
41. Panel in-page (v1.24) — mount/close/resize/SPA: từ tab watch, popup **Hiện trên trang** mount panel dock phải full chiều cao, không auto-open khi chỉ tải/điều hướng watch; nút **×** chỉ đóng panel, giữ surface/width, mở lại từ popup dùng đúng width đã kéo; kéo cạnh trái và phím Arrow/Home/End clamp 320–560 và ghi nhớ qua lần mở sau; SPA watch → home unmount, home → watch không tự mount; ads không unmount; hai surface không cùng poll/loop/ghi âm (side panel Chrome hiện **Đang mở trên trang** + **Chuyển về side panel**, Chrome 141+ đóng side panel best-effort); tab không phải watch có hint thay vì fail im lặng; panel và thanh phụ đề/lookup cùng tồn tại, không đè card; theme sáng/tối và năm skin khớp side panel.
42. Panel in-page — mic và on-device (v1.24): iframe có `allow="microphone; translator"`; lần đầu **Ghi âm** trong panel xin quyền từ `mic-permission.html` rồi thu được; nếu YouTube Permissions-Policy chặn micro, card hiện **Trang YouTube chặn micro trong panel nhúng** + **Ghi trong side panel Chrome**, bấm chuyển surface và mở side panel trong gesture (Chrome <116 báo cần 116+), không mở hai controller; người học từ chối quyền vẫn đi đường mic-settings cũ; nguồn **On-device** trong panel dịch được như side panel (không kẹt `unavailable` do thiếu `translator`); không gửi text ra ngoài ở on-device.

## 13. Rủi ro và cách cô lập

| Rủi ro | Xác suất | Cách xử lý |
|---|---|---|
| Client InnerTube cutoff / PoToken | Cao | Client 20.x constant + test 400; runtime `getAudioTrack` + `pot` + `c=WEB`; fallback manual A/B |
| ASR json3 rolling/lặp | Cao | Ưu tiên srv3; dedupe json3; `end = next.t`; fixture ASR thật |
| rAF dừng khi tab ẩn | Cao | `visibilitychange` pause cả video + loop; không dựa timer |
| Prompt mic bị suppress | Cao | `mic-permission.html`; `permissions.query`; disclosure |
| Autoplay `NotAllowedError` | Trung bình | Nút “Bật phát” trên page / catch + hướng dẫn |
| Ads/Shorts/live phá loop | Cao | Guard riêng; live disable; ads pause/resume; Shorts best-effort |
| YouTube đổi DOM/player API | Cao | Chỉ `#movie_player` + `getVideoData`; cô lập MAIN world; test thủ công |
| Storage quota | Trung bình | Split key; cap/LRU; `getBytesInUse`; xoá được |
| CWS mic/host review | Trung bình | Privacy policy + disclosure; host hẹp; không bulk download |
| Lookup API rate limit/outage | Trung bình | Cache session; dictionary/translation fallback; card lỗi + Thử lại |
| Selected text gửi ra ngoài | Trung bình | Chỉ tra khi người học chủ động; toggle + disclosure; không lưu kết quả |
| OpenCode Go rate limit/abuse policy | Trung bình | Dùng model/effort rẻ; lỗi `rate-limited` + Thử lại; preset Console khi cần ổn định |
| API key AI lưu local | Trung bình | Key riêng, masked, không sync/log; cảnh báo storage không mã hoá; `TRUSTED_CONTEXTS` |
| Text riff/câu phụ đề gửi tới AI provider | Trung bình | Chỉ source AI opt-in; chỉ text riff, câu đang hiện trên thanh phụ đề, câu EN ngay trước làm ngữ cảnh, và tối đa 3 câu kế tiếp được dịch trước trong một batch; disclosure tên provider; không gửi transcript/metadata |
| `/btw` gửi câu hỏi + ngữ cảnh | Trung bình | Toggle riêng mặc định tắt; context Không/Câu này/Cả video chọn một lần, transcript cắt 12k ký tự; chat theo video chỉ trong phiên panel, tối đa 12 lượt; không lưu storage |
| Chữ ẩn lọt ra ở Nghe chép | Trung bình | Hàng đợi concealed chỉ render số câu/thời gian/trạng thái; aria-label dựng từ `dictationRowLabel`; không `data-lookup-text`/translation hook; lookup và dịch chỉ mở khi câu đã `exposed` (checked/revealed); ô tra cố định và `/btw` ẩn cả mode; test queue + guard |
| Audio tràn sang câu bên cạnh | Trung bình | Một lượt phát có pre-roll/tail cố định; toggle **Bỏ qua từ thừa đầu/cuối** mặc định bật chỉ bỏ qua từ thừa hai đầu, từ thừa giữa câu vẫn strict; dòng muted “Ngoài câu (bỏ qua)”; Thử lại giữ giá trị, Làm lại từ đầu bật lại |
| Video không caption ở Nghe chép | Trung bình | Giữ mode đã chọn, hiện empty state “Nghe chép cần phụ đề” + **Chuyển sang Luyện** (manual A/B); không bao giờ để panel trống |
| YouTube ToS | Trung bình | Chỉ đọc caption/điều khiển `<video>`; không tải/rehost; cân nhắc trước khi phát hành rộng |
| Side panel đóng khi đang thu | Chắc chắn | Cảnh báo; v1 không cứu; offscreen v2 |
| Permissions-Policy chặn micro trong iframe in-page | Trung bình | `allow="microphone"` + `permissionsPolicy.allowsFeature`/timing signal để tách khỏi denial; card **Ghi trong side panel Chrome** chuyển surface trong gesture; không lách bằng offscreen/quyền mới |
| Translator API không có trong cross-origin iframe | Trung bình | iframe in-page mang `allow="microphone; translator"`; thiếu `translator` thì `availability()` trả `unavailable` và on-device trông như hỏng — kiểm tra parity ở checklist §12.2 #42 |
| WAR của `sidepanel.html` bị trang YouTube nhúng/clickjack | Thấp–trung bình | Chỉ match YouTube, chỉ mount từ **Hiện trên trang**, host closed Shadow DOM, iframe cross-origin không đọc storage/trang; tradeoff đã biết, ghi ở §21 và privacy |

## 14. Tiêu chí hoàn thành v1

- [ ] Cài unpacked từ `.output/chrome-mv3` thành công trên Chrome 114+.
- [ ] Mở video YouTube có caption tiếng Anh → side panel hiện danh sách riff trong < 3 giây (hoặc cache).
- [ ] Không caption → manual A/B vẫn loop + ghi âm + rating được.
- [ ] Click riff → phát đúng một lượt, dừng đúng chỗ; Phát lại chạy thêm một lượt; đổi rate không sai điểm kết thúc.
- [ ] Bật Bản dịch trong Cài đặt → chọn được nguồn Tự động/On-device/YouTube/AI; lỗi nguồn có hint, không crash; danh sách hiện EN+VI, thanh trạng thái chỉ hiện khi cần.
- [ ] Nguồn Tự động: video có track VI dùng track đó; không có thì `tlang=vi`; YouTube lỗi/thiếu cue mới fallback on-device; list giữ cue YouTube cho câu có cue và chỉ dịch on-device phần thiếu cue; nguồn YouTube/On-device tường minh không tự đổi. Bật **Ưu tiên AI trong Tự động**: track VI có sẵn vẫn thắng, AI chạy trước `tlang=vi` cho câu không có track VI, AI lỗi/không key hiện hint rồi mới dùng `tlang`/on-device; tắt toggle quay lại hành vi v1.20.
- [ ] Cấu hình AI trong Cài đặt → key masked/lưu/xoá được, catalog model + giá + effort + usage; key sai/hết hạn mức có copy riêng + Thử lại, không fallback.
- [ ] Nguồn AI dịch active riff, prefetch một batch 3 câu kế tiếp (kể cả ngoài viewport) rồi hàng đang thấy không trùng id, cache theo video qua lần mở panel sau; đổi model/effort không trộn cache; xoá cache/video xoá đúng key.
- [ ] Bôi đen một từ/cụm trong transcript → card nghĩa VI; từ đơn có definition/phát âm; click thường vẫn phát câu; API lỗi có Thử lại.
- [ ] Cài đặt mở từ bánh răng; theme/tự cuộn/nguồn dịch/trigger lookup persist qua lần mở panel sau.
- [ ] Bật Bản dịch → mỗi câu trong danh sách có VI: YouTube hiện đủ ngay, on-device dịch theo viewport và không dịch lại câu đã có.
- [ ] Chuyển Luyện ↔ Xem → dừng sạch loop/ghi âm/A-B/A, giữ vị trí video và câu đang chọn; Xem highlight câu đang phát, bấm câu để tua + phát, tự cuộn theo câu (toggle được); Luyện giữ nguyên flow cũ.
- [ ] Nghe chép: hàng đợi ẩn chữ, một lượt phát + Phát lại + 0.75x/1x local; kiểm tra/diff từ, xem đáp án, Thử lại, Bỏ qua, toggle từ thừa đầu/cuối, summary + Làm lại; phiên theo video resume qua Xem/Luyện, mất khi đóng panel; không caption có empty state sang Luyện.
- [ ] Thanh phụ đề trên trang: row dưới player (mặc định cho profile mới) hoặc overlay trong player (khi bật **Phụ đề trong video**), EN đúng câu đang phát, VI khi bản dịch sẵn sàng (YouTube/on-device/AI; AI dịch trước tối đa 3 câu kế tiếp trong một batch), tự chạy khi panel đóng; fullscreen thấy overlay; tra từ được trong thanh; ẩn khi tắt setting/Nghe chép/ads/không caption; đổi video SPA không sót câu cũ.
- [ ] Tab **Phụ đề**: preview theo placement Sáng/Tối, EN/VI đổi font/weight/italic/màu/cỡ/kiểu viền + độ đậm và nền custom áp cả hai surface, reset từng dòng/tất cả không đổi master/placement; **Tự động** cho overlay Drop Shadow, row Không, chọn kiểu cụ thể tự seed 60; style lưu toàn cục, debounce, giữ qua reload panel/đổi video; sáu tab dùng được ở panel hẹp; không thêm permission/outbound/per-video storage.
- [ ] Guided drill card (v1.18): một card sticky ba bước, CTA chính đổi theo bước; nghe riêng mẫu/bản của bạn/lần lượt + chip B1/B2; Đạt/Luyện lại chỉ mở sau khi nghe active take; không auto-play sau thu/Đạt/Luyện lại/Câu tiếp; Tuỳ chọn đóng mặc định; dùng được ở panel ~320px.
- [ ] Ghi âm → thu ngay, không countdown; nghe A/B/A, duration delta, take 1/take 2; không bleed ở repeat-after.
- [ ] Đánh dấu Đạt/Chưa; đóng/mở panel → vẫn nhớ riff/tiến độ.
- [ ] Ads/tab ẩn/video đổi không làm loop chạy sai.
- [ ] Mic denied/lần đầu → onboarding page hoặc thông báo rõ.
- [ ] Popup Cài đặt (v1.22/v1.22.1): sáu tab, readiness Dịch read-only đúng nguồn; **Mở side panel** mở đúng cửa sổ và đóng popup; không có drill state.
- [ ] Panel in-page (v1.24): **Hiện trên trang** chỉ bật trên YouTube `/watch`; mount panel dock phải full height, không tự mở khi vào watch; đóng/SPA watch → home unmount, home → watch không tự mount; kéo width 320–560 nhớ qua lần mở sau; chỉ một surface hoạt động (side panel dormant, Chrome 141+ đóng best-effort); theme/năm skin khớp side panel; panel không đè card lookup/thanh phụ đề.
- [ ] Panel in-page mic + translation (v1.24): lần đầu ghi âm xin quyền qua `mic-permission.html`; Permissions-Policy block hiện fallback **Ghi trong side panel Chrome** và chuyển surface an toàn; on-device translation chạy trong iframe như side panel nhờ `allow="microphone; translator"`; không thêm permission/outbound path.
- [ ] `manifest.json` là `1.27.0`; WAR thêm `sidepanel.html` cho `https://www.youtube.com/*`; required host permissions vẫn chỉ YouTube + dictionaryapi.dev + opencode.ai, và `optional_host_permissions` có `https://*/*`, `http://localhost/*`, `http://127.0.0.1/*`.
- [ ] `pnpm test` xanh; `pnpm run build` ra `.output/chrome-mv3`.

## 15. Chế độ Xem / Luyện / Nghe chép (v1.3 #25; v1.10 #46–#52)

**Chế độ** là cách dùng panel, không phải kỹ thuật drill. `PracticeMode = 'watch' | 'practice' | 'dictation'`, lưu ở `Settings.practiceMode`, mặc định `watch` (Xem đứng đầu picker; thứ tự **Xem / Luyện / Nghe chép**). Đổi video không đổi mode.

| Mode | Nhãn | Drill | Playback |
| --- | --- | --- | --- |
| `watch` | Xem | Không | Video phát liên tục bằng control của YouTube |
| `practice` | Luyện | Có | Riff một lượt; người học bấm Phát lại/Ghi âm |
| `dictation` | Nghe chép | Không | Một lượt phát cho câu đang chép; người học bấm Phát lại; không loop, không ghi âm (§19) |

- Capability thuần ở `lib/modes.ts` (`drill`, `continuousPlayback`, `dictation`, `label`, `badge`, `hint`) để UI chỉ hỏi “mode này có drill/dictation không?”. Nói đuổi sau này thêm entry + option, không sửa layout hiện tại.
- Header có segmented control **Xem / Luyện / Nghe chép** (Xem đứng trước, mặc định); chip thương hiệu đổi “Luyện nói” ↔ “Đang xem” ↔ “Nghe chép”. Side panel Chrome **fluid width**: Chrome quản lý độ rộng, layout kéo giãn khi người học kéo panel; panel in-page (v1.24) dùng cùng app, dock phải full height, kéo 320–560px và nhớ width; vẫn một cột, không dashboard.
- **Luyện:** từ v1.18 dùng **GuidedDrillCard** sticky thay transport + thẻ take rời; card dẫn ba bước và giữ recorder, rating, A/B/A, manual A/B, take 1/take 2 cùng hợp đồng `PLAY_RIFF` một lượt. Click câu = chọn + phát riff; retry/next chỉ chọn câu, không tự phát. Chi tiết ở §8.4.
- **Xem:**
  - Ẩn `GuidedDrillCard`, manual A/B/dialog.
  - Video do YouTube điều khiển; Riff poll `GET_VIDEO_STATE` thích ứng (1s khi đang phát, 2s khi pause, 5s khi tab YouTube hoặc panel ẩn) để highlight. Panel derive câu đang phát từ clock trong store, nên chỉ re-render khi câu đổi chứ không re-render toàn panel theo từng tick.
  - `playingSegmentId(segments, currentTimeMs)` trả câu đang chứa clock; ở khoảng lặng giữ câu vừa đi qua để highlight không nhấp nháy; trước câu đầu trả `null`.
  - **Tự cuộn** (mặc định bật, toggle trong **Cài đặt → Học**, lưu `Settings.autoScroll`): khi câu đang phát đổi, cuộn mượt để neo hàng ở **giữa** viewport; nếu hàng đã ở giữa thì không cuộn. Tắt toggle → danh sách đứng yên khi video chạy. Tạm dừng tự cuộn khi card tra từ đang mở.
  - Click câu gửi `SEEK_TO { timeMs: startMs, play: true }`: dừng loop cũ nếu còn, cập nhật câu đang chọn + progress, tua và phát. Không dùng `PLAY_RIFF`.
  - Không transcript → notice “Xem cần phụ đề”, gợi ý chuyển Luyện để dùng A/B.
- **Nghe chép:** ẩn drill transport, recorder, rating, manual A/B và take review; hiện card chép câu + hàng đợi ẩn chữ. Câu mới/resume phiên chưa trả lời phát một lượt, **Phát lại** và Ctrl/Cmd+Enter, rate 0.75x/1x local, textarea cả câu, **Kiểm tra**/**Xem đáp án**/**Thử lại**/**Câu trước**/**Câu sau**/**Bỏ qua**, diff theo từ, toggle **Bỏ qua từ thừa đầu/cuối**, summary cuối queue. Không ghi âm, không lưu kết quả, không chấm phát âm. Chi tiết ở §19.
- **Chuyển mode:** `aba.cancel()`, `recorder.reset()` (dừng mic, bỏ take dở, đóng trang quyền nếu còn), `drill.cancel()`, đóng lookup/`/btw`/manual. Rời Nghe chép: huỷ playback đang chờ/đang chạy rồi gửi `STOP`; Xem nhận rate 1, Luyện nhận lại rate đã lưu (rate Nghe chép không ghi vào Luyện). Luyện→Xem dừng loop nếu đang chạy và đặt video rate 1; Xem→Luyện gửi `STOP` để pause tại chỗ. Không seek, không tự phát riff, giữ `activeSegmentId`. Quay lại Nghe chép resume phiên của video (§19).
- **Bản dịch:** bỏ card “Câu đang luyện” (lặp câu); nguồn dịch và nút tải/thử lại nằm trong **Cài đặt → Bản dịch**; ngoài panel chỉ còn thanh trạng thái mảnh khi cần. Trong panel, danh sách là nơi duy nhất hiện EN+VI (trừ đáp án Nghe chép đã mở); thanh phụ đề trên trang là surface đọc-only riêng. Ở Xem, target dịch là câu đang phát (fallback câu đang chọn trước câu đầu); ở Luyện là câu đang chọn; ở Nghe chép chỉ câu đã kiểm tra/xem. Cache text dùng chung controller/list.
- **Thanh phụ đề trên trang (v1.12; placement + style v1.17; auto AI v1.21):** content script tự theo player clock — Xem/Luyện là câu đang phát, Nghe chép tắt hẳn; không transcript/ads → bar ẩn. VI hiện khi bản dịch đang bật và sẵn sàng: YouTube dùng track VI có sẵn nếu bật ưu tiên, ngược lại `tlang=vi`; on-device dùng Translator API trong trang khi có, AI gọi qua background (key/cache ở đó) và dịch trước tối đa 3 câu kế tiếp trong một batch. Nguồn tường minh không fallback ngầm; `Tự động` chuyển bước theo thứ tự đã chọn, và với ưu tiên AI thì track VI có sẵn → AI → `tlang=vi` → on-device (không tự tải gói), lỗi hiện trạng thái ở panel chứ không lên bar. Mặc định row full-width dưới player theo theme sáng/tối của YouTube; bật **Phụ đề trong video** để đưa vào player như caption YouTube, chữ trắng, viền Drop Shadow kiểu YouTube, tự hiện trong fullscreen. Style EN/VI + nền chỉnh trong **Cài đặt → Phụ đề**, áp cho cả hai surface (§20.1). Bôi đen/click đúp trong EN mở card tra từ ngay trong bar. Tắt bằng **Cài đặt → Phụ đề** (`pageSubtitle` / `pageSubtitleInVideo`); đóng panel không ảnh hưởng.
- **Không đổi:** loop engine, recorder state machine, `PLAY_RIFF`/`STOP`/`SET_RATE`, storage transcript/progress, privacy của transcript/translation on-device/YouTube (tra từ, AI và `/btw` là ba ngoại lệ opt-in ở §6.7/§16). Drill state machine chỉ thêm `TAKE_HEARD`/`TAKE_SELECTED` cho khoá nghe (v1.18).
- **Để sau:** nút play/pause riêng trong panel Xem, auto-scroll thông minh tạm dừng khi người học tự cuộn, shadowing.

## 16. Cài đặt + tra từ/cụm từ + kiểu giao diện + AI (v1.4–v1.22)

**Cài đặt** là một dialog trong side panel, mở bằng bánh răng ở header; từ v1.22 cùng bộ setting này cũng là **popup** mở bằng click icon extension. Không có trang options riêng. Header còn logo, chip mode, **Xem/Luyện/Nghe chép**, video đã lưu và bánh răng. Theme, kiểu giao diện, bật/tắt + nguồn dịch, tự cuộn, phụ đề trên trang/style và trigger tra từ nằm trong cả hai surface; thay đổi áp dụng ngay, lưu `chrome.storage.local`. Cả hai chia **sáu tab ngang** — Giao diện, Học, Phụ đề, AI, Dịch, Tra từ — thanh tab cố định dưới header, cuộn ngang khi panel/popup hẹp và tự đưa tab đang mở vào tầm nhìn; dialog trong panel cao cố định 580px (co còn 85dvh khi cửa sổ thấp) để đổi tab không nhảy chiều cao; nội dung tab cuộn trong surface; tab đang mở giữ nguyên khi đóng/mở lại dialog trong cùng phiên panel.

| Tab | Nội dung |
| --- | --- |
| Giao diện | Kiểu Comic / Phòng thu / Sổ tay / Tạp chí / Băng từ; chế độ Sáng / Tối / Hệ thống |
| Học | Tự cuộn transcript khi Xem (`Settings.autoScroll`) |
| Phụ đề | Preview **Trong video / Dưới video**; master **Phụ đề trên trang** (`Settings.pageSubtitle`) + placement **Phụ đề trong video** (`Settings.pageSubtitleInVideo`); card EN/VI (font, weight, italic, màu, cỡ, kiểu viền + độ đậm, reset từng dòng); nền auto/custom + **Khôi phục tất cả** (`Settings.pageSubtitleStyle`, §20.1) |
| AI | Bật `/btw`, system prompt `/btw` (mặc định/lưu/khôi phục), provider, key (masked/lưu/xoá), model + giá, effort, usage, disclosure, xoá cache bản dịch AI |
| Dịch | Bật/tắt bản dịch, nguồn Tự động/On-device/YouTube/AI, ưu tiên phụ đề VI có sẵn, ưu tiên AI trong Tự động (v1.21), trạng thái + tải gói/thử lại |
| Tra từ | Bật/tắt, trigger bôi đen/click đúp, tự mở kết quả, tra trên mọi trang, disclosure API ngoài |

- **Popup Cài đặt (v1.22, bổ sung v1.22.1, v1.24):** click icon mở `popup.html` (~420×580, cùng theme/font với panel) render đúng component sáu tab của dialog; không có trang options riêng. Header có hai nút surface: **Mở side panel** gọi `chrome.sidePanel.open({ windowId })` trong gesture rồi đóng popup (Chrome 114–115 hiện thông báo cần 116+ thay vì fail im lặng); **Hiện trên trang** chỉ bật khi tab này là YouTube `/watch`, ghi `panelSurface = 'in-page'`, đóng side panel best-effort (Chrome 141+) và route `OPEN_IN_PAGE_PANEL` tới tab, rồi đóng popup khi host xác nhận; tab không phải watch hiện hint thay vì fail. Tab Dịch tự probe readiness read-only: `GET_VIDEO_STATE` cho tab đang mở, `FETCH_TRANSCRIPT` `translateTo=vi` để biết video có track VI có sẵn hay chỉ `tlang=vi`, storage cho AI key/provider, và `Translator.availability()` cho gói on-device; kết quả là status/label/hint thật ngay trong popup, không cần mở side panel. **Tự động** hiện đúng nguồn đã resolve như panel (ví dụ badge **YouTube** + “YouTube tự dịch từ phụ đề tiếng Anh (tlang=vi).”, hoặc **AI**/**On-device** khi fallback); nguồn YouTube tường minh cũng hiện provenance native/tlang. Không có video → **Chưa có video**; video không có phụ đề tiếng Anh → **Không có nguồn dịch** (không claim AI/on-device vì không có gì để dịch); thiếu key → **Thiếu API key**; gói chưa tải → **Cần tải gói** kèm hint tải trong side panel; probe lỗi tạm thời → **Chưa rõ nguồn** thay vì bịa nguồn. Popup không tải gói, không Thử lại, không gọi AI, không yêu cầu dịch AI và không gửi text; caption probe (kể cả `tlang=vi`) chỉ để biết nguồn và dùng đúng đường YouTube của panel, không thêm permission hay outbound path. Mọi control dùng chung hook/storage với side panel.
- **Kiểu giao diện:** `themeStyle` (`comic` mặc định / `studio` / `notebook` / `editorial` / `cassette`) độc lập với `theme` sáng-tối. Mỗi skin chỉ override token và một số utility (typography, border, shadow, radius, nền), không fork component. `data-theme-style` trên `<html>` (panel) hoặc wrapper trong Shadow DOM (card trên trang); `theme-init.js` đọc mirror `localStorage` trước paint. Giá trị `minimal` cũ tự chuyển `studio`.
- **Tab Phụ đề (v1.17):** master + placement chuyển từ tab Học sang đây; Học chỉ còn tự cuộn. Preview khởi tạo theo placement hiện tại và đi theo toggle đến khi người học tự chọn surface; preview thanh dưới theo theme Sáng/Tối của Cài đặt. Điều khiển style và rules auto/custom ở §20.1. Style ghi debounce ~150ms và flush khi đóng Cài đặt, panel ẩn (`pagehide`/`visibilitychange`) hoặc unmount; click thắng lần đọc index chậm.
- **Tra từ trong panel:** bôi đen text tiếng Anh trong danh sách câu, và trong đáp án Nghe chép đã mở (§19). Selection phải bắt đầu trong `[data-lookup-text]`; timestamp, trạng thái và bản dịch VI không phải vùng tra. Click đúp một từ là trigger tuỳ chọn; khi bật, click chọn câu trễ ~220ms để riff không phát trước khi card mở. Row là `div role="button"` có nút **Phát** riêng; click row hoặc nút đều phát/chọn câu, drag chọn chữ không phát.
- **Tra từ trên trang:** content script riêng (`lookup.content.tsx`, `matches: <all_urls>`) dựng card trong Shadow DOM để không đụng CSS/JS của trang. Cùng trigger, card và API với panel; bỏ qua selection trong input/textarea/contenteditable; selection bắt đầu trong card mở card con (xem §17), không đóng card. `lookupPage` mặc định bật; tắt trong Cài đặt thì content script không mount UI. Host permission của API vẫn hẹp; quyền đọc mọi trang đến từ `content_scripts.matches` và hiện cảnh báo khi cài. Card pin token `--spacing`/`--text-*`/`--radius` về baseline 16px trên wrapper Shadow DOM, vì `rem` vẫn tính theo `<html>` của trang host (YouTube dùng 10px).
- **Cầu nối content script:** `chrome.storage.local` bị giới hạn `TRUSTED_CONTEXTS`, nên background đọc `Index.settings` và gửi slice lookup/theme + translation source qua runtime message; content script không đọc storage trực tiếp. Background nhận `LOOKUP_DICTIONARY` (fetch hộ vì CSP `connect-src` của trang) và `LOOKUP_AI_GLOSS` (key không rời storage); on-device chạy trong content script vì `Translator` là window API. Background không giữ cache bền; cache session nằm ở phía gọi (panel/content script).
- **Card:** neo theo `Range.getBoundingClientRect()`, ưu tiên dưới vùng chọn, đổi lên trên khi thiếu chỗ; tối đa ~340px, cuộn trong card. Từ đơn hiện nghĩa VI, phiên âm, definition + ví dụ (tối đa 3 nghĩa, 2 definition/mỗi nghĩa) và nút nghe phát âm bằng TTS trên máy; cụm từ chỉ hiện nghĩa VI nhưng vẫn nghe được cả cụm. Không dùng audio CDN của dictionary (URL hiện trả 404). Card có ô nhập query tại chỗ; sửa + Enter thay query card đó, cắt card con, giữ card cha. Đóng bằng X (đóng card đó + con), click ra ngoài, scroll ngoài, Escape (đóng card trên cùng; còn card gốc thì đóng cả), đổi video hoặc đổi mode.
- **Nguồn (v1.26, #93):** `api.dictionaryapi.dev` chỉ cho definition/phát âm của từ đơn. Nghĩa VI lấy theo thứ tự: **AI tường minh** (`translationSource === 'ai'`, Dịch bật) → **AI khi `auto` + Ưu tiên AI** → **on-device nếu `Translator.availability()` đúng `available`** → chỉ definition + hint. Explicit AI lỗi/thiếu key không fallback im lặng; `auto` + Ưu tiên AI fallback on-device kèm hint nguồn. Lookup không tự tải gói, không gọi AI khi chưa bật ưu tiên/nguồn AI. Panel fetch dictionary và gọi AI trực tiếp; card trên trang nhờ background fetch dictionary/AI hộ, còn on-device chạy trong content script. Cache session 1 giờ theo text + gloss plan + provider/model; kết quả không có bản dịch không được cache để thêm key/gói xong là thử lại được. Dictionary lỗi vẫn giữ nghĩa VI; gloss lỗi vẫn giữ definition; cả hai lỗi → card lỗi + Thử lại. Card ghi nguồn gloss (**AI** / **On-device**) và hint hành động khi không có.
- **Chuẩn hoá:** gộp whitespace, bỏ dấu câu bao ngoài, giới hạn 80 ký tự; từ đơn cho phép apostrophe/hyphen. Không tra chuỗi rỗng/quá dài. Card trên trang đóng khi click ngoài, scroll, Escape hoặc navigation (`popstate`/`yt-navigate-finish`).
- **Riêng tư:** có ba đường text ra ngoài, đều opt-in và có disclosure. Tra từ chỉ gửi chữ đã chọn tới `dictionaryapi.dev`; nghĩa VI chạy on-device (local) hoặc qua provider AI khi nguồn AI/Ưu tiên AI bật, bật/tắt trong Cài đặt; bật tra trên mọi trang nghĩa là chữ bôi đen ở bất kỳ trang nào cũng có thể được gửi khi người học chủ động tra, tắt toggle thì content script không mount UI. Bản dịch AI chỉ gửi text của riff (panel) hoặc câu đang hiện trên thanh phụ đề, kèm câu EN ngay trước làm ngữ cảnh và tối đa 3 câu kế tiếp được dịch trước trong một batch (thanh phụ đề, qua background), hoặc text đã chọn khi lookup dùng AI, tới provider BYOK; `/btw` chỉ gửi câu hỏi + ngữ cảnh người học chọn + system prompt tuỳ chỉnh (nếu có) khi toggle bật, chat chỉ giữ trong phiên panel; key và prompt lưu local, không sync, không log. Bản dịch on-device/YouTube và phát âm vẫn local.
- **Không làm trong v1.6:** lưu từ/cụm vào vocab list, Alt+click, options page, từ điển offline, đồng bộ setting giữa nhiều cửa sổ; provider AI khác trong UI, streaming token, sync key/cache.

## 17. Tra từ nhập tay + lồng nhau (v1.7, issue #39)

Một **lookup stack** là chuỗi card cùng một nhánh: card gốc từ ô nhập tay hoặc selection ngoài card, rồi card con khi người học bôi đen/click đúp trong card trước. Tối đa **3 card** (gốc + 2 con); quá 3 thì query mới thay card trên cùng. Stack chỉ sống trong session panel/card, không lưu storage.

- **Panel:** ô nhập cố định ngay dưới header, trên vùng transcript; hiện khi `lookupEnabled` hoặc `aiBtwEnabled` (ẩn hoàn toàn ở Nghe chép, §19); placeholder “Tra từ hoặc cụm…” / “Tra từ… hoặc /btw để hỏi AI” / “Gõ /btw để hỏi AI…” theo trạng thái; Enter hoặc nút search để tra. Submit thay toàn bộ stack bằng card gốc neo vào ô nhập và fetch ngay, kể cả khi `lookupAutoOpen` tắt; `/btw` mở chat hỏi AI (drawer/dialog, §18) thay vì tạo card. Khi mở card con, card cha **vẫn nằm dưới** và card con đè lên (lệch 12px/lớp, z-index tăng dần); không có nút back, X đóng card hiện tại và các card con, card cha lộ ra nguyên kết quả.
- **Page:** không có ô nhập cố định; card con neo vào vùng chọn trong card cha, lệch 12px/lớp, z-index tăng dần, clamp trong viewport; card cha vẫn thấy. Quá 3 card thì thay query card trên cùng thay vì mở thêm.
- **Sửa query tại card:** input hiển thị query hiện tại; sửa + Enter thay query card đó, đóng toàn bộ card con, giữ card cha, fetch ngay. Query trùng card hiện tại hoặc rỗng bị bỏ qua; giới hạn `MAX_LOOKUP_LENGTH`.
- **Trigger lồng nhau:** dùng lại `lookupSelection` (bôi đen) và `lookupDoubleClick` (click đúp); không thêm single-click. Card con vẫn theo `lookupAutoOpen`: tắt thì hiện nút preview “Tra …”, bấm mới fetch. Hai trigger đều tắt thì chỉ còn đường sửa query trong card.
- **Đóng:** click ngoài card, scroll ngoài card, đổi video/navigation đóng cả stack. Escape đóng card trên cùng; nếu chỉ còn card gốc thì đóng cả. Click hoặc bôi đen bên trong card không tự đóng. Selection vắt qua ranh giới card hoặc bắt đầu trong input/textarea/contenteditable bị bỏ qua.
- **Async:** mỗi request có generation; kết quả chỉ settle card còn tồn tại và đúng generation, nên request cũ không mở lại card đã đóng hay ghi đè query mới.
- **Code:** `lib/lookup-stack.ts` là reducer thuần (`root`, `push`, `replace`, `start`, `ready`, `error`, `back`, `close`, `closeAll`) với max 3; `useTextLookup` sở hữu DOM listener, phân loại selection ngoài card → root / trong card → con, fetch và generation. `LookupStack` render toàn chuỗi ở cả panel và page. `PanelLookupInput` lấy anchor từ rect của ô nhập. Page/panel khác nhau ở root scope (panel chỉ nhận text trong `[data-lookup-text]`), không fork state machine.
- **Shadow DOM:** card trên trang nằm trong shadow root; `window.getSelection()` trả selection collapsed/range rỗng khi bôi đen trong card. Đọc selection bằng `ShadowRoot.getSelection()` (Chromium) khi pointer down/up cùng một card; nếu thiếu API này thì fallback `window.getSelection()` và selection trong card không mở được. `data-lookup-card-id` + composed path xác định card nguồn, nên click/scroll trong card không đóng stack.
- **Không đổi:** API, cache session, privacy, quyền, storage, translation/drill; không thêm AI lookup, vocab hay history.
- **Không làm trong v1.7:** lưu lịch sử tra, ghim card, kéo thả card, tra nhiều nhánh song song.

## 18. `/btw` chat nối tiếp theo video (v1.8–v1.9, issues #41 + #42 + #44)

- **Toggle:** `aiBtwEnabled` trong **Cài đặt → AI**, mặc định tắt; dùng chung provider/key/model/effort với bản dịch AI. Bật mới nhận lệnh `/btw`; tắt thì text đi đường tra từ bình thường. Tắt toggle khi chat đang mở thì đóng chat.
- **System prompt:** ô trong **Cài đặt → AI**, mặc định `BTW_SYSTEM_PROMPT`, tối đa 4.000 ký tự, có **Lưu** + **Khôi phục mặc định**; để trống = mặc định. Giá trị lưu ở `Settings.aiBtwSystemPrompt` (local, không sync) và được gửi làm system message đầu mỗi request. Prompt đóng băng ở lượt gửi đầu của mỗi cuộc chat; sửa setting không đổi chat đã có câu trả lời, **Cuộc trò chuyện mới** mới nhận prompt mới. Lượt gửi lỗi hoặc bị huỷ trước câu trả lời không khoá prompt — lần gửi lại dùng setting hiện tại. Không áp dụng cho bản dịch.
- **Entry point:** ô nhập panel hiện khi `lookupEnabled || aiBtwEnabled` (trừ Nghe chép, §19). `/btw` hoặc `/btw <câu hỏi>` (không phân biệt hoa thường) mở chat — bottom drawer ở panel hẹp (dưới 768px), dialog ở panel rộng; câu hỏi điền sẵn vào ô nhập, `/btw` một mình giữ câu đang gõ nếu có; `/btwfoo` không phải lệnh. Tắt tra từ nhưng bật `/btw` thì submit thường bị bỏ.
- **Phạm vi:** chat gắn với `videoId`, sống trong bộ nhớ panel (Map LRU tối đa 10 video gần nhất). Đóng chat hoặc chuyển video rồi quay lại vẫn còn tin nhắn và câu đang gõ; đóng panel/reload mất. Không ghi storage, không thành lịch sử vĩnh viễn; mỗi video một cuộc chat, không chạy song song nhiều chat.
- **Ngữ cảnh:** **Không** (mặc định, chỉ câu hỏi), **Câu này** (title/channel + câu đang học, đóng băng lúc mở chat, kèm mốc thời gian), **Cả video** (title/channel + transcript join, cắt còn 12.000 ký tự kèm ghi chú). Chọn một lần cho cả cuộc chat; khoá sau câu trả lời đầu tiên và hiện badge; **Cuộc trò chuyện mới** mở lại chip và chụp câu hiện tại. Chip disable khi thiếu câu/transcript. Context block dựng một lần ở lượt gửi đầu và gửi kèm mọi request; các lượt sau chỉ gửi lịch sử + câu mới.
- **Lịch sử:** tối đa 12 lượt (24 message) gần nhất mỗi chat; cắt cặp cũ nhất khi vượt. Context block không bị cắt nên model vẫn giữ ngữ cảnh video.
- **Request:** `complete` của adapter với system prompt mặc định hoặc tuỳ chỉnh + text thuần; câu hỏi tối đa 2.000 ký tự. Chưa có key → `not-configured`, không gọi mạng. Request bị abort khi **Dừng**, **Cuộc trò chuyện mới**, đổi video hoặc unmount; đóng chat **không** abort — câu trả lời vẫn vào chat của video đó. Đổi video khi đang chờ: abort, đóng chat, chat cũ giữ câu hỏi trong ô nhập; response cũ bị bỏ.
- **Trả lời:** bong bóng **Bạn** phải / **AI** trái, vùng chat cuộn được và tự xuống cuối; Enter gửi, Shift+Enter xuống dòng, tôn trọng IME tiếng Việt; đang chờ có “Đang trả lời…” + **Dừng**. Lỗi trả câu hỏi về ô nhập + **Thử lại**, không thêm lượt lỗi vào lịch sử; lỗi map qua `aiFailureCopy` (riêng `not-configured` nhắc Cài đặt → AI).
- **Không lưu:** không ghi câu hỏi/trả lời vào storage, không cache, không markdown/streaming, không đụng lookup stack/cache bản dịch/drill.

## 19. Nghe chép — dictation (v1.10, issues #46–#52)

**Mode và capability.** **Nghe chép** là chế độ dùng panel thứ ba, không phải drill: không ghi âm, không rating, không chạy drill loop, không mở transport/manual A/B/take review. `lib/modes.ts` thêm `dictation` vào `PRACTICE_MODES` theo thứ tự picker **Xem / Luyện / Nghe chép**; `PRACTICE_MODE_CAPABILITIES.dictation` có `label`/`badge` là **Nghe chép**, `hint` “Nghe một câu rồi gõ lại”, `drill: false`, `continuousPlayback: false`, `dictation: true`. UI đọc capability, không đọc chuỗi mode. `Settings.practiceMode` nhận `dictation` qua zod enum; preference persist, mặc định vẫn `watch`. Rời mode: huỷ playback đang chờ/đang chạy, gửi `STOP`, đóng lookup/`/btw`/manual; Xem nhận rate 1, Luyện nhận lại rate đã lưu — rate 0.75x/1x của Nghe chép không bao giờ ghi vào rate Luyện. Quay lại mode resume phiên của video; mở lại panel tạo phiên mới vì không có storage.

**Hàng đợi và phiên.** Mỗi video có một **phiên nghe chép** trong bộ nhớ panel: câu hiện tại, rate local, toggle từ thừa đầu/cuối, draft và entry của từng câu. Map phiên là LRU tối đa **10 video** (dùng chung `lib/lru.ts` với `/btw`), key theo `videoId`; không ghi `chrome.storage.local`, không thêm field vào `Progress`/`VideoRecord`, mất khi đóng/reload panel. Vào mode khi chưa có phiên: bắt đầu ở câu đang phát (fallback câu đang chọn), không có thì câu đầu. Queue chạy tuần tự cả video; **Câu trước**/**Câu sau** không wrap; bấm row = chọn câu + phát một lượt; **Bỏ qua** đánh dấu `skipped` rồi sang câu kế (ở câu cuối thì ở lại). `skipped` **không phải done**, không tính accuracy, và không đè entry checked/revealed đã có. Đổi video mở phiên riêng; quay lại video cũ trong LRU 10 vẫn còn phiên; chuyển qua Xem/Luyện rồi quay lại giữ nguyên câu, draft và kết quả.

**Hàng đợi ẩn chữ.** Ở Nghe chép, list là **hàng đợi concealed**: mỗi row chỉ hiện số câu, timestamp, trạng thái (`Đã kiểm tra` / `Đã xem` / `Bỏ qua`) và `Hiện tại`; không English, không bản dịch, không riff progress, không nút Phát, không lookup hook. `aria-label` dựng từ `dictationRowLabel` nên cũng chỉ có số câu, khoảng thời gian và trạng thái — không đọc chữ hay bản dịch. Đáp án chỉ xuất hiện trong card sau khi kiểm tra hoặc xem.

**Playback.** Một câu phát đúng **một lượt** qua `playRangeOnce` (kèm rate override) và `stopRiff`; không loop, không tự chuyển câu. Tự phát một lượt khi vào câu, vào/resume mode, Câu trước/Câu sau/Bỏ qua, bấm row, **Thử lại** và **Làm lại từ đầu**. Câu đã checked/revealed chỉ phát khi người học chủ động điều hướng tới (row/Câu trước/Câu sau/Bỏ qua); effect resume/ad/visibility không phát lại câu đã trả lời — **Phát lại** và **Ctrl/Cmd+Enter** là đường tường minh, kể cả khi đã trả lời. Recap cuối queue không tự phát. Tốc độ **0.75x/1x** local trong phiên, áp cho audio đang chạy và lượt kế; rate Luyện đã lưu không đổi. Kiểm tra/xem đáp án dừng lượt đang phát. Ad: dừng và retry khi ad hết. Tab/panel ẩn: dừng lượt đang chạy; khi hiện lại hoặc tab YouTube được kích hoạt, chỉ lần phát **chưa start được** (autoplay bị chặn/đang pending) mới retry — lượt đã start rồi bị dừng vì ẩn tab không tự chạy lại. Autoplay bị chặn thì giữ pending và retry theo visibility/tab. Không mở micro, không chạy recorder.

**Nhập và kiểm tra.** Card nhập nằm trong **footer cố định** của panel, ngoài vùng cuộn; hàng đợi concealed cuộn phía trên và tự căn giữa câu hiện tại mà không kéo card đi. Card tự cuộn bên trong khi panel thấp (tối đa 60vh). Người học gõ **cả câu** vào một textarea; draft được giữ theo từng câu khi điều hướng. Trước khi kiểm tra chỉ hiện số từ cần chép và hint “Enter để kiểm tra”, không gợi ý chữ đầu/ô trống. **Enter** kiểm tra khi đang gõ; input rỗng hoặc chỉ có dấu câu là no-op, không đánh dấu câu. Enter lúc IME đang ghép (`isComposing`/keyCode 229) không bao giờ kiểm tra hay phát lại. **Ctrl/Cmd+Enter** phát lại mà không rời input. Sau khi checked/revealed, textarea readOnly và không kiểm tra lại cho tới **Thử lại**; khi đã trả lời, Enter đi tiếp nếu có câu kế.

**Chấm và diff.** Chuẩn hoá NFKC, lowercase, gộp whitespace, bỏ dấu câu bao ngoài, bỏ apostrophe trong từ (`can't` → `cant`), tách hyphen/dash thành khoảng trắng; align theo **word-level LCS**. Từ gốc không khớp được phân loại `correct` / `missing` / `wrong` / `near`; các cặp substitution trong mỗi LCS gap được ghép theo vị trí để một từ sai không bị tính đúp thành thiếu + thừa; từ gõ dư không có cặp là `extras`. **Gần đúng** = từ gốc chuẩn hoá dài **≥ 4 ký tự** và edit distance đúng **1**; được highlight nhưng **không tính là đúng**. UI hiện `Đúng X/Y từ`, `N gần đúng`, `N thiếu`, `N sai`; `Y` là tổng số từ gốc. Không có gate 100%, không auto-advance, không streak/combo, không chấm phát âm.

**Từ thừa đầu/cuối (follow-up #52).** Card có toggle **Bỏ qua từ thừa đầu/cuối**, mặc định **bật** cho phiên mới, per-video, chỉ trong bộ nhớ panel. Khi bật, sau khi ghép substitution, các từ gõ dư ở **gap đầu** (trước từ khớp đầu tiên) và **gap cuối** (sau từ khớp cuối cùng) — điển hình do audio lọt sang câu bên cạnh — vào `ignoredExtras`: hiện dòng muted **Ngoài câu (bỏ qua)**, không vào `extras`, `Đúng X/Y`, near/missing/wrong hay summary. Từ thừa **giữa câu** luôn strict, hiện đỏ/gạch ở dòng `Bạn chép:`. Tắt toggle = diff strict như cũ. Input không khớp từ nào chỉ có một gap; các cặp substitution được ghép trước, phần dư còn lại là edge. Toggle ẩn sau khi checked/revealed và chỉ mở lại bằng **Thử lại** (giữ giá trị hiện tại); **Làm lại từ đầu** tạo phiên mới nên bật lại.

**Xem đáp án, Thử lại, Bỏ qua.** **Xem đáp án** dùng được khi câu chưa checked/revealed, kể cả câu vừa `skipped`. Reveal giữ draft: draft không rỗng nhận cùng diff nhưng **không có dòng accuracy**; draft rỗng hiện đáp án trơn. Ghi chú “Đã xem đáp án — không tính điểm.”; câu revealed bị loại khỏi accuracy và khoá kiểm tra. Check và reveal không ghi đè lên nhau. **Thử lại** xoá entry + draft, phát lại một lượt và mở lại kiểm tra (toggle từ thừa hiện lại theo giá trị phiên). **Bỏ qua** giữ nguyên entry checked/revealed nếu có, chỉ chuyển câu.

**Dịch, tra từ và AI.** Chừng nào câu chưa checked/revealed, toàn bộ chữ, diff và bản dịch bị ẩn; chỉ câu đã `exposed` mới được dịch (cả active lẫn row translation bị suppress khi ẩn) và mới bật selection lookup. Hàng đợi không bao giờ được dịch. Vùng đáp án trong card mang `data-lookup-scope`/`data-lookup-text`; dòng từ thừa, `Ngoài câu (bỏ qua)` và bản dịch không mang hook. Ô tra từ cố định và `/btw` **không xuất hiện trong suốt mode**; `/btw` vẫn dùng ở Xem/Luyện. Bản dịch AI theo đúng opt-in/privacy hiện có và chỉ nhận text của câu đã mở; draft và kết quả Nghe chép không được lưu hay gửi đi. Không thêm đường text ra ngoài thứ tư.

**Tổng kết.** Khi **mọi câu hiện tại** đều có entry (checked/revealed/skipped), summary hiện ở **cuối vùng cuộn của hàng đợi**, ngay trên card nhập cố định — card cuối không bị thay, nên diff cuối và **Thử lại** vẫn dùng được. Recap: `Đã chép X/Y` (attempted/total), `Đúng A/B từ`, `gần đúng`, `đã xem`, `bỏ qua`; `attempted = checked + revealed`; accuracy và near chỉ cộng từ checked; revealed/skipped đứng riêng và bị loại khỏi accuracy. Entry của segment không còn trong transcript bị bỏ qua. **Làm lại từ đầu** tạo phiên mới ở câu đầu, rate 1, toggle từ thừa bật, và phát một lượt.

**Empty state.** Video không có transcript giữ nguyên Nghe chép và hiện **“Nghe chép cần phụ đề”** với mô tả + nút **Chuyển sang Luyện** (manual A/B). Không bao giờ để panel trống hoặc tự đổi mode.

**Pattern tham khảo.** Từ các app dictation (Yabla Scribe, eJOY, Speechling, DailyDictation) giữ lại: ẩn đáp án, nghe–gõ từng câu, phản hồi word-level, xem đáp án/thử lại, queue một lượt. Cố ý không bê: account/cloud, lưu lịch sử từng câu, gate 100%, streak/combo/leaderboard, chấm phát âm hay AI grading.

**Không làm ở v1.10:** lưu kết quả/lịch sử, giữ phiên qua lần đóng panel, gate 100% hoặc auto-advance, streak/combo, chấm phát âm/AI grading, shadowing, persist rate theo từng câu, thêm đường text ra ngoài.

**Code:** `lib/dictation.ts` là engine + session thuần (tokenize, LCS, check/diff, reveal/retry/skip, summary, edge extras, LRU 10 qua `lib/lru.ts`); `features/dictation/hooks/useDictation.ts` sở hữu phiên, auto-play và rate; `features/dictation/components/{DictationCard,DictationSummary,DictationEmptyState}.tsx`; `SegmentList` có nhánh `concealed`; `lib/modes.ts` giữ capability. Test: `tests/lib/dictation.test.ts`, `tests/lib/lru.test.ts`, `tests/lib/modes.test.ts`.

## 20. Thanh phụ đề trên trang (v1.12; placement + style v1.17)

**Mục đích.** Một strip **đọc-only** trên watch page để người học thấy câu đang phát mà không phải liếc sang panel. Mặc định là **row full-width ngay dưới player** như v1.12; bật **Phụ đề trong video** thì thành overlay trong player ở vị trí caption YouTube. v1.16 từng đặt overlay làm mặc định; v1.17 đổi **current default** về row cho profile mới/thiếu setting, còn overlay là opt-in (profile v1.16 đã lưu `true` được giữ nguyên). Đây là strip đọc-only duy nhất trên trang YouTube; panel in-page (§21) là surface điều khiển riêng, còn mọi thao tác vẫn nằm trong panel. Thanh chạy độc lập: đóng panel không remove nó.

**Host và vị trí.** Content script riêng `entrypoints/page-subtitle.content.tsx`, `matches: *://*.youtube.com/*`, `runAt: document_idle`, `cssInjectionMode: 'ui'`; chỉ hoạt động khi `location.pathname === '/watch'` (Shorts/mobile inert). Host Shadow DOM có hai nhà, chỉ dùng id `#movie_player`/`#below`, không bind class layout:

- `pageSubtitleInVideo = false` (mặc định cho profile mới/thiếu field): host là **first child của `#below`** — row dưới player, trên tiêu đề/metadata, như v1.12.
- `pageSubtitleInVideo = true` (opt-in; hoặc profile v1.16 đã lưu `true`): host là con của `#movie_player`, absolute full-width, canh giữa, cách đáy **64px**, z 60 (trên chrome 59, dưới settings menu 2300). Vì host nằm trong player nên fullscreen tự hiện.

Script mount thủ công (không dùng `autoMount`) và một keep-alive 1s đặt `data-riff-page-subtitle-placement` rồi reparent nếu YouTube xoá/di chuyển host; đổi setting reparent ngay. `#movie_player`/`#below` chưa có thì start retry 2s. Đi từ trang chủ sang watch bằng SPA không reload document, nên script match toàn bộ YouTube và bắt đầu bằng `yt-navigate-finish`/poll; rời watch thì stop/remove.

**Nguồn dữ liệu.** Content script độc lập với side panel. Nó xin `GET_PAGE_SUBTITLE_SETTINGS` (enabled, `inVideo`, `practiceMode`, `theme`/`themeStyle`, `translationEnabled`/`translationSource`/`preferVietnameseCaptions`/`preferAiOverOnDevice`, v1.17 `style`, lookup slice) từ background; background broadcast `PAGE_SUBTITLE_SETTINGS_CHANGED` mỗi khi index đổi. Transcript lấy qua `PAGE_SUBTITLE_TRANSCRIPT` → background route `FETCH_TRANSCRIPT` tới `sender.tab`, giữ Android fallback; kết quả cache trong bộ nhớ content script theo video. Script đọc `#movie_player video` mỗi 250ms, dùng `playingSegmentId`; ads (`ad-showing`/`ad-interrupting`), không caption hoặc không có câu → ẩn. Đổi video SPA → clear + fetch lại, không sót câu cũ. Không fetch khi ad đang giữ player; khi ad hết, lần tick kế tiếp tải lại ngay.

**Retry.** Lỗi tải EN tạm thời (`empty-track`, `parse-failed`, `fetch-failed`, reply lỗi/không có reply) được thử lại với backoff 1s → 30s cho tới khi video đổi; `no-captions` chỉ final khi không có ad, `no-video` cũng được thử lại vì player có thể chưa mount sau SPA, còn `blocked`/`login-required`/`live-unsupported`/`not-translatable` dừng hẳn. Trong khi ad, lỗi không tính vào backoff: ad hết là một lượt tải sạch. Fetch VI lỗi tạm thời được nhớ rỗng kèm backoff 5s → 60s và tự thử lại cho câu đang hiện; lỗi dứt khoát của nguồn mới bỏ hẳn. Đổi video xoá cả backoff EN lẫn VI; đổi nguồn dịch hoặc đổi ưu tiên VI xoá riêng backoff VI (transcript EN không phụ thuộc hai setting này). Đóng panel không ảnh hưởng.

**Nội dung và dịch.** EN luôn hiện; VI chỉ khi `translationEnabled` và nguồn trả kết quả:

- **YouTube:** nếu `preferVietnameseCaptions` bật và có track VI, fetch track VI trước (manual trước, ASR sau); không có hoặc tải lỗi mới fetch cue `tlang=vi` trên track EN. Cả hai đều map bằng `translationForRange`.
- **On-device:** `Translator` API trong trang nếu `available`; không tự tải gói, không có gói thì chỉ EN.
- **AI:** gửi `PAGE_SUBTITLE_TRANSLATE_AI { videoId, text, context }` tới background; context là câu EN ngay trước (rỗng ở đầu transcript) và chỉ dùng làm ngữ cảnh. Khi nguồn AI bật, thanh dịch câu đang hiện bằng một request riêng rồi gửi **một** `PAGE_SUBTITLE_TRANSLATE_AI_BATCH` cho tối đa 3 câu kế tiếp (500ms sau khi câu đổi), mỗi câu mang câu trước làm context; response là JSON array đúng thứ tự, sai/thiếu thì fallback từng câu qua đường single. Background đọc key/provider/model/effort một lần, chỉ gọi provider cho dòng thiếu cache, ghi từng dòng và flush một lần. Chuỗi dừng khi đổi video/nguồn/tắt dịch hoặc một câu lỗi; không gửi full transcript/title/channel. Key không rời storage, không log. Nguồn AI tường minh lỗi/không key → chỉ EN, không fallback ngầm; `Tự động` + **Ưu tiên AI trong Tự động** chuyển sang `tlang=vi` rồi on-device (nếu available) và chỉ prefetch AI cho các câu chưa được track VI có sẵn phủ.
- **Tự động:** mặc định YouTube trước (track VI có sẵn nếu bật ưu tiên, ngược lại `tlang=vi`); YouTube lỗi hoặc thiếu cue mới fallback on-device nếu `available`; không tự tải gói, AI không được chọn tự động khi toggle tắt. Bật **Ưu tiên AI trong Tự động** thì thứ tự là track VI có sẵn → AI (qua background) → `tlang=vi` → on-device; AI lỗi/không key chuyển bước, không tự tải gói; prefetch AI chỉ cho các câu chưa được track VI có sẵn phủ.

Không hiện trạng thái/lỗi dịch trên bar; đổi câu nhanh khi seek được debounce 250ms trước khi gọi dịch.

**Tra từ.** Bôi đen hoặc click đúp (theo `lookupSelection`/`lookupDoubleClick`) trong dòng EN mở card tra từ ngay trong Shadow DOM của bar, dùng cùng `PageLookupOverlay`/`LookupStack`: dictionary và AI gloss đi qua background (`LOOKUP_DICTIONARY`/`LOOKUP_AI_GLOSS`), on-device chạy ngay trong content script. Chỉ dòng EN mang `data-lookup-text`; dòng VI/card chrome không kích hoạt. Ở overlay, host/bar để `pointer-events: none`, chỉ dòng EN nhận chuột để bôi đen; dòng VI và vùng trống click xuyên qua play/pause, còn card tra từ tự bật pointer-events. Page-wide lookup bỏ qua gesture trong bar (`data-riff-page-subtitle`) để không mở card trùng. Card tra từ được đưa vào top layer bằng Popover API khi mở (re-show khi vào fullscreen), nên không bị thanh điều khiển hay block nào của player/trang che; fallback `z-index` tối đa nếu trình duyệt không hỗ trợ top layer. Không click-to-seek, không điều khiển player.

**Mode.** Xem/Luyện: câu theo player clock (khi riff đang phát là câu của riff). Nghe chép: tắt hẳn vì mode ẩn đáp án. Manual A/B: vẫn hiện câu theo clock nếu có; không transcript/không caption: ẩn.

**Theme và layout.** **Row dưới (mặc định):** bám theme sáng/tối của YouTube — attribute `dark` trên `<html>` qua `MutationObserver`; từ v1.17 resolver nhận theme đã resolve và trả màu cụ thể (EN `#0f0f0f`/`#f1f1f1`, VI `#606060`/`#aaaaaa`, nền `#ffffff`/`#0f0f0f`), chỉ viền dùng `--yt-spec-10-percent-layer` với fallback theo `data-theme`; font Roboto/YouTube Sans; full-width row trong `#below`, EN 18px/VI 14px, viền dưới 1px. **Overlay (khi bật):** chữ EN/VI trắng, bóng đen mềm nhiều lớp bằng `text-shadow`, không nền/không viền; EN `clamp(18px, 1.65vw, 28px)`, VI `clamp(14px, 1.2vw, 20px)`, bar full-width padding 7%, text wrap. Chữ không theo theme YouTube; card tra từ vẫn dùng token/skin của extension (import `app/sidepanel/style.css`). Fullscreen: overlay hiện; row dưới ẩn vì host ngoài player. Từ v1.17 các giá trị trên là **auto defaults**; style EN/VI + nền có thể override cả hai surface (§20.1).

**Cài đặt.** `Settings.pageSubtitle` mặc định `true`; toggle **Phụ đề trên trang** nằm trong **Cài đặt → Phụ đề** (v1.17 chuyển từ tab Học). `Settings.pageSubtitleInVideo` mặc định `false` cho profile mới/thiếu field; toggle con **Phụ đề trong video** chỉ hiện khi master bật và bật overlay làm opt-in; giá trị `true` đã lưu từ v1.16 không bị migration lật. Tắt/bật → broadcast → content script remove hoặc reparent ngay cả khi panel đóng. Style EN/VI + nền cũng nằm trong tab này (§20.1). Không cần mở panel để bar chạy; panel chỉ là nơi đổi setting. Toggle **Ưu tiên phụ đề VI có sẵn** nằm ở **Cài đặt → Bản dịch** và áp dụng cho cả bar.

### 20.1. Style phụ đề (v1.17; edge v1.23)

**Shape và phạm vi.** `Settings.pageSubtitleStyle` là **một style toàn cục**, không theo video: `en`/`vi` line style + `background` dùng chung cho overlay và row. Mỗi line giữ `fontFamily` (`youtube`/`nunito`/`bangers`/`serif`/`mono`), `fontWeight` 300–900, `italic`, `color` (`auto` hoặc `#rrggbb`), `sizePercent` 75–160, `edge` (`auto`/`none`/`drop-shadow`/`raised`/`depressed`/`outline`) và `shadow` (`auto` hoặc 0–100, độ đậm viền). Background giữ `mode` (`auto`/`custom`), `color` (`#rrggbb`) và `opacity` 0–100. Không có style per-video/per-channel; không thêm permission hay đường text ra ngoài.

**Defaults (pixel-equivalent v1.16; edge v1.23).** Font YouTube/Roboto; weight EN 500 / VI 400; italic tắt; màu auto; size 100%; edge auto; shadow auto; background auto. Auto trên overlay: text trắng, edge **Drop Shadow** kiểu YouTube ở intensity 60, bar trong suốt. Auto trên row: EN `text-primary`, VI `text-secondary`, edge **None**, nền YouTube base, viền dưới 1px 10%-layer. Background custom mặc định đen 60% trước khi người học đổi. Profile cũ thiếu `edge` nhận `auto`; row mặc định vẫn phẳng, overlay đổi sang Drop Shadow. Row đã tuỳ chỉnh riêng độ đậm từ trước sẽ không còn viền cho tới khi chọn một kiểu viền.

**Điều khiển.** Font preset **YouTube (Roboto) / Nunito / Bangers / Serif / Mono**; weight 300–900; italic; màu auto/custom + color picker + ô hex; size 75–160%; **Kiểu viền** select **Tự động / Không / Đổ bóng / Nổi / Chìm / Viền** cho từng line; **Độ đậm viền** auto/custom + 0–100 (luôn màu đen), chỉ hiện khi edge resolve khác `none`; auto = 60 khi edge cụ thể, còn theo surface khi edge auto; background auto/custom + color + opacity 0–100. Chọn một kiểu viền cụ thể tự seed intensity 60 nếu đang auto, để row và overlay cùng thấy viền; `Không`/`Tự động` giữ intensity đã lưu cho lần đổi sau. Custom áp cho **cả hai** surface. Khi background là custom, màu chữ đang auto resolve thành **trắng trên cả hai**; row bỏ viền dưới; màu chữ người học đã chọn vẫn thắng. Bangers chỉ có face 400 thật, các weight khác do trình duyệt tổng hợp — UI hiện hint khi chọn. `font-synthesis: weight style` chỉ bật trên hai dòng để italic/weight tổng hợp hoạt động.

**Resolver.** `lib/page-subtitle-style.ts` là module thuần: nhận style + surface (`in-video`/`below`) + theme YouTube đã resolve (`light`/`dark`), trả màu/font/weight/style/size scale/edge/text-shadow/background/border. `sizePercent` nhân với base responsive của từng surface (overlay dùng clamp, row 18px/14px). `edge` auto resolve **Drop Shadow** trên overlay và **None** trên row; chọn cụ thể thì thắng trên cả hai. Mỗi edge là chồng lớp `text-shadow` đen với geometry `em` (scale theo cỡ chữ): Drop Shadow lệch xuống mềm, Raised lệch xuống đặc, Depressed lệch lên, Outline bốn hướng; intensity 0 hoặc edge `none` = không viền, 1–100 scale alpha quanh baseline 60. Hex + opacity đổi thành `rgba()`. Content script và preview dùng chung resolver + CSS variables nên không drift.

**Preview.** Tab **Phụ đề** có switch **Trong video / Dưới video**; preview khởi tạo theo placement hiện tại và đi theo toggle placement đến khi người học tự bấm chọn surface, sau đó lựa chọn tay thắng. Preview thanh dưới theo theme Sáng/Tối đang dùng trong Cài đặt; preview dùng base size đại diện (không theo viewport panel) để phần trăm có nghĩa. Preview cập nhật ngay theo state panel, không chờ storage.

**Lưu và reset.** Panel giữ style local để preview tức thì; ghi storage debounce ~150ms và flush khi đóng Cài đặt, panel ẩn (`pagehide`/`visibilitychange`) hoặc unmount. Lần đọc index chậm không đè thay đổi người học vừa bấm. Mọi lần ghi là **full style**; zod default từng field nested nên index cũ/partial nhận defaults, guard/equality broadcast so sánh cả object. **Khôi phục mặc định** từng dòng chỉ reset dòng đó; **Khôi phục tất cả** reset cả hai dòng + background. Cả hai **không** đổi master/placement.

**Tab và panel hẹp.** Cài đặt có sáu tab; **Phụ đề** giữ master + placement + style, **Học** chỉ còn **Tự cuộn transcript**. Ở panel ~280px thanh tab cuộn ngang, tab active được cuộn vào tầm nhìn; dialog không tràn ngang.

**Không làm ở v1.16:** overlay điều khiển/click-to-seek, chỉnh offset bằng tay, tự ẩn khi YouTube CC đang bật, miniplayer/mobile/Shorts riêng, lưu câu/bản dịch vào storage, thêm đường text ra ngoài ngoài AI translation đã opt-in, tra từ trên dòng VI.

**Không làm ở v1.17:** style theo video/kênh; font free-text/Google Fonts/tải font qua mạng; text stroke/outline, màu shadow, background image/gradient, border/radius/padding; style cho transcript panel, translation bar, lookup card, `/btw` hay phần còn lại của YouTube; preset/theme một click, animation, import/export hay sync style; đổi visibility rules (ads/Nghe chép/không câu/fullscreen) hay auto-hide YouTube CC.

**Code:** `lib/page-subtitle.ts` giữ settings slice + validate request/response; `lib/page-subtitle-style.ts` giữ defaults/guard/equality + resolver thuần; `entrypoints/page-subtitle.content.tsx` sở hữu vòng đời, mount/reparent theo placement, player clock, translation và lookup; `entrypoints/background/ai-translation.ts` gọi AI hộ; `features/page-subtitle/components/PageSubtitleBar.tsx` render strip + lookup overlay (top layer khi card mở) và gắn CSS variables từ resolver; `PageSubtitleSettings.tsx` + `PageSubtitlePreview.tsx` là tab Phụ đề; `page-subtitle-settings-view.ts` giữ patch/reset/preview constants thuần; `usePageSubtitleStylePreference.ts` sở hữu style local + debounce; `components/PreferenceToggle.tsx` là toggle dùng chung; slider forward `aria-label` tới range input; `styles/page-subtitle.css` có hai layout (row dưới + overlay) và CSS variables style. Test: `tests/lib/page-subtitle.test.ts`, `tests/lib/page-subtitle-style.test.ts`, `tests/lib/transcript-retry.test.ts`, `tests/lib/storage.test.ts`, `tests/lib/lookup-settings.test.ts`, `tests/lib/translation.test.ts`, `tests/features/page-subtitle/settings-view.test.ts`, `tests/entrypoints/content/transcript.test.ts`.

## 21. Panel luyện trong trang YouTube (v1.24, spec #87, tickets #88–#92)

**Mục đích.** Người học không phải rời video hay chuyển cửa sổ: panel luyện đầy đủ có thể dock bên phải watch page, full chiều cao, kéo rộng được, đóng được. Nội dung là **chính `sidepanel.html`** nhúng iframe, nên parity 100% với Chrome side panel: Luyện/Xem/Nghe chép, ghi âm, tra từ, `/btw`, Cài đặt, theme sáng/tối + năm skin. Không có bản rút gọn, không fork component.

### 21.1. Surface model và entry point

- **Surface** là container chạy app panel, không phải practice mode. `Settings.panelSurface: 'side' | 'in-page'` (mặc định `side` cho profile cũ/thiếu field) và `Settings.inPagePanelWidth` (mặc định **360**, clamp **320–560**). Cả hai toàn cục, không theo video, không sync.
- **Chỉ một surface hoạt động** tại một thời điểm. Mọi entry point chuyển surface trước khi surface kia chạy tiếp, nên hai panel không cùng poll player, cùng phát riff hay tranh micro. Riêng **Mở side panel** gọi `chrome.sidePanel.open` trước trong gesture rồi mới ghi `side` + đóng host (xem dưới), vì chờ write/close sẽ làm mất user activation.
- **Popup** có hai nút: **Mở side panel** (giữ hành vi v1.22; Chrome 116+) và **Hiện trên trang**. Nút in-page chỉ enabled khi tab đang mở là YouTube `/watch` (`isYouTubeWatchUrl` chỉ nhận host `youtube.com`/`www.youtube.com`, pathname `/watch`; Shorts/embed/live/trang chủ bị loại). Tab khác hiện hint, không fail im lặng. **Không auto-open** khi vào watch page, kể cả khi surface đã nhớ là `in-page`.
- **Mở in-page:** popup lưu surface cũ, ghi `panelSurface = 'in-page'`, gọi `chrome.sidePanel.close` best-effort nếu API có (Chrome 141+; Chrome cũ để side panel dormant, không giả vờ đã đóng), rồi route `OPEN_IN_PAGE_PANEL` tới tab. Host xác nhận `{ ok: true }` thì popup đóng; lỗi thì popup hiện copy và khôi phục surface cũ nếu trước đó không phải `in-page`.
- **Mở side panel:** popup gọi `chrome.sidePanel.open({ windowId })` **trước**, ngay trong gesture (Chrome 116+; 114–115 hiện thông báo cần cập nhật), rồi ghi `panelSurface = 'side'`, gửi `CLOSE_IN_PAGE_PANEL` (tab watch đang kiểm tra nếu có, nếu không để router resolve active tab) và đóng popup. Nếu mở thất bại, surface/host in-page giữ nguyên và popup chỉ hiện lỗi; nếu ghi surface lỗi sau khi mở, popup đóng side panel best-effort (Chrome 141+) và giữ lỗi.
- Side panel Chrome đọc `panelSurface` trước khi mount controller. Khi surface là `in-page`, nó chỉ hiện **“Đang mở trên trang”** + **Chuyển về side panel**; không poll/loop/record/lookup. Chuyển về ghi `side`, gửi close, rồi mount controller bình thường. Chrome side panel không có API đóng trước 141 nên “một surface hoạt động” được enforce bằng setting + trạng thái dormant, không chỉ bằng lệnh đóng.

### 21.2. Host, mount/close lifecycle và resize

- Content script `entrypoints/in-page-panel.content.ts` (`*://*.youtube.com/*`, `document_idle`) chỉ dựng host khi nhận `OPEN_IN_PAGE_PANEL`. Host là một `<div data-riff-in-page-panel>` **fixed** bên phải, full height `100dvh`, z-index rất cao, chứa **closed Shadow DOM**: bar 32px (brand + nút **×** đóng), iframe, và handle kéo 8px ở cạnh trái. Host không đọc/điều khiển `<video>`, không chạm `#movie_player`/`#below`.
- Iframe trỏ `chrome.runtime.getURL('sidepanel.html?surface=in-page')`, `title="Riff — panel luyện"`; **`allow="microphone; translator"`**. Host chuyển focus vào iframe sau khi mount.
- **Host chrome theo theme:** bar 32px và gutter/handle 8px lấy `background`/`foreground`/`accent`/`shadow` từ palette của `theme` + `themeStyle` (kể cả `system` qua `prefers-color-scheme`), không hardcode nền đen và không theo theme của YouTube. Slice `GET_IN_PAGE_PANEL_SETTINGS` mang thêm `theme`/`themeStyle`; broadcast đổi theme repaint host ngay, nên panel light không còn viền/thanh tối.
- **Mount chỉ khi tường minh.** Host xin slice settings từ background (content script không đọc được trusted storage), kiểm tra lại `explicitOpen + surface === 'in-page' + /watch`, rồi mount. Page load, SPA navigation và thay đổi setting **không bao giờ** mount. Ads không unmount (app bên trong xử lý `isAd` như hiện tại).
- **Đóng:** nút **×** của host unmount iframe + host, giữ nguyên surface/width đã nhớ. Rời `/watch` unmount; quay lại watch vẫn đóng chờ lần mở sau. Broadcast `IN_PAGE_PANEL_SETTINGS_CHANGED` chỉ đóng khi surface đổi sang `side`, không mở; broadcast width đến giữa lúc kéo bị bỏ qua để pointer giữ width.
- **Resize:** Pointer Events trên handle; kéo sang trái làm panel rộng thêm. Clamp 320–560, mặc định 360. Keyboard: `ArrowLeft`/`ArrowRight` ±16px, `Home`/`End` về min/max; handle có `role="separator"`, `aria-orientation`, `aria-valuemin/max/now`, `aria-controls` tới iframe. Width ghi debounce ~300ms qua `SET_IN_PAGE_PANEL_WIDTH`; background clamp lại trước khi lưu; flush khi đóng/unmount. Mở lại dùng đúng width đã lưu. Full height, **không reflow** trang YouTube; panel che masthead/right rail là hành vi có chủ đích.

### 21.3. Iframe policy và on-device translation parity

Iframe là **extension origin, cross-origin với trang**. Mặc định Chrome chỉ cho Translator API ở top-level/same-origin frame; thiếu policy `translator` thì `Translator.availability()` **trả `unavailable` im lặng** và on-device translation trông như hỏng trong panel in-page. Vì vậy host luôn đặt `allow="microphone; translator"`:

- `microphone` delegate quyền micro cho iframe (vẫn có thể bị Permissions-Policy của trang chặn, xem §21.4);
- `translator` khôi phục đúng hành vi on-device như side panel, không gửi text ra ngoài, key/cache vẫn ở extension origin.

Không có đường text mới: mọi request dịch/tra từ/`/btw` vẫn chạy trong app như side panel và dùng đúng background/provider hiện có.

### 21.4. Mic trong in-page và fallback Chrome side panel

- Recorder dùng nguyên flow cũ; lần đầu vẫn xin quyền từ `mic-permission.html` (extension origin), sau đó `getUserMedia` chạy trong iframe.
- YouTube có thể gửi Permissions-Policy chặn micro dù iframe có `allow="microphone"`. `classifyMicFailure` tách **policy-blocked** khỏi người học từ chối: `permissionsPolicy.allowsFeature('microphone') === false` là nguyên nhân chắc chắn; nếu API policy không có, một `NotAllowedError` bị reject quá nhanh để Chrome kịp hiện prompt (trong khi permission đang `prompt`/`granted`) cũng là policy block. `denied` chậm, `not-found`, lỗi khác giữ nguyên đường cũ (mic-settings/onboarding).
- Khi policy block, Guided drill card hiện **“Trang YouTube chặn micro trong panel nhúng (Permissions-Policy).”** + nút **Ghi trong side panel Chrome**. Nút chỉ có trong iframe in-page và chạy trong gesture: `chrome.sidePanel.open()` trước (Chrome 116+; cũ hơn toast), rồi ghi `panelSurface = 'side'`, rồi gửi close host. Nếu write surface lỗi, iframe ở lại để không có hai controller. Không lách policy bằng offscreen document hay quyền mới.

### 21.5. WAR và tradeoff bảo mật

`wxt.config.ts` thêm **một** static WAR:

```json
{ "resources": ["sidepanel.html"], "matches": ["https://www.youtube.com/*"] }
```

Không thêm permission hay host permission (vẫn `storage` + `sidePanel` + bốn host hiện có). Không dùng `use_dynamic_url`, không thêm CSP `frame-ancestors`: giữ static WAR đơn giản theo spec. (WXT vẫn tự sinh các entry CSS content-script có từ trước — `lookup.css` cho `<all_urls>` và `page-subtitle.css` cho YouTube — kèm `use_dynamic_url: true`; đó là CSS để dựng Shadow DOM, không phải document/HTML mới. Entry static duy nhất cho YouTube là `sidepanel.html`.)

**Tradeoff đã biết:** bất kỳ trang `youtube.com` nào cũng có thể nhúng `sidepanel.html` và về lý thuyết clickjack một người dùng đang thao tác. Giảm thiểu: chỉ match YouTube; panel chỉ mount từ thao tác **Hiện trên trang** (không auto-open); host trong closed Shadow DOM; iframe **cross-origin** nên trang không đọc được nội dung, không đọc được `chrome.storage.local`, key AI vẫn nằm ở extension origin và UI vẫn mask. Không có quyền đọc trang mới, không có outbound path mới. Đây là tradeoff được chấp nhận, ghi cả ở store privacy.

### 21.6. Coexistence và phạm vi

- Panel in-page và **thanh phụ đề trên trang** (§20) cùng tồn tại: host fixed không sửa DOM player/`#below`; thanh phụ đề vẫn tự chạy theo player clock và có thể bị panel che một phần ở cạnh phải (layout, không phải điều khiển). Lookup bên trong panel chạy trong document extension, không đụng page-wide lookup; thanh phụ đề/lookup card vẫn hoạt động như cũ.
- Cùng app nên theme Sáng/Tối + năm skin, bố cục một cột, và mọi setting áp ngay cho cả hai surface.
- **Ngoài phạm vi v1.24:** YouTube ngoài watch page (home/Shorts/embed/live), Firefox/Edge, Chrome <114; reflow layout YouTube; đồng bộ take đang thu giữa hai surface (chuyển surface giữa chừng bắt đầu lại flow ghi âm); offscreen document/quyền mới/server/tài khoản; auto-open khi vào watch; thay đổi engine loop/recorder/transcript ngoài fallback surface; panel in-page trong fullscreen; lookup/`/btw` trong popup; rebrand.

**Code:** `lib/in-page-panel.ts` giữ surface/width/lifecycle + message contract/guard thuần; `lib/youtube.ts` thêm `isYouTubeWatchUrl`; `lib/background-router.ts` resolve strict `/watch` cho open/close; `entrypoints/background.ts` route settings/width + broadcast; `entrypoints/in-page-panel.content.ts` sở hữu host/iframe/resize/SPA; `app/popup/rules.ts` + `use-popup-controller.ts` gate và plan surface; `app/sidepanel/rules/panel-surface.ts`, `hooks/usePanelSurface.ts`, `hooks/useMicPolicyHandoff.ts`, `components/dormant-panel.tsx` giữ một-surface/dormant/handoff; `lib/recorder.ts` + `features/drill/*` giữ policy fallback. Test: `tests/lib/in-page-panel.test.ts`, `tests/lib/storage.test.ts`, `tests/lib/background-router.test.ts`, `tests/lib/youtube.test.ts`, `tests/lib/recorder.test.ts`, `tests/app/popup/rules.test.ts`, `tests/app/sidepanel/panel-surface.test.ts`.
