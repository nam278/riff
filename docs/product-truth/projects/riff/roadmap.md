---
title: Riff Roadmap
status: current
last_updated: 2026-12-01
document_type: roadmap
---

# Riff Roadmap

## 1. V1 — Shadowing

Mục tiêu: cài unpacked là drill được một câu trên bất kỳ video YouTube có caption tiếng Anh, hoàn toàn local.

| # | Hạng mục | Trạng thái |
| --- | --- | --- |
| 1 | Spike WXT + Tailwind v4 + shadcn, chốt cách dùng shadcn | xong (2026-12-01) |
| 2 | `lib/messages.ts`, `lib/format.ts` — contract và format thuần | planned |
| 3 | `lib/youtube.ts` — parse URL 6 dạng, parse json3, gộp segment; test fixture | planned |
| 4 | `lib/loop.ts` — state machine thuần; test 3 lượt, dừng giữa chừng, đổi tốc độ | planned |
| 5 | `entrypoints/content.ts` — video controller + rAF loop + SPA detection | planned |
| 6 | `entrypoints/background.ts` — message router + InnerTube fetch | planned |
| 7 | Side panel shell — layout một cột, header video, danh sách segment | planned |
| 8 | Loop UI — chọn câu, số lần lặp, tốc độ, A/B thủ công | planned |
| 9 | Recorder — MediaRecorder, pause trước khi thu, nghe lại, so bản gốc | planned |
| 10 | Storage — video, segment, loop mark, stats; debounce 500ms | planned |
| 11 | Manual A/B fallback khi không có caption | planned |
| 12 | Kiểm thử tay theo checklist trong design spec §12 | planned |

**Điều kiện xong v1:** checklist ở [`design-spec.md`](design-spec.md) §14 xanh toàn bộ; `pnpm test` xanh; build ra `.output/chrome-mv3/`.

## 2. Sau v1

Các hướng đã biết, chưa cam kết thứ tự:

- Drill dictation: nghe riff rồi gõ lại.
- Drill ngữ điệu: so contour cao độ với bản gốc.
- Drill cụm từ: tách collocation từ riff.
- Chấm điểm phát âm word-level/phoneme-level (cần Azure Pronunciation Assessment hoặc Whisper).
- Đồng bộ tiến độ qua tài khoản.
- Bản web/mobile dùng chung `lib/`.

## 3. Ngoài phạm vi

- Tải video hoặc tách audio khỏi YouTube.
- Dịch tự động sang tiếng Việt.
- Chia sẻ giữa người dùng.
- Bất kỳ backend hoặc API key nào.
