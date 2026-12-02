---
title: Caption acquisition spike
status: done
date: 2026-12-01
scope: YouTube caption acquisition for Riff v1.1
---

# Caption acquisition spike

**Ngày:** 2026-12-01
**Kết luận:** **GO** với pipeline layered: runtime player `pot` → ANDROID 20.x fallback → manual A/B. Không có đường nào một mình phủ 100%; fallback là bắt buộc.

## 1. Môi trường

- Google Chrome 158.0.8127.88 trên Linux, chạy **non-headless** trên Xvfb (`DISPLAY=:20`).
- Không đăng nhập YouTube, IP datacenter. Kết quả có thể khác IP nhà/có cookie.
- Chrome headless (`--headless=new`) **không dùng được** cho runtime `pot`: track có `pot` nhưng fetch trả 0 byte. Non-headless trả caption thật. Đây là điều #5 phải biết khi test.
- Không lưu token/cookie/caption text vào repo.

## 2. Cách đo

### 2.1. ANDROID 20.x

`POST /youtubei/v1/player` với:

```json
{"context":{"client":{"clientName":"ANDROID","clientVersion":"20.10.38","androidSdkVersion":34,"hl":"en","gl":"US"}},"videoId":"..."}
```

- `19.09.37` / `19.29.37` → HTTP 400 `FAILED_PRECONDITION`.
- `20.03.25` / `20.10.38` → 200, `playabilityStatus: OK` với video có caption.
- `baseUrl` của ANDROID đã có `fmt=srv3`; **không** nối `&fmt=json3` (bị bỏ qua, trả XML). Dùng `URL.searchParams.set('fmt','srv3')` và thêm `c=WEB`.
- Fetch srv3 trả `<timedtext format="3"><body><p t="...">`; không cần `pot` cho các video test.

### 2.2. Runtime player (khi video đã play)

Trong MAIN world:

```js
#movie_player.getAudioTrack().captionTracks
```

- Field URL là **`url`**, không phải `baseUrl` (runtime track có `url`; `baseUrl` rỗng).
- Sau khi video play, `url` có `pot`; `potc=1` thường có sẵn.
- Fetch `url` + `c=WEB` + `fmt=srv3` → srv3 thật. Thiếu `c=WEB` → 200/0 byte.
- Trước khi play, track có thể chưa có `pot`; phải chờ/poll ~5s.
- Một số video vẫn `pot=0` sau play; Android 20.x là fallback.

### 2.3. Matrix

Chạy 30 video chính + 15 video bổ sung để đủ mẫu:

| Nhóm | Số video | Ví dụ ID | Kết quả |
|---|---:|---|---|
| Manual + ASR / manual | 24 | `eIho2S0ZahI`, `aircAruvnKk`, `jNQXAC9IVRw` | srv3 200, có data |
| ASR-only | 6 | `60ItHLz5WEA`, `6ZfuNTqbHE8`, `d96cjJhvlMA`, `hA6hldpSTF8`, `eVTXPUF4Oz4`, `5abamRO41fE` | srv3 200, có data |
| Không caption | 8 | `aqz-KE-bpKQ`, `5anLPw0Efmo`, `1La4QzGeaaQ`, `n61ULEU7CO0`, `JfVOs4VSpmA` | 0 track → `no-captions` + manual A/B |
| Live | 2 | `jfKfPfyJRdk`, `5qap5aO4i9A` | `UNPLAYABLE` / không track → `live-unsupported` |
| Lỗi/không tồn tại | 1 | `zUd9bE2t0tI` | `ERROR`; không tính vào tỷ lệ |

**Tỷ lệ video có caption track trong nhóm non-live:** 30/38 ≈ **79%** (24 manual/dual + 6 ASR-only trên 38 non-live; 8 no-caption). Đây là mẫu chọn tay, không phải mẫu ngẫu nhiên toàn YouTube. Với pipeline runtime + Android, các video có track đều lấy được srv3; video không track chuyển manual A/B.

## 3. Phát hiện quan trọng

1. **Không hardcode 19.09.37.** Version client là cutoff, không phải header. Dùng 20.x + test 400/track rỗng; constant tập trung.
2. **Append `&fmt=json3` là bug.** `baseUrl` đã có `fmt=srv3`; nối chuỗi bị bỏ qua → XML. Luôn `URL.searchParams.set`.
3. **Runtime track dùng `url`, không phải `baseUrl`.** Đây là điểm #5 dễ code sai.
4. **`c=WEB` là bắt buộc** khi fetch URL có `pot`/`exp=xpe`; thiếu → 200/0 byte.
5. **Headless Chrome không đáng tin cho pot.** Test trên Chrome non-headless/visible; headless có thể trả 0 dù `pot` có mặt.
6. **ASR srv3 sạch hơn json3.** srv3 `<p>` cho line-level text; json3 ASR rolling overlap. Parser #3 đã ưu tiên srv3.
7. **No-caption là bình thường**, không phải lỗi hiếm: 8/38 non-live test không có track. Manual A/B phải là mode hạng nhất.
8. **Live không ổn định**: `UNPLAYABLE`/không track; disable loop/transcript.

## 4. Hệ quả cho #5/#6

- #5 MAIN world: đọc `ytInitialPlayerResponse` để metadata; đọc `getAudioTrack().captionTracks[].url`; chờ `pot`; fetch `c=WEB` + `fmt=srv3`; fallback Android 20.x.
- #5/#6: kiểm tra `response.ok`, `text.length === 0`, content-type; không coi 200 rỗng là thành công.
- #5: khi video pause/chưa play, dùng Android 20.x trước; runtime track có thể chưa có pot.
- #6: background fallback Android với `AbortController` 10s; không giữ state.
- UI: `no-captions`/`blocked`/`live-unsupported` → manual A/B hoặc thông báo; không chặn record/rating.

## 5. Chưa xác minh

- Chrome non-headless trên máy user thật (IP nhà, có cookie/đăng nhập).
- Age-restricted với cookie; private/members-only.
- Shorts (chưa test matrix riêng); live đã fail như dự kiến.
- Android client version sẽ chết theo thời gian; cần test định kỳ và có runtime path.
- Tỷ lệ 79% là trên mẫu chọn tay, không phải mẫu ngẫu nhiên toàn YouTube.

## 6. Nguồn

- Technical validation notes: `/tmp/opencode/riff-spec-review/technical-validation.md` (2026-12-01).
- asbplayer runtime caption URL: <https://github.com/killergerbah/asbplayer/blob/d568c0f25a87a0a5a307a438b5693d903a8e9a3a/extension/src/entrypoints/youtube-page.ts>
- yt-dlp PO Token guide: <https://github.com/yt-dlp/yt-dlp/wiki/PO-Token-Guide>
- youtube-transcript-api #592: <https://github.com/jdepoix/youtube-transcript-api/issues/592>
