---
title: Riff Project
status: current
last_updated: 2026-12-01
document_type: project-readme
---

# Riff Project

Repo duy nhất của sản phẩm: extension Chrome MV3 xây bằng WXT, React 18, TypeScript, Tailwind CSS v4 và shadcn/ui.

## 1. Project sở hữu gì

- Toàn bộ extension: content script, background service worker, side panel.
- Toàn bộ logic drill, transcript, loop, ghi âm và lưu trữ local.
- Không có backend, không có tài khoản, không có API key.

## 2. Surface

| Surface | Entrypoint | Vai trò |
| --- | --- | --- |
| Side panel | `entrypoints/sidepanel/` | UI, recording, loop orchestration, storage |
| Content script | `entrypoints/content.ts` | Điều khiển `<video>` trên YouTube, báo video state |
| Background | `entrypoints/background.ts` | Message router, fetch InnerTube transcript |

## 3. Domain

Các domain dưới đây là vùng trách nhiệm, chưa phải thư mục tài liệu riêng. Domain page chỉ được tạo khi hành vi của nó chín và cần canonical riêng.

| Domain | Sở hữu | Không sở hữu |
| --- | --- | --- |
| **transcript** | Fetch caption, parse json3, gộp event thành segment, chọn track | Loop, recording |
| **playback** | Đồng bộ video state, loop một riff, tốc độ phát, SPA detection | Nội dung câu, lưu trữ |
| **drill** | Chế độ shadowing, repeat-after/shadow, recording, so sánh bản gốc | Transcript, playback timing |
| **library** | `chrome.storage.local`: video, segment, loop mark, attempt stats | UI, playback |

## 4. Nguyên tắc

- **`lib/` thuần TypeScript**, không import `chrome.*` trừ `lib/storage.ts` — để test bằng Vitest và port sau này.
- **Side panel là UI duy nhất**; không overlay trong trang YouTube.
- **Content script chỉ phụ thuộc** `document.querySelector('video')` và `#movie_player`.
- **Transcript là best-effort**; luôn có đường lui manual A/B.
- **Không giữ state trong service worker**; state ở `chrome.storage.local` và side panel.

## 5. Trạng thái

Spec đã duyệt. Spike WXT + Tailwind v4 + shadcn đã xong (2026-12-01); scaffold build được và side panel render shadcn/Base UI với theme comic. Chưa có code sản phẩm. Việc tiếp theo nằm ở [`roadmap.md`](roadmap.md).

## 6. Đọc tiếp

- [`roadmap.md`](roadmap.md) — v1, thứ tự làm, vùng để sau.
- [`design-spec.md`](design-spec.md) — hành vi, kiến trúc, contract.
- [`../../flows/shadowing-loop.md`](../../flows/shadowing-loop.md) — luồng drill.
- [`../../glossary.md`](../../glossary.md) — thuật ngữ.
