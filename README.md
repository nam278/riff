# Riff

Luyện tiếng Anh bằng cách lặp lại những đoạn lời nói thật, ngắn — ngay trên YouTube.

Extension Chrome: mở video → side panel tự chia câu từ caption → loop từng câu → ghi âm giọng mình → nghe lại và so sánh.

V1 làm shadowing. Các kỹ thuật khác (dictation, ngữ điệu, cụm từ) dùng chung hạ tầng riff và sẽ thêm sau.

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

- Handoff (trạng thái + việc tiếp theo): `docs/HANDOFF.md`
- Design: `docs/superpowers/specs/2026-12-01-riff-design.md`
