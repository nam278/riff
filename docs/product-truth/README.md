---
title: Riff Product Overview
status: current
last_updated: 2026-12-01
document_type: product-overview
---

# Riff Product Overview

## 1. Sản phẩm làm gì

Riff là Chrome extension (Manifest V3) để luyện tiếng Anh bằng cách **lặp lại những đoạn lời nói thật, ngắn** lấy từ video YouTube.

Một **riff** là một đoạn 5–15 giây. Người dùng mở một video bất kỳ, side panel tự chia caption thành từng câu, chọn một câu, nghe nó lặp đúng số lần, ghi âm giọng mình, rồi nghe lại và so với bản gốc.

V1 chỉ drill bằng **shadowing**, nhưng hạ tầng được thiết kế quanh riff — segment, loop, ghi âm, lưu trữ — để các kỹ thuật sau (dictation, ngữ điệu, cụm từ) chỉ là thêm một chế độ drill.

## 2. Ai dùng và để làm gì

| Người dùng | Họ làm gì | Họ cần gì |
| --- | --- | --- |
| Người tự học tiếng Anh | Chọn câu, nghe lặp, nói lại, so giọng | Vòng drill ngắn, không thao tác tua thủ công |
| Người luyện phát âm | So bản ghi với bản gốc từng câu | Ghi âm sạch, nghe lại ngay, đánh dấu câu tốt/chưa tốt |

V1 chạy hoàn toàn local: không server, không tài khoản, không API key, không chi phí vận hành.

## 3. Sản phẩm gồm những gì

Riff là **một project duy nhất**, một repo, một extension. Ba context tách biệt:

| Context | Trách nhiệm |
| --- | --- |
| Content script trên `youtube.com` | Tìm `<video>`, đọc `currentTime`, play/pause/seek/rate, phát hiện đổi video (SPA) |
| Background service worker | Fetch transcript, điều phối message |
| Side panel (React) | Toàn bộ UI: danh sách câu, loop, ghi âm, lưu trữ |

Chi tiết kiến trúc và contract: [`projects/riff/design-spec.md`](projects/riff/design-spec.md).

## 4. V1 làm gì

1. Cài unpacked là dùng được trên video YouTube có caption tiếng Anh.
2. Tự chia caption thành câu; không có caption vẫn drill được bằng A/B thủ công.
3. Loop đúng một riff, đúng số lần, dừng đúng chỗ.
4. Ghi âm, nghe lại, so với bản gốc.
5. Lưu video, segment, loop mark và số lần thử trong `chrome.storage.local`.
6. Hoạt động xuyên navigation của YouTube SPA.

## 5. V1 không làm gì

- Chấm điểm phát âm tự động.
- Dịch câu sang tiếng Việt.
- Đồng bộ đám mây, tài khoản, chia sẻ.
- Mobile / Safari.
- Tải video hoặc tách audio khỏi YouTube.
- Các drill khác ngoài shadowing.

## 6. Đọc tiếp

| Bạn cần | Đọc |
| --- | --- |
| Bức tranh project | [`projects/riff/README.md`](projects/riff/README.md) |
| V1 gồm gì, còn gì để sau | [`projects/riff/roadmap.md`](projects/riff/roadmap.md) |
| Hành vi và kiến trúc chi tiết | [`projects/riff/design-spec.md`](projects/riff/design-spec.md) |
| Luồng drill end-to-end | [`flows/shadowing-loop.md`](flows/shadowing-loop.md) |
| Thuật ngữ | [`glossary.md`](glossary.md) |
