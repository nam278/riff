---
title: "Spike: WXT + Tailwind v4 + shadcn"
status: done
date: 2026-12-01
---

# Spike — WXT + Tailwind v4 + shadcn

**Ngày:** 2026-12-01
**Trạng thái:** done
**Môi trường:** macOS (darwin) · Node 22.20.0 · pnpm 12.8.1 · WXT 0.21.5 · Vite 8.4.0 · Tailwind 4.3.5 · shadcn CLI 4.23.1 · Chrome for Testing (Playwright)

## 1. Kết luận

| Câu hỏi | Kết quả |
| --- | --- |
| `shadcn init` có nhận project WXT không? | **Không.** CLI báo `We could not detect a supported framework at /Users/namnguyen/Workspace/riff`. |
| Có dùng được shadcn theo cách khác không? | **Có.** Tạo `components.json` thủ công + CSS variables + `lib/utils.ts`, sau đó `shadcn add` chạy bình thường. |
| Tailwind v4 có chạy trong WXT không? | **Có.** `@tailwindcss/vite` trong `wxt.config.ts`, `@import "tailwindcss"` trong `entrypoints/sidepanel/style.css`. |
| Side panel có build đúng không? | **Có.** Manifest sinh ra `side_panel.default_path` + permission `sidePanel`. |
| UI shadcn có render không? | **Có.** Playwright load extension, mở `sidepanel.html`: Button, Slider render; không có console error. |

**Quyết định:** dùng **manual `components.json` + shadcn CLI `add`**. Không chạy `shadcn init` lại; `pnpm dlx shadcn@latest add <component>` là đủ để thêm component.

## 2. Các bước đã chạy

Bản ghi dưới đây dùng `pnpm dlx` và đường dẫn tương đối để chạy lại được; lần chạy đầu dùng `npx` với cùng bộ cờ.

```bash
# 1. Scaffold WXT vào thư mục tạm (repo đích đã có .git), rồi copy phần cần
tmp=$(mktemp -d)
(cd "$tmp" && pnpm dlx wxt@latest init . --template react --pm pnpm --no-git)
cp -R "$tmp"/{entrypoints,public,package.json,tsconfig.json,wxt.config.ts} .

# 2. Tailwind v4
pnpm add -D tailwindcss @tailwindcss/vite

# 3. shadcn init — thất bại
pnpm dlx shadcn@latest init -y -b base -p nova
# → We could not detect a supported framework ...

# 4. Manual config
#    components.json (style base-nova, css entrypoints/sidepanel/style.css)
#    lib/utils.ts re-export cn
#    style.css: @import "tailwindcss"; @import "tw-animate-css"; + theme tokens

# 5. Add component qua CLI — thành công
pnpm dlx shadcn@latest add button slider -o -y

# 6. Kiểm tra
pnpm run compile
pnpm run build
```

## 3. Bẫy quan trọng: alias `@/*` của WXT

`.wxt/tsconfig.json` khai báo:

```json
"@/*": ["../*"]
```

Vì file nằm trong `.wxt/`, alias này đúng khi resolve từ `.wxt`, nhưng shadcn đọc `tsconfig.json` gốc và resolve `../*` từ repo root → ghi component ra **một cấp trên repo** (`/Users/namnguyen/Workspace/components/ui/`).

**Cách sửa:** override `baseUrl` và `paths` trong `tsconfig.json` gốc:

```json
{
  "extends": "./.wxt/tsconfig.json",
  "compilerOptions": {
    "baseUrl": ".",
    "paths": {
      "@": ["."],
      "@/*": ["./*"],
      "~": ["."],
      "~/*": ["./*"],
      "@@": ["."],
      "@@/*": ["./*"],
      "~~": ["."],
      "~~/*": ["./*"]
    }
  }
}
```

Sau khi sửa, `shadcn add badge --dry-run` báo đúng `components/ui/badge.tsx`; không còn ghi ra ngoài repo.

## 4. shadcn v4 dùng Base UI

- `components.json` dùng `"style": "base-nova"` → component generate theo **Base UI**.
- Import: `@base-ui/react/button`, `@base-ui/react/slider`.
- `cn` lấy trực tiếp từ package `cn` (drop-in `clsx + tailwind-merge`); `lib/utils.ts` chỉ re-export `cn` để code app có một điểm import.
- Button của Base UI nhận `ButtonPrimitive.Props`; Slider có cấu trúc `Root > Control > Track + Indicator + Thumb`.
- Không cần `radix-ui`; đã gỡ.

## 5. Theme comic

Đã dựng trong `entrypoints/sidepanel/style.css`:

- Palette giấy ấm + mực đen; primary đỏ, secondary vàng, accent xanh.
- Viền 2px màu mực, hard offset shadow (2–6px), radius 0.5rem.
- Font đóng gói local: **Bangers** cho tiêu đề, **Nunito Variable** cho body (`@fontsource`).
- Utility: `.comic-shadow`, `.comic-shadow-sm`, `.comic-shadow-lg`, `.comic-panel`, `.comic-title`.
- Component shadcn `button`/`slider` đã chỉnh viền + shadow theo theme.

## 6. Bằng chứng

```
.output/chrome-mv3/manifest.json
  permissions: ["storage","sidePanel"]
  side_panel.default_path: "sidepanel.html"
  content_scripts: *://*.youtube.com/*

pnpm run compile → pass
pnpm run build   → pass, ~500 kB tổng
```

Playwright load extension và mở `chrome-extension://<id>/sidepanel.html`:

```json
{
  "title": "Riff!",
  "h1Font": "Bangers, \"Comic Sans MS\", cursive",
  "buttonText": "Start riff",
  "buttonBorder": "2px",
  "buttonBg": "oklch(0.58 0.235 26)",
  "sliderPresent": true,
  "bodyBackground": "oklch(0.982 0.017 92)",
  "errors": []
}
```

**Chưa kiểm chứng tự động:** bấm icon trên toolbar để Chrome mở side panel thật. `chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })` đã đăng ký trong `entrypoints/background.ts`; cần một lần load unpacked và bấm icon để xác nhận (1 phút).

## 7. Việc plan cần ghi nhớ

- Không chạy `shadcn init`; thêm component bằng `pnpm dlx shadcn@latest add <name>`.
- Component mới sẽ là Base UI, không phải Radix; API khác (đặc biệt Slider, Dialog, Select).
- Giữ `components.json`, `tsconfig.json` override alias, `lib/utils.ts`.
- `lib/` vẫn thuần TypeScript; `lib/utils.ts` là ngoại lệ duy nhất vì là helper UI, không phải logic sản phẩm.
- Ảnh hưởng tới spec: mục 11 chuyển từ "rủi ro chưa kiểm chứng" sang "đã kiểm chứng"; mục 10 thêm `components.json` và `lib/utils.ts`.
