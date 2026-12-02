---
title: Rà soát spec Riff v1 với các app tương tự
date: 2026-12-01
status: done
scope: design-spec, shadowing flow, roadmap; so sánh 20 app/tool; kiểm chứng kỹ thuật
---

# Rà soát spec Riff v1

**Ngày:** 2026-12-01
**Tài liệu được rà:** [`design-spec.md`](../../product-truth/projects/riff/design-spec.md), [`drill-loop.md`](../../product-truth/flows/drill-loop.md), [`roadmap.md`](../../product-truth/projects/riff/roadmap.md).
**Cách đọc:** **P0** = phải sửa trước khi viết code sản phẩm; **P1** = sửa trong v1; **P2** = v1.1.
**Trạng thái:** đây là bản ghi findings tại thời điểm review. Spec đã được patch lên v1.1 sau đó; các câu “spec §…” phản ánh bản trước patch.

---

## 0. Kết luận

Spec có **kiến trúc đúng** và **ranh giới đúng**: side panel, `lib/` thuần, content script chỉ chạm `<video>`, transcript best-effort, không chấm điểm. Nhưng spec **chưa implementation-ready** ở đúng phần tạo ra sản phẩm: vòng drill.

Bốn phát hiện lớn:

1. **Riff đang gọi là “shadowing” nhưng mặc định làm repeat-after, và loop engine không có chỗ để người học nói.** Spec đếm `repeatsDone` rồi `done`; không có gap. Kết quả là “nghe N lần → ghi âm”, không phải “nghe → nói theo → so”. Đây là lỗi P0.
2. **“Record & compare” không còn là khoảng trống thị trường.** Ít nhất 10 sản phẩm 2025–2026 đã làm vòng này, gồm eJOY (Việt Nam, 700K user), Deep Shadow (local/free/no account), Enjoy Echo, Sada, Trancy, Lingopie. Định vị phải đổi từ “chưa ai làm” sang “tổ hợp local + không account + nhớ từng câu + tiếng Việt + fallback A/B”.
3. **Rủi ro kỹ thuật số 1 là caption YouTube, không phải UX.** Spec hardcode `ANDROID 19.09.37` — version này đã trả HTTP 400. Spec còn nối `baseUrl + "&fmt=json3"` trong khi `baseUrl` đã có `fmt=srv3`, nên nhận XML thay vì JSON; và ASR json3 là rolling window, nối naive sẽ lặp text. Phải sửa pipeline và test trước khi build UI.
4. **Các giả định lưu trữ, ghi âm và vòng lặp đang sai hướng.** Key theo `segmentIndex` sẽ hỏng khi thuật toán chia câu đổi; `echoCancellation`/`noiseSuppression` (và AGC mặc định) bóp đúng các âm cuối người Việt cần nghe; `MediaRecorder` trễ 0,5–1 giây; rAF **dừng** khi tab ẩn nhưng video vẫn phát; và prompt mic trong side panel có thể bị Chrome suppress.

Sáu việc phải làm trước khi code:

| # | Việc | Mức |
|---|---|---|
| 1 | Spike caption trên 20–30 video thật: client 20.x + `URL.searchParams`, runtime `getAudioTrack` + `pot` + `c=WEB`, fallback A/B | P0 |
| 2 | Viết lại parser ASR: ưu tiên srv3 `<p>`, dedupe json3 rolling, `end = next.t`, không dùng `dDurationMs` làm end | P0 |
| 3 | Chốt lại contract loop: `repeats`, `gap`, event `playing/gap/done`, ai sở hữu state; guard tab ẩn/seek/autoplay | P0 |
| 4 | Đổi storage sang key theo video + ID ổn định (startMs), serialize write, parser version | P0 |
| 5 | Sửa recording: mic onboarding page, tắt cả 3 DSP, pre-warm/countdown, auto-stop, A/B/A, cảnh báo đóng panel | P0 |
| 6 | Định nghĩa vòng drill + UI đánh giá “đạt/chưa”; cắt `shadow` khỏi v1, đổi nhãn thành “Nhắc lại” | P0 |

---

## 1. Spec đang đúng gì

Giữ nguyên:

- **Side panel thay vì overlay.** Các app sống lâu (Language Reactor, Lingopie, eJOY) đều phải vá liên tục khi nền tảng đổi; side panel tránh được lớp lỗi đó.
- **`lib/` thuần, không `chrome.*`.** Đúng cho test và port sau này.
- **Chỉ phụ thuộc `<video>`.** Giảm bề mặt vỡ DOM.
- **rAF thay `timeupdate`.** Đúng; sai số 16ms so với ~250ms.
- **Không chấm điểm phát âm ở v1.** Đúng cả về kỹ thuật lẫn sản phẩm: bằng chứng cho phoneme scoring còn yếu, ASR hay sai với accent Việt, và các app chấm điểm bị chê “phải giả giọng”.
- **Transcript best-effort + manual A/B.** Đây không chỉ là đường lui; nó nên là **first-class mode**, vì tỷ lệ video lấy được caption sẽ không bao giờ là 100%.
- **Comic theme, một cột ~400px.** Khác biệt, không giống dashboard.

Vấn đề không nằm ở kiến trúc. Nó nằm ở chỗ spec mô tả **một tool loop** nhưng chưa mô tả **một buổi luyện nói**.

---

## 2. Thị trường: “record & compare” đã có, nhưng chưa ai ghép đủ

Khảo sát ngày 2026-12-01. Bảng dưới chỉ giữ các cột liên quan đến job của Riff.

| App | Loop câu | Ghi âm | So A/B | Chấm điểm | Nhớ tiến độ | Local / no account |
|---|---|---|---|---|---|---|
| Language Reactor | ✅ auto-pause, replay | — | — | — | ◐ vị trí | ❌ server/Pro |
| Trancy | ✅ sidebar, practice | ✅ | ✅ | ✅ AI | ✅ | ❌ account/cloud |
| asbplayer | ✅ repeat N, auto-pause | — (chỉ record audio gốc) | — | — | ◐ session | ✅ |
| Migaku | ✅ nhiều playback mode | — | — | — | ✅ bookmark | ❌ account |
| Lingopie | ✅ auto-loop | ✅ Say It! | ✅ | ✅ 0–100 | ✅ | ❌ subscription |
| eJOY | ✅ 7 bước | ✅ Shadow/Role Play | ✅ | ✅ word-color | ✅ | ❌ account/cloud |
| InterSub | ◐ pause 1–2× câu | — | — | — | ◐ | ❌ AI server |
| Deep Shadow | ✅ | ✅ | ✅ original→take | — | — | ✅ |
| Enjoy Echo | ✅ + nối câu | ✅ giữ nhiều take | ✅ | ✅ | ✅ resume % | ❌ account |
| Sada | ◐ | ✅ | ✅ | ◐ word-match | ◐ | ✅ (web, model 250MB) |

**Đọc bảng:**

- **Record & compare cơ bản không còn trống.** Deep Shadow (free, local, không account), Enjoy Echo (side panel, giữ take, resume), eJOY (incumbent Việt Nam, 700K user), Sada (local, tiếng Việt) đều đã làm.
- **Không ai có đủ tổ hợp:** local + không account + không AI score + nhớ trạng thái từng câu + UI tiếng Việt + fallback A/B khi không có caption + merge caption thành câu 4–8 giây.
- **Đe dọa trực tiếp:** eJOY (thương hiệu + đủ 7 bước), Deep Shadow (cùng triết lý), Enjoy Echo (cùng workflow side panel, polish), Sada (local + tiếng Việt).

Hệ quả cho §1 của spec:

> **Sai:** “Các extension hiện có (Language Reactor, eJOY, Toucan) mạnh về phụ đề song ngữ và tra từ, nhưng không tối ưu cho vòng nói lại và so sánh.”

eJOY có Shadow game, ghi âm, tô màu từng từ, Role Play và dubbing. Câu trên đã lỗi thời từ 2025. Nên thay bằng:

> “Thị trường bị phân mảnh: subtitle suite mạnh về hiểu nhưng thiếu vòng nói; drill app mạnh về nói nhưng thường cần account/cloud/AI score; chưa app nào làm **local, không account, nhớ từng câu, tiếng Việt, chạy trên video YouTube tự chọn**.”

**Định vị đề xuất:**

> “Phòng tập nói 5 phút ngay trong YouTube: một câu, ba lần nghe, một lần thu, nghe lại cạnh bản gốc — không account, không AI, không upload giọng.”

### 2.1. Pattern UX đáng copy

| Pattern | Nguồn | Áp vào Riff |
|---|---|---|
| Danh sách câu + highlight + click-to-jump | LR, Trancy, asbplayer, Lingopie | Đã có trong UI preview; giữ |
| Repeat count, `0 = ∞` | asbplayer, SHADOWENG | V1: 1–9, default 3; cân nhắc 0 = ∞ |
| Ẩn chữ N lần đầu / chỉ hiện khi pause | asbplayer `repeats before showing`, `subtitleVisibility` | P2, nhưng data model phải cho phép |
| Pause 1×–2× độ dài câu | InterSub | Dùng cho gap: `max(1s, 0.55 × duration)` |
| Record auto-stop khi im lặng → tự phát original → take | Deep Shadow, Trancy V8 | P0/P1: auto-stop theo thời lượng; A/B/A bằng **một nút**, không tự phát ngay sau khi stop |
| Giữ nhiều take | Enjoy Echo | V1: 2 take trong session; persist ở P2 |
| Resume “câu 6/14, 43%” | Enjoy Echo | Thay `lastIndex` bằng `activeSegmentId` + status |
| Status `new/again/good` per riff | Chưa app nào làm đủ cho speaking | Thêm vào storage + UI |
| Focus mode ẩn video | Deep Shadow, SHADOWENG | P2 |
| Privacy copy rõ | Deep Shadow | Ngay v1: “Chỉ máy bạn. Không upload.” |

### 2.2. Pattern nên tránh

- **Đừng bắt account/login cho core loop.** Trancy bị chê re-login mỗi ngày; LR có login loop; eJOY bắt account.
- **Đừng gọi server cho caption/dịch.** Mỗi call là một điểm chết và một lý do để nghi ngờ privacy.
- **Đừng chấm điểm AI ở v1.** Lingopie bị chê score không đáng tin; eJOY/Trancy phụ thuộc cloud.
- **Đừng phơi 8 mode + 20 setting.** Migaku/asbplayer mạnh nhưng nặng; Riff nên có 3 nút chính.
- **Đừng overlay trong DOM YouTube.** Giữ side panel.

---

## 3. P0 — lỗi chặn, phải sửa trước khi code

### P0.1. Caption YouTube: bốn lỗi cụ thể và đường lấy đúng

Spec §6 hardcode client `ANDROID 19.09.37`, rồi fetch `baseUrl + "&fmt=json3"`. Kiểm chứng ngày 2026-12-01 cho thấy **bốn lỗi độc lập**:

1. **Version client đã chết.** `ANDROID 19.09.37` và `19.29.37` trả HTTP 400 `FAILED_PRECONDITION`; `20.03.25` và `20.10.38` trả 200, `playabilityStatus: OK`, 6 caption track. Đây là cutoff version, không phải thiếu `User-Agent`.
2. **Nối `&fmt=json3` là bug chắc chắn.** `baseUrl` do ANDROID trả đã có `fmt=srv3`; YouTube lấy tham số `fmt` đầu tiên và trả **XML**, nên `JSON.parse` ném lỗi. Phải dùng `URL.searchParams.set('fmt', ...)`.
3. **URL trong `ytInitialPlayerResponse` có `exp=xpe` trả 200 rỗng nếu thiếu PoToken.** Cùng video, URL do ANDROID 20.x trả (không `exp=`, không `pot=`) lại fetch được JSON/srv3 bình thường. Runtime player `#movie_player.getAudioTrack()?.captionTracks` chỉ có `pot` **sau khi video play**; fetch cần `pot` + `c=WEB` + `fmt=srv3` — thiếu `c=WEB` vẫn 0 byte.

**Lỗi thứ tư — ASR merge:** json3 ASR là **rolling window**, event chồng lấn, có `aAppend`/newline. Nối naive như spec sẽ **lặp text và sai timeline**. `srv3` cho 533 dòng non-empty sạch thay vì 1.065 event json3. Ngoài ra `dDurationMs` là thời gian hiển thị, không phải thời lượng phát; `end` phải lấy từ `next.t`. ASR 2026 **có thể có dấu câu**, đừng giả định luôn không có.

**Đường lấy caption đề xuất (layered, không đặt cược một đường):**

```text
[MAIN-world content script]
  đọc ytInitialPlayerResponse → metadata + track list (luôn có)
  đọc #movie_player.getAudioTrack()?.captionTracks → nếu video đã play thì có pot
  postMessage({ tracks, playerResponse, hasPot }) → isolated content script

[Isolated content script]
  nếu có pot: fetch same-origin với fmt=srv3, c=WEB, giữ pot/potc
  nếu không pot hoặc fetch rỗng: fallback ANDROID 20.x (same-origin hoặc background)
  parse srv3 → segments
  gửi kết quả cho side panel; kiểm tra videoId trước khi render

[Background]
  router + fallback ANDROID fetch (host_permissions), AbortController 10s
```

Thứ tự thực dụng:

1. **Video đang play** → runtime track có pot + `c=WEB` (tốt nhất, kể cả video cần đăng nhập).
2. **Video đang pause** → ANDROID 20.x trước (content script same-origin tự gửi cookie; background là fallback).
3. **Cả hai fail** → page response chỉ để lấy metadata; transcript panel scrape là fallback tuỳ chọn, **chưa xác minh**; cuối cùng là A/B thủ công.
4. Không bao giờ coi **HTTP 200 body rỗng** là thành công.

**Parser/merge:**

- Ưu tiên **srv3** `<p t d>`; bỏ `<p a="1">` rỗng; `end = next.t`; gộp theo dấu câu (nếu có), gap > 700ms, max 90 ký tự.
- Fallback json3: bỏ event `aAppend`/newline, dedupe overlap, `end = next start`; không dùng `dDurationMs` làm end.
- Track: manual (`kind !== 'asr'`, `vssId` không bắt đầu `a.`) → ASR; đọc cả `name.simpleText` và `name.runs[0].text`; `baseUrl` relative thì resolve với `https://www.youtube.com`.
- Parse srv3 ở content script/side panel (có `DOMParser`) hoặc parser `<p t d>` nhỏ trong `lib/`; không dùng `DOMParser` trong service worker.
- Live: không có caption track ổn định, `duration = Infinity` → disable loop/transcript.
- Age-restricted: cookieless thường `LOGIN_REQUIRED`; page context có cookie có thể được — chưa xác minh.

**Spike gate:** chạy trên **20–30 video** (manual en, ASR only, không caption, age-restricted, live, Shorts, video dài, nhiều track) trước khi build UI. Đo **200-có-data / 200-rỗng / 400/403**, không chỉ `res.ok`. Nếu tỷ lệ lấy được < 70–80%, sản phẩm phải đổi chiến lược (A/B-first hoặc transcript là bonus).

**Ghi chú:** kết quả đo từ IP datacenter, chưa đăng nhập, một video; có thể khác máy người dùng. Phải lặp lại trong Chrome thật trước khi chốt. `get_transcript` đã thử và trả 400 — đừng phụ thuộc.

### P0.2. Loop engine thiếu gap, thiếu repeats trong contract, thiếu event

Ba mâu thuẫn trong spec:

- §5 `PLAY_SEGMENT { start, end, rate }` **không có `repeats`**, nhưng §7 dùng `targetRepeats`.
- §5 không có message/content→panel event nào cho “hết lượt/dừng”, nhưng flow nói content script báo về.
- §8 nói shadow mode giảm volume còn 20%, nhưng contract không có `SET_VOLUME`.

Và lỗi sản phẩm lớn hơn: **không có gap**. Vòng hiện tại là:

```
play riff → hết → seek start → lặp N lần → done
```

Người học không có chỗ nào để nói. Đây là “nghe thụ động N lần”, không phải repeat-after. Các tool repeat cho learner (Repeat Player, WorkAudioBook, asbplayer, InterSub) đều có pause/gap; đó chính là chỗ người học nói.

**Đề xuất contract:**

```ts
export type Msg =
  | { type: 'GET_VIDEO_STATE' }
  | {
      type: 'PLAY_RIFF';
      startMs: number;
      endMs: number;
      rate: number;
      repeats: number;   // 1..9
      gapMs: number;     // thời gian để người học nói
    }
  | { type: 'STOP' }
  | { type: 'SET_RATE'; rate: number }
  | { type: 'FETCH_TRANSCRIPT'; videoId: string };

export type LoopEvent =
  | { type: 'LOOP_PHASE'; phase: 'playing' | 'gap' | 'done'; repeatIndex: number; repeats: number }
  | { type: 'LOOP_STOPPED'; reason: 'user' | 'ended' | 'video-changed' | 'hidden' | 'ad' }
  | { type: 'VIDEO_CHANGED'; videoId: string | null };
```

**State machine tối thiểu:**

```
idle → playing → gap → playing → … → done
         │        │
         └────────┴── stop → idle
```

- Content script sở hữu loop (vì rAF và `<video>` ở đó); side panel chỉ gửi lệnh và nghe event.
- Gap mặc định: `max(1000ms, 0.55 × (endMs - startMs))`; cho preset ngắn/vừa/dài.
- Sau lần cuối: `phase: 'done'`, video pause ở `startMs` (hoặc `endMs` nếu muốn nghe lại đuôi).
- Bỏ polling 100ms. Side panel nghe event; chỉ poll `GET_VIDEO_STATE` 1s/lần làm fallback hoặc khi cần. 10 msg/s còn đánh thức service worker liên tục; event/port rẻ hơn.
- **Ghi âm vẫn là một take riêng sau loop** ở v1: loop có gap để nói theo, sau đó bấm Record với countdown. Không cần ghi trong từng gap (phức tạp latency/trim). Đây là cách giữ scope mà vẫn sửa được lỗi “nghe thụ động”. Nếu muốn tiết kiệm thao tác, v1.1 có thể tự start recorder ở gap cuối.

**Guard bắt buộc (chi tiết ở P1 4.1):**

- **Tab ẩn:** rAF **dừng** khi tab hidden, nhưng video vẫn phát → loop không pause/seek và vượt xa segment. Nghe `visibilitychange`, pause cả video lẫn loop, phát `LOOP_STOPPED reason:'hidden'`.
- **Seek:** sau `currentTime = start`, đợi `seeked` rồi mới `play()`; giữ cờ `seeking`; threshold động theo `playbackRate` thay vì `-0.03` cố định (luôn cắt 30ms).
- **Autoplay:** `video.play()` từ message của side panel có thể bị `NotAllowedError` vì gesture nằm ở extension page, không phải frame YouTube. Cần một lần bấm “Bật phát” trên page, hoặc catch lỗi và hướng dẫn.
- **Chọn video:** `document.querySelector('video')` có thể trúng ad/miniplayer/preview. Dùng `#movie_player video` + `getVideoData().video_id`; fallback video visible lớn nhất.

**Ai chạy state machine:** `lib/loop.ts` giữ reducer thuần (`start`, `tick`, `stop`, `setRate`), content script gọi reducer và thực thi action lên video. Test reducer bằng Vitest, không cần Chrome.

**Tab resolution:** side panel không nhận được `sender.tab` (chỉ content script mới có). Background phải resolve tab YouTube đang active — `chrome.tabs.query({ active: true, lastFocusedWindow: true })`, hoặc `windowId` của side panel — rồi route lệnh. Cache `tabId`, refresh khi `tabs.onActivated`/`tabs.onUpdated`; nếu user chuyển sang tab khác, panel phải hiện “không có video YouTube” thay vì gửi lệnh nhầm tab. Spec hiện không nói gì về việc này.

### P0.3. Storage: key theo index sẽ hỏng

Spec §9:

```ts
stats: Record<string, { attempts; good; lastAt }> // key = `${videoId}:${segmentIndex}`
lastIndex: number
```

Hai vấn đề:

- Đổi thuật toán merge (rất chắc sẽ đổi sau khi test video thật) → index dịch → stats/“câu đang tập” gắn sai câu.
- Record không có metadata UI cần: channel, duration, thumbnail, per-segment `repeats`, `done/status`.

**Đề xuất — tách key, đừng rewrite cả kho mỗi 500ms:**

```ts
type Segment = { id: string; startMs: number; endMs: number; text: string };

type RiffState = {
  status: 'new' | 'again' | 'good';
  repeats: number;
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
    defaultRepeats: number;   // 3
    defaultRate: number;      // 1.0
    gapMode: 'short' | 'normal' | 'long';
    uiLang: 'vi' | 'en';
  };
};

// chrome.storage.local keys:
//   video:<videoId>    -> VideoRecord (metadata + transcript)
//   progress:<videoId> -> Progress (active riff, marks, status)
//   index              -> Index (danh sách video + settings)
```

- `id = seg_${startMs}` (hoặc hash startMs+text) — ổn định qua re-fetch.
- `done` suy ra từ `status === 'good'`; không lưu cờ riêng.
- `parserVersion` tăng mỗi lần đổi merge; cache chỉ dùng nếu khớp version.
- Cache transcript 7 ngày; mở panel dùng cache ngay, refresh nền.
- Quota: `chrome.storage.local` ~10MB (Chrome 114+; `unlimitedStorage` sẽ bỏ quota nhưng cần quyền và giải trình CWS). Cap 50 video hoặc 5MB, LRU + nút xoá; xử lý `QUOTA_BYTES` error.
- Debounce 500ms chỉ ghi `progress:<id>`; **flush** khi `pagehide`/`visibilitychange`/click riff; serialize write queue để tránh read-modify-write race.
- `setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' })` nếu content script không cần đọc storage.
- Dung lượng thực tế: raw srv3 19 phút ≈ 105KB, json3 ≈ 293KB; chỉ lưu segments đã gộp (~20–50KB/video), không lưu raw JSON. 10MB đủ cho hàng trăm giờ.
- MV3 service worker có thể bị kill; message router phải stateless, fetch caption có timeout/retry, không giữ state trong SW.

### P0.4. Ghi âm: DSP sai, mic permission bị suppress, latency chưa tính

Spec §8:

```ts
getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
```

Với mục tiêu **nghe lại giọng thật để so**, đây là sai hướng:

- `noiseSuppression` bóp sibilant/fricative — đúng /s/, /ʃ/, /f/, /θ/, những âm người Việt cần luyện.
- `autoGainControl` làm phẳng dynamics, mất trọng âm.
- `echoCancellation` có thể cắt đầu phát ngôn.
- Trong repeat-after, video đã pause; không cần AEC.

**Đề xuất:**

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

- **Mic permission không thể xin trực tiếp trong side panel.** Chrome có thể suppress prompt và trả `Permission dismissed`. Luồng đúng: lần đầu bấm Record → `navigator.permissions.query({ name: 'microphone' })`; nếu `prompt`, mở `mic-permission.html` (extension page/popup) với nút “Cho phép micro”, gọi `getUserMedia`, `track.stop()`, đóng page; sau đó side panel mới gọi `getUserMedia`. Nếu `denied`, deep-link `chrome://settings/content/siteDetails?site=chrome-extension://<id>/`.
- Trước prompt, hiện disclosure ngắn: “Riff ghi giọng bạn để nghe lại; bản ghi chỉ nằm trên máy, không gửi đi.” CWS yêu cầu prominent disclosure + consent dù chỉ lưu local.
- Chromium mặc định bật **cả AEC/NS/AGC**; spec chỉ set 2 nên AGC vẫn bật. Set cả 3 `false`; đọc `track.getSettings()` để kiểm tra.
- Đợi sự kiện `pause` của video **+ ~150ms** trước khi mở recorder; đừng chỉ gọi `video.pause()`.
- Pre-warm stream sau lần cấp quyền đầu; giữ stream trong session; `track.stop()` khi panel đóng.
- `MediaRecorder.start()` trễ 0,5–1s: gọi `start(1000)`, đợi `onstart`, rồi mới hiện countdown 3-2-1/beep. Không hứa “bấm là nói”.
- Set `mimeType: 'audio/webm;codecs=opus'` (fallback `audio/webm`), `audioBitsPerSecond: 128000`; revoke object URL cũ.
- Auto-stop: `min(15s, max(6s, segmentDuration + 2s))`; cho bấm stop sớm.
- Giữ **2 take** trong session; take 1 để chẩn đoán, take 2 sau khi nghe A/B/A.
- A/B/A một nút: original → 0,4s → take → 0,4s → original. Không tự phát ngay sau khi stop; người dùng bấm “Nghe cặp”. Hiển thị **duration delta** (“bạn nói dài hơn 1,4s”) — chỉ là tín hiệu khách quan, không phải điểm.
- Không auto-play bản ghi; có nút xoá; copy “Chỉ máy bạn. Không upload.”
- **Đóng panel khi đang thu sẽ mất take** (document bị huỷ). Cảnh báo trước; v1 không cố cứu bằng `pagehide`; offscreen document là v2.
- Xử lý mic denied / không có thiết bị / Bluetooth đổi route.

### P0.5. Vòng drill và đánh giá chưa được định nghĩa

Spec §2 nói “đánh dấu tốt/chưa tốt”, §9 có `stats.good`, §14 có checklist. Nhưng:

- Không có component/control đánh giá trong §10.
- Không định nghĩa “done”.
- Không có thứ tự: loop → record → nghe → đánh dấu → next.
- Không quyết định auto-advance.
- UI preview không có nút đánh giá.

**Đề xuất state machine drill:**

```
idle → listening (mẫu 1 lần, có chữ)
     → loop (3 lần, có gap)
     → recording (countdown → take 1)
     → reviewing (A/B/A + 1 cue)
     → take 2 (optional)
     → rated (Đạt / Chưa)
     → next (gợi ý, không ép)
```

- `lib/drill.ts` pure reducer + test; `useDrill` chỉ nối UI.
- `status: good` = người dùng quyết định chuyển; **không phải điểm chất lượng**. Progress bar tính theo số riff **đã có ít nhất 1 take** / tổng, không theo `good`.
- “Đạt” chỉ là tín hiệu điều hướng/scheduling. Bằng chứng tiến bộ thật là **take 1 vs take 2 trong session** (và take mốc ở P2), không phải số `good`.
- “Chưa” 2 lần → “câu khó”, ôn sau 1–2 ngày (P2).
- Cue theo riff: kết thúc bằng /s,z,t,d/ → “nghe đuôi”; từ ≥3 âm tiết → “nghe trọng âm”; có cụm phụ âm + nguyên âm → “thử nối”.
- Auto-advance mặc định **tắt**; nút “Tiếp” lớn; setting cho người muốn flow.

**Manual A/B phải là mode hạng nhất, không phải thông báo lỗi.** Khi không có caption:

- Hiện thời gian hiện tại của video; nút “Đặt A”, “Đặt B”, nudge ±0,1s, “Loop”, “Lưu mark”.
- Cho phép đặt A/B khi video đang phát hoặc pause; clamp B > A + 0,5s.
- Lưu vào `loopMarks`; cho đặt tên ngắn.
- Cùng một loop engine, cùng recorder, cùng rating — chỉ khác nguồn riff.
- Đây là điểm thắng so với các app chết khi không có subtitle.

---

## 4. P1 — rủi ro cao, sửa trong v1

### 4.1. Ads, SPA, tab ẩn, autoplay, video bị thay

- **Chọn video:** `document.querySelector('video')` có thể trúng ad, miniplayer hoặc preview trên home/hover. Dùng `#movie_player video` + `#movie_player.getVideoData()?.video_id`; fallback video visible lớn nhất. Đây là lý do hard rule #2 nên nói rõ “`<video>` bên trong `#movie_player`”, không phải mọi `<video>`.
- **Ads:** YouTube không có API ads chính thức. Cộng đồng dùng `#movie_player.classList.contains('ad-showing'/'ad-interrupting')` — class semantic, không phải layout, nhưng vẫn là class name. Cho phép ngoại lệ có tài liệu, hoặc so `video.duration` với `videoDetails.lengthSeconds` (chưa chắc với mid-roll). Khi ad: pause loop, clear timer; sau ad: seek lại start.
- **SPA:** nghe `yt-navigate-finish` + `yt-page-data-updated` (không chính thức), fallback poll `location.href` + `getVideoData().video_id` mỗi 500ms; **luôn query lại** `<video>` mỗi lệnh; phát `VIDEO_CHANGED`; kiểm tra `videoId` trước khi render transcript.
- **Tab ẩn:** Chrome **không gọi rAF** khi tab ở background, nhưng video vẫn phát → loop không pause/seek, vượt xa segment. Nghe `visibilitychange`, pause cả video lẫn loop, phát `LOOP_STOPPED reason:'hidden'`; hiện “loop tạm dừng vì tab ẩn”. Đừng dựa vào timer để cứu.
- **Autoplay:** `video.play()` từ message của side panel có thể bị `NotAllowedError` vì gesture nằm ở extension page, không phải frame YouTube. Cần một lần bấm “Bật phát” trên page (content script overlay/button), hoặc yêu cầu user bấm play YouTube một lần; luôn catch và hướng dẫn.
- **Shorts:** dùng một `<video>` tái sử dụng khi swipe; `yt-navigate-finish` có thể không fire. Poll video ID; nếu không chắc, hiện “Shorts chưa hỗ trợ” thay vì loop sai.
- **Video bị thay khi đang record:** dừng recorder, huỷ take, reset panel; không lưu nhầm video.
- **Live/age-restricted:** live không có caption ổn định, `duration = Infinity`, không seek được → disable loop/transcript. Age-restricted cookieless `LOGIN_REQUIRED`; page context có cookie có thể được — chưa xác minh.
- **Loop seam:** seek + `play()` không gapless; sau khi set `currentTime = start`, đợi `seeked` rồi mới `play()`, xử lý `play()` bị reject/buffering (`waiting`/`playing`), và reapply `playbackRate` sau seek/ad. `-0.03` cố định luôn cắt 30ms; dùng threshold động theo frame/rate và cờ `seeking`. Với repeat-after, seam 100–300ms có thể “ăn” vào gap; với shadow thật, seam này phá nhịp — thêm lý do để shadow ở v1.1.
- **Rate:** cap 0.5–2.0; `preservesPitch` mặc định true; tránh đổi rate trong 100ms cuối; YouTube có thể reset rate sau ad/SPA nên listen `ratechange` và re-apply.
- **Error taxonomy:** `no-captions`, `blocked` (bot check), `login-required`, `live-unsupported`, `empty-track` (200 rỗng), `parse-failed`, `fetch-failed`. Mỗi lỗi có copy riêng; không gộp tất cả thành “không lấy được phụ đề”.

### 4.2. Thuật toán chia câu

Spec cắt khi gap > 700ms, buffer > 90 ký tự, hoặc gặp `.?!,`. Không có min/max duration. Thực tế 90 ký tự ≈ 6–7 giây, nên phần lớn riff sẽ 4–8 giây; nhưng vẫn có thể có riff 1 giây hoặc 20 giây.

**Đề xuất:**

- Target 4–8s; min 2,5s; max 12s cho repeat-after (15s chỉ cho shadow/run).
- Merge mảnh < 1,5s vào câu kế.
- Split câu > 12s tại event boundary hoặc pause > 250ms; không cắt giữa từ.
- Pre-roll 150ms + tail padding 200ms khi play, không đổi timestamp lưu.
- Dấu phẩy chỉ là soft boundary khi buffer > 60 ký tự hoặc > 8s; không cắt mọi dấu phẩy.
- **Ưu tiên srv3** `<p t d>`: bỏ `<p a="1">` rỗng; `end = next.t` (hoặc `min(t+d, next.t)`); chỉ dùng `t+d` cho cue cuối. Không dùng `dDurationMs` của json3 làm end — đó là thời gian hiển thị.
- json3 fallback: bỏ event `aAppend`/newline, dedupe overlap; `end = next start`.
- ASR 2026 có thể có dấu câu; thuật toán phải xử lý cả có và không có, không giả định.
- Dedupe event rolling/appended; resolve `baseUrl` relative; `baseUrl` có thể bị HTML-escape (`&amp;`) hoặc đã có `fmt`; dùng `URL`/`URLSearchParams`.
- Nếu chốt min/max mới, sửa **glossary**: riff 4–12s (target 4–8s), 15s chỉ dành cho shadow run. Đây là thay đổi product truth, không chỉ code.

### 4.3. Câu “content script không bị CORS” là sai

Spec §4: “content script không bị CORS”. Trong MV3, content script **chịu same-origin policy**. Nó chỉ không vướng CORS khi fetch **same-origin** (`youtube.com` → `/youtubei/v1/player` hoặc `/api/timedtext`), và request same-origin tự gửi cookie. Background/extension page có `host_permissions` mới fetch cross-origin được. Vì vậy câu “fetch transcript phải chạy ở background” là quá hẹp: content script same-origin là đường chính, background là fallback. Sửa lại lý do “vì sao extension thắng web app” cho chính xác; kiến trúc không đổi.

### 4.4. `shadow` mode: cắt khỏi v1

Spec vừa nói “v1 chỉ làm một kỹ thuật: shadowing”, vừa đặt repeat-after làm mặc định, vừa mô tả shadow đồng thời với volume 20%. Ba điều này không thể cùng đúng.

- Repeat-after ≠ shadowing. Repeat-after là nghe hết câu → nói; shadowing thật là nói đồng thời, trễ 0,5–1s.
- Shadow cần tai nghe; hạ volume 20% vừa không đủ rõ để bắt chước, vừa vẫn bleed.
- Riff 5–15s quá ngắn cho shadow thật; cần run 20–60s.

**Đề xuất:** v1 chỉ làm **Nhắc lại (repeat-after)**; đổi nhãn UI; để “Nói đuổi” cho v1.1 với run 20–60s + tai nghe + không thu (hoặc thu có cảnh báo). Điều này không đổi nhiều code nhưng đổi copy/onboarding và tránh hứa sai. Sửa glossary: `shadowing` (nói đồng thời) khác `repeat-after` (nghe hết rồi nói); v1 dạy repeat-after.

### 4.5. Cache, quota, flush

- `chrome.storage.local` ~10MB; 50 video × transcript có thể vượt. Cap + LRU + báo dung lượng.
- Cache transcript để đạt mục tiêu “< 3 giây” khi mở lại; refresh nền.
- Flush debounce khi đóng panel; nếu không, mất lần đánh dấu cuối.
- Không persist audio v1; nếu sau này persist, dùng IndexedDB, không nhét base64 vào `storage.local`.

### 4.6. Layout 400px

UI preview hiện cao ~950px: header video 16:9 + 5 segment + LoopBar + Recorder. Trong side panel thật, nút Record sẽ nằm dưới fold — đúng lúc cần nhất.

- Header video thu gọn còn thumbnail 64×36 + title 1 dòng.
- Danh sách riff scroll; **transport sticky** ở đáy: Play / Record / Compare / Đạt–Chưa.
- Label hiện tại 0,55rem ≈ 8,8px; tăng tối thiểu 11–12px cho label, 14px cho body.
- Hiện shortcut cạnh nút; chỉ active khi panel focused (tránh đụng Space/k/j/l của YouTube).

### 4.7. Side panel khi chuyển tab, không chỉ chuyển video

Chrome side panel có thể là **global** (mở xuyên tab) hoặc **tab-specific** (`setOptions({ tabId })`). Mặc định global: khi user chuyển sang tab khác, panel vẫn mở nhưng `active tab` đã đổi — nếu Riff không nghe `tabs.onActivated`/`onUpdated`, panel sẽ hiện video cũ và gửi lệnh nhầm tab. Chọn một:

- **Global + re-resolve:** panel luôn mở; mỗi lần active tab đổi, query lại `<video>`/`videoId`; nếu không phải YouTube, hiện EmptyState.
- **Tab-specific:** panel chỉ enable trên YouTube; khi rời tab, panel ẩn; đơn giản hơn nhưng mất cảm giác “luôn bên cạnh”.

Chrome docs nói tab-specific panel bị **ẩn**, không nói document bị destroy; chưa xác minh `MediaRecorder` có tiếp tục khi panel ẩn. Nếu user đang thu, nên khóa target tab/global panel và cảnh báo chuyển tab.

Spec chỉ nói “tồn tại xuyên navigation”; cần thêm quyết định này.

### 4.8. Ngôn ngữ UI và default

- UI tiếng Việt cho người Việt; nội dung câu giữ tiếng Anh. Chốt trước khi viết copy.
- Default: repeats 3, rate 1.0, gap `max(1s, 0.55×duration)`.
- Không auto-advance; gợi ý next.

### 4.9. Quyền, CWS và phân phối

- Manifest v1 nên giữ tối thiểu: `storage`, `sidePanel`, host `https://www.youtube.com/*`; thêm `scripting` chỉ nếu dùng `executeScript` thay vì content script `world: 'MAIN'`. `sidePanel`/`storage`/`scripting` không có warning; host YouTube có warning “Read and change your data on youtube.com”.
- **Microphone:** không phải manifest permission, nhưng CWS vẫn yêu cầu **privacy policy + prominent disclosure + affirmative consent trong UI** trước khi thu, kể cả dữ liệu chỉ xử lý/lưu local. Khai báo privacy practices: audio/voice, user content, mục đích, không bán/share, retention/deletion.
- **Không bulk download transcript/video.** CWS troubleshooting nêu “facilitating download of YouTube videos” là lý do bị reject; Riff chỉ đọc caption của video đang xem và không tải media. Không chia sẻ transcript.
- **YouTube ToS:** InnerTube/timedtext là không chính thức; ToS cấm automated access/circumvention trừ khi được phép. Đây là rủi ro pháp lý/ToS, không phải lỗi kỹ thuật; cần cân nhắc trước khi phát hành rộng.
- **Min Chrome:** 114+ đủ cho action-click panel; `sidePanel.open()` cần 116+; `onClosed`/`close()` cần 141–142+. Nếu dùng các API đó, nâng min hoặc feature-detect.
- Remote code: Riff không dùng; tốt cho CWS.

---

## 5. P2 — v1.1, đáng làm sau khi v1 chạy

1. **Session-lite 8–10 phút:** 2–3 câu ôn + 2–3 câu mới, progress `2/5`, màn summary. Đây là khác biệt giữa tool và habit; nhưng không nên chặn v1.
2. **Phrase chips:** riff > 10s hiện 2–3 cụm theo pause; loop từng cụm rồi cả câu.
3. **Ẩn chữ:** toggle + “chỉ hiện khi pause”; mặc định hiện ở v1.
4. **Persist 1 take mốc/riff** (IndexedDB, ≤60s, xoá sau 30 ngày) + weekly recap. Giải quyết “không thấy tiến bộ” mà không cần score.
5. **Tip tiếng Việt theo riff:** đuôi / trọng âm / nối; 3 thẻ onboarding; không bắt IPA.
6. **Keyboard:** Space play/pause, S replay, A/D prev/next, Q auto-pause, R record, Esc stop.
7. **Slow tail replay:** loop 0,6s cuối ở 0.75× — đúng pain point người Việt.
8. **Extend riff:** nối 2–3 câu liền cho shadow run.
9. **Sync nudge:** ±0,1s khi caption lệch.
10. **Backward build-up:** chẻ câu dài thành 3 mảnh từ cuối (Pimsleur).
11. **Offscreen recording:** nếu user thật sự cần đóng panel khi đang thu; `reasons: ['USER_MEDIA']`, nhưng vẫn phải grant mic trước từ extension page.

---

## 6. Patch spec theo mục

| Mục | Sửa gì |
|---|---|
| §1 | Bỏ claim “chưa ai tối ưu nói lại”; viết lại thị trường phân mảnh + định vị local/no-account/persistence/Việt. Thêm Deep Shadow, eJOY, Enjoy, Sada làm đối thủ tham chiếu. |
| §2 | Thêm mục tiêu: time-to-first-loop < 60s; “đủ tốt = người nghe hiểu ngay + mục tiêu riff có mặt”, không phải giống native. Session 8–10 phút ghi ở roadmap v1.1 (xem P2). |
| §3 | Giữ nguyên; thêm “shadow đồng thời” vào ngoài v1. |
| §4 | Sửa câu CORS; content script same-origin (tự gửi cookie), background/extension page dùng `host_permissions` chỉ là fallback. |
| §5 | Thay contract: `PLAY_RIFF` có `repeats`, `gapMs`; thêm `LoopEvent`; bỏ polling 100ms; thêm `tabId`/tab resolution. |
| §6 | Client 20.x (không hardcode 19.09.37); `URL.searchParams.set('fmt','srv3')`; runtime `getAudioTrack` + `pot` + `c=WEB`; page response chỉ metadata; ASR merge srv3; `end = next.t`; metadata + parser version + error taxonomy. |
| §7 | Thêm `gap` vào state machine; owner; ads/visibility/SPA; rAF dừng khi tab ẩn; seek guard; autoplay; chọn video trong `#movie_player`; `done` semantics. |
| §8 | Mic onboarding page trước side panel; tắt cả 3 DSP; đợi `pause` + 150ms; mime/timeslice; pre-warm/countdown/auto-stop; 2 take; A/B/A; cảnh báo đóng panel; cắt shadow. |
| §9 | Tách key `video:<id>` / `progress:<id>` / `index`; stable id, metadata, `riffState`, `parserVersion`, `settings`; serialize write; cache/quota/flush. |
| §10 | Thêm component `DrillControls`, `TakeReview`, `Rating`, `EmptyState` modes; `mic-permission.html`; sticky transport; bỏ header 16:9 cao. |
| §11 | Thêm `scripting`/MAIN world nếu dùng; IndexedDB cho P2; ghi rõ không persist audio v1; `setPanelBehavior`. |
| §12 | Thêm test: gap, repeats, rate change, visibility (rAF dừng), ads, autoplay, storage id/migration/quota, segment min/max, srv3/json3 ASR, track fallback, mic permission, video selection. |
| §13 | Client version cutoff + PoToken + ASR rolling = cao; rAF tab ẩn = cao; ads/Shorts/autoplay = cao; mic prompt suppression = cao; storage quota = trung bình. |
| §14 | Thêm: đánh dấu đạt/chưa; A/B/A; không caption vẫn drill; ads/tab ẩn không làm sai loop; mic onboarding/denied có thông báo; autoplay có hướng dẫn. |

---

## 7. Test matrix bổ sung

### 7.1. Unit (Vitest, không Chrome)

| File | Test |
|---|---|
| `lib/youtube.ts` | 6 dạng URL; chọn track manual→asr; parse srv3 `<p>` (bỏ `a="1"` rỗng); json3 ASR rolling dedupe; `end = next.t`; `dDurationMs` thiếu; `baseUrl` relative/HTML-escaped/đã có `fmt`; 200 body rỗng; client version cutoff; `pot` + `c=WEB`; live/age-restricted; min/max duration; pre-roll/tail; dấu phẩy soft boundary |
| `lib/loop.ts` | 3 lượt đúng; gap đúng thời lượng; stop giữa chừng; đổi rate giữa chừng; end clamp; visibility (rAF dừng); seek guard; `play()` reject; repeat 1 và 9 |
| `lib/drill.ts` | select→listen→loop→record→review→rate→next; cancel giữa; video change; take 2; mic denied |
| `lib/storage.ts` | id ổn định khi re-parse; key tách; migration; quota eviction; cache TTL; serialize/flush |
| `lib/cues.ts` | phát hiện đuôi /s,z,t,d/; từ ≥3 âm tiết; cụm phụ âm + nguyên âm |

### 7.2. Manual checklist thêm

- Video manual caption / ASR only / không caption / age-restricted / live / Shorts.
- Có ads giữa riff; chuyển tab khi loop (rAF dừng); chuyển video khi đang record.
- Mic prompt bị suppress/lần đầu cấp quyền; mic denied; không có mic; Bluetooth; storage đầy; video 2 giờ.
- Panel mở trước khi video load; reload trang; nhiều cửa sổ; đóng panel giữa loop; đóng panel khi đang thu.
- Autoplay lần đầu từ side panel; ad/miniplayer/preview trên trang home.
- So sánh A/B/A nghe rõ khác biệt; duration delta đúng; take 2 lưu trong session.
- Caption 200 rỗng; client 20.x; srv3 vs json3; video nhiều track.

---

## 8. Cần chốt trước khi code

| # | Quyết định | Đề xuất |
|---|---|---|
| 1 | Có làm spike caption 20–30 video trước không? | **Có, là go/no-go gate.** Thử runtime `getAudioTrack` + pot + `c=WEB` + srv3, ANDROID 20.x, page metadata, A/B. Nếu < 70–80% lấy được, đổi chiến lược. |
| 2 | V1 chỉ repeat-after hay làm cả shadow? | **Chỉ repeat-after**; shadow để v1.1. |
| 3 | Tên mode/định vị | UI: “Nhắc lại”; mô tả sản phẩm: “luyện nói theo mẫu”; giữ “shadowing” làm từ khóa marketing nếu muốn. |
| 4 | Session-lite trong v1? | **Ưu tiên v1.1.** Nếu mục tiêu là giữ chân ngay, làm bản lite 5 riff (3 mới + 2 ôn) trong v1; nếu không, tối thiểu “next + progress”. |
| 5 | Persist bản ghi? | **Không ở v1**; giữ 2 take trong session; persist 1 take mốc ở v1.1. |
| 6 | Đánh giá | 2 nút “Đạt/Chưa” + tag lý do; không score. |
| 7 | Ngôn ngữ UI | **Tiếng Việt**, nội dung tiếng Anh. |
| 8 | Default | repeats 3, rate 1.0, gap `max(1s, 0.55×duration)`. |
| 9 | Mic onboarding | **Có page `mic-permission.html`**; không xin trực tiếp trong side panel. |
| 10 | Caption format | **srv3 primary**, json3 fallback có dedupe; `end = next.t`. |

---

## 9. Nguồn chính

### 9.1. Đối thủ

- Deep Shadow — Chrome Web Store: <https://chromewebstore.google.com/detail/deep-shadow-english-shado/cpbepidgmlfhcinlofagpfemhglgbiia>
- Enjoy Echo — site/pricing: <https://api.getenjoyapp.com/>
- eJOY — 7 bước học cùng video: <https://ejoy-english.com/vi/help/7-buoc-hoc-cung-video-tren-app-ejoy-english-2>
- Sada — Vietnamese landing: <https://sadaspeak.com/vi/>
- Trancy — Practice Mode: <https://manual.trancy.org/en/get-started/use-extension/bilingual-subtitles/practice-mode>
- Language Reactor — help: <https://www.languagereactor.com/help/basic>
- asbplayer — settings: <https://docs.asbplayer.dev/docs/reference/settings>
- Lingopie — video features: <https://help.lingopie.com/support/solutions/articles/150000076263-how-to-use-video-features-on-lingopie->
- InterSub — features: <https://intersub.cc/en/features>
- Speechling — A/B/A pattern (review): <https://www.speechling.com/>

### 9.2. Kỹ thuật

- yt-dlp — PO Token Guide: <https://github.com/yt-dlp/yt-dlp/wiki/PO-Token-Guide>
- yt-dlp #13075 — `exp=xpe` + thiếu pot → body rỗng: <https://github.com/yt-dlp/yt-dlp/issues/13075>
- youtube-transcript-api #592 — PoTokenRequired/200 rỗng: <https://github.com/jdepoix/youtube-transcript-api/issues/592>
- asbplayer source — runtime `getAudioTrack` + pot: <https://github.com/killergerbah/asbplayer/blob/d568c0f25a87a0a5a307a438b5693d903a8e9a3a/extension/src/entrypoints/youtube-page.ts>
- asbplayer PR #978 — PoToken-gated caption URLs: <https://github.com/asbplayer/asbplayer/pull/978>
- Chrome — content scripts & MAIN world CSP: <https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts>
- Chrome — network requests/CORS: <https://developer.chrome.com/docs/extensions/develop/concepts/network-requests>
- Chrome — side panel: <https://developer.chrome.com/docs/extensions/reference/api/sidePanel>
- Chrome — storage quota: <https://developer.chrome.com/docs/extensions/reference/api/storage#storage_areas>
- Chrome — service worker lifecycle: <https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle>
- Chrome — autoplay policy: <https://developer.chrome.com/blog/autoplay>
- Chromium — audio processing defaults: <https://chromium.googlesource.com/chromium/src/+/main/media/base/audio_processing.h>
- Chrome for Developers — “Background tabs”: <https://developer.chrome.com/blog/background_tabs>
- MDN — getUserMedia: <https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia>
- MDN — MediaRecorder: <https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder>
- MDN — requestAnimationFrame: <https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame>
- WXT — entrypoints, `world: "MAIN"`: <https://wxt.dev/guide/essentials/entrypoints.html>
- Chrome — `scripting`/`ExecutionWorld.MAIN`: <https://developer.chrome.com/docs/extensions/reference/api/scripting>
- Chrome Web Store — user data FAQ: <https://developer.chrome.com/docs/webstore/program-policies/user-data-faq>
- Chrome Web Store — troubleshooting violations: <https://developer.chrome.com/docs/webstore/troubleshooting>

### 9.3. Phương pháp / nghiên cứu

- Whitworth & Rose (2025), systematic review 44 studies: <https://doi.org/10.1080/29984475.2025.2546827>
- Foote & McDonough (2017): <https://benjamins.com/catalog/jslp.3.1.02foo>
- Hamada (2018) — 5–6 lần, 10–15 phút: <http://contact.teslontario.org/wp-content/uploads/2018/08/Hamada-Shadowing.pdf>
- Hashizaki et al. (2025) — số lần lặp: <https://jalt-publications.org/sites/default/files/pdf-article/jj47.1-art1.pdf>
- Self-assessment lệch (UCL, 2024): <https://discovery.ucl.ac.uk/id/eprint/10190284/1/languages-09-00109.pdf>
- Arguelles protocol — pause ≠ shadowing: <https://preplearnio.com/guides/methods/arguelles-shadowing-original-protocol>
- Người Việt — consonant clusters: <https://ctujs.ctu.edu.vn/index.php/ctujs/article/download/448/610/3089>
- Người Việt — final /s/-/z/: <https://mdpi.com/2226-471X/9/10/327>

### 9.4. Ghi chú về độ tin cậy

- Phần lớn nghiên cứu shadowing là sinh viên Nhật, mẫu nhỏ, task kiểm soát; chưa có nghiên cứu trên người Việt trưởng thành dùng extension. Các đề xuất UX (session, A/B/A, cue) là **giả thuyết thiết kế**, cần test với người dùng thật.
- Kiểm chứng kỹ thuật chạy từ IP datacenter, một video, không đăng nhập; kết quả HTTP có thể khác máy người dùng. Các điểm **chưa xác minh**: prompt mic trong side panel trên Chrome 158, lifecycle của tab-specific panel, MediaRecorder khi panel bị ẩn, `get_transcript`, age-restricted có cookie. Phải test lại trong Chrome thật trước khi chốt.
- Số liệu user/rating Chrome Web Store thay đổi hàng ngày; bảng chỉ là ảnh chụp 2026-12-01.
- Giá và tính năng của đối thủ có thể đổi; kiểm tra lại trước khi dùng trong marketing.
