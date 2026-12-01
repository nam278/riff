---
title: Document Rules
status: current
last_updated: 2026-12-01
document_type: documentation-rule
---

# Document Rules

## 1. Trước khi viết

- [ ] Subject là gì? Phát biểu trong một câu, không dùng chữ "và".
- [ ] Đã có canonical chưa? Tra [`source-of-truth-model.md`](source-of-truth-model.md).
- [ ] File này thuộc branch nào, hình dạng nào?
- [ ] Ai là người đọc chính?
- [ ] Nếu sự thật này đổi, còn file nào phải sửa cùng lúc?
- [ ] Có bằng chứng không? (file, dòng code, ngày, kết quả đo)

## 2. Naming

- kebab-case, chữ thường: `design-spec.md`, không `DesignSpec.md`.
- Không tiền tố số, không hậu tố phiên bản.
- Không `INDEX.md` ở bất kỳ cấp nào.
- Tên file nói subject, không nói hình thức.
- Thư mục chứa tập hợp dùng danh từ số nhiều: `flows/`, `projects/`.

## 3. Metadata

Đúng bốn field, xem [`README.md`](README.md) §4. Landing page chỉ có ba field, không có `document_type`.

## 4. Status

| `status` | Nghĩa |
| --- | --- |
| `draft` | Đang viết, chưa nên tin |
| `current` | Đang có hiệu lực, đúng với sản phẩm hôm nay |
| `historical` | Từng đúng, giữ để truy nguyên |
| `planned` | Chưa xảy ra, đã định làm — chỉ ở `roadmap.md` |
| `superseded` | Đã có file khác thay thế; ghi rõ file thay thế |

## 5. Viết như thế nào

- **Một file một hình dạng.** Reference thì trung tính, không hướng dẫn. Explanation thì trả lời "vì sao", được nêu đánh đổi.
- **Không lặp lại nội dung đã có canonical.** Chỗ khác chỉ link.
- **Không trích `research/` như canonical.** Muốn chốt thì chuyển sang `product-truth/`.
- **Sự thật kỹ thuật** (selector, rAF, message shape) sống trong `design-spec.md`; đừng chép vào product overview.
- **Số liệu** phải kèm ngày và điều kiện đo.
- **Không secret** trong bất kỳ file nào.

## 6. Liên kết

- Link relative, kiểm tra resolve được.
- Không link tới file sẽ bị xóa.
- Khi xóa hoặc đổi tên file, grep toàn repo và sửa mọi link trong cùng pass.

## 7. Cập nhật

- Sửa canonical trước, sửa các bản restatement sau.
- Cập nhật `last_updated` khi nội dung đổi thật.
- Khi hành vi đổi, sửa `design-spec.md` cùng commit với code.
- Khi scope đổi, sửa `roadmap.md` và `product-truth/README.md` cùng lúc.
