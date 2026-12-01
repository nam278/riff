---
title: Riff Design Spec v1
status: current
last_updated: 2026-12-01
document_type: reference
---

# Riff — Design Spec

**Ngày:** 2026-12-01
**Trạng thái:** Đã duyệt (2026-12-01)

> **Riff** — luyện tiếng Anh bằng cách lặp lại những đoạn lời nói thật, ngắn.
> Một *riff* là đơn vị học: một đoạn 5–15 giây lấy từ video YouTube. Shadowing là kỹ thuật drill đầu tiên; sau này thêm dictation, ngữ điệu, cụm từ — tất cả vẫn drill trên riff.

---

## 1. Vấn đề

Shadowing hiệu quả cần một vòng lặp rất ngắn: nghe một câu 5–15 giây → nói lại → nghe lại giọng mình → so với bản gốc → lặp. Làm thủ công trên YouTube phải tua bằng chuột, bấm space, không có chỗ ghi âm, không đánh dấu được câu nào đã tập.

Các extension hiện có (Language Reactor, eJOY, Toucan) mạnh về phụ đề song ngữ và tra từ, nhưng không tối ưu cho vòng **nói lại và so sánh**.

## 2. Mục tiêu v1

V1 chỉ làm **một** kỹ thuật: shadowing. Nhưng mọi thứ phía dưới (segment, loop engine, ghi âm, lưu trữ) được thiết kế quanh *riff* chứ không quanh shadowing, để thêm kỹ thuật mới về sau chỉ là thêm một chế độ drill — không đụng vào hạ tầng.

Cụ thể:

1. Cài unpacked là dùng được, trên bất kỳ video YouTube nào có caption tiếng Anh.
2. Vòng drill hoàn chỉnh: tự chia câu → loop đúng câu → ghi âm → nghe lại → đánh dấu tốt/chưa tốt.
3. Chạy hoàn toàn local: không server, không tài khoản, không chi phí vận hành.
4. Không phụ thuộc API key hay OAuth.

## 3. Không nằm trong v1

- Các kỹ thuật drill khác ngoài shadowing (dictation, ngữ điệu, cụm từ). Hạ tầng riff đã tính sẵn chỗ, nhưng v1 chỉ làm một chế độ để giữ phạm vi.
- Chấm điểm phát âm tự động (word-level hoặc phoneme-level). Cần Azure Pronunciation Assessment hoặc Whisper; để phase 2.
- Dịch câu sang tiếng Việt tự động.
- Đồng bộ đám mây, tài khoản, chia sẻ giữa người dùng.
- Mobile / Safari.
- Tải video hoặc tách audio khỏi YouTube.

## 4. Kiến trúc

Extension Manifest V3, ba context tách biệt:

| Context | Trách nhiệm | Không được làm |
|---|---|---|
| **Content script** (chạy trên `youtube.com`) | Tìm thẻ `<video>`, đọc `currentTime`, ra lệnh play/pause/seek/rate, phát hiện đổi video (SPA) | Không chứa UI, không chứa logic drill |
| **Background service worker** | Fetch transcript (được `host_permissions` miễn CORS), điều phối message | Không giữ state lâu dài (SW bị kill bất kỳ lúc nào) |
| **Side panel** (React app) | Toàn bộ UI: danh sách câu, loop, ghi âm, lưu trữ | Không gọi thẳng `document` của trang YouTube |

**Vì sao side panel thay vì overlay trong trang:**
- Không tranh layout với YouTube, không vỡ khi họ A/B test DOM.
- Tồn tại xuyên navigation, không bị unmount khi YouTube chuyển trang.
- Có origin riêng (`chrome-extension://`) nên `getUserMedia` xin quyền một lần, ổn định.

**Vì sao không cần server:** content script không bị CORS. Nhưng fetch transcript phải chạy ở background/content (nơi có `host_permissions`), không phải ở side panel. Đây là lý do duy nhất extension thắng web app.

## 5. Luồng dữ liệu

```
[Side panel]  --getVideoState-->  [Background]  --sendMessage-->  [Content script]
                                                                        |
                                                                   thẻ <video>
[Side panel]  --fetchTranscript(videoId)-->  [Background]  --fetch--> youtube.com
```

Side panel hỏi trạng thái video theo nhịp 100ms trong lúc loop đang chạy. Không dùng event stream cho v1 — đơn giản hơn, đủ nhanh.

### Hợp đồng message

```ts
// lib/messages.ts
export type Msg =
  | { type: "GET_VIDEO_STATE" }
  | { type: "PLAY_SEGMENT"; start: number; end: number; rate: number }
  | { type: "STOP" }
  | { type: "SET_RATE"; rate: number }
  | { type: "FETCH_TRANSCRIPT"; videoId: string };

export type VideoState = {
  videoId: string | null;
  currentTime: number;
  duration: number;
  paused: boolean;
  hasVideo: boolean;
};

export type TranscriptResult =
  | { ok: true; segments: Segment[] }
  | { ok: false; reason: "no-captions" | "fetch-failed" | "parse-failed" };
```

## 6. Lấy transcript

Gọi InnerTube player endpoint từ background:

```ts
POST https://www.youtube.com/youtubei/v1/player
{
  context: { client: { clientName: "ANDROID", clientVersion: "19.09.37" } },
  videoId
}
```

Từ response lấy `captions.playerCaptionsTracklistRenderer.captionTracks[]`. Chọn track theo thứ tự ưu tiên:

1. `languageCode` bắt đầu bằng `en` và `kind !== "asr"` (bản người làm, có dấu câu)
2. `languageCode` bắt đầu bằng `en` (kể cả `asr`)
3. Bỏ cuộc → `no-captions`

Fetch `baseUrl + "&fmt=json3"`, parse `events[]`:

```ts
type Json3Event = {
  tStartMs: number;
  dDurationMs?: number;
  segs?: { utf8: string }[];
};
```

### Gộp thành câu

Caption trả về từng cụm 2–5 giây, thường không có dấu câu (bản ASR). Thuật toán gộp:

```
duyệt từng event:
  nối text vào buffer
  cắt câu khi:
    - event tiếp theo bắt đầu muộn hơn event hiện tại > 700ms, HOẶC
    - buffer đã dài > 90 ký tự, HOẶC
    - text hiện tại kết thúc bằng . ? ! hoặc , (với bản có dấu câu)
```

Mỗi `Segment` có `start`, `end`, `text`. Thời điểm `end` lấy từ event cuối trong nhóm.

Bản có dấu câu: ưu tiên cắt theo `.?!` trước, gap chỉ là fallback.

### Thất bại thì sao

`no-captions` / `fetch-failed` → side panel hiện thông báo, **vẫn cho drill** bằng chế độ đặt A/B thủ công. Đây là đường lui bắt buộc, không phải nice-to-have: endpoint không chính thức, sẽ có ngày gãy.

## 7. Loop engine

**Không dùng `playerVars.end`.** Đổi điểm cuối sẽ phải reload player (1–2s buffer mỗi câu).

Cách làm: content script giữ một `requestAnimationFrame` loop khi đang phát một segment.

```ts
// chạy trong content script
const tick = () => {
  if (video.currentTime >= end - 0.03) {
    video.pause();
    video.currentTime = start;
    repeatsDone++;
    if (repeatsDone >= targetRepeats) {
      onDone();
      return;
    }
    video.play();
  }
  rafId = requestAnimationFrame(tick);
};
```

`- 0.03` bù cho việc frame có thể nhảy qua `end`. rAF cho sai số ~16ms, tốt hơn `timeupdate` (~250ms) rất nhiều.

State machine thuần, test được, nằm ở `lib/loop.ts`:

```
idle → playing → (hết lượt) → done
                → (user bấm dừng) → idle
```

## 8. Ghi âm

`MediaRecorder` chạy trong side panel:

```ts
const stream = await navigator.mediaDevices.getUserMedia({
  audio: { echoCancellation: true, noiseSuppression: true },
});
```

- Bản ghi giữ trong memory dưới dạng `Blob` + `URL.createObjectURL`. **Không persist ở v1.**
- Nghe lại ngay bằng `<audio>`, nút "Nghe bản gốc" phát lại đúng segment đó.

**Vấn đề lẫn tiếng (bleed):** khi video phát qua loa, micro thu cả giọng gốc → bản ghi vô nghĩa để so sánh. Xử lý ở tầng UX, không phải code:

- Chế độ mặc định `repeat-after`: **pause video trước khi bắt đầu thu**. Không bao giờ có bleed.
- Chế độ `shadow` (nói đồng thời): hiện cảnh báo "cần tai nghe", và cho phép giảm âm lượng video xuống 20% trong lúc thu.

## 9. Lưu trữ

`chrome.storage.local`, hai key gốc:

```ts
type Store = {
  videos: Record<string, {
    title: string;
    segments: Segment[];
    loopMarks: { start: number; end: number }[];
    lastIndex: number;
  }>;
  stats: Record<string, {          // key = `${videoId}:${segmentIndex}`
    attempts: number;
    good: number;
    lastAt: number;
  }>;
};
```

Ghi theo kiểu read-modify-write, debounce 500ms để không nghẽo storage khi user tua liên tục.

## 10. Cấu trúc file

```
riff/
├── wxt.config.ts
├── components.json              # shadcn config (Base UI, style base-nova)
├── manifest  (sinh tự động bởi WXT)
├── entrypoints/
│   ├── background.ts            # message router + fetch transcript
│   ├── content.ts               # video controller + SPA navigation
│   └── sidepanel/
│       ├── index.html
│       ├── main.tsx
│       ├── App.tsx
│       └── style.css            # Tailwind v4 + comic theme tokens
├── lib/
│   ├── messages.ts              # hợp đồng message, không import Chrome API
│   ├── youtube.ts               # parse URL, fetch + parse transcript, merge segments
│   ├── loop.ts                  # state machine thuần
│   ├── storage.ts               # wrapper chrome.storage.local
│   ├── format.ts                # mm:ss, truncate
│   └── utils.ts                 # re-export cn (helper UI, ngoại lệ của lib/)
├── components/
│   ├── ui/                      # shadcn copy-ins (Base UI)
│   ├── VideoHeader.tsx
│   ├── SegmentList.tsx
│   ├── LoopBar.tsx              # A/B, số lần lặp, tốc độ
│   ├── Recorder.tsx
│   └── EmptyState.tsx
├── docs/                        # product truth, research, agent docs
└── tests/
    ├── youtube.test.ts
    └── loop.test.ts
```

**Nguyên tắc:** `lib/` không được import `chrome.*` (trừ `storage.ts`). Nhờ vậy unit test chạy bằng Vitest thuần, và sau này port sang web/mobile chỉ cần thay lớp playback.

## 11. Tech stack

- **WXT 0.21** — framework cho extension, sinh manifest, HMR, hỗ trợ side panel.
- **React 18 + TypeScript**
- **Tailwind CSS v4** — cấu hình CSS-first, design token bằng `@theme`; plugin `@tailwindcss/vite`.
- **shadcn/ui (Base UI, style `base-nova`)** — component copy vào repo qua CLI, không phải dependency runtime. Theme comic: giấy ấm, viền mực, hard offset shadow; font Bangers + Nunito đóng gói local.
- **Vitest** cho unit test `lib/`
- **pnpm** là package manager.
- Không state library ở v1: `useState` + một custom hook `useDrill` là đủ.

**Đã kiểm chứng (spike 2026-12-01):** `shadcn init` **không** nhận WXT (`We could not detect a supported framework`). Cách dùng: tạo `components.json` thủ công + CSS variables + `lib/utils.ts`, sau đó `pnpm dlx shadcn@latest add <component>` chạy bình thường. Bẫy alias: `.wxt/tsconfig.json` map `@/*` tới `../*`; phải override `baseUrl`/`paths` trong `tsconfig.json` gốc, nếu không CLI ghi component ra ngoài repo. Chi tiết: [`docs/research/spikes/2026-12-01-wxt-tailwind-shadcn.md`](../../../research/spikes/2026-12-01-wxt-tailwind-shadcn.md).

## 12. Testing

**Unit test (Vitest), không cần Chrome:**

| File | Test |
|---|---|
| `lib/youtube.ts` | Parse đủ 6 dạng URL: `watch?v=`, `youtu.be/`, `/shorts/`, `/embed/`, `/live/`, có `&t=1m30s` |
| `lib/youtube.ts` | Gộp 3 event liền nhau thành 1 câu khi gap < 700ms |
| `lib/youtube.ts` | Cắt câu khi gap > 700ms |
| `lib/youtube.ts` | Cắt câu khi gặp dấu `.` |
| `lib/youtube.ts` | Parse fixture json3 thật, ra mảng Segment đúng số lượng |
| `lib/loop.ts` | Chạy 3 lượt rồi dừng đúng |
| `lib/loop.ts` | User bấm dừng giữa chừng → về idle, không tăng counter |
| `lib/loop.ts` | Đổi tốc độ giữa chừng không làm sai điểm kết thúc |

**Manual checklist (không tự động hoá được):**

1. Mở video có caption người làm → thấy danh sách câu có dấu câu.
2. Mở video chỉ có auto-caption → thấy danh sách câu, không có dấu câu nhưng vẫn cắt hợp lý.
3. Mở video không có caption → hiện thông báo + chế độ A/B thủ công vẫn chạy.
4. Click câu → video nhảy đúng, phát đúng đến cuối câu rồi dừng.
5. Đổi video (SPA) → panel reset, load transcript mới.
6. Ghi âm khi video pause → bản ghi sạch, không lẫn tiếng.
7. Đóng/mở lại panel → vẫn nhớ video và câu đang tập.

## 13. Rủi ro và cách cô lập

| Rủi ro | Xác suất | Cách xử lý |
|---|---|---|
| InnerTube đổi format response | Trung bình | Toàn bộ parse nằm trong `lib/youtube.ts`, có test với fixture. Gãy thì sửa một chỗ. |
| YouTube đổi DOM | Cao | Chỉ phụ thuộc `document.querySelector('video')`. Không bám class name. |
| Side panel cần Chrome 114+ | Thấp | Ghi rõ trong README, yêu cầu Chrome/Edge mới. |
| Caption bị chặn theo IP | Thấp (chạy local) | Người dùng tự chạy máy mình, IP nhà, gần như không bị. |
| Bleed khi ghi âm | Chắc chắn xảy ra | Giải quyết bằng UX (mục 8), không phải code. |

## 14. Tiêu chí hoàn thành v1

- [ ] Cài unpacked từ `.output/chrome-mv3` thành công trên Chrome.
- [ ] Dán/mở một video YouTube bất kỳ có caption tiếng Anh → side panel hiện danh sách câu trong < 3 giây.
- [ ] Click một câu → phát đúng đoạn đó, lặp đúng số lần đã đặt, dừng đúng chỗ.
- [ ] Ghi âm → nghe lại được, không lẫn tiếng video ở chế độ mặc định.
- [ ] Đóng panel, mở lại → câu đang tập vẫn còn.
- [ ] `pnpm test` xanh toàn bộ.
