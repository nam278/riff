---
title: Riff Glossary
status: current
last_updated: 2026-12-01
document_type: glossary
---

# Riff Glossary

Từ vựng dùng chung của sản phẩm. Định nghĩa canonical nằm ở đây; `design-spec.md` chỉ dùng lại các thuật ngữ này.

## 1. Thuật ngữ

| Thuật ngữ | Định nghĩa |
| --- | --- |
| **riff** | Một đoạn lời nói 5–15 giây lấy từ video, là đơn vị học của sản phẩm. Mọi drill đều chạy trên riff. |
| **segment** | Một câu được chia từ caption, có `start`, `end`, `text`. Riff là một segment được chọn để drill. |
| **caption track** | Một track phụ đề YouTube. Ưu tiên track `en` do người làm (`kind !== "asr"`), sau đó track `en` auto. |
| **transcript** | Tập caption đã fetch và parse thành các segment. |
| **loop mark** | Cặp `start`/`end` do người dùng đặt thủ công khi không có caption hoặc muốn drill một đoạn khác. |
| **drill** | Một chế độ luyện trên riff. V1 chỉ có `shadowing`; sau này thêm dictation, ngữ điệu, cụm từ. |
| **shadowing** | Nghe một riff rồi nói lại, so với bản gốc. Kỹ thuật drill duy nhất của v1. |
| **repeat-after** | Chế độ shadowing mặc định: nghe riff, video pause, rồi mới ghi âm. Không bleed. |
| **shadow** | Chế độ nói đồng thời với video. Cần tai nghe; có cảnh báo và cho giảm âm lượng video. |
| **attempt** | Một lượt ghi âm của người dùng trên một riff. V1 giữ trong memory, không persist. |
| **bleed** | Tiếng video lọt vào bản ghi âm qua loa. Tránh bằng cách pause video trước khi thu. |
| **side panel** | UI React của extension, tồn tại xuyên navigation của YouTube. |
| **content script** | Script chạy trên trang YouTube, điều khiển thẻ `<video>`. |
| **video state** | `videoId`, `currentTime`, `duration`, `paused`, `hasVideo` mà side panel hỏi content script. |
| **manual A/B** | Đường lui khi không có transcript: người dùng tự đặt điểm start/end để loop. |

## 2. Không được nhầm với

| Thuật ngữ | Không nhầm với | Khác biệt |
| --- | --- | --- |
| **riff** | **segment** | Segment là đơn vị kỹ thuật của transcript; riff là segment được chọn làm đơn vị học. |
| **shadowing** | **shadow** | Shadowing là kỹ thuật nói chung; `shadow` là một chế độ nói đồng thời với video. |
| **transcript** | **caption** | Caption là dữ liệu thô từ YouTube; transcript là kết quả parse và gộp thành segment. |
| **loop mark** | **segment** | Segment do thuật toán tạo; loop mark do người dùng đặt thủ công. |
| **attempt** | **segment** | Attempt là một lần thu; segment là đơn vị nội dung. |

## 3. Liên quan

- [`README.md`](README.md) — product overview.
- [`projects/riff/design-spec.md`](projects/riff/design-spec.md) — hành vi và kiến trúc chi tiết.
- [`flows/shadowing-loop.md`](flows/shadowing-loop.md) — luồng drill end-to-end.
