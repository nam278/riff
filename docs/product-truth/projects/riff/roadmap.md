---
title: Riff Roadmap
status: current
last_updated: 2026-12-03
document_type: roadmap
---

# Riff Roadmap

## 1. V1 — Nhắc lại (repeat-after)

Mục tiêu: cài unpacked là drill được một riff trên video YouTube watch page có caption tiếng Anh, hoàn toàn local; không caption vẫn drill được bằng manual A/B.

| # | Hạng mục | Trạng thái |
| --- | --- | --- |
| 1 | Spike WXT + Tailwind v4 + shadcn, chốt cách dùng shadcn | xong (2026-12-01) |
| 2 | Rà soát spec + patch v1.1: gap, caption pipeline, storage, mic, UI states | xong (2026-12-01) |
| 3 | **Spike caption 20–30 video** — runtime `getAudioTrack` + pot + `c=WEB`, ANDROID 20.x, srv3, manual A/B | xong (2026-12-01) — **GO** |
| 4 | `lib/messages.ts`, `lib/format.ts` — contract, format thuần | xong (2026-12-02) |
| 5 | `lib/youtube.ts` — URL 6 dạng, track selection, srv3/json3 parse, merge 4–12s, error taxonomy; fixture manual + ASR | xong (2026-12-02) |
| 6 | `lib/loop.ts` — state machine `idle/playing/gap/done`, một lượt `gapMs: 0`, engine vẫn giữ repeats/gap; test | xong (2026-12-02) |
| 7 | `lib/drill.ts`, `lib/cues.ts` — drill state machine + cue đuôi/trọng âm/nối; test | xong (2026-12-02) |
| 8 | `entrypoints/youtube-main.content.ts` — MAIN world đọc player response + `getAudioTrack`, postMessage | xong (2026-12-02) |
| 9 | `entrypoints/content.ts` — video controller, loop, `#movie_player video`, SPA/ads/visibility | xong (2026-12-02) |
| 10 | `entrypoints/background.ts` — message router, tab resolution, fallback fetch | xong (2026-12-02) |
| 11 | `entrypoints/mic-permission/` — xin quyền micro một lần, disclosure | xong (2026-12-02) |
| 12 | Side panel shell — EmptyState/loading/no-caption/manual A/B, header gọn, sticky transport, shadcn components | xong (2026-12-02) |
| 13 | Drill UI — riff list, phát một lượt + Phát lại, rate, manual A/B | xong (2026-12-02) |
| 14 | Recorder — 2 take, A/B/A, duration delta, Đạt/Chưa | xong (2026-12-02) |
| 15 | Storage — `video:<id>` / `progress:<id>` / `index`, status, parser version, cache/quota | xong (2026-12-02) |
| 16 | Kiểm thử tay theo checklist design spec §12 | planned — trước phát hành |

**Điều kiện xong v1:** checklist ở [`design-spec.md`](design-spec.md) §14 xanh toàn bộ; `pnpm test` xanh; build ra `.output/chrome-mv3/`.

**Thứ tự bắt buộc:** làm #3 trước #5–#15. Nếu spike caption < 70–80% video lấy được, dừng lại và chốt lại chiến lược (A/B-first hoặc transcript là bonus) trước khi build UI.

## 2. V1.2 — riff một lượt + bản dịch EN–VI

- Riff phát đúng một lượt, dừng ở cuối; phát lại thủ công; bỏ repeats/gap/badge ×N khỏi flow chính.
- Toggle **Bản dịch** mặc định tắt; card “Câu đang luyện” EN+VI dưới video header (v1.3 bỏ card, thay bằng thanh dịch mảnh + VI trong danh sách).
- Nguồn dịch `Tự động` / `On-device` / `YouTube`, lưu toàn cục; YouTube dùng `tlang=vi`, on-device dùng Chrome Translator; từ v1.14 ưu tiên track phụ đề VI có sẵn trước khi fallback `tlang`; từ v1.21 toggle `Ưu tiên AI trong Tự động` chèn AI sau track VI có sẵn và trước `tlang`/on-device.
- Không IPA, không scoring, không persist bản dịch.

## 3. V1.3 — chế độ Luyện / Xem

- Thêm segmented **Xem / Luyện** ở header (Xem đứng đầu), lưu `Settings.practiceMode`, mặc định Xem.
- **Xem:** video phát liên tục bằng control YouTube; side panel highlight câu đang phát, tự cuộn theo câu (toggle trong Cài đặt, mặc định bật), bấm câu để tua + phát; ẩn ghi âm/rating/A-B/take.
- Chuyển mode dừng sạch loop/ghi âm/A-B/A, giữ vị trí video và câu đang chọn.
- Bỏ card “Câu đang luyện” lặp câu; thay bằng thanh dịch mảnh (nguồn + trạng thái + tải/thử lại); danh sách là nơi duy nhất hiện EN+VI.
- Panel fluid width theo Chrome; thêm license MIT.
- Registry `lib/modes.ts` để thêm shadowing sau này.

## 4. V1.4 — Cài đặt + tra từ/cụm từ

- Gom theme, tự cuộn, bản dịch và trigger tra từ vào **dialog Cài đặt** trong panel; bỏ icon theme/translation khỏi header.
- Bôi đen từ/cụm tiếng Anh trong transcript → card tra từ; click đúp một từ là trigger tuỳ chọn.
- Từ đơn: nghĩa VI + phiên âm + definition/ví dụ từ `dictionaryapi.dev`; cụm từ: nghĩa VI từ MyMemory. Không key/backend, cache session. Phát âm bằng TTS trên máy (audio CDN của dictionary trả 404).
- Trigger, tự mở card và bật/tắt tra từ lưu toàn cục; card đóng khi click ngoài/scroll/Escape/đổi video/mode.
- Ghi rõ privacy: lookup gửi chữ đã chọn ra API ngoài; bản dịch transcript vẫn local/YouTube.

## 5. V1.5 — Tra từ toàn trang + kiểu giao diện

- Thêm kiểu **Comic** (mặc định) và **Gọn** (neutral, border mảnh, shadow mềm), độc lập với Sáng/Tối/Hệ thống; lưu `Settings.themeStyle`, mirror localStorage.
- Content script `lookup.content.tsx` chạy trên mọi trang, dựng card trong Shadow DOM; bỏ qua input/contenteditable; đóng khi click ngoài/scroll/Escape/navigation.
- Cùng trigger, card, API và cache session với panel; toggle **Tra từ trên mọi trang** (mặc định bật) trong Cài đặt.
- Row transcript có nút **Phát** riêng; click row/nút đều phát, drag chọn chữ không phát.
- Cập nhật privacy: chữ bôi đen trên bất kỳ trang nào có thể rời máy khi người học chủ động tra.

## 6. V1.6 — AI adapter dùng chung + nguồn dịch AI

- `lib/ai/` là adapter OpenAI-compatible dùng chung: provider preset, model catalog/usage, request/response, failure mapping; không `chrome.*`/React/type translation.
- Preset đầu tiên **OpenCode Go**; **Cài đặt → AI** nhập key (masked, lưu/xoá), chọn model + giá, effort, xem usage và disclosure.
- Nguồn dịch **AI** opt-in cho riff active + các hàng đang thấy; lỗi AI tường minh không fallback. Từ v1.21, `Tự động` + `Ưu tiên AI trong Tự động` dùng AI sau track VI có sẵn và trước `tlang`/on-device, với fallback có hint.
- Cache bản dịch AI theo video (`ai-translation:<videoId>`, TTL 30 ngày, 50 video/2.000 entry), nút xoá trong Cài đặt; xoá video xoá cache.
- Privacy: chỉ text của riff rời máy khi chọn AI; key lưu local, không sync/log; OpenCode Go dành cho coding-agent traffic, có thể chạm rate limit.

## 7. V1.7 — Tra từ nhập tay + lồng nhau

- Panel có ô nhập cố định ngay dưới header để tra từ/cụm bất kỳ; submit fetch ngay, không cần selection, ẩn khi tắt lookup.
- Card có ô nhập query tại chỗ; sửa + Enter thay query card đó, đóng card con, giữ card cha.
- Bôi đen/click đúp trong definition/example mở card con; dùng lại trigger settings hiện có, không thêm setting.
- Panel giữ card cha dưới card con (đè lên, lệch 12px/lớp); page cũng xếp chuỗi card, tối đa 3 card, quá 3 thì thay card trên cùng.
- Stack chỉ trong session, tối đa 3; async generation chặn request cũ mở lại card đã đóng; không đổi API/cache/privacy/quyền.

## 8. V1.8 — `/btw` chat nối tiếp theo video

- Toggle **Bật /btw hỏi AI** trong Cài đặt → AI, mặc định tắt; dùng chung key/model/effort với bản dịch AI.
- Gõ `/btw` hoặc `/btw <câu hỏi>` trong ô tra từ để mở chat (bottom drawer ở panel hẹp, dialog ở panel rộng); `/btw` một mình giữ câu đang gõ, `/btwfoo` không phải lệnh.
- Chat gắn theo từng video, sống trong phiên panel (Map tối đa 10 video): đóng chat hoặc chuyển video rồi quay lại vẫn còn; đóng panel/reload mất. Không lưu storage.
- Ngữ cảnh **Không / Câu này / Cả video** chọn một lần, khoá sau câu trả lời đầu; transcript cắt còn 12.000 ký tự kèm ghi chú; **Cuộc trò chuyện mới** để đổi ngữ cảnh.
- Hỏi nối tiếp tối đa 12 lượt gần nhất; context block gửi kèm mọi request, các lượt sau không lặp transcript.
- Bong bóng Bạn/AI, Enter gửi, Shift+Enter xuống dòng; đang chờ có Dừng, lỗi có Thử lại. Đóng chat không huỷ request; Dừng, New chat hoặc đổi video thì huỷ.
- Không lưu câu hỏi/trả lời vào storage, không cache, không markdown/streaming; không đụng tra từ/bản dịch/drill.
- Ô nhập vẫn hiện khi tra từ tắt nhưng `/btw` bật; submit thường bị bỏ.

## 9. V1.9 — System prompt tuỳ chỉnh cho `/btw`

- Ô **System prompt /btw** trong **Cài đặt → AI**, mặc định là prompt tiếng Việt hiện tại, tối đa 4.000 ký tự, có **Lưu** + **Khôi phục mặc định**; để trống = mặc định.
- Prompt lưu local ở `Index.settings.aiBtwSystemPrompt`, gửi làm system message đầu mỗi request; đóng băng ở lượt gửi đầu, **Cuộc trò chuyện mới** mới nhận prompt mới.
- Chỉ áp dụng `/btw`; prompt dịch, cache bản dịch và lịch sử chat (panel memory) không đổi.

## 10. V1.10 — Nghe chép (dictation)

- Thêm mode thứ ba **Nghe chép** vào picker **Xem / Luyện / Nghe chép**; capability + `Settings.practiceMode`, giữ mode khi video không caption với empty state và nút chuyển sang Luyện (#47).
- Hàng đợi tuần tự theo video trong bộ nhớ panel (LRU 10), một lượt phát tự động, Phát lại, 0.75x/1x local, Câu trước/Câu sau/Bỏ qua; hàng đợi ẩn chữ/bản dịch/lookup hook (#48).
- Engine thuần: chuẩn hoá, tokenize, LCS, near-miss, diff từ; textarea cả câu, Enter kiểm tra (tôn trọng IME), đếm từ, Thử lại; kết quả chỉ trong phiên (#49).
- Xem đáp án không tính accuracy; bản dịch/tra từ chỉ mở sau khi kiểm tra/xem; summary cuối queue + Làm lại; resume theo video qua Xem/Luyện; không lưu storage (#50).
- Docs product truth v1.10: design spec §19, roadmap, glossary, README (#51).
- Follow-up #52: toggle **Bỏ qua từ thừa đầu/cuối** mặc định bật, chỉ bỏ qua từ thừa hai đầu, từ thừa giữa câu vẫn strict.
- Không lưu lịch sử/kết quả, không chấm phát âm, không AI grading, không auto-advance/streak.

## 11. V1.11 — Thanh phụ đề trên trang (bản đầu, được v1.12 thay thế)

- Content script riêng `page-subtitle.content.tsx` dựng row đọc-only trong Shadow DOM ở đầu `#below`, ngay dưới player và trên tiêu đề; bám theme YouTube, không bind class layout.
- Side panel mở port `riff-page-subtitle` tới tab và đẩy `displayActiveSegment` + bản dịch; EN luôn, VI khi bản dịch sẵn sàng; Xem dùng câu đang phát, Luyện dùng câu đang chọn.
- Ẩn ở Nghe chép/ads/không caption; tắt bằng **Cài đặt → Học** (`Settings.pageSubtitle`, mặc định bật); đóng panel → port disconnect → bar remove; đổi video SPA không sót câu cũ.
- Không click-to-seek, không lookup, không overlay điều khiển, không fullscreen bar; không lưu câu/bản dịch vào storage.

## 12. V1.12 — Thanh phụ đề độc lập

- Content script `page-subtitle.content.tsx` tự chạy theo `Settings.pageSubtitle`, không cần panel mở: tự fetch caption qua background (`PAGE_SUBTITLE_TRANSCRIPT`), theo dõi `#movie_player video` mỗi 250ms, đổi/đóng video SPA không sót câu cũ.
- Dịch đủ nguồn: YouTube (từ v1.14 ưu tiên track VI có sẵn, fallback `tlang=vi`), on-device (`Translator` API trong trang), AI qua background (`PAGE_SUBTITLE_TRANSLATE_AI` cho câu đang hiện + `PAGE_SUBTITLE_TRANSLATE_AI_BATCH` cho tối đa 3 câu kế tiếp, key/cache ở background, mỗi câu có câu trước làm context); từ v1.21 `Tự động` + `Ưu tiên AI trong Tự động` chen AI giữa track VI có sẵn và `tlang`/on-device. Debounce 250ms khi seek nhanh; prefetch bắt đầu sau 500ms.
- Style theo theme YouTube: đọc `<html dark>` + `--yt-spec-*`, font Roboto/YouTube Sans, full-width row trong `#below`, EN 18px/VI 14px, không dùng theme/skin panel cho bar (card tra từ vẫn dùng token extension).
- Tra từ ngay trong thanh: bôi đen/click đúp dòng EN mở `PageLookupOverlay` trong Shadow DOM; page-wide lookup bỏ qua gesture trong bar (`data-riff-page-subtitle`).
- SPA an toàn nhờ `matches: *://*.youtube.com/*` + gate `/watch`; vẫn ẩn ở Nghe chép/ads/không caption/fullscreen, không click-to-seek, không lưu câu/bản dịch.

## 12.1. V1.16 — Phụ đề trong video (lịch sử; v1.17 đổi mặc định)

- Thêm `Settings.pageSubtitleInVideo` (khi đó mặc định bật) và toggle con **Phụ đề trong video** trong **Cài đặt → Học**. v1.17 đổi current default sang row dưới, đưa overlay thành opt-in và chuyển toggle sang tab **Phụ đề**; mục này giữ để truy nguyên.
- Bật: host Shadow DOM nằm trong `#movie_player`, absolute full-width, canh giữa, cách đáy 64px, chữ EN/VI trắng, bóng đen mềm, không nền; tự hiện trong fullscreen.
- Tắt: host về first child của `#below` — row full-width theo theme YouTube như v1.12.
- Chỉ dòng EN nhận pointer events để bôi đen/tra từ; vùng trống và dòng VI click xuyên qua play/pause. Ads/Nghe chép/không câu vẫn ẩn.
- Mount thủ công + keep-alive 1s reparent host khi YouTube xoá/di chuyển; đổi setting reparent ngay.
- Không chỉnh offset/kích thước, không tự né YouTube CC, không miniplayer/Shorts riêng, không lưu câu/bản dịch.

## 12.2. V1.17 — Style phụ đề EN/VI + placement mặc định dưới video

- Đổi **mặc định placement** về row dưới player cho profile mới/thiếu `Settings.pageSubtitleInVideo`; overlay trong video thành opt-in. Profile v1.16 đã lưu `true` được giữ nguyên, không migration lật; v1.16 overlay là lịch sử, không còn là current default.
- Thêm tab **Phụ đề** (Cài đặt còn sáu tab): preview **Trong video / Dưới video**, master **Phụ đề trên trang** + placement **Phụ đề trong video**, card EN/VI, nền auto/custom, **Khôi phục mặc định** từng dòng và **Khôi phục tất cả**. Tab **Học** chỉ còn **Tự cuộn transcript**.
- Style toàn cục `Settings.pageSubtitleStyle` (không theo video): font preset YouTube/Nunito/Bangers/Serif/Mono, weight 300–900, italic, màu auto/custom (picker + hex), size 75–160%, shadow auto/custom 0–100, background auto/custom + màu + opacity. Auto giữ look v1.16 (overlay trắng/shadow 60/trong suốt; row text-primary/text-secondary/không shadow/nền YouTube); custom áp cả hai surface, background custom ép auto text trắng và bỏ viền row; màu dòng đã chọn thắng.
- Preview thanh dưới theo theme Sáng/Tối của Cài đặt, khởi tạo theo placement hiện tại; style ghi debounce ~150ms, flush khi đóng Cài đặt, panel ẩn (`pagehide`/`visibilitychange`) hoặc unmount, click thắng lần đọc index chậm; reset không đổi master/placement; Bangers chỉ có weight 400 thật (hint).
- Thanh tab cuộn ngang ở panel ~280px và giữ tab active trong tầm nhìn; không thêm permission, outbound text hay storage per-video. Version `1.17.0`.

## 13. Nền tảng sau v1.12

- **AI lookup:** tra từ/cụm theo ngữ cảnh bằng provider BYOK; vẫn giữ dictionary cho phiên âm/definition, AI thay phần nghĩa VI khi bật.
- **Nói đuổi (shadow đồng thời):** run 20–60s, cần tai nghe, không thu hoặc thu có cảnh báo.
- **Session 8–10 phút:** 2–3 riff ôn + 2–3 riff mới + summary.
- **Persist 1 take mốc/riff** (IndexedDB, ≤60s, xoá sau 30 ngày) + weekly recap.
- **Phrase chips:** riff > 10s chia 2–3 cụm theo pause; loop từng cụm.
- **Ẩn chữ:** toggle + “chỉ hiện khi pause” cho Xem/Luyện (Nghe chép đã ẩn đáp án mặc định).
- **Tip tiếng Việt theo riff:** đuôi / trọng âm / nối; onboarding 3 thẻ.
- **Keyboard shortcuts:** Space/S/A/D/Q/R/Esc khi panel focused.
- **Slow tail replay:** 0,6s cuối ở 0.75×.
- **Virtual list** (`@tanstack/react-virtual`) nếu transcript > 200–300 dòng.
- **Offscreen recording** nếu cần sống sót khi đóng panel.

## 13. Sau nền tảng

- Drill ngữ điệu: so contour cao độ với bản gốc.
- Drill cụm từ: tách collocation từ riff.
- Chấm điểm phát âm word-level/phoneme-level (Azure/Whisper) — chỉ khi có bằng chứng và UI cho phép bỏ qua.
- Đồng bộ tiến độ qua tài khoản.
- Bản web/mobile dùng chung `lib/`.

## 13. Ngoài phạm vi

- Tải video hoặc tách audio khỏi YouTube.
- Dịch sang ngôn ngữ đích khác tiếng Việt.
- Chia sẻ giữa người dùng.
- Backend Riff hoặc tài khoản; API key chỉ dành cho provider AI BYOK opt-in, không có key cho nguồn miễn phí.
- Live stream.
