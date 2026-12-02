---
title: Riff Design Spec v1.5
status: current
last_updated: 2026-12-02
document_type: reference
---

# Riff — Design Spec

**Ngày:** 2026-12-01
**Phiên bản:** 1.5 — Tra từ trên mọi trang + kiểu giao diện
**Trạng thái:** Đã duyệt (2026-12-01); bổ sung theme Sáng/Tối/Hệ thống theo ADR-0001 (2026-12-02); v1.2 theo issue #14 (2026-12-02); v1.3 theo issue #25 (2026-12-02); v1.4 theo issue #28 (2026-12-02); v1.5 bổ sung kiểu Comic/Gọn và tra từ toàn trang (2026-12-02); tối ưu nhịp poll thích ứng và tự cuộn giữa (2026-12-02)

> **Riff** — luyện tiếng Anh bằng cách lặp lại những đoạn lời nói thật, ngắn.
> Một *riff* là đơn vị học: một đoạn **4–12 giây** (target 4–8 giây) lấy từ video YouTube. **Luyện** dạy **Nhắc lại (repeat-after)**: nghe hết riff → video pause → nói lại → ghi âm → so với bản gốc; riff phát **một lượt**, người học tự bấm Phát lại. **Xem** phát video liên tục như YouTube, highlight câu đang phát và bấm câu để tua. Bôi đen từ/cụm trong transcript để tra nghĩa (API ngoài, tuỳ chọn). Nói đuổi (shadow đồng thời) để sau.

---

## 1. Vấn đề

Một vòng luyện nói theo mẫu hiệu quả cần rất ngắn: nghe một câu → nói lại → nghe lại giọng mình → so với bản gốc → lặp. Làm thủ công trên YouTube phải tua bằng chuột, bấm space, không có chỗ ghi âm, không đánh dấu được câu nào đã tập.

Thị trường **không còn trống** ở phần “record & compare”: eJOY, Deep Shadow, Enjoy Echo, Sada, Trancy, Lingopie đều đã làm một phần. Nhưng nó **bị phân mảnh**:

- Subtitle suite (Language Reactor, Trancy, asbplayer) mạnh về hiểu và tra từ, nhưng thường thiếu vòng nói hoặc ghi âm.
- Drill app (eJOY, Enjoy, ShadowEcho) mạnh về nói nhưng thường cần account/cloud/AI score.
- Chưa app nào làm đủ tổ hợp: **local + không account + nhớ trạng thái từng câu + UI tiếng Việt + chạy trên video YouTube tự chọn + fallback A/B khi không có caption**.

Riff nhắm vào tổ hợp đó, không nhắm vào “app shadowing đầu tiên”.

## 2. Mục tiêu v1

V1 làm **một kỹ thuật drill**: **Nhắc lại (repeat-after)** trong chế độ **Luyện**, cộng thêm chế độ **Xem** để đọc–nghe video liên tục. Hạ tầng vẫn thiết kế quanh *riff* để thêm kỹ thuật mới sau này chỉ là thêm một chế độ drill.

Cụ thể:

1. Cài unpacked là dùng được trên video YouTube watch page có caption tiếng Anh.
2. Vòng drill hoàn chỉnh: chia câu → phát một lượt → ghi âm → nghe A/B/A → đánh dấu Đạt/Chưa → next; nghe lại bằng nút Phát lại.
3. Không server, không tài khoản, không chi phí vận hành, không API key. Transcript, bản ghi và bản dịch transcript nằm trên máy; tra từ là ngoại lệ duy nhất gửi chữ đã chọn tới API công khai, bật/tắt được.
4. Không caption vẫn drill được bằng manual A/B; đây là mode hạng nhất, không phải màn lỗi.
5. Chế độ **Xem** phát liên tục bằng control YouTube, highlight câu đang phát, bấm câu để tua + phát; không ghi âm.
6. Mục tiêu trải nghiệm: **time-to-first-loop < 60 giây**; người dùng tự chọn một phiên 5–8 phút (session-lite 8–10 phút ở v1.1); không chấm điểm phát âm.
7. “Đủ tốt” = người nghe hiểu câu ngay lần đầu và mục tiêu của riff có mặt (đuôi/trọng âm/nối), **không** phải giống accent native.

## 3. Không nằm trong v1

- **Nói đuổi (shadow đồng thời)** — cần tai nghe, run 20–60s, không thu hoặc thu có cảnh báo; sau v1.3.
- **Session 8–10 phút** (queue 3 mới + 2 ôn, summary) — v1.1.
- **Lưu bản ghi** — v1 chỉ giữ 2 take trong memory/session; persist 1 take mốc ở v1.1.
- Các kỹ thuật drill khác: dictation, ngữ điệu, cụm từ.
- Chấm điểm phát âm tự động (word-level hoặc phoneme-level).
- IPA/phiên âm; dịch sang ngôn ngữ đích khác tiếng Việt; dịch eager toàn bộ danh sách riff bằng on-device (YouTube vẫn map một lần).
- Đồng bộ đám mây, tài khoản, chia sẻ.
- Mobile / Safari.
- Tải video hoặc tách audio khỏi YouTube.
- Live stream; Shorts chỉ best-effort, không nằm trong tiêu chí v1.
- Video age-restricted: best-effort; nếu không lấy được caption thì manual A/B.

## 4. Kiến trúc

Extension Manifest V3, bốn context chính và một trang phụ:

| Context | Trách nhiệm | Không được làm |
|---|---|---|
| **Content script — YouTube isolated** (chạy trên `youtube.com`) | Tìm `#movie_player video`, đọc `currentTime`, ra lệnh play/pause/seek/rate, chạy loop, phát hiện đổi video/ads/tab ẩn | Không chứa UI, không chứa logic drill |
| **Content script — page lookup** (`lookup.content.tsx`, mọi trang) | Bắt selection ngoài extension, dựng card tra từ trong Shadow DOM | Không điều khiển video, không lưu kết quả, không đụng DOM YouTube ngoài host Shadow DOM |
| **Content script — MAIN world** (`youtube-main.content.ts`) | Đọc `ytInitialPlayerResponse`, `#movie_player.getAudioTrack()`, gửi track list qua `window.postMessage` | Không dùng `chrome.*`; không `eval`/`new Function` |
| **Background service worker** | Message router, resolve tab, fallback fetch transcript, không giữ state | Không giữ state lâu dài (SW bị kill bất kỳ lúc nào) |
| **Side panel** (React app) | Toàn bộ UI: danh sách riff, loop, ghi âm, review, lưu trữ | Không gọi thẳng `document` của trang YouTube |
| **Mic permission page** (`mic-permission.html`) | Xin quyền micro một lần từ extension origin | Không chứa drill UI |

**Vì sao side panel thay vì overlay trong trang:**

- Không tranh layout với YouTube, không vỡ khi họ A/B test DOM.
- Tồn tại xuyên navigation của YouTube SPA; panel global còn sống khi chuyển tab (xem §4.2).
- Có origin riêng (`chrome-extension://`) nên quyền micro gắn với extension origin, không phụ thuộc page.

**Vì sao không cần server:** content script chạy trên `youtube.com` nên fetch `/youtubei/v1/player` và `/api/timedtext` là **same-origin**, tự gửi cookie. Background có `host_permissions` chỉ là fallback cross-origin. Câu cũ “content script không bị CORS” là sai: content script vẫn chịu same-origin policy; nó chỉ thuận lợi vì đang ở đúng origin.

### 4.1. Panel mở thế nào

- Background gọi `chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })`.
- User bấm icon Riff một lần; Chrome không cho extension tự mở panel khi vào trang.
- Panel **global** (không tab-specific). Background re-resolve active tab cho **mỗi command**; side panel poll `GET_VIDEO_STATE` thích ứng (1s khi video đang phát và tab hiển thị, 2s khi pause, 5s khi tab YouTube hoặc panel bị ẩn) và reset khi `videoId`/`tabId` đổi hoặc không còn video. Không cần `tabs.onActivated` listener trong background; panel tự nghe `chrome.tabs.onActivated` để poll ngay khi quay lại tab và sở hữu việc hiển thị EmptyState khi tab không phải YouTube.
- Nếu extension vừa cài/reload mà tab YouTube đang mở, cần reload tab một lần để content script inject.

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
    };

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

Panel thử lại `FETCH_TRANSCRIPT` tối đa 3 lần, cách nhau 800ms, khi content script chưa sẵn sàng (`content-unavailable`). Không tải transcript khi đang quảng cáo; khi ad kết thúc mà chưa có segment thì tự tải lại. Fallback `manual` không bị reset bởi ad.

**Spike gate trước khi build UI:** chạy trên 20–30 video (manual en, ASR only, không caption, age-restricted, live, Shorts, video dài, nhiều track). Đo 200-có-data / 200-rỗng / 400/403. Nếu < 70–80% lấy được, đổi chiến lược (A/B-first hoặc transcript là bonus).

### 6.6. Bản dịch EN–VI (v1.2)

Bản dịch là tuỳ chọn, mặc định tắt; bật và chọn **Nguồn dịch** (`Tự động` / `On-device` / `YouTube`) trong **Cài đặt → Bản dịch**. Khi có trạng thái cần chú ý (đang kiểm tra/tải, lỗi, hint, nút Thử lại), một **thanh trạng thái dịch** mảnh nằm dưới `VideoHeader`; khi mọi thứ ổn, danh sách tự hiện EN + VI mà không cần thanh. Không có card lặp câu: danh sách riff là nơi duy nhất hiện bản dịch.

Khi bật, **danh sách riff** hiện VI ngay dưới EN (màu muted, nhỏ hơn); đây là nơi duy nhất hiện bản dịch của câu. YouTube map toàn bộ cue `tlang=vi` đã fetch một lần; on-device dịch câu đang thấy theo thứ tự tài liệu, câu active do controller dịch và seed vào list, hàng đợi tuần tự và cache text đã chuẩn hoá trong session — controller và list dùng chung cache nên không dịch lại cùng một câu. Cuộn tới đâu dịch tới đó; dòng đang dịch hiện “Đang dịch…”, lỗi giữ EN và không spam lỗi từng dòng.

- **Tự động:** dùng Chrome Translator chỉ khi `availability()` trả `available`; nếu không, dùng YouTube. Không tự tải gói ngôn ngữ.
- **On-device:** `Translator.availability/create({ sourceLanguage: 'en', targetLanguage: 'vi' })` trong side panel. Gói cần tải chỉ tải khi người học chọn On-device hoặc bấm nút tải; hiện tiến độ. Một translator + cache text dùng chung cho câu active và list trong session; sequence token bỏ kết quả muộn. Không gửi text/audio ra ngoài.
- **YouTube:** thêm/thay `tlang=vi` trên URL timedtext của đúng track EN đã chọn; chỉ dùng khi track có `isTranslatable: true`. Content script và Android fallback dùng cùng quy tắc. Kết quả có `lang: 'vi'`, giữ `track` nguồn, không ghi cache/`VideoRecord`/drill. `not-translatable` không fallback Android.
- **Căn thời gian:** `translationForRange` lấy cue dịch chồng lấn `[startMs, endMs]`, ghép theo thứ tự và dedupe; không overlap thì lấy cue gần nhất trong 500ms; vẫn không có thì trả `null` và thanh dịch hiện hint. `segmentTranslationsFromCues` áp cùng quy tắc cho mọi riff trong danh sách.
- **Cache/lỗi:** cache YouTube theo `videoId + lang` trong session; `empty-track`/`fetch-failed` retry tự động một lần rồi hiện nút Thử lại. Không tự đổi nguồn sau khi người học đã chọn.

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
- Lần đầu cấp quyền: đóng tab quyền ngay, chờ tab YouTube active lại (tối đa ~0,8s), settle 150ms rồi thu — không bắt người học bấm Ghi âm lần nữa.
- Auto-stop: `min(15s, max(6s, segmentDuration + 2s))`; cho stop sớm.
- Giữ **2 take** trong session; take 1 chẩn đoán, take 2 sau khi nghe A/B/A. Take 2 là tùy chọn: người dùng có thể chấm Đạt/Chưa ngay sau take 1 đã review.
- Đóng panel khi đang thu sẽ mất take; cảnh báo trước. Offscreen document là v2. Cảnh báo hiện là copy tĩnh + `beforeunload`; Chrome side panel có thể bỏ qua `beforeunload`, nên coi đây là biện pháp nhắc nhở, không phải chặn tuyệt đối.
- Đọc `getSettings()` của stream take thật; nếu thiết bị bỏ qua mono/48 kHz thì hiện cảnh báo nhỏ nhưng vẫn thu.
- Không auto-play bản ghi; nút “Nghe cặp” chạy A/B/A: original → 0,4s → take → 0,4s → original.
- Hiển thị duration delta (“bạn nói dài hơn 1,4s”); chỉ là tín hiệu, không phải điểm.
- Không persist audio v1; revoke object URL cũ.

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

type Index = {
  version: 1;
  videoIds: string[];
  settings: {
    defaultRepeats: number;   // legacy; v1.2 không đọc
    defaultRate: number;      // 1.0
    gapMode: 'short' | 'normal' | 'long'; // legacy; v1.2 không đọc
    uiLang: 'vi' | 'en';
    theme: 'light' | 'dark' | 'system'; // system
    themeStyle: 'comic' | 'minimal';   // comic
    translationEnabled: boolean;        // false
    translationSource: 'auto' | 'on-device' | 'youtube'; // auto
    practiceMode: 'practice' | 'watch'; // watch
    autoScroll: boolean;               // true; Xem tự cuộn theo câu đang phát
    lookupEnabled: boolean;            // true
    lookupSelection: boolean;          // true; bôi đen để tra
    lookupDoubleClick: boolean;        // false; click đúp một từ
    lookupAutoOpen: boolean;           // true; tắt thì hiện nút Tra
    lookupPage: boolean;               // true; bôi đen trên mọi trang
  };
};

// keys:
//   video:<videoId>    -> VideoRecord
//   progress:<videoId> -> Progress
//   index              -> Index
```

- `id = seg_<startMs>`; ổn định qua re-fetch. Không dùng `segmentIndex` làm key stats.
- `defaultRepeats`, `gapMode`, `RiffState.repeats` giữ trong schema để index cũ đọc được; v1.2 không dùng để điều khiển playback.
- Bản dịch là **session-only** trong v1.2: không thêm field vào `VideoRecord`/`TranscriptRecord`, không persist text dịch.
- `practiceMode` và `autoScroll` là preference toàn cục từ v1.3, không thuộc video; đổi video không reset. Mặc định `watch` + `autoScroll: true`; index cũ thiếu field nhận default qua zod.
- `lookup*` là preference toàn cục từ v1.4; mặc định bật bôi đen, tắt click đúp, tự mở card. Đổi video/mode không reset. Không lưu kết quả tra vào storage (chỉ cache session trong bộ nhớ). `lookupPage` mặc định bật từ v1.5.
- `themeStyle` là preference toàn cục từ v1.5, tách khỏi `theme` (Sáng/Tối/Hệ thống); mặc định `comic`, mirror `localStorage` để tránh nháy skin.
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
├── wxt.config.ts
├── vitest.config.ts             # @/ alias cho test
├── components.json
├── entrypoints/
│   ├── background.ts            # message router + tab resolution + fallback fetch
│   ├── content.ts               # video controller + loop + SPA/ads/visibility
│   ├── content/transcript.ts    # runtime caption fetch + srv3 parse
│   ├── youtube-main.content.ts  # MAIN world: player response + getAudioTrack
│   ├── lookup.content.tsx       # page-wide lookup Shadow DOM (mọi trang)
│   ├── mic-permission/          # extension page xin quyền micro
│   │   ├── index.html
│   │   ├── main.tsx
│   │   └── page.css
│   └── sidepanel/
│       ├── index.html
│       └── main.tsx
├── app/sidepanel/
│   ├── App.tsx                  # nối controller, render PanelView
│   ├── panel-view.tsx           # composition shell
│   ├── use-panel-controller.ts  # state + drill + hành động liên feature
│   ├── use-panel-state.ts       # store view, prefs, session, lookup, translation
│   ├── use-panel-drill.ts       # nối drill/recorder/A-B-A + hành động transport
│   ├── components/              # panel-{header,content,footer,dialogs}, loading-riffs
│   ├── store/                   # một zustand store dùng chung, tách theo slice
│   ├── rules/                   # thuần: range, drill, copy, guard — tách theo nhóm
│   ├── guards.ts                # runtime reply guards
│   ├── progress.ts              # đọc/ghi progress debounce
│   ├── messaging.ts             # sendRouteMessage
│   ├── apply-theme.ts           # áp .dark, mirror localStorage
│   ├── fonts.css                # @fontsource, panel only
│   ├── style.css
│   └── hooks/usePracticeModePreference.ts
├── features/
│   ├── drill/{components,hooks} # DrillControls, LoopBar, Rating, Recorder, TakeReview, ManualAbPanel · useDrill, useRecorder + hooks/recorder/, useAbaPlayback
│   ├── lookup/{components,hooks} # LookupCard, PageLookupOverlay · useTextLookup, useLookupPreference
│   ├── session/{components,hooks} # VideoHeader, SavedVideosDialog · useRiffSession + hooks/riff-session/, useProgressPersistence
│   ├── settings/{components,hooks} # SettingsDialog · useThemePreference
│   ├── transcript/{components,hooks} # SegmentList · useAutoScrollPreference
│   └── translation/hooks/       # useRiffTranslation + translation-view, use-translation-request, youtube-translation · useSegmentTranslations, useTranslationPreference
├── lib/
│   ├── messages.ts              # contract
│   ├── background-router.ts     # stateless command router (ports)
│   ├── background-transcript.ts # ANDROID fallback + parse in background
│   ├── player-relay.ts          # MAIN ↔ isolated relay protocol
│   ├── youtube.ts               # URL, track, srv3/json3 parse, merge, errors
│   ├── youtube-dom.ts           # video selection, visible layout, ad/live helpers
│   ├── loop.ts                  # state machine + gap (engine)
│   ├── drill.ts                 # drill state machine
│   ├── modes.ts                 # practice mode capabilities + playing-segment helper
│   ├── cues.ts                  # cue nghe đuôi/trọng âm/nối
│   ├── lookup.ts                # external dictionary/translation fetch + cache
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
│   └── TranslationBar.tsx       # dùng chung bởi panel + SettingsDialog
├── public/theme-init.js         # áp theme + skin trước paint (CSP-safe)
├── styles/page-lookup.css       # token/utility dùng chung cho card trên trang
├── docs/
└── tests/
    ├── app/sidepanel/{apply-theme,guards,store}.test.ts
    ├── entrypoints/content/transcript.test.ts
    ├── lib/{youtube,loop,drill,modes,cues,lookup,lookup-settings,recorder,storage,format,background-transcript,background-router,translation,shared-translator,utils}.test.ts
    └── fixtures/youtube.ts
```

**Nguyên tắc:** `lib/` không được import `chrome.*` (trừ `storage.ts`). Nhờ vậy unit test chạy bằng Vitest thuần, và sau này port sang web/mobile chỉ cần thay lớp playback.

## 11. Tech stack

- **WXT 0.21** — framework extension, sinh manifest, HMR, side panel, content script `world: 'MAIN'`.
- **React 18 + TypeScript**
- **Tailwind CSS v4** — CSS-first, `@theme`, plugin `@tailwindcss/vite`.
- **shadcn/ui (Base UI, style `base-nova`)** — **mọi primitive UI copy từ shadcn**, không tự viết design system. Kiểu mặc định **Comic**: giấy ấm, viền mực, hard offset shadow; font Bangers + Nunito local. Kiểu **Gọn** thay token màu, border mảnh và shadow mềm, giữ nguyên component. Chế độ **Sáng / Tối / Hệ thống** ([ADR-0001](../../../adr/0001-light-dark-system-theme.md)) áp class `.dark` lên `<html>`, lưu ở `settings.theme` (mặc định `system`); kiểu lưu ở `settings.themeStyle` (mặc định `comic`); cả hai mirror `localStorage` để không nháy khi mở panel.
- **zustand** — state UI dùng chung cho side panel: video, transcript, drill, recorder, progress. Logic thuần vẫn ở `lib/*.ts`; store chỉ là glue, không chứa business rule.
- **zod** — validate storage/message/transcript ở boundary; hỗ trợ `parserVersion` + migration. Không dùng để parse srv3.
- **sonner** — toast lỗi mic/caption/ads/lưu; dùng component `sonner` của shadcn.
- **Vitest** cho unit test `lib/`.
- **pnpm**.
- Không state library nặng, không TanStack Query/Router/Table, không axios, không react-hook-form, không i18next, không date-fns, không dnd-kit, không recharts, không firebase, không react-player/hls.js.
- `@tanstack/react-virtual` chỉ thêm ở v1.1 nếu transcript > 200–300 dòng; chưa thêm v1.
- Không thêm dependency parser XML; parse srv3 bằng `DOMParser` ở content script/side panel hoặc parser `<p>` nhỏ trong `lib/`.

**Component shadcn dùng trong v1:** `button`, `slider` (đã có), `card`, `badge`, `separator`, `progress`, `skeleton`, `scroll-area`, `tooltip`, `toggle-group`, `select`, `alert`, `alert-dialog`, `dialog`, `sonner`. Không tự viết primitive mới nếu shadcn có.

**Pattern zustand:** VMS (`/home/vms2/Vms/vms_app_frontend`) dùng `zustand/vanilla` + provider cho từng feature. Riff chỉ có một side panel, nên dùng **một store `create()` với slices**; không cần provider. Nếu cần test store, tách `createRiffStore()` và test bằng `createStore`.

**Spike đã xác nhận (2026-12-01):** `shadcn init` không nhận WXT; dùng `components.json` thủ công + `pnpm dlx shadcn@latest add`; override `baseUrl`/`paths` trong `tsconfig.json` gốc. Chi tiết: [`docs/research/spikes/2026-12-01-wxt-tailwind-shadcn.md`](../../../research/spikes/2026-12-01-wxt-tailwind-shadcn.md).

## 12. Testing

### 12.1. Unit (Vitest, không Chrome)

| File | Test |
|---|---|
| `lib/youtube.ts` | 6 dạng URL; chọn track manual→asr; parse srv3 `<p>` (bỏ `a="1"` rỗng); json3 ASR rolling dedupe; `end = next.t`; `dDurationMs` thiếu; `baseUrl` relative/escaped/đã có `fmt`; 200 body rỗng; client version cutoff; `pot` + `c=WEB`; live/age-restricted; min/max duration; pre-roll/tail; dấu phẩy soft boundary |
| `lib/loop.ts` | một lượt `gapMs: 0` đi `playing → gap → done`, không chạy lượt hai; engine vẫn đúng với 3 lượt/gap; stop giữa chừng; đổi rate giữa chừng; dynamic safety/`stopAtMs`; end clamp; stop reason; repeat 1 và 9; invalid config |
| `lib/translation.ts` | resolve Auto/On-device/YouTube theo availability; `translationForRange` overlap/không overlap/ngưỡng 500ms; copy lỗi; cache key + retry predicate |
| `lib/drill.ts` | select→listen→loop→record→review→rate→next; cancel giữa; video change; take 2; mic denied/granted |
| `lib/lookup.ts` | chuẩn hoá text; word vs phrase; gọi dictionary + translation; dictionary 404 vẫn giữ VI; translation lỗi vẫn giữ definition; rate-limit; cache session |
| `lib/storage.ts` | id ổn định khi re-parse; key tách; migration (kể cả `translationEnabled`/`translationSource`/`lookup*`/`themeStyle`); quota eviction; cache TTL; serialize/flush |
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
15. Nguồn Tự động/On-device/YouTube: Chrome có/không có Translator, video có/không có `tlang`, tải gói ngôn ngữ, lỗi `not-translatable`.
16. Manual A/B không hiện thanh dịch; A/B/A, Đạt/Chưa, mic flow không đổi.
17. Mở Cài đặt bằng bánh răng; đổi theme/kiểu/tự cuộn/nguồn dịch/lookup trigger, đóng mở lại panel vẫn giữ.
18. Bôi đen một từ và một cụm trong transcript → card đúng vị trí, nghĩa VI; từ đơn có definition/phát âm; click thường hoặc nút Phát vẫn phát câu; click đúp chỉ mở card khi bật trigger; API lỗi có Thử lại.
19. Bôi đen trên một trang không phải YouTube → card hiện trong Shadow DOM đúng vị trí, không vỡ CSS trang; chọn trong input/contenteditable không kích hoạt; tắt “Tra từ trên mọi trang” thì không còn card.
20. Đổi kiểu Comic ↔ Gọn ở cả sáng/tối → token, border, shadow và font đổi đúng; reload panel không nháy skin.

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
| YouTube ToS | Trung bình | Chỉ đọc caption/điều khiển `<video>`; không tải/rehost; cân nhắc trước khi phát hành rộng |
| Side panel đóng khi đang thu | Chắc chắn | Cảnh báo; v1 không cứu; offscreen v2 |

## 14. Tiêu chí hoàn thành v1

- [ ] Cài unpacked từ `.output/chrome-mv3` thành công trên Chrome 114+.
- [ ] Mở video YouTube có caption tiếng Anh → side panel hiện danh sách riff trong < 3 giây (hoặc cache).
- [ ] Không caption → manual A/B vẫn loop + ghi âm + rating được.
- [ ] Click riff → phát đúng một lượt, dừng đúng chỗ; Phát lại chạy thêm một lượt; đổi rate không sai điểm kết thúc.
- [ ] Bật Bản dịch trong Cài đặt → chọn được nguồn Tự động/On-device/YouTube; lỗi nguồn có hint, không crash; danh sách hiện EN+VI, thanh trạng thái chỉ hiện khi cần.
- [ ] Bôi đen một từ/cụm trong transcript → card nghĩa VI; từ đơn có definition/phát âm; click thường vẫn phát câu; API lỗi có Thử lại.
- [ ] Cài đặt mở từ bánh răng; theme/tự cuộn/nguồn dịch/trigger lookup persist qua lần mở panel sau.
- [ ] Bật Bản dịch → mỗi câu trong danh sách có VI: YouTube hiện đủ ngay, on-device dịch theo viewport và không dịch lại câu đã có.
- [ ] Chuyển Luyện ↔ Xem → dừng sạch loop/ghi âm/A-B/A, giữ vị trí video và câu đang chọn; Xem highlight câu đang phát, bấm câu để tua + phát, tự cuộn theo câu (toggle được); Luyện giữ nguyên flow cũ.
- [ ] Ghi âm → thu ngay, không countdown; nghe A/B/A, duration delta, take 1/take 2; không bleed ở repeat-after.
- [ ] Đánh dấu Đạt/Chưa; đóng/mở panel → vẫn nhớ riff/tiến độ.
- [ ] Ads/tab ẩn/video đổi không làm loop chạy sai.
- [ ] Mic denied/lần đầu → onboarding page hoặc thông báo rõ.
- [ ] `pnpm test` xanh; `pnpm run build` ra `.output/chrome-mv3`.

## 15. Chế độ Luyện / Xem (v1.3, issue #25)

**Chế độ** là cách dùng panel, không phải kỹ thuật drill. `PracticeMode = 'practice' | 'watch'`, lưu ở `Settings.practiceMode`, mặc định `watch` (Xem đứng đầu picker). Đổi video không đổi mode.

| Mode | Nhãn | Drill | Playback |
| --- | --- | --- | --- |
| `watch` | Xem | Không | Video phát liên tục bằng control của YouTube |
| `practice` | Luyện | Có | Riff một lượt; người học bấm Phát lại/Ghi âm |

- Capability thuần ở `lib/modes.ts` (`drill`, `continuousPlayback`, `label`, `hint`) để UI chỉ hỏi “mode này có drill không?”. Nói đuổi/Dictation sau này thêm entry + option, không sửa layout hiện tại.
- Header có segmented control Xem/Luyện (Xem đứng trước, mặc định); chip thương hiệu đổi “Luyện nói” ↔ “Đang xem”. Panel **fluid width**: Chrome quản lý độ rộng, layout kéo giãn khi người học kéo panel; vẫn một cột, không dashboard.
- **Luyện:** giữ nguyên transport, recorder, rating, A/B/A, manual A/B, take review và hợp đồng `PLAY_RIFF` một lượt. Click câu = chọn + phát riff.
- **Xem:**
  - Ẩn `DrillControls`, `TakeReview`, manual A/B/dialog.
  - Video do YouTube điều khiển; Riff poll `GET_VIDEO_STATE` thích ứng (1s khi đang phát, 2s khi pause, 5s khi tab YouTube hoặc panel ẩn) để highlight. Panel derive câu đang phát từ clock trong store, nên chỉ re-render khi câu đổi chứ không re-render toàn panel theo từng tick.
  - `playingSegmentId(segments, currentTimeMs)` trả câu đang chứa clock; ở khoảng lặng giữ câu vừa đi qua để highlight không nhấp nháy; trước câu đầu trả `null`.
  - **Tự cuộn** (mặc định bật, toggle trong **Cài đặt → Học**, lưu `Settings.autoScroll`): khi câu đang phát đổi, cuộn mượt để neo hàng ở **giữa** viewport; nếu hàng đã ở giữa thì không cuộn. Tắt toggle → danh sách đứng yên khi video chạy. Tạm dừng tự cuộn khi card tra từ đang mở.
  - Click câu gửi `SEEK_TO { timeMs: startMs, play: true }`: dừng loop cũ nếu còn, cập nhật câu đang chọn + progress, tua và phát. Không dùng `PLAY_RIFF`.
  - Không transcript → notice “Xem cần phụ đề”, gợi ý chuyển Luyện để dùng A/B.
- **Chuyển mode:** `aba.cancel()`, `recorder.reset()` (dừng mic, bỏ take dở, đóng trang quyền nếu còn), `drill.cancel()`. Luyện→Xem dừng loop nếu đang chạy và đặt video rate 1; Xem→Luyện gửi `STOP` để pause tại chỗ. Không seek, không tự phát riff, giữ `activeSegmentId`.
- **Bản dịch:** bỏ card “Câu đang luyện” (lặp câu); nguồn dịch và nút tải/thử lại nằm trong **Cài đặt → Bản dịch**; ngoài panel chỉ còn thanh trạng thái mảnh khi cần. Danh sách là nơi duy nhất hiện EN+VI. Ở Xem, target dịch là câu đang phát (fallback câu đang chọn trước câu đầu); ở Luyện là câu đang chọn. Cache text dùng chung controller/list.
- **Không đổi:** loop engine, drill state machine, recorder state machine, `PLAY_RIFF`/`STOP`/`SET_RATE`, storage transcript/progress, privacy của transcript/translation (tra từ là ngoại lệ ở §16).
- **Để sau:** nút play/pause riêng trong panel Xem, auto-scroll thông minh tạm dừng khi người học tự cuộn, shadowing/dictation.

## 16. Cài đặt + tra từ/cụm từ + kiểu giao diện (v1.4–v1.5)

**Cài đặt** là một dialog trong side panel, mở bằng bánh răng ở header; không có trang options riêng. Header còn logo, chip mode, **Xem/Luyện**, video đã lưu và bánh răng. Theme, kiểu giao diện, bật/tắt + nguồn dịch, tự cuộn và trigger tra từ nằm trong dialog; thay đổi áp dụng ngay, lưu `chrome.storage.local`.

| Nhóm | Nội dung |
| --- | --- |
| Giao diện | Kiểu Comic / Gọn; chế độ Sáng / Tối / Hệ thống |
| Học | Tự cuộn transcript khi Xem (`Settings.autoScroll`) |
| Bản dịch | Bật/tắt, nguồn Tự động/On-device/YouTube, trạng thái + tải gói/thử lại |
| Tra từ & cụm từ | Bật/tắt, trigger bôi đen/click đúp, tự mở kết quả, tra trên mọi trang, disclosure API ngoài |

- **Kiểu giao diện:** `themeStyle` (`comic` mặc định / `minimal`) độc lập với `theme` sáng-tối. Skin Gọn chỉ override token và một số utility (border mảnh, shadow mềm, bỏ font display, bỏ chấm nền), không fork component. `data-theme-style` trên `<html>` (panel) hoặc wrapper trong Shadow DOM (card trên trang); `theme-init.js` đọc mirror `localStorage` trước paint.
- **Tra từ trong panel:** bôi đen text tiếng Anh trong danh sách câu. Selection phải bắt đầu trong `[data-lookup-text]`; timestamp, trạng thái và bản dịch VI không phải vùng tra. Click đúp một từ là trigger tuỳ chọn; khi bật, click chọn câu trễ ~220ms để riff không phát trước khi card mở. Row là `div role="button"` có nút **Phát** riêng; click row hoặc nút đều phát/chọn câu, drag chọn chữ không phát.
- **Tra từ trên trang:** content script riêng (`lookup.content.tsx`, `matches: <all_urls>`) dựng card trong Shadow DOM để không đụng CSS/JS của trang. Cùng trigger, card và API với panel; bỏ qua selection trong input/textarea/contenteditable và trong chính card. `lookupPage` mặc định bật; tắt trong Cài đặt thì content script không mount UI. Host permission của API vẫn hẹp; quyền đọc mọi trang đến từ `content_scripts.matches` và hiện cảnh báo khi cài.
- **Cầu nối content script:** `chrome.storage.local` bị giới hạn `TRUSTED_CONTEXTS`, nên background đọc `Index.settings` và gửi slice lookup/theme qua runtime message; content script không đọc storage trực tiếp. Background cũng nhận `LOOKUP_TEXT` và fetch hộ: `fetch` trong content script chịu CSP `connect-src` của trang (GitHub/X chặn), còn service worker dùng host permission của extension. Background không giữ cache bền; cache session nằm ở phía gọi (panel) hoặc trong bộ nhớ worker.
- **Card:** neo theo `Range.getBoundingClientRect()`, ưu tiên dưới vùng chọn, đổi lên trên khi thiếu chỗ; tối đa ~340px, cuộn trong card. Từ đơn hiện nghĩa VI, phiên âm, definition + ví dụ (tối đa 3 nghĩa, 2 definition/mỗi nghĩa) và nút nghe phát âm bằng TTS trên máy; cụm từ chỉ hiện nghĩa VI nhưng vẫn nghe được cả cụm. Không dùng audio CDN của dictionary (URL hiện trả 404). Đóng bằng X, click ra ngoài, scroll, Escape, đổi video hoặc đổi mode.
- **Nguồn:** `api.dictionaryapi.dev` cho từ đơn và `api.mymemory.translated.net` cho nghĩa EN–VI/cụm từ; không key, không backend. Panel fetch trực tiếp; card trên trang nhờ background fetch hộ. Cache session 1 giờ theo text đã chuẩn hoá. Dictionary lỗi vẫn giữ nghĩa VI; translation lỗi vẫn giữ definition. Cả hai lỗi → card lỗi + Thử lại.
- **Chuẩn hoá:** gộp whitespace, bỏ dấu câu bao ngoài, giới hạn 80 ký tự; từ đơn cho phép apostrophe/hyphen. Không tra chuỗi rỗng/quá dài. Card trên trang đóng khi click ngoài, scroll, Escape hoặc navigation (`popstate`/`yt-navigate-finish`).
- **Riêng tư:** đây là tính năng duy nhất gửi text ra ngoài; mặc định bật nhưng có toggle trong Cài đặt và disclosure trong dialog/card. Bật tra trên mọi trang nghĩa là chữ bôi đen ở bất kỳ trang nào cũng có thể được gửi khi người học chủ động tra; tắt toggle thì content script không mount UI. Bản dịch transcript và phát âm vẫn on-device/YouTube.
- **Không làm trong v1.5:** lưu từ/cụm vào vocab list, Alt+click, options page, từ điển offline, đồng bộ setting giữa nhiều cửa sổ.
