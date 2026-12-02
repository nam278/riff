---
title: Riff Roadmap
status: current
last_updated: 2026-12-02
document_type: roadmap
---

# Riff Roadmap

## 1. V1 — Nhắc lại (repeat-after)

Mục tiêu: cài unpacked là drill được một riff trên video YouTube watch page có caption tiếng Anh, hoàn toàn local; không caption vẫn drill được bằng manual A/B.

| # | Hạng mục | Trạng thái |
| --- | --- | --- |
| 1 | Spike WXT + Tailwind v4 + shadcn, chốt cách dùng shadcn | xong (2026-12-01) |
| 2 | Rà soát spec + patch v1.1: gap, caption pipeline, storage, mic, UI states | xong (2026-12-01) |
| 3 | **Spike caption 20–30 video** — runtime `getAudioTrack` + pot + `c=WEB`, ANDROID 20.x, srv3, manual A/B | planned — **go/no-go gate** |
| 4 | `lib/messages.ts`, `lib/format.ts` — contract, format thuần | planned |
| 5 | `lib/youtube.ts` — URL 6 dạng, track selection, srv3/json3 parse, merge 4–12s, error taxonomy; fixture manual + ASR | planned |
| 6 | `lib/loop.ts` — state machine `idle/playing/gap/done`, repeats, rate, visibility; test | planned |
| 7 | `lib/drill.ts`, `lib/cues.ts` — drill state machine + cue đuôi/trọng âm/nối; test | planned |
| 8 | `entrypoints/youtube-main.content.ts` — MAIN world đọc player response + `getAudioTrack`, postMessage | planned |
| 9 | `entrypoints/content.ts` — video controller, loop, `#movie_player video`, SPA/ads/visibility | planned |
| 10 | `entrypoints/background.ts` — message router, tab resolution, fallback fetch | planned |
| 11 | `entrypoints/mic-permission/` — xin quyền micro một lần, disclosure | planned |
| 12 | Side panel shell — EmptyState/loading/no-caption/manual A/B, header gọn, sticky transport, shadcn components | planned |
| 13 | Drill UI — riff list, play/gap, repeats/rate, manual A/B | planned |
| 14 | Recorder — 2 take, A/B/A, duration delta, Đạt/Chưa | planned |
| 15 | Storage — `video:<id>` / `progress:<id>` / `index`, status, parser version, cache/quota | planned |
| 16 | Kiểm thử tay theo checklist design spec §12 | planned |

**Điều kiện xong v1:** checklist ở [`design-spec.md`](design-spec.md) §14 xanh toàn bộ; `pnpm test` xanh; build ra `.output/chrome-mv3/`.

**Thứ tự bắt buộc:** làm #3 trước #5–#15. Nếu spike caption < 70–80% video lấy được, dừng lại và chốt lại chiến lược (A/B-first hoặc transcript là bonus) trước khi build UI.

## 2. V1.1 — sau khi v1 chạy

- **Nói đuổi (shadow đồng thời):** run 20–60s, cần tai nghe, không thu hoặc thu có cảnh báo.
- **Session 8–10 phút:** 2–3 riff ôn + 2–3 riff mới + summary.
- **Persist 1 take mốc/riff** (IndexedDB, ≤60s, xoá sau 30 ngày) + weekly recap.
- **Phrase chips:** riff > 10s chia 2–3 cụm theo pause; loop từng cụm.
- **Ẩn chữ:** toggle + “chỉ hiện khi pause”.
- **Tip tiếng Việt theo riff:** đuôi / trọng âm / nối; onboarding 3 thẻ.
- **Keyboard shortcuts:** Space/S/A/D/Q/R/Esc khi panel focused.
- **Slow tail replay:** 0,6s cuối ở 0.75×.
- **Virtual list** (`@tanstack/react-virtual`) nếu transcript > 200–300 dòng.
- **Offscreen recording** nếu cần sống sót khi đóng panel.

## 3. Sau v1.1

- Drill dictation: nghe riff rồi gõ lại.
- Drill ngữ điệu: so contour cao độ với bản gốc.
- Drill cụm từ: tách collocation từ riff.
- Chấm điểm phát âm word-level/phoneme-level (Azure/Whisper) — chỉ khi có bằng chứng và UI cho phép bỏ qua.
- Đồng bộ tiến độ qua tài khoản.
- Bản web/mobile dùng chung `lib/`.

## 4. Ngoài phạm vi

- Tải video hoặc tách audio khỏi YouTube.
- Dịch tự động sang tiếng Việt.
- Chia sẻ giữa người dùng.
- Bất kỳ backend hoặc API key nào.
- Live stream.
