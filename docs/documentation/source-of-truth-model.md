---
title: Source of Truth Model
status: current
last_updated: 2026-12-01
document_type: documentation-rule
---

# Source of Truth Model

Mỗi subject có đúng một nhà canonical. Sửa ở nhà đó; mọi nơi khác chỉ link hoặc restate ngắn.

## 1. Canonical homes

| Subject | Canonical home | Ghi chú |
| --- | --- | --- |
| Sản phẩm làm gì, cho ai, phạm vi | [`product-truth/README.md`](../product-truth/README.md) | Bức tranh cấp sản phẩm |
| Một project gồm surface nào, sở hữu gì | [`projects/riff/README.md`](../product-truth/projects/riff/README.md) | Một project duy nhất ở v1 |
| Roadmap và vùng ngoài phạm vi | [`projects/riff/roadmap.md`](../product-truth/projects/riff/roadmap.md) | `status: planned` chỉ ở đây |
| Thuật ngữ dùng chung | [`product-truth/glossary.md`](../product-truth/glossary.md) | Định nghĩa canonical |
| Hành vi, kiến trúc, message contract, loop, storage | [`projects/riff/design-spec.md`](../product-truth/projects/riff/design-spec.md) | Nguồn sự thật kỹ thuật của v1 |
| Một luồng end-to-end | [`flows/shadowing-loop.md`](../product-truth/flows/shadowing-loop.md) | Chuỗi qua nhiều surface |
| Luật viết tài liệu | [`documentation/`](README.md) | File này và `document-rules.md` |
| Workflow agent, gate, review | `AGENTS.md` | Không phải product truth |
| Cấu hình agent | [`agents/`](../agents/) | Issue tracker, labels, domain docs |
| Spike, điều tra, handoff | [`research/`](../research/README.md) | Không bao giờ là canonical |

## 2. Trigger → sync

| Khi thay đổi | Sửa cùng lúc |
| --- | --- |
| Cách chia câu / transcript | `design-spec.md` §6 + `flows/shadowing-loop.md` + test `lib/youtube.test.ts` |
| Cách loop / playback | `design-spec.md` §7 + `flows/shadowing-loop.md` + test `lib/loop.test.ts` |
| Cách ghi âm / bleed | `design-spec.md` §8 + `flows/shadowing-loop.md` |
| Storage shape / key | `design-spec.md` §9 + `design-spec.md` §10 |
| Scope v1 | `product-truth/README.md` + `projects/riff/roadmap.md` + `design-spec.md` §2–3 |
| Thuật ngữ mới hoặc đổi nghĩa | `product-truth/glossary.md` + mọi nơi dùng thuật ngữ đó |
| Surface mới (overlay, web app) | `product-truth/README.md` + `projects/riff/README.md` + `design-spec.md` §4 |
| Workflow agent / gate / review | `AGENTS.md` + `docs/agents/*` + agent files |
| Kết quả spike làm đổi quyết định | File spike trong `research/` + `design-spec.md` nếu quyết định đổi |

## 3. Ranh giới

- **Product truth** không chứa chi tiết chỉ đúng khi đọc code. Selector, rAF, message type thuộc `design-spec.md`.
- **Design spec** là reference kỹ thuật của v1, không phải nơi chứa roadmap hay scope.
- **Research** không bao giờ là đích của một sự thật. Muốn chốt thì chuyển sang `product-truth/`.
- **`AGENTS.md`** là luật vận hành cho agent, không phải product truth. Khi workflow đổi, sửa `AGENTS.md` trước, rồi đồng bộ `docs/agents/`.
