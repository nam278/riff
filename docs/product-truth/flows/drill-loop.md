---
title: Riff Drill Flow
status: current
last_updated: 2026-12-03
document_type: flow
---

# Riff Drill Flow

Luồng drill end-to-end của v1.19: từ video YouTube đến một lượt so giọng. **Luyện** dạy **Nhắc lại (repeat-after)**: riff phát **một lượt**, người học bấm Phát lại khi cần; một **Guided drill card** sticky dẫn ba bước **Nghe mẫu → Nói lại → So sánh**, và Đạt/Luyện lại chỉ mở sau khi nghe active take. **Xem** phát video liên tục như YouTube, highlight câu đang phát và bấm câu để tua. Thanh **phụ đề trên trang** (v1.12) mặc định là row full-width dưới player; bật **Phụ đề trong video** (v1.17) để đưa nó vào player như caption YouTube, tự chạy kể cả khi panel đóng; chỉ đọc, không điều khiển, tra từ được trong thanh. Style EN/VI + nền chỉnh trong **Cài đặt → Phụ đề**, áp cho cả hai surface. Bản dịch EN–VI là tuỳ chọn, mặc định tắt; nguồn AI là BYOK opt-in. Nói đuổi để sau.

```mermaid
sequenceDiagram
    participant U as Người dùng
    participant P as Side panel
    participant B as Background
    participant C as Content script (isolated)
    participant M as Content script (MAIN)
    participant Y as YouTube
    participant A as AI provider (OpenCode Go)
    participant S as chrome.storage.local

    U->>P: mở side panel trên video
    P->>B: GET_VIDEO_STATE (tabId)
    B->>C: route
    C->>Y: đọc #movie_player video
    C-->>P: VideoState
    P->>B: FETCH_TRANSCRIPT(videoId)
    B->>C: route
    C->>M: lấy player response + getAudioTrack
    M-->>C: tracks / metadata
    C->>Y: fetch timedtext (srv3, same-origin)
    C-->>P: TranscriptResult
    P->>P: chọn riff / manual A/B
    opt Bản dịch bật
        P->>B: FETCH_TRANSCRIPT(videoId, translateTo=vi)
        B->>C: route
        C->>Y: fetch timedtext (track VI or tlang=vi)
        C-->>P: TranscriptResult (lang=vi)
    end
    opt Nguồn dịch = AI
        P->>S: đọc ai:key:opencode-go + Settings.ai*
        P->>A: chat/completions (system prompt + text riff, x-opencode-session)
        A-->>P: bản dịch VI
        P->>S: ai-translation:<videoId> (debounce 1s)
    end
    P->>B: PLAY_RIFF(start, end, rate, repeats=1, gap=0)
    B->>C: route
    C->>Y: seek + play + rAF loop
    C-->>P: LOOP_PHASE playing/gap/done
    U->>P: bấm Nói lại (sau khi mẫu dứt)
    P->>P: mic permission (nếu chưa có)
    P->>P: chờ video pause + 150ms
    P->>P: MediaRecorder take 1 (thu ngay)
    P->>P: Guided card: nghe riêng Bản của bạn / Nghe mẫu / Nghe lần lượt; take 2 tuỳ chọn
    U->>P: Đạt / Luyện lại (sau khi nghe take)
    P->>S: progress:<videoId>
```

## 1. Các bước

### 1.1. Mở panel

Người dùng mở video YouTube và bấm icon Riff. Panel global resolve tab đang active; nếu tab không phải YouTube hoặc chưa có `<video>` thì hiện EmptyState.

Side panel gửi `GET_VIDEO_STATE`; content script trả `tabId`, `videoId`, `currentTime`, `duration`, `paused`, `hasVideo`, `isLive`, `isAd`, `tabVisible`.

YouTube là SPA: content script phát `VIDEO_CHANGED` khi `yt-navigate-finish`, `loadedmetadata`, hoặc poll videoId; side panel reset và load transcript mới.

### 1.2. Lấy transcript

Content script (isolated) gọi MAIN-world để đọc `ytInitialPlayerResponse` + `#movie_player.getAudioTrack()?.captionTracks`.

- Video đã play: track có `pot`; fetch same-origin với `fmt=srv3`, `c=WEB`, giữ `pot`/`potc`.
- Video pause hoặc runtime fail: fallback `ANDROID` client 20.x; dùng `URL.searchParams`, không nối `&fmt=json3`.
- Page response chỉ lấy metadata/track list; URL `exp=xpe` có thể rỗng.
- Parse srv3 `<p>`; fallback json3 có dedupe; `end = next.t`.
- Chọn track `en` manual trước, `en` ASR sau; không có → `no-captions`.

**Thất bại:** trả `no-captions` / `blocked` / `login-required` / `live-unsupported` / `empty-track` / `parse-failed` / `fetch-failed`. Side panel vẫn cho drill bằng manual A/B. Bản dịch YouTube có thêm `not-translatable` (không fallback Android).

### 1.3. Chọn riff và phát một lượt

Side panel hiện danh sách câu (4–12 giây, target 4–8). Người dùng click một câu → gửi `PLAY_RIFF(startMs, endMs, rate, repeats: 1, gapMs: 0)`. Guided card ở bước **Nghe mẫu**; **Nói lại** chỉ mở sau khi mẫu dứt (hoặc sau `LOOP_DONE`), với **Nghe lại** là hành động phụ.

Content script:

1. Seek `startMs - 150ms`, play.
2. Khi `currentTime >= endMs + 200ms - safety` → pause, seek `startMs`, chờ `seeked`.
3. `gapMs: 0` → `done` ngay tick kế tiếp; pause tại `startMs`, phát `LOOP_PHASE done`.
4. Không tự lặp. Người học bấm **Phát lại** để chạy thêm một lượt; phát lại không khoá mic và không làm mất trạng thái arm.

Không dùng `playerVars.end`; rAF là cơ chế chính. Tab ẩn → pause cả video + loop; ads → pause loop; video đổi → `LOOP_STOPPED`.

### 1.4. Bản dịch EN–VI (tuỳ chọn)

Bật **Bản dịch** và chọn **Nguồn dịch** (`Tự động` / `On-device` / `YouTube` / `AI`) trong **Cài đặt → Bản dịch**, lưu toàn cục; toggle **Ưu tiên phụ đề VI có sẵn** (mặc định bật) dùng track VI của video trước khi lấy bản dịch tự động, và toggle **Ưu tiên AI trong Tự động** (v1.21, mặc định tắt) chèn AI sau track VI có sẵn. Khi có trạng thái cần chú ý — hoặc khi `Tự động` cần nói rõ nguồn/fallback — thanh dịch mảnh nằm ngay dưới `VideoHeader` (ngoài vùng scroll); danh sách riff là nơi duy nhất hiện EN + VI, không còn card lặp câu.

- **Tự động:** mặc định YouTube trước (track VI có sẵn nếu bật ưu tiên, ngược lại `tlang=vi`); YouTube lỗi hoặc thiếu cue mới fallback on-device nếu `available`. Bật **Ưu tiên AI trong Tự động** thì thứ tự là track VI có sẵn → AI → `tlang=vi` → on-device; AI lỗi/không key fallback có hint. Trong list, track VI có sẵn luôn thắng; câu không có cue native đi qua AI rồi mới `tlang`/on-device. Không tự chọn AI khi toggle tắt, không tự tải gói.
- **On-device:** dịch text của riff trong side panel; gói cần tải chỉ tải khi người học chọn/bấm nút, có tiến độ; không gửi text/audio ra ngoài.
- **YouTube:** nếu **Ưu tiên phụ đề VI có sẵn** bật và video có track VI (manual trước, ASR sau), fetch track VI đó; không có hoặc tải lỗi mới fetch track EN đã chọn với `tlang=vi`, ghép cue chồng lấn (fallback cue gần nhất trong 500ms); không ghi đè transcript/cache/drill tiếng Anh.
- **AI:** gọi AI adapter dùng chung tới provider BYOK đã cấu hình trong **Cài đặt → AI**. Chỉ text của từng riff cùng câu EN ngay trước làm ngữ cảnh được gửi, không gửi title/transcript xung quanh. Active riff request trước; sau khi active xong, panel gửi thêm **một batch** tối đa 3 câu kế tiếp (kể cả ngoài viewport; batch lỗi fallback từng câu); hàng đợi visible vẫn chạy và bỏ qua id đã prefetch; cache theo `provider|model|effort|baseUrl|fnv1a(context + separator + text)`. Lỗi có copy riêng + **Thử lại**, không tự fallback.
- Đổi riff/video → câu active và hàng đợi đổi theo; cache session giữ kết quả đã dịch. Bản dịch AI có thêm cache bền theo video (`ai-translation:<videoId>`, TTL 30 ngày, 50 video/2.000 entry) nên mở lại panel không gọi API.
- Lỗi nguồn → hint + Thử lại trên thanh dịch; nguồn tường minh không tự đổi, `Tự động` chuyển bước theo thứ tự đã chọn (track VI có sẵn → AI nếu bật → `tlang` → on-device) và hint nói rõ nguồn/fallback. `Tự động` chỉ chọn AI khi bật **Ưu tiên AI trong Tự động**.

#### 1.4.1. Cấu hình AI (BYOK)

**Cài đặt → AI** có provider (OpenCode Go), API key (masked; lưu/xoá), model kèm giá input/output, effort theo model, usage Go và disclosure. Key lưu riêng ở `ai:key:<providerId>` trong `chrome.storage.local`, không sync, không log; storage đặt `TRUSTED_CONTEXTS` để content script không đọc key. Catalog lỗi/rỗng vẫn cho nhập model ID thủ công; catalog/usage timeout 15s. Mặc định `deepseek-v4.1-flash`, effort `low` khi model hỗ trợ.

- Chưa có key → không gọi API; thanh dịch/hint mở **Cài đặt → AI**.
- Key sai/hết hạn mức/rate limit → copy riêng + **Thử lại**; không tự fallback.
- Nút **Xoá cache** xoá toàn bộ `ai-translation:*` và session cache; xoá video cũng xoá cache của video đó.
- OpenCode Go dành cho traffic coding-agent; dịch nhiều có thể chạm giới hạn. Thêm provider mới là thêm preset trong `lib/ai/providers.ts`, không fork client.

#### 1.4.2. `/btw` chat hỏi AI nối tiếp

Toggle **Bật /btw hỏi AI** trong **Cài đặt → AI**, mặc định tắt. Khi bật, gõ `/btw` hoặc `/btw <câu hỏi>` trong ô tra từ rồi Enter → chat **Hỏi AI** (bottom drawer ở panel hẹp dưới 768px, dialog ở panel rộng); `/btw` một mình giữ câu đang gõ nếu có. `/btwfoo` không phải lệnh; toggle tắt thì text đi theo đường tra từ bình thường.

- **System prompt** sửa trong **Cài đặt → AI**: mặc định là prompt tiếng Việt hiện tại, tối đa 4.000 ký tự, có **Lưu** + **Khôi phục mặc định**; để trống = mặc định. Prompt lưu local ở `Settings.aiBtwSystemPrompt`, gửi làm system message đầu mỗi request và đóng băng ở lượt gửi đầu; chat đã có câu trả lời không đổi, **Cuộc trò chuyện mới** mới nhận prompt mới. Lượt gửi lỗi/bị huỷ trước câu trả lời không khoá prompt. Không áp dụng cho bản dịch.
- Chat gắn theo từng video, sống trong phiên panel (Map tối đa 10 video gần nhất): đóng chat hoặc chuyển video rồi quay lại vẫn còn; đóng panel/reload mất. **Cuộc trò chuyện mới** xoá chat + ngữ cảnh của video hiện tại.
- Ngữ cảnh **Không / Câu này / Cả video**, chọn một lần cho cả cuộc chat. **Câu này** đóng băng câu đang học lúc mở chat; **Cả video** gửi transcript đã join, cắt còn 12.000 ký tự kèm ghi chú. Ngữ cảnh khoá sau câu trả lời đầu tiên, hiện badge; New chat mở lại chip. Context block gửi kèm mọi request; các lượt sau chỉ gửi lịch sử + câu mới, tối đa 12 lượt gần nhất.
- Dùng đúng provider/key/model/effort của AI hiện tại; chưa có key → lỗi `not-configured`, không gọi mạng. Request có **Dừng**; Dừng, New chat, đổi video hoặc đóng panel thì abort; đóng chat không abort, câu trả lời vẫn vào chat của video đó.
- Bong bóng **Bạn** / **AI**, text thuần, cuộn được; Enter gửi, Shift+Enter xuống dòng, tôn trọng IME tiếng Việt. Lỗi trả câu hỏi về ô nhập + **Thử lại**, không thêm lượt lỗi vào lịch sử; không streaming, không markdown.
- Không lưu câu hỏi/trả lời vào storage, không cache, không đụng stack tra từ hay cache bản dịch/drill. Ô nhập vẫn hiện khi tra từ tắt nhưng `/btw` bật; submit thường bị bỏ.

### 1.5. Ghi âm

Chế độ mặc định `repeat-after`: video đã pause trước khi thu, nên không bleed.

- Lần đầu: nếu quyền mic `prompt`, mở `mic-permission.html`; user grant; đóng tab, chờ tab YouTube active lại, rồi thu ngay — không cần bấm Nói lại lần nữa.
- Tắt `echoCancellation`, `noiseSuppression`, `autoGainControl`.
- Đợi `pause` + 150ms; pre-warm stream; `MediaRecorder.start(1000)`; đợi `onstart` rồi thu ngay, không countdown.
- Auto-stop `min(15s, max(6s, segmentDuration + 2s))`.
- Giữ take 1 và take 2 trong session; không persist audio.

### 1.6. So và đánh dấu

Thu xong, card sang bước **So sánh** và **không tự phát**. Người học chọn:

- **Bản của bạn** — phát riêng active take qua `<audio>`, không trộn với video.
- **Nghe mẫu** — phát lại câu gốc một lượt.
- **Nghe lần lượt** — A/B/A: original → 0,4s → take → 0,4s → original.
- **Chip B1/B2** — chọn hoặc phát riêng từng take; take mới nhất là mặc định.

Mỗi lệnh phát có **Dừng**; chỉ một nguồn audio tại một thời điểm. Nghe hết take trong **Bản của bạn** hoặc hết stage B của **Nghe lần lượt** mới mở **Đạt / Luyện lại**; đổi take reset khoá nghe. Card hiện duration delta và cue nghe (đuôi / trọng âm / nối); reason toggles nằm trong **Tuỳ chọn**.

**Đạt** → **Câu tiếp** (không auto-play). **Luyện lại** → chấm `again`, sau đó **Luyện lại** reset về bước 1 (không auto-play). Take 2 là tuỳ chọn: **Ghi thêm bản 2** trong **Tuỳ chọn** khi take 1 đã nghe và chưa chấm.

- `good` = chuyển câu; `again` = luyện lại; `new` = chưa đụng.
- Danh sách chỉ hiện tag trạng thái **Luyện lại** / **Đạt** sau khi câu đã được chấm; **Mới** là mặc định nên không hiện, chỉ còn số thứ tự với màu trạng thái.
- Progress bar tính theo số riff đã có ít nhất 1 take, không theo `good`.
- “Chưa” 2 lần → câu khó (v1.1).

Side panel ghi `progress:<videoId>` vào `chrome.storage.local`, debounce 500ms, flush khi `pagehide`/`visibilitychange`/click riff.

### 1.7. Chế độ Xem

**Xem** là chế độ mặc định; người dùng chuyển segmented control ở header sang **Luyện** khi muốn drill. Khi ở Xem, panel đã dừng sạch loop/ghi âm/A-B/A, giữ nguyên vị trí video và câu đang chọn.

- Video chạy liên tục bằng control của YouTube; panel poll `GET_VIDEO_STATE` thích ứng: 1s khi đang phát và tab hiển thị, 2s khi pause, 5s khi tab YouTube hoặc panel ẩn.
- `playingSegmentId(segments, currentTime)` highlight câu đang phát; ở khoảng lặng giữ câu vừa đi qua.
- Khi câu đang phát đổi, danh sách tự cuộn mượt để neo hàng ở giữa viewport; nếu hàng đã ở giữa thì không cuộn. Toggle **Tự cuộn** ở **Cài đặt → Học**, mặc định bật, lưu `Settings.autoScroll`; tắt thì danh sách đứng yên.
- Bấm một câu → chọn câu + lưu progress, gửi `SEEK_TO { timeMs: startMs, play: true }`; content script dừng loop cũ (nếu còn), tua và phát. Không dùng `PLAY_RIFF`.
- Ẩn Guided drill card, Ghi âm, Đạt/Luyện lại, A/B/A, manual A/B và take review; danh sách + thanh dịch vẫn hiện.
- Không transcript → notice “Xem cần phụ đề”, gợi ý chuyển Luyện để dùng A/B.
- Quay lại **Luyện**: video pause tại chỗ, giữ câu đang chọn, không tự phát riff.

### 1.8. Tra từ/cụm từ

**Cài đặt → Tra từ & cụm từ** bật/tắt và chọn trigger. Mặc định cả bôi đen và click đúp đều bật; cả hai có thể bật cùng lúc. **Tra từ trên mọi trang** mặc định bật: content script riêng dựng card trong Shadow DOM trên bất kỳ trang web nào, bỏ qua input/contenteditable.

- Bôi đen text tiếng Anh trong câu hoặc trên trang (selection phải bắt đầu trong vùng chữ EN với panel) → card neo dưới/trên vùng chọn. `lookupAutoOpen` bật thì mở ngay; tắt thì hiện nút **Tra** nhỏ.
- Từ đơn: nghĩa VI + phiên âm/audio + definition/ví dụ. Cụm từ: nghĩa VI. Nguồn definition: `dictionaryapi.dev`; gloss VI: AI tường minh → `auto` + Ưu tiên AI → on-device `available` → hint; cache session.
- Click thường hoặc nút **Phát** trên row vẫn phát/chọn câu; drag chọn chữ không phát. Khi click đúp bật, click chọn câu trễ ~220ms để riff không phát trước khi card mở.
- Card đóng khi click ra ngoài, scroll, Escape, đổi video/mode/navigation; auto-scroll tạm dừng khi card mở. Phát âm dùng TTS trên máy, không gọi audio CDN.
- API lỗi → card có lỗi + Thử lại; dictionary lỗi vẫn giữ nghĩa VI, translation lỗi vẫn giữ definition.

### 1.9. Thanh phụ đề trên trang

Khi `Settings.pageSubtitle` bật, content script `page-subtitle.content.tsx` tự chạy trên watch page — không cần panel mở. Nó xin settings slice từ background (`GET_PAGE_SUBTITLE_SETTINGS`, broadcast `PAGE_SUBTITLE_SETTINGS_CHANGED`), tự fetch caption qua `PAGE_SUBTITLE_TRANSCRIPT`, theo dõi `#movie_player video`, và dựng strip Shadow DOM với EN và (nếu bản dịch sẵn sàng) VI. `Settings.pageSubtitleInVideo` mặc định `false` cho profile mới/thiếu field: host là first child của `#below` — row full-width ngay dưới player, trên tiêu đề, theo theme YouTube. Bật **Phụ đề trong video** (opt-in) đưa host vào `#movie_player` như caption YouTube, cách đáy 64px, chữ trắng, bóng đen mềm; profile v1.16 đã lưu `true` giữ overlay, không bị migration lật. Cả hai toggle nằm trong **Cài đặt → Phụ đề**.

- Xem/Luyện: câu theo player clock. Nghe chép: không có bar vì mode ẩn đáp án. Manual A/B/không transcript: không có câu nên bar ẩn.
- Dịch: YouTube dùng track VI có sẵn nếu bật ưu tiên và có track, ngược lại map cue `tlang=vi`; on-device dùng `Translator` API trong trang; AI gửi `PAGE_SUBTITLE_TRANSLATE_AI` cho câu đang hiện rồi `PAGE_SUBTITLE_TRANSLATE_AI_BATCH` cho tối đa 3 câu kế tiếp (key/cache ở background, mỗi câu có câu trước làm context; batch lỗi fallback từng câu). Background dedup request in-flight theo v2 cache key giữa các tab cùng câu; panel↔subtitle không dedup vì panel gọi provider trực tiếp. `Tự động` chỉ dùng AI khi bật **Ưu tiên AI trong Tự động**, và chỉ prefetch khi track VI không phải nguồn chính. Đổi câu nhanh được debounce 250ms; prefetch bắt đầu sau 500ms.
- Row dưới (mặc định): theme sáng/tối của YouTube (`--yt-spec-*` + `<html dark>`), EN text-primary, VI text-secondary, font Roboto/YouTube Sans, full-width, viền dưới 1px; fullscreen ẩn vì host ngoài player. Overlay (khi bật **Phụ đề trong video**): chữ trắng, bóng đen mềm, không nền; host/bar `pointer-events: none`, chỉ dòng EN nhận chuột để bôi đen, vùng trống click xuyên qua play/pause; fullscreen vẫn thấy.
- Bôi đen/click đúp dòng EN mở card tra từ ngay trong bar; page-wide lookup bỏ qua gesture trong bar. Không click-to-seek, không điều khiển player.
- Style đọc từ `Settings.pageSubtitleStyle` (toàn cục): tab **Phụ đề** có preview **Trong video / Dưới video**, card EN/VI (font, weight, italic, màu, cỡ, shadow) và nền auto/custom; preview đổi ngay, page đổi sau debounce ~150ms. Custom background áp cả hai surface, chữ auto thành trắng, row mất viền; màu dòng đã chọn vẫn thắng. **Khôi phục mặc định** từng dòng / **Khôi phục tất cả** không đổi master/placement. Style giữ qua reload panel và đổi video.
- Tắt **Phụ đề trên trang** hoặc **Phụ đề trong video** trong **Cài đặt → Phụ đề**, hoặc chuyển sang Nghe chép → broadcast làm content script remove/reparent bar; đóng panel không ảnh hưởng. Ad → bar ẩn, giữ script sống.
- Đổi video SPA → content script clear + fetch lại; `matches: *://*.youtube.com/*` + gate `/watch` để bắt được navigation không reload.

## 2. Đường lui và trạng thái lỗi

| Tình huống | Hành vi |
| --- | --- |
| Video không có caption | Manual A/B: đặt A/B, nudge ±0,1s, loop, lưu mark; vẫn record/rating |
| Fetch transcript lỗi/200 rỗng | Như trên; thông báo đúng lý do, không chặn drill |
| Bản dịch YouTube lỗi/không có | Danh sách vẫn hiện EN; thanh dịch hiện hint; `not-translatable` không fallback Android |
| On-device không hỗ trợ | Hint chuyển sang YouTube hoặc tắt bản dịch; không crash |
| AI chưa có key | Không gọi API; hint mở **Cài đặt → AI**, giữ EN |
| AI key sai/hết hạn mức/rate limit | Copy riêng + **Thử lại**; giữ EN, không fallback sang nguồn khác |
| Cache AI hỏng/quá quota | Bỏ entry hỏng hoặc evict cache cũ; dịch live vẫn chạy, lỗi cache không chặn UI |
| Xem không có transcript | Notice “Xem cần phụ đề”; chuyển Luyện để dùng A/B |
| Xem bị chặn autoplay | Toast hướng dẫn bấm Play trên YouTube; câu đã chọn vẫn giữ |
| Ads | Dừng loop, báo “Đang quảng cáo”; sau ad seek lại start |
| Tab ẩn | Pause video + loop; báo “loop tạm dừng vì tab ẩn” |
| Video đổi (SPA) | Reset panel, load transcript mới; nếu đang thu thì huỷ take |
| Mic denied | Hướng dẫn mở settings; không loop prompt |
| Live | `live-unsupported`; manual A/B nếu có DVR |
| Shorts | Best-effort; nếu không chắc thì báo chưa hỗ trợ |
| Storage đầy | Thông báo + xoá video cũ/LRU |
| Đóng panel khi đang thu | Cảnh báo trước; take có thể mất (v1) |
| Đóng/mở panel | Khôi phục `activeSegmentId` + status từ `progress:<videoId>` |
