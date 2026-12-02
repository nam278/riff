# Riff

Luyện tiếng Anh bằng cách lặp lại những đoạn lời nói thật, ngắn — ngay trên YouTube.

Extension Chrome: mở video → side panel lấy caption và chia câu → loop từng câu với gap để nói theo → ghi âm giọng mình → nghe lại và so sánh.

V1 làm **Nhắc lại (repeat-after)**: nghe hết riff rồi nói. **Nói đuổi** (shadowing đồng thời) để v1.1. Các kỹ thuật khác (dictation, ngữ điệu, cụm từ) dùng chung hạ tầng riff và sẽ thêm sau.

## Yêu cầu

- Chrome / Edge 114+ (cần Side Panel API)
- Node 20+

## Dev

```bash
pnpm install
pnpm dev
```

Sau đó load extension unpacked từ `.output/chrome-mv3-dev`.

## Build

```bash
pnpm build
```

Load từ `.output/chrome-mv3`.

## Test

```bash
pnpm test
pnpm run compile
```

## Tài liệu

- Bắt đầu ở `docs/README.md` — bản đồ tài liệu.
- Design spec: `docs/product-truth/projects/riff/design-spec.md`.
- Workflow và gate cho agent: `AGENTS.md`.
- Handoff cũ (lịch sử): `docs/research/handoffs/2026-12-01-riff-handoff.md`.
