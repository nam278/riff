---
title: Documentation System
status: current
last_updated: 2026-12-01
document_type: documentation-rule
---

# Documentation System

Hệ tài liệu của Riff có ba branch nội dung, cộng một thư mục agent config. Mỗi branch trả lời một câu hỏi khác nhau về vòng đời nội dung.

## 1. Ba branch

| Branch | Sở hữu | Không sở hữu | Entrypoint |
| --- | --- | --- | --- |
| `documentation/` | Luật viết tài liệu, mô hình canonical, template | Sự thật sản phẩm hoặc kỹ thuật | [`README.md`](README.md) |
| `product-truth/` | Sự thật sản phẩm dài hạn: sản phẩm làm gì, cho ai, hành vi, thuật ngữ, roadmap, luồng | Chi tiết triển khai tạm thời; kết quả đo; hướng chưa chốt | [`product-truth/README.md`](../product-truth/README.md) |
| `research/` | Bằng chứng: spike, điều tra, handoff, ghi chú kỹ thuật | Bất kỳ sự thật nào — nếu chỉ có ở đây thì nó chưa canonical | [`research/README.md`](../research/README.md) |

`docs/agents/` là agent config, không phải branch tài liệu. Nó chứa issue tracker, triage labels và domain docs cho agent.

## 2. Phân loại một nội dung mới

Hỏi theo thứ tự:

1. **Đây có phải sự thật dài hạn của sản phẩm?** Không → research, issue, hoặc không viết.
2. **Nó chỉ đúng khi đọc code?** Có → code/Comment trong `AGENTS.md` hoặc `docs/agents/domain.md`, không phải product truth.
3. **Đã có canonical ở đâu chưa?** Tra [`source-of-truth-model.md`](source-of-truth-model.md). Có → sửa ở đó.
4. **Nó mô tả một subject hay nhiều subject?** Nhiều → tách file.

## 3. Các loại tài liệu

`document_type` chỉ dùng các giá trị sau:

| `document_type` | Hình dạng | Dùng cho |
| --- | --- | --- |
| `product-overview` | explanation | `product-truth/README.md` |
| `project-readme` | explanation | `product-truth/projects/<p>/README.md` |
| `glossary` | reference | `product-truth/glossary.md` |
| `roadmap` | explanation | `product-truth/projects/<p>/roadmap.md` |
| `flow` | explanation | `product-truth/flows/<f>.md` |
| `reference` | reference | Design spec, bảng tra cứu |
| `documentation-rule` | reference | `documentation/README.md`, `document-rules.md` |

Landing page (`docs/README.md`) không có `document_type`: nó chỉ là danh sách link.

## 4. Metadata

Mọi file nội dung dưới `docs/documentation/` và `docs/product-truth/` có đúng bốn field:

```yaml
---
title: Tên tài liệu
status: draft | current | historical | planned | superseded
last_updated: YYYY-MM-DD
document_type: một giá trị ở §3
---
```

- `status: planned` chỉ dùng ở `roadmap.md`.
- `last_updated` chỉ bump khi nội dung đổi thật.
- Không thêm field thứ năm.

## 5. Quy ước

| Quy ước | Giá trị |
| --- | --- |
| Ngôn ngữ | Heading tiếng Việt có số thứ tự; thuật ngữ kỹ thuật giữ tiếng Anh |
| Đặt tên | kebab-case, không tiền tố số, không `INDEX.md` |
| Điều hướng | README của branch hoặc bảng trong README của project |
| Link | relative và phải resolve |
| Một file | một subject, một hình dạng |

## 6. Review

- **Technical** — người biết domain kiểm sự thật.
- **Audience** — người ngoài domain đọc và nói lại những gì hiểu được.
- **Writing** — đối chiếu với file này.

File canonical mới chưa chín cho tới khi qua audience review ít nhất một lần.
