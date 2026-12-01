# Shadowing Extension

Chrome extension để luyện shadowing tiếng Anh trực tiếp trên YouTube.

Mở video → side panel tự chia câu từ caption → loop từng câu → ghi âm giọng mình → nghe lại và so sánh.

## Yêu cầu

- Chrome / Edge 114+ (cần Side Panel API)
- Node 20+

## Dev

```bash
npm install
npm run dev
```

Sau đó load extension unpacked từ `.output/chrome-mv3-dev`.

## Build

```bash
npm run build
```

Load từ `.output/chrome-mv3`.

## Test

```bash
npm test
```

## Tài liệu

- Design: `docs/superpowers/specs/2026-12-01-shadowing-extension-design.md`
