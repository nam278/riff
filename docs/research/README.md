---
title: Research
status: current
last_updated: 2026-12-01
---

# Research

Vùng ghi chép và bằng chứng của repo. **Không phải nguồn sự thật.**

## 1. Luật

- **Không trích như canonical.** Muốn chốt thì canonize sang [`../product-truth/`](../product-truth/README.md).
- **Chỉ chứa nội dung không vừa trong issue hoặc code comment:** kết quả spike, điều tra nhiều vòng, bảng số đo, handoff cũ.
- **Mỗi file ghi rõ:** ngày, trạng thái (`draft`, `done`, `superseded`), nguồn hoặc điều kiện đo.
- **Không secret/credential.**
- **Ngoài phạm vi luật tài liệu** trong `docs/documentation/`; metadata ở đây là khuyến nghị, không bắt buộc.
- **Chỉ tạo thư mục con khi có nội dung.**

## 2. Cấu trúc

| Thư mục | Chứa |
| --- | --- |
| `spikes/` | Kết quả spike kỹ thuật, kèm lệnh chạy lại và kết luận |
| `investigations/` | Điều tra sâu một chủ đề, nhiều nguồn |
| `handoffs/` | Bản bàn giao phiên làm việc cũ, giữ để truy nguyên |

## 3. Đã có

- [`spikes/2026-12-01-wxt-tailwind-shadcn.md`](spikes/2026-12-01-wxt-tailwind-shadcn.md) — xác nhận `shadcn init` không nhận WXT; chốt cách dùng manual `components.json` + CLI `add`, Base UI, alias override.
- [`handoffs/2026-12-01-riff-handoff.md`](handoffs/2026-12-01-riff-handoff.md) — trạng thái trước khi có product code; đã được thay bằng `AGENTS.md` + cây tài liệu này.
