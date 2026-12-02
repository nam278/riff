---
title: Riff Docs
status: current
last_updated: 2026-12-02
---

# Riff Docs

Tài liệu của Riff — Chrome extension luyện tiếng Anh bằng cách lặp lại những đoạn lời nói thật, ngắn lấy từ YouTube.

## Đọc gì trước

| Bạn cần gì | Đọc theo thứ tự |
| --- | --- |
| Hiểu sản phẩm làm gì, cho ai | [`product-truth/README.md`](product-truth/README.md) → [`product-truth/projects/riff/README.md`](product-truth/projects/riff/README.md) |
| Biết v1 gồm những gì, còn gì để sau | [`product-truth/projects/riff/roadmap.md`](product-truth/projects/riff/roadmap.md) |
| Hiểu hành vi và kiến trúc chi tiết | [`product-truth/projects/riff/design-spec.md`](product-truth/projects/riff/design-spec.md) |
| Hiểu một thuật ngữ | [`product-truth/glossary.md`](product-truth/glossary.md) |
| Xem một luồng end-to-end | [`product-truth/flows/drill-loop.md`](product-truth/flows/drill-loop.md) |
| Viết hoặc sửa tài liệu | [`documentation/document-rules.md`](documentation/document-rules.md) |
| Biết nội dung thuộc nhà nào | [`documentation/source-of-truth-model.md`](documentation/source-of-truth-model.md) |
| Xem quyết định kiến trúc đã chốt | [`adr/`](adr/) |
| Cấu hình agent, workflow | `../AGENTS.md` → [`agents/`](agents/) |
| Đọc spike, điều tra, handoff cũ | [`research/README.md`](research/README.md) |

## Cây tài liệu

```text
docs/
├── README.md                 # landing page: chỉ link
├── documentation/            # luật viết tài liệu + mô hình canonical
├── product-truth/            # sự thật sản phẩm dài hạn
│   ├── glossary.md
│   ├── projects/riff/        # README, roadmap, design spec
│   └── flows/                # lifecycle xuyên surface
├── adr/                      # quyết định kiến trúc (ADR-0001 theme)
├── research/                 # KHÔNG phải truth: spike, điều tra, handoff
└── agents/                   # issue tracker, triage labels, domain docs
```

`docs/agents/` là cấu hình cho agent, không phải một branch tài liệu.

## Nguyên tắc một dòng

- **`product-truth/`** giữ sự thật dài hạn; **`research/`** chỉ là bằng chứng và không bao giờ được trích như canonical.
- **`design-spec.md`** là nguồn sự thật cho hành vi v1; đổi hành vi thì sửa spec cùng lúc với code.
- **Không tạo `INDEX.md`**; điều hướng bằng README của branch.
