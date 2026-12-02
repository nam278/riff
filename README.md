# Riff

Luyện tiếng Anh bằng những đoạn lời nói thật, ngắn — ngay trên YouTube.

Extension Chrome: mở video → side panel lấy caption và chia câu → nghe một riff → ghi âm nhắc lại → so với bản gốc. Bật bản dịch EN–VI để hiểu nghĩa từng câu; chuyển sang **Xem** để phát liên tục như YouTube với transcript highlight và bấm câu để tua.

## Chế độ

- **Xem** — video phát liên tục bằng control của YouTube; side panel hiện transcript + bản dịch, highlight câu đang phát, tự cuộn theo câu (bật/tắt ở footer), bấm một câu để tua tới đó và phát tiếp. Không ghi âm, không tự lặp. Đây là chế độ mặc định.
- **Luyện** — repeat-after: nghe một riff đúng một lượt, video dừng, rồi ghi âm nhắc lại; nghe A/B/A, đánh dấu Đạt/Chưa. Không caption vẫn luyện được bằng A/B thủ công.

Bản dịch EN–VI là tuỳ chọn, mặc định tắt; nguồn **Tự động / On-device / YouTube**. Toàn bộ chạy local: không cloud, không tài khoản, không API key.

Nói đuổi (shadowing đồng thời) và dictation vẫn ở roadmap.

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

## License

[MIT](LICENSE) © 2026 Nam
