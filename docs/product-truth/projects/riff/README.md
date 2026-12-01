---
title: Riff Project
status: current
last_updated: 2026-12-01
document_type: project-readme
---

# Riff Project

Repo duy nhất của sản phẩm: extension Chrome MV3 xây bằng WXT, React 18, TypeScript, Tailwind CSS v4, shadcn/ui (Base UI), zustand, zod và sonner.

## 1. Project sở hữu gì

- Toàn bộ extension: content script (isolated + MAIN world), background service worker, side panel, mic permission page.
- Toàn bộ logic drill, transcript, loop, ghi âm và lưu trữ local.
- Không có backend, không có tài khoản, không có API key.

## 2. Surface

| Surface | Entrypoint | Vai trò |
| --- | --- | --- |
| Side panel | `entrypoints/sidepanel/` | UI, recording, drill orchestration, storage |
| Content script — isolated | `entrypoints/content.ts` | Điều khiển `#movie_player video`, loop có gap, báo video state/events |
| Content script — MAIN world | `entrypoints/youtube-main.content.ts` | Đọc player response + `getAudioTrack`, gửi caption track/metadata |
| Background | `entrypoints/background.ts` | Message router, resolve tab, fallback fetch transcript |
| Mic permission | `entrypoints/mic-permission/` | Xin quyền micro một lần, disclosure |

## 3. Domain

Các domain dưới đây là vùng trách nhiệm, chưa phải thư mục tài liệu riêng. Domain page chỉ được tạo khi hành vi của nó chín và cần canonical riêng.

| Domain | Sở hữu | Không sở hữu |
| --- | --- | --- |
| **transcript** | Capture caption (runtime pot/ANDROID fallback), parse srv3/json3, gộp event thành segment, chọn track | Loop, recording |
| **playback** | Đồng bộ video state, loop một riff có gap, tốc độ phát, ads/visibility/SPA | Nội dung câu, lưu trữ |
| **drill** | Repeat-after, recording, A/B/A, rating Đạt/Chưa | Transcript, playback timing |
| **library** | `chrome.storage.local`: video, progress, loop mark, riff status | UI, playback |

## 4. Nguyên tắc

- **`lib/` thuần TypeScript**, không import `chrome.*` trừ `lib/storage.ts` — để test bằng Vitest và port sau này.
- **Side panel là UI duy nhất**; không overlay trong trang YouTube.
- **Content script chỉ phụ thuộc** `#movie_player video` + `getVideoData()`; ad state class là ngoại lệ có tài liệu.
- **Transcript là best-effort**; luôn có manual A/B. Caption lấy qua MAIN world/runtime pot, fallback ANDROID 20.x.
- **Không giữ state trong service worker**; state ở `chrome.storage.local` và side panel.
- **UI dùng shadcn copy-ins** (Base UI, `base-nova`); state UI bằng zustand, logic thuần vẫn ở `lib/`.

## 5. Trạng thái

Spec v1.1 đã được patch sau rà soát (2026-12-01): loop có gap, caption pipeline, storage key, mic onboarding, drill state. Spike WXT + Tailwind v4 + shadcn đã xong; scaffold build được và side panel render shadcn/Base UI với theme comic. **Chưa có code sản phẩm.** Việc tiếp theo là spike caption 20–30 video (go/no-go) rồi implement theo [`roadmap.md`](roadmap.md).

## 6. Đọc tiếp

- [`roadmap.md`](roadmap.md) — v1, thứ tự làm, vùng để sau.
- [`design-spec.md`](design-spec.md) — hành vi, kiến trúc, contract.
- [`../../flows/drill-loop.md`](../../flows/drill-loop.md) — luồng drill.
- [`../../glossary.md`](../../glossary.md) — thuật ngữ.
