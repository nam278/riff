---
title: Riff Drill Flow
status: current
last_updated: 2026-12-02
document_type: flow
---

# Riff Drill Flow

Luồng drill end-to-end của v1.3: từ video YouTube đến một lượt so giọng. **Luyện** dạy **Nhắc lại (repeat-after)**: riff phát **một lượt**, người học bấm Phát lại khi cần. **Xem** phát video liên tục như YouTube, highlight câu đang phát và bấm câu để tua. Bản dịch EN–VI là tuỳ chọn, mặc định tắt. Nói đuổi để sau.

```mermaid
sequenceDiagram
    participant U as Người dùng
    participant P as Side panel
    participant B as Background
    participant C as Content script (isolated)
    participant M as Content script (MAIN)
    participant Y as YouTube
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
        C->>Y: fetch timedtext + tlang=vi
        C-->>P: TranscriptResult (lang=vi)
    end
    P->>B: PLAY_RIFF(start, end, rate, repeats=1, gap=0)
    B->>C: route
    C->>Y: seek + play + rAF loop
    C-->>P: LOOP_PHASE playing/gap/done
    U->>P: bấm Record (sau khi riff dứt)
    P->>P: mic permission (nếu chưa có)
    P->>P: chờ video pause + 150ms
    P->>P: MediaRecorder take 1 (thu ngay)
    P->>P: Nghe cặp (A/B/A) + take 2
    U->>P: Đạt / Chưa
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

Side panel hiện danh sách riff (4–12 giây, target 4–8). Người dùng click một riff → gửi `PLAY_RIFF(startMs, endMs, rate, repeats: 1, gapMs: 0)`. Nút Ghi âm disabled với hint “Nghe mẫu trước” cho tới lượt phát đầu.

Content script:

1. Seek `startMs - 150ms`, play.
2. Khi `currentTime >= endMs + 200ms - safety` → pause, seek `startMs`, chờ `seeked`.
3. `gapMs: 0` → `done` ngay tick kế tiếp; pause tại `startMs`, phát `LOOP_PHASE done`.
4. Không tự lặp. Người học bấm **Phát lại** để chạy thêm một lượt; phát lại không khoá mic và không làm mất trạng thái arm.

Không dùng `playerVars.end`; rAF là cơ chế chính. Tab ẩn → pause cả video + loop; ads → pause loop; video đổi → `LOOP_STOPPED`.

### 1.4. Bản dịch EN–VI (tuỳ chọn)

Bật **Bản dịch** và chọn **Nguồn dịch** (`Tự động` / `On-device` / `YouTube`) trong **Cài đặt → Bản dịch**, lưu toàn cục. Khi có trạng thái cần chú ý, thanh dịch mảnh nằm ngay dưới `VideoHeader` (ngoài vùng scroll); danh sách riff là nơi duy nhất hiện EN + VI, không còn card lặp câu.

- **Tự động:** Chrome Translator nếu `availability()` là `available`; ngược lại YouTube. Không tự tải gói.
- **On-device:** dịch text của riff trong side panel; gói cần tải chỉ tải khi người học chọn/bấm nút, có tiến độ; không gửi text/audio ra ngoài.
- **YouTube:** fetch track EN đã chọn với `tlang=vi`, ghép cue chồng lấn (fallback cue gần nhất trong 500ms); không ghi đè transcript/cache/drill tiếng Anh.
- Đổi riff/video → câu active và hàng đợi đổi theo; cache session giữ kết quả đã dịch. Lỗi nguồn → hint + Thử lại trên thanh dịch, không tự đổi nguồn.

### 1.5. Ghi âm

Chế độ mặc định `repeat-after`: video đã pause trước khi thu, nên không bleed.

- Lần đầu: nếu quyền mic `prompt`, mở `mic-permission.html`; user grant; đóng tab, chờ tab YouTube active lại, rồi thu ngay — không cần bấm Ghi âm lần nữa.
- Tắt `echoCancellation`, `noiseSuppression`, `autoGainControl`.
- Đợi `pause` + 150ms; pre-warm stream; `MediaRecorder.start(1000)`; đợi `onstart` rồi thu ngay, không countdown.
- Auto-stop `min(15s, max(6s, segmentDuration + 2s))`.
- Giữ take 1 và take 2 trong session; không persist audio.

### 1.6. So và đánh dấu

Người dùng bấm “Nghe cặp” để chạy **A/B/A**: original → 0,4s → take → 0,4s → original. Hiện duration delta và một cue nghe (đuôi / trọng âm / nối).

Sau khi nghe A/B/A, người dùng chọn **Đạt** hoặc **Chưa**. Take 2 là tùy chọn: có thể chấm ngay sau take 1 đã review, hoặc ghi thêm take 2 rồi mới chấm.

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
- Ẩn transport, Ghi âm, Đạt/Chưa, A/B/A, manual A/B và take review; danh sách + thanh dịch vẫn hiện.
- Không transcript → notice “Xem cần phụ đề”, gợi ý chuyển Luyện để dùng A/B.
- Quay lại **Luyện**: video pause tại chỗ, giữ câu đang chọn, không tự phát riff.

### 1.8. Tra từ/cụm từ

**Cài đặt → Tra từ & cụm từ** bật/tắt và chọn trigger. Mặc định bôi đen bật, click đúp tắt; cả hai có thể bật cùng lúc. **Tra từ trên mọi trang** mặc định bật: content script riêng dựng card trong Shadow DOM trên bất kỳ trang web nào, bỏ qua input/contenteditable.

- Bôi đen text tiếng Anh trong câu hoặc trên trang (selection phải bắt đầu trong vùng chữ EN với panel) → card neo dưới/trên vùng chọn. `lookupAutoOpen` bật thì mở ngay; tắt thì hiện nút **Tra** nhỏ.
- Từ đơn: nghĩa VI + phiên âm/audio + definition/ví dụ. Cụm từ: nghĩa VI. Nguồn: `dictionaryapi.dev` + `mymemory.translated.net`, không key; cache session.
- Click thường hoặc nút **Phát** trên row vẫn phát/chọn câu; drag chọn chữ không phát. Khi click đúp bật, click chọn câu trễ ~220ms để riff không phát trước khi card mở.
- Card đóng khi click ra ngoài, scroll, Escape, đổi video/mode/navigation; auto-scroll tạm dừng khi card mở. Phát âm dùng TTS trên máy, không gọi audio CDN.
- API lỗi → card có lỗi + Thử lại; dictionary lỗi vẫn giữ nghĩa VI, translation lỗi vẫn giữ definition.

## 2. Đường lui và trạng thái lỗi

| Tình huống | Hành vi |
| --- | --- |
| Video không có caption | Manual A/B: đặt A/B, nudge ±0,1s, loop, lưu mark; vẫn record/rating |
| Fetch transcript lỗi/200 rỗng | Như trên; thông báo đúng lý do, không chặn drill |
| Bản dịch YouTube lỗi/không có | Danh sách vẫn hiện EN; thanh dịch hiện hint; `not-translatable` không fallback Android |
| On-device không hỗ trợ | Hint chuyển sang YouTube hoặc tắt bản dịch; không crash |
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
