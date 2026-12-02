---
title: ADR-0001 — Light, dark, and system theme
status: current
last_updated: 2026-12-02
document_type: adr
---

# ADR-0001 — Light, dark, and system theme

**Ngày quyết định:** 2026-12-02
**Trạng thái:** Đã chấp nhận

## Bối cảnh

Spec v1.1 chốt theme comic (giấy ấm, viền mực) nhưng chưa có quyết định về chế
độ hiển thị. Người dùng yêu cầu bổ sung **Sáng / Tối / Hệ thống** trong lượt
hoàn thiện spec ngày 2026-12-02. Vì spec đã duyệt và được đóng băng, thay đổi
này cần một ADR thay vì sửa spec im lặng.

## Quyết định

- `settings.theme: 'light' | 'dark' | 'system'`, mặc định `system`.
- Lưu trong `chrome.storage.local` cùng settings; mirror `localStorage` và
  `public/theme-init.js` để áp theme trước paint (CSP của extension chặn inline
  script).
- `system` theo `prefers-color-scheme` và cập nhật khi OS đổi.
- Toggle tuần tự Sáng → Tối → Hệ thống; nhãn nút mô tả chế độ hiện tại và chế
  độ kế tiếp.
- Theme áp class `.dark` lên `<html>` và `color-scheme`; không đổi cấu trúc
  layout một cột ~400px.

## Hệ quả

- Theme là cài đặt UI, không phải sự thật sản phẩm mới; không ảnh hưởng
  transcript, loop, recorder hay storage quota (một key nhỏ trong settings).
- `theme-init.js` phải là file tĩnh trong `public/`, không được bundle thành
  inline script.
- Test thuần ở `lib/theme.ts` + `tests/sidepanel-theme.test.ts`; E2E kiểm tra
  đổi class/`color-scheme` và nhãn toggle.
