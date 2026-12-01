# Handoff — Riff

> **Lịch sử.** File này là bản bàn giao của phiên 2026-12-01, viết trước khi chuyển sang workflow Matt Pocock. Đọc `AGENTS.md` và `docs/README.md` để biết trạng thái hiện tại. Giữ file để truy nguyên.

**Ngày:** 2026-12-01
**Repo:** https://github.com/nam278/riff (public, branch `main`)
**Trạng thái:** setup + spec xong. **Chưa có một dòng code sản phẩm nào.**

---

## 1. Đọc gì trước

Theo thứ tự:

1. **`AGENTS.md`** — workflow hiện tại (Matt Pocock skills).
2. **`docs/README.md`** — bản đồ tài liệu.
3. **`docs/product-truth/projects/riff/design-spec.md`** — spec đầy đủ, đã chốt. Là nguồn sự thật duy nhất về thiết kế.
4. **`.agents/skills/`** — Matt Pocock skills (`mattpocock/skills`).

Brainstorm và chốt spec đã xong. **Đừng làm lại bước brainstorming.**

---

## 2. Sản phẩm là gì

**Riff** — extension Chrome (Manifest V3) để luyện tiếng Anh bằng cách lặp lại những đoạn lời nói thật, ngắn, lấy từ video YouTube.

Một **riff** = một đoạn 5–15 giây. V1 drill bằng **shadowing**. Về sau thêm dictation, ngữ điệu, cụm từ — tất cả vẫn drill trên riff, không đổi hạ tầng.

Luồng dùng: mở video YouTube bất kỳ → side panel tự chia câu từ caption → click một câu → video loop đúng đoạn đó → ghi âm giọng mình → nghe lại và so với bản gốc.

Không server, không tài khoản, không API key, không chi phí.

---

## 3. Quyết định đã chốt — không mở lại

| Quyết định | Lý do |
|---|---|
| **Extension, không phải web app** | Content script không bị CORS → fetch caption được mà không cần backend. Cầm thẳng thẻ `<video>` → loop chính xác từng ms, gapless. |
| **Side panel, không phải overlay trong trang** | YouTube là SPA, overlay bị unmount khi chuyển video và vỡ mỗi lần họ đổi DOM. Side panel tồn tại xuyên navigation, có origin riêng nên xin quyền micro một lần. |
| **Không dùng YouTube IFrame API** | Không chạm được vào media → không vẽ được waveform bản gốc. Extension chạy trên trang thật nên dùng được `createMediaElementSource`. |
| **Tên "Riff", không phải "Shadowing"** | Shadowing chỉ là kỹ thuật đầu tiên. Tên phải bao quát được các drill sau này. |
| **Không chấm điểm phát âm ở v1** | Cần Azure Pronunciation Assessment hoặc Whisper. Tai người so giọng mình với giọng gốc phát hiện lỗi nhanh hơn con số. Để phase 2. |
| **Transcript là best-effort, phải có đường lui** | Endpoint InnerTube không chính thức. Không có caption → vẫn drill được bằng A/B thủ công. Đây là yêu cầu bắt buộc, không phải nice-to-have. |
| **Không dùng `playerVars.end` để loop** | Đổi điểm cuối phải `loadVideoById` → reload player, mất 1–2s buffer mỗi câu. Dùng `requestAnimationFrame` + tự pause khi `currentTime >= end - 0.03`. |
| **Chế độ mặc định là `repeat-after`, pause video trước khi thu** | Nếu video đang phát qua loa, micro thu cả tiếng gốc → bản ghi thành rác. Đây là vấn đề UX, không phải code. |
| **Toàn bộ logic thuần nằm trong `lib/`, không import `chrome.*`** | Test bằng Vitest không cần Chrome; port sang web/mobile sau này chỉ thay lớp playback. |

Chi tiết đầy đủ + code mẫu cho từng phần: xem spec mục 4–9.

---

## 4. Đã làm gì

Chỉ có hạ tầng tài liệu và skill:

- Git repo, 6 commit, branch `main`, đã push lên GitHub.
- `README.md` — mô tả ngắn + lệnh dev/build/test (các lệnh này **chưa chạy được** vì chưa có `package.json`).
- `docs/product-truth/projects/riff/design-spec.md` — spec 14 mục, đã self-review, không có placeholder.
- `.gitignore` — `node_modules/`, `.output/`, `.wxt/`, `dist/`.
- 21 skill trong `.agents/skills/`, có `skills-lock.json` pin commit cho từng cái.
- `.claude/skills/` — 21 symlink tương đối trỏ `../../.agents/skills/<name>`.

**Chưa có:** `package.json`, `wxt.config.ts`, bất kỳ file `.ts`/`.tsx` nào, test nào.

---

## 5. Việc tiếp theo — DUY NHẤT MỘT VIỆC

### Spike: xác nhận `shadcn init` chạy được trong project WXT

**Vì sao phải làm trước khi viết plan:** `shadcn init` đi tìm dấu hiệu framework (Vite/Next) để biết ghi `components.json` và alias `@/lib/utils` thế nào. WXT cũng build bằng Vite nhưng entrypoint nằm ở `entrypoints/`, không giống cấu trúc Vite chuẩn. Nếu CLI không nhận, toàn bộ cách tổ chức component trong plan sẽ sai. Đây là rủi ro lớn nhất còn lại.

**Các bước:**

```bash
cd /Users/namnguyen/Workspace/riff

# 1. Khởi tạo WXT với React + TS (WXT 0.21.5)
#    --no-git vì repo đã có git; nếu báo "directory not empty" thì init vào thư mục
#    tạm rồi copy entrypoints/, wxt.config.ts, tsconfig.json sang.
npx wxt@latest init . --template react-ts --no-git

# 2. Cài Tailwind v4
npm i -D tailwindcss @tailwindcss/vite

# 3. Cấu hình Tailwind trong wxt.config.ts
#    vite: () => ({ plugins: [tailwindcss()] })
#    thêm @import "tailwindcss"; vào entrypoints/sidepanel/style.css

# 4. Chạy shadcn init
npx shadcn@latest init

# 5. Add thử 2 component
npx shadcn@latest add button slider

# 6. Build
npm run build
```

**Tiêu chí thành công:**

- `components.json` được tạo, có `aliases.components = "@/components"` và `aliases.utils = "@/lib/utils"`.
- `components/ui/button.tsx` và `components/ui/slider.tsx` tồn tại.
- `npm run build` ra `.output/chrome-mv3/` không lỗi.
- Load unpacked vào Chrome, bấm icon → side panel mở, render được một `<Button>` của shadcn.

**Nếu thất bại:** không sao, đổi cách. shadcn là copy-paste theo thiết kế — có thể copy trực tiếp file component từ registry vào `components/ui/`, tự viết `lib/utils.ts` (`cn` = `clsx` + `tailwind-merge`), và tự khai báo CSS variables trong `@theme`. Ghi lại cách nào đã dùng vào spec mục 11 trước khi viết plan.

**Sau khi spike xong:** ghi kết quả vào `docs/research/spikes/` và cập nhật `design-spec.md` nếu quyết định đổi. Dùng `/to-tickets` để chia spec thành ticket, rồi `/implement` từng ticket. Bốn chỗ khó nhất cần code thật: `lib/youtube.ts`, `lib/loop.ts`, `entrypoints/content.ts`, `entrypoints/background.ts`.

---

## 6. Bẫy kỹ thuật đã biết trước

| Bẫy | Cách xử lý |
|---|---|
| YouTube là SPA, đổi video không reload trang | Đừng dựa vào việc content script chạy lại. Side panel poll `GET_VIDEO_STATE` và tự phát hiện `videoId` đổi. |
| YouTube đổi class name liên tục | Chỉ phụ thuộc `document.querySelector('video')` và `#movie_player`. Không bám class. |
| `timeupdate` chỉ bắn ~4Hz | Dùng `requestAnimationFrame`, sai số ~16ms. |
| InnerTube dễ đổi format | Cô lập toàn bộ parse trong `lib/youtube.ts`, test bằng fixture JSON. Gãy thì sửa một chỗ. |
| Caption auto không có dấu câu | Gộp event: cắt khi gap > 700ms, hoặc buffer > 90 ký tự, hoặc gặp `.?!`. |
| Bleed khi ghi âm | Mặc định pause video trước khi thu. Chế độ shadow đồng thời phải cảnh báo cần tai nghe. |
| Side panel chỉ rộng ~400px | Thiết kế dọc, một cột. Đừng mô phỏng layout desktop. |
| MV3 service worker bị kill bất kỳ lúc nào | Không giữ state trong background. State ở `chrome.storage.local` và trong side panel. |

---

## 7. Môi trường

```
macOS (darwin)
Node v22.20.0
npm 10.9.3
gh CLI đã đăng nhập: nam278 (scope: repo, workflow, read:org, gist)
```

Khôi phục skill ở máy mới:

```bash
npx skills experimental_install   # đọc skills-lock.json, cài đúng commit trong lock
```

---

## 8. Câu hỏi còn mở

Chưa cần trả lời ngay, nhưng sẽ phải chốt khi làm UI:

1. **Ngôn ngữ UI** — tiếng Việt (giả định hiện tại) hay tiếng Anh?
2. **Số lần lặp mặc định** — 1 (nghe rồi nói) hay 3 (nghe 3 lần rồi mới nói)? Spec để user tự chọn, chưa có default.
3. **Có tự nhảy sang câu kế tiếp khi hết lượt lặp không?** Hiện spec dừng ở câu hiện tại.
4. **Có giữ bản ghi âm qua lần dùng sau không?** V1: không, chỉ trong memory.

---

## 9. Một câu tóm tắt

> Spec đã chốt và đã push. Việc còn lại là spike WXT + Tailwind v4 + shadcn để xác nhận `shadcn init` nhận project, rồi chia ticket và bắt đầu code từ `lib/`.
