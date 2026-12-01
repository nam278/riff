---
title: Riff Product Overview
status: current
last_updated: 2026-12-01
document_type: product-overview
---

# Riff Product Overview

## 1. Sản phẩm làm gì

Riff là Chrome extension (Manifest V3) để luyện tiếng Anh bằng cách **lặp lại những đoạn lời nói thật, ngắn** lấy từ video YouTube.

Một **riff** là một đoạn **4–12 giây** (target 4–8 giây). Người dùng mở một video bất kỳ, side panel lấy caption và chia thành từng câu, chọn một câu, nghe nó lặp đúng số lần với gap để nói theo, ghi âm giọng mình, rồi nghe lại và so với bản gốc.

V1 chỉ drill bằng **Nhắc lại (repeat-after)** — nghe hết riff rồi nói. **Nói đuổi (shadow đồng thời)** để v1.1. Hạ tầng được thiết kế quanh riff — segment, loop, ghi âm, lưu trữ — để các kỹ thuật sau (dictation, ngữ điệu, cụm từ) chỉ là thêm một chế độ drill.

## 2. Ai dùng và để làm gì

| Người dùng | Họ làm gì | Họ cần gì |
| --- | --- | --- |
| Người tự học tiếng Anh | Chọn câu, nghe lặp, nói lại, so giọng | Vòng drill ngắn, không thao tác tua thủ công |
| Người luyện phát âm | So bản ghi với bản gốc từng câu | Ghi âm sạch, nghe lại ngay, đánh dấu câu tốt/chưa tốt |

V1 chạy hoàn toàn local: không server, không tài khoản, không API key, không chi phí vận hành.

## 3. Sản phẩm gồm những gì

Riff là **một project duy nhất**, một repo, một extension. Các context tách biệt:

| Context | Trách nhiệm |
| --- | --- |
| Content script trên `youtube.com` | Tìm `#movie_player video`, đọc `currentTime`, play/pause/seek/rate, chạy loop có gap, phát hiện đổi video/ads/tab ẩn |
| Content script MAIN world | Đọc `ytInitialPlayerResponse` + `getAudioTrack` để lấy caption track và metadata |
| Background service worker | Message router, resolve tab, fallback fetch transcript |
| Side panel (React) | Toàn bộ UI: danh sách câu, loop, ghi âm, review, lưu trữ |
| Mic permission page | Xin quyền micro một lần từ extension origin |

Chi tiết kiến trúc và contract: [`projects/riff/design-spec.md`](projects/riff/design-spec.md).

## 4. V1 làm gì

1. Cài unpacked là dùng được trên video YouTube watch page có caption tiếng Anh.
2. Tự chia caption thành riff 4–12 giây (target 4–8); không có caption vẫn drill được bằng manual A/B.
3. Loop đúng một riff, đúng số lần, có gap để nói theo, dừng đúng chỗ.
4. Ghi âm 2 take trong session, nghe A/B/A, hiện duration delta.
5. Đánh dấu **Đạt/Chưa** và lưu trạng thái từng riff.
6. Lưu video, segment, loop mark, progress trong `chrome.storage.local`.
7. Hoạt động xuyên navigation của YouTube SPA; xử lý ads/tab ẩn/video đổi.

## 5. V1 không làm gì

- Chấm điểm phát âm tự động.
- Nói đuổi (shadow đồng thời) — v1.1.
- Session 8–10 phút — v1.1.
- Persist bản ghi — v1 chỉ 2 take trong session.
- Dịch câu sang tiếng Việt.
- Đồng bộ đám mây, tài khoản, chia sẻ.
- Mobile / Safari.
- Tải video hoặc tách audio khỏi YouTube.
- Các drill khác ngoài Nhắc lại.

## 6. Đọc tiếp

| Bạn cần | Đọc |
| --- | --- |
| Bức tranh project | [`projects/riff/README.md`](projects/riff/README.md) |
| V1 gồm gì, còn gì để sau | [`projects/riff/roadmap.md`](projects/riff/roadmap.md) |
| Hành vi và kiến trúc chi tiết | [`projects/riff/design-spec.md`](projects/riff/design-spec.md) |
| Luồng drill end-to-end | [`flows/drill-loop.md`](flows/drill-loop.md) |
| Thuật ngữ | [`glossary.md`](glossary.md) |
