---
title: Shadowing Loop Flow
status: current
last_updated: 2026-12-01
document_type: flow
---

# Shadowing Loop Flow

Luồng drill end-to-end của v1: từ video YouTube đến một lượt so giọng.

```mermaid
sequenceDiagram
    participant U as Người dùng
    participant P as Side panel
    participant B as Background
    participant C as Content script
    participant Y as YouTube

    U->>P: mở side panel trên video
    P->>B: GET_VIDEO_STATE
    B->>C: sendMessage
    C->>Y: đọc <video>
    C-->>B: VideoState
    B-->>P: VideoState
    P->>B: FETCH_TRANSCRIPT(videoId)
    B->>Y: youtubei/v1/player + caption baseUrl
    B-->>P: segments hoặc lỗi
    U->>P: chọn một segment
    P->>B: PLAY_SEGMENT(start, end, rate)
    B->>C: sendMessage
    C->>Y: seek + play + rAF loop
    C-->>P: hết lượt / dừng
    U->>P: ghi âm
    P->>P: pause video, MediaRecorder
    P->>P: nghe lại + nghe bản gốc
    U->>P: đánh dấu tốt / chưa tốt
    P->>P: chrome.storage.local (debounce 500ms)
```

## 1. Các bước

### 1.1. Mở video

Người dùng mở một video YouTube bất kỳ và mở side panel. Side panel hỏi `GET_VIDEO_STATE`; content script trả `videoId`, `currentTime`, `duration`, `paused`, `hasVideo`.

YouTube là SPA: side panel poll state và tự phát hiện `videoId` đổi, không dựa vào việc content script chạy lại.

### 1.2. Lấy transcript

Side panel gửi `FETCH_TRANSCRIPT(videoId)` xuống background. Background gọi InnerTube player endpoint, chọn caption track ưu tiên (`en` người làm → `en` auto), fetch `baseUrl + &fmt=json3`, rồi trả segment.

**Thất bại:** trả `no-captions` hoặc `fetch-failed`. Side panel vẫn cho drill bằng loop mark A/B thủ công. Đây là đường lui bắt buộc.

### 1.3. Chọn riff

Side panel hiện danh sách câu. Người dùng click một câu → gửi `PLAY_SEGMENT(start, end, rate)`.

Content script seek tới `start`, play, và chạy `requestAnimationFrame`; khi `currentTime >= end - 0.03` thì pause, seek về `start`, tăng bộ đếm; đủ số lần thì dừng. Không dùng `playerVars.end`, không dùng `timeupdate`.

### 1.4. Ghi âm

Chế độ mặc định `repeat-after`: video pause trước khi bắt đầu thu, nên bản ghi không lẫn tiếng gốc. Chế độ `shadow` nói đồng thời, cần tai nghe và có thể giảm âm lượng video.

Bản ghi giữ trong memory dưới dạng `Blob` + object URL; v1 không persist.

### 1.5. So và đánh dấu

Người dùng nghe lại bản ghi, nghe bản gốc đúng segment, rồi đánh dấu tốt/chưa tốt. Side panel ghi read-modify-write vào `chrome.storage.local`, debounce 500ms.

## 2. Đường lui

| Tình huống | Hành vi |
| --- | --- |
| Video không có caption | Hiện thông báo; người dùng đặt A/B thủ công để loop |
| Fetch transcript lỗi | Như trên; không chặn drill |
| Video đổi (SPA) | Panel reset, load transcript mới |
| Đóng/mở panel | Khôi phục video và câu đang tập từ storage |
