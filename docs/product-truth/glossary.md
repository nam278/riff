---
title: Riff Glossary
status: current
last_updated: 2026-12-02
document_type: glossary
---

# Riff Glossary

Từ vựng dùng chung của sản phẩm. Định nghĩa canonical nằm ở đây; `design-spec.md` chỉ dùng lại các thuật ngữ này.

## 1. Thuật ngữ

| Thuật ngữ | Định nghĩa |
| --- | --- |
| **riff** | Một đoạn lời nói **4–12 giây** (target 4–8 giây) lấy từ video, là đơn vị học của sản phẩm. Mọi drill đều chạy trên riff. |
| **segment** | Một câu được chia từ caption, có `id`, `startMs`, `endMs`, `text`. Riff là một segment được chọn để drill. |
| **caption track** | Một track phụ đề YouTube. Ưu tiên track `en` do người làm (`kind !== "asr"`, `vssId` không bắt đầu `a.`), sau đó track `en` auto. |
| **transcript** | Tập caption đã capture, parse (srv3/json3) và gộp thành segment. |
| **loop mark** | Cặp `startMs`/`endMs` do người dùng đặt thủ công khi không có caption hoặc muốn drill một đoạn khác. |
| **drill** | Một chế độ luyện trên riff. Hiện có **Nhắc lại (repeat-after)** trong chế độ Luyện; sau này thêm nói đuổi, dictation, ngữ điệu, cụm từ. |
| **chế độ Xem** | Cách dùng panel để xem video liên tục như YouTube: transcript + bản dịch, highlight câu đang phát, bấm câu để tua + phát. Không ghi âm, không phải drill. Lưu ở `Settings.practiceMode = 'watch'`, mặc định. |
| **chế độ Luyện** | Cách dùng panel để drill repeat-after: chọn câu, nghe một lượt, ghi âm, A/B/A, Đạt/Chưa. Lưu ở `Settings.practiceMode = 'practice'`. |
| **repeat-after** | Kỹ thuật mặc định của v1: nghe hết riff → video pause → nói lại → ghi âm. Riff phát **một lượt**; nghe lại bằng nút **Phát lại**. UI gọi là **Nhắc lại**. |
| **shadowing** | Kỹ thuật nói **đồng thời** với speaker, trễ khoảng 0,5–1 giây, bắt chước rhythm/stress/ngắt. V1 **không** làm; để v1.1 với tên **Nói đuổi**. |
| **shadow / nói đuổi** | Chế độ nói đồng thời với video. Cần tai nghe; run 20–60 giây; v1.1. |
| **gap** | Khoảng lặng sau một lượt phát để người học nói. Engine `lib/loop.ts` vẫn hỗ trợ; v1.2 luôn gửi `gapMs: 0` và để người học tự bấm Phát lại. |
| **take** | Một bản ghi giọng người học. V1 giữ tối đa 2 take trong session, không persist. |
| **A/B/A** | Chuỗi nghe bản gốc → bản ghi → bản gốc, bằng một nút “Nghe cặp”. |
| **attempt** | Một lượt ghi âm/thử trên một riff; UI gọi là take. `attempts` trong stats đếm số lần. |
| **status** | Trạng thái điều hướng của riff: `new` / `again` / `good`. `good` nghĩa là người dùng quyết định chuyển, **không phải điểm chất lượng**. |
| **session** | Một buổi luyện 8–10 phút gồm 2–3 riff ôn + 2–3 riff mới + summary. v1.1. |
| **bleed** | Tiếng video lọt vào bản ghi âm qua loa. Tránh bằng cách pause video trước khi thu. |
| **side panel** | UI React của extension, tồn tại xuyên navigation của YouTube. |
| **content script** | Script chạy trên trang YouTube, điều khiển `<video>` trong `#movie_player`. |
| **MAIN world** | Content script chạy trong JavaScript context của trang, đọc được `ytInitialPlayerResponse` và `getAudioTrack()`. |
| **video state** | `tabId`, `videoId`, `currentTime`, `duration`, `paused`, `hasVideo`, `isLive`, `isAd`, `tabVisible` mà side panel hỏi content script. |
| **manual A/B** | Mode đặt điểm start/end thủ công để loop khi không có transcript. Là mode hạng nhất, không phải màn lỗi. |
| **bản dịch** | Câu tiếng Việt của riff, hiện ngay dưới EN trong danh sách khi bật Bản dịch trong Cài đặt. Tuỳ chọn, mặc định tắt. On-device/YouTube chỉ lưu trong session; bản dịch AI lưu cache theo video. |
| **nguồn dịch** | Cách lấy bản dịch: `Tự động` (on-device nếu sẵn sàng, ngược lại YouTube), `On-device` (Chrome Translator), `YouTube` (`tlang=vi` trên track EN), hoặc `AI` (provider BYOK). Lưu toàn cục; `Tự động` không bao giờ chọn AI. |
| **AI adapter** | Lớp TypeScript thuần trong `lib/ai/` nói OpenAI-compatible chat completions: provider preset, model catalog/usage, request/response, failure mapping. Không biết translation/drill; feature nào cần AI cũng dùng chung adapter. |
| **AI provider** | Đích gọi AI, khai báo bằng preset dữ liệu (`id`, label, models URL, chat base URL, usage URL, session header). Preset đầu tiên là **OpenCode Go**; thêm provider mới là thêm preset, không fork client. |
| **effort** | Mức suy luận của model (ví dụ `low`/`high`) do catalog khai báo trong `capabilities.reasoning.effort`. `none` = **Tắt** thinking, nhanh hơn cho dịch nhưng có thể giảm chất lượng; DeepSeek được preset thêm `none` dù catalog chỉ ghi low/high/max (V4 Pro ghi high/max). Chỉ gửi khi model hỗ trợ; mặc định `low`, và `none` không bao giờ là fallback ngầm khi model không có `low`. |
| **bản dịch AI** | Bản dịch EN–VI do AI provider tạo khi người học chọn nguồn `AI`. Chỉ text của riff được gửi, key lưu local, cache theo `provider\|model\|effort\|fnv1a(text)`; lỗi không tự fallback. |
| **/btw** | Chat hỏi đáp AI nối tiếp theo từng video, mở từ ô tra từ (toggle trong Cài đặt → AI, mặc định tắt). Gửi câu hỏi + ngữ cảnh người học chọn (Không/Câu này/Cả video, transcript cắt còn 12.000 ký tự); ngữ cảnh khoá sau câu trả lời đầu, giữ tối đa 12 lượt trong phiên panel. Không lưu câu hỏi/trả lời vào storage, không cache. |
| **system prompt /btw** | Prompt hệ thống tuỳ chỉnh cho `/btw`, lưu `Settings.aiBtwSystemPrompt`; mặc định là prompt tiếng Việt của Riff, để trống = mặc định, reset được trong Cài đặt → AI. Gửi làm system message đầu mỗi request và đóng băng theo cuộc chat; không áp dụng cho bản dịch. |
| **cache bản dịch AI** | Cache theo video ở `ai-translation:<videoId>`, chỉ chứa bản dịch tiếng Việt. TTL 30 ngày, tối đa 2.000 entry/video và 50 video (LRU); xoá được trong **Cài đặt → AI**. |
| **tự cuộn** | Ở chế độ Xem, danh sách tự cuộn mượt để giữ câu đang phát ở giữa viewport khi câu đổi. Bật/tắt trong **Cài đặt → Học**, lưu `Settings.autoScroll`, mặc định bật. |
| **Cài đặt** | Dialog trong side panel mở bằng bánh răng ở header; chia tab Giao diện, Học, AI, Dịch, Tra từ. Không phải trang options riêng. |
| **kiểu giao diện** | Skin thị giác độc lập sáng/tối: **Comic** (mặc định, viền mực/shadow cứng/font Bangers) hoặc **Gọn** (neutral, border mảnh, shadow mềm). Lưu `Settings.themeStyle`. |
| **tra từ** | Bôi đen từ/cụm tiếng Anh trong transcript, trên bất kỳ trang web, hoặc gõ tay vào ô tra ở panel (click đúp nếu bật) để mở card nghĩa. Dùng API ngoài, cache session; không lưu vào vocab. |
| **page lookup** | Content script riêng chạy trên mọi trang, dựng card trong Shadow DOM khi bôi đen; tắt bằng `Settings.lookupPage`. |
| **lookup card** | Card nổi neo gần vùng chọn/ô nhập, hiện nghĩa VI và (với từ đơn) phiên âm/definition/ví dụ; có ô sửa query tại chỗ và nút loa đọc bằng TTS trên máy. Đóng bằng X/click ngoài/scroll/Escape/đổi video/mode/navigation theo luật stack. |
| **lookup stack** | Chuỗi card tra từ cùng nhánh: card gốc từ ô nhập tay/selection ngoài card, rồi card con khi tra tiếp trong card trước. Tối đa 3 card; quá 3 thì query mới thay card trên cùng. Chỉ sống trong session, không lưu storage. |
| **card con (lookup)** | Card mở từ bôi đen/click đúp trong definition/example của card cha, neo vào vùng chọn và lệch 12px/lớp. Panel và page đều giữ card cha bên dưới; X đóng card hiện tại và các card con. |
| **on-device translation** | Dịch EN→VI bằng Chrome Translator API ngay trên máy; không gửi text/audio lên server. Gói ngôn ngữ do Chrome quản lý. |
| **lookup API** | Hai dịch vụ công khai cho tra từ: `dictionaryapi.dev` (definition/phát âm) và MyMemory (EN–VI). Không key; chỉ nhận chữ đã chọn khi người học chủ động tra. |

## 2. Không được nhầm với

| Thuật ngữ | Không nhầm với | Khác biệt |
| --- | --- | --- |
| **riff** | **segment** | Segment là đơn vị kỹ thuật của transcript; riff là segment được chọn làm đơn vị học. |
| **repeat-after** | **shadowing** | Repeat-after là nghe hết rồi nói; shadowing là nói đồng thời. V1 dạy repeat-after. |
| **shadow / nói đuổi** | **repeat-after** | Nói đuổi không có gap; cần tai nghe và run dài hơn. |
| **repeat-after** | **chế độ Xem** | Repeat-after là drill: nghe rồi nói, có ghi âm. Xem chỉ phát video và đọc transcript, không ghi âm. |
| **take** | **attempt** | Take là bản ghi cụ thể; attempt là lượt thử được đếm trong stats. |
| **status good** | **điểm phát âm** | `good` là quyết định chuyển câu, không phải scoring. |
| **transcript** | **caption** | Caption là dữ liệu thô từ YouTube; transcript là kết quả parse và gộp thành segment. |
| **bản dịch** | **transcript** | Transcript là caption tiếng Anh đã parse; bản dịch là text tiếng Việt của riff, không ghi đè transcript. |
| **loop mark** | **segment** | Segment do thuật toán tạo; loop mark do người dùng đặt thủ công. |

## 3. Liên quan

- [`README.md`](README.md) — product overview.
- [`projects/riff/design-spec.md`](projects/riff/design-spec.md) — hành vi và kiến trúc chi tiết.
- [`flows/drill-loop.md`](flows/drill-loop.md) — luồng drill end-to-end.
