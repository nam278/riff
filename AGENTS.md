# Riff — Chrome extension for drilling real speech

> One repo. WXT Manifest V3 extension. No server, no Riff account, no running cost. Three opt-in outbound text paths: word lookup, AI translation, and per-video `/btw` AI chat (same BYOK provider — OpenCode Go or a learner-configured OpenAI-compatible endpoint; video context only when chosen).

## Project

Riff turns any YouTube video with English captions into a drill: caption → sentence segments → play one riff (4–12s, target 4–8) once → replay by button → record yourself → compare with the original. **Luyện** drills **Nhắc lại (repeat-after)**; **Xem** plays the video continuously with transcript highlight + click-to-seek; **Nghe chép** plays one sentence at a time and checks a typed transcription with a word-level diff (per-video queue/session in panel memory only). Optional EN–VI translation appears under each riff (on-device/YouTube are session-only; AI is BYOK with a per-video cache). A read-only page subtitle row sits under the YouTube player by default and becomes an in-player caption-style overlay when **Phụ đề trong video** is on, showing the current sentence (EN, plus VI when translation is ready) even while the side panel is closed; its EN/VI font, weight, italic, colour, size, character edge (YouTube-style Drop Shadow by default in the player) and shared background are global in Settings → Phụ đề, and selecting text opens the lookup card. True simultaneous Shadowing comes later. Clicking the toolbar icon opens a **Settings popup** with the same six tabs as the side-panel dialog plus **Mở side panel** and **Hiện trên trang** surface buttons; the same `sidepanel.html` app runs in the Chrome side panel or docked in-page on a YouTube watch page, with only one surface active at a time.

| Layer | Stack | Role |
|---|---|---|
| Extension shell | WXT 0.21 · Manifest V3 · TypeScript | Side panel, in-page panel host, Settings popup, content scripts, background service worker, manifest generation |
| UI | React 18 · Tailwind CSS v4 · shadcn/ui (Base UI, copy-in) · zustand · zod · sonner | Side panel (single column, fluid width), same app as in-page panel (320–560px dock on YouTube watch pages) + Settings popup (~420×580, same components) |
| Pure logic | TypeScript in `lib/` · Vitest | URL parsing, transcript parsing, sentence merging, loop/drill state machines, AI adapter, storage types |
| Storage | `chrome.storage.local` | Videos, progress, riff status, loop marks, settings. No cloud. Dictation sessions stay in panel memory only. |

**Design truth:** `docs/product-truth/projects/riff/design-spec.md` — approved; v1.1 patched after spec review (2026-12-01); v1.2 per issue #14 (2026-12-02); v1.13 flips click-đúp lookup on by default (2026-12-03); v1.14 prefers existing VI captions before YouTube auto-translation (2026-12-03); v1.15 retries transient caption/translation failures across SPA navigation (2026-12-03); v1.16 added the in-player subtitle overlay (2026-12-03); v1.17 adds subtitle style controls and defaults new profiles to the under-player row, with the in-player overlay opt-in (2026-12-03); v1.18 adds the guided drill card and 3-sentence page-subtitle AI prefetch (2026-12-04); v1.19 adds context-aware AI translation (cache key v2 + preceding-sentence context), one batch of 3 upcoming sentences for the page subtitle and the panel, and background in-flight dedup across subtitle tabs (2026-12-04); v1.20 makes `Tự động` try YouTube (native VI, then `tlang=vi`) before falling back to on-device (2026-12-05); v1.21 adds the opt-in `Ưu tiên AI trong Tự động` order (native VI → AI → `tlang=vi` → on-device) with fallback hints and YouTube provenance hints (2026-12-05); v1.22 makes the toolbar icon open a six-tab Settings popup with an **Mở side panel** button while the Chrome side panel keeps the full drill UI (2026-12-05); v1.22.1 adds a read-only translation readiness probe to the popup's Dịch tab so status/hint no longer requires opening the side panel (2026-12-05); v1.23.0 adds YouTube-style caption character edges (Drop Shadow by default in the player) with a per-line intensity and a flat under-player row (2026-12-05); v1.24.0 adds the in-page panel surface — popup **Hiện trên trang**, `panelSurface`/`inPagePanelWidth`, a YouTube-only `sidepanel.html` WAR, one active surface (Chrome side panel dormant), the iframe `allow="microphone; translator"` policy, and the Permissions-Policy mic fallback (2026-12-05); v1.12 per the page-subtitle brief (2026-12-03), with v1.11 page-subtitle v1, v1.10 per issues #46–#52, v1.9 per issue #44, v1.8 per issues #41–#42 and v1.7 per issue #39. Do not re-brainstorm or reopen decisions; record implementation facts (spike results, exact library choices) in it, and put new decisions in a new issue/spec or ADR.

For product truth maintenance, use the `maintain-product-truth-skill`.

**Status:** v1.3 merged to `main` at `f03b349` (Xem/Luyện, Xem mặc định, tự cuộn transcript có toggle, thanh dịch mảnh, panel fluid width, MIT license); issue #25 closed. v1.4 (Cài đặt + tra từ/cụm từ) and v1.5 (tra từ toàn trang + kiểu Comic/Gọn) merged. v1.6 (AI adapter dùng chung + nguồn dịch AI opt-in, spec #31, tickets #32–#37) merged to `main` via PR #38 (2026-12-02); issues #31–#37 closed. v1.7 (ô tra nhập tay + tra từ lồng nhau, spec #39) merged via PR #40 (2026-12-02); issue #39 closed. v1.8 (`/btw` chat nối tiếp theo video + mức suy luận `Tắt` cho DeepSeek + Cài đặt chia tab + drawer/dialog theo bề rộng, specs #41–#42, #41 superseded) merged to `main` via PR #43 (2026-12-02); issues #41–#42 closed. v1.9 (system prompt tuỳ chỉnh cho `/btw`, issue #44) merged to `main` via PR #45 (2026-12-02); issue #44 closed. v1.10 (Nghe chép dictation mode + từ thừa đầu/cuối, spec #46, tickets #47–#52) merged to `main` via PR #53 (2026-12-02); issues #46–#52 closed. v1.11 (thanh phụ đề đọc-only dưới player, port từ panel, toggle trong Cài đặt → Học) và v1.12 (thanh phụ đề độc lập: tự fetch caption, player clock, dịch YouTube/on-device/AI qua background, style theo theme YouTube, tra từ trong thanh) merged to `main` via PR #54 (2026-12-03), merge commit `e6828bc`. v1.13 (click đúp tra từ mặc định) và v1.14 (ưu tiên phụ đề VI có sẵn) merged; v1.14 via PR #56 (2026-12-03), merge commit `158b9e5`. v1.15 (ổn định phụ đề qua điều hướng SPA) merged via PR #57 (2026-12-03). v1.16 (phụ đề trong video) merged via PR #63 (2026-12-03), merge commit `83ca987`. v1.17 (tuỳ chỉnh style phụ đề EN/VI + nền, placement mặc định dưới video, sáu tab Cài đặt; tickets #59–#62, version `1.17.0`) merged to `main` at `51b59cc` (2026-12-03) and submitted to CWS; v1.18 (guided drill card + prefetch 3 câu AI cho phụ đề, spec #67, tickets #68–#69, version `1.18.0`) merged to `main` via PR #72 (2026-12-04), merge commit `13e8f54`. v1.19 (dịch AI theo ngữ cảnh + batch 3 câu cho panel và phụ đề + background dedup, spec #70, tickets #73–#76, version `1.19.0`) merged to `main` via PR #77 (2026-12-04), merge commit `6ac2ae8`; issues #70–#76 closed. #71 (drill hide race) fixed via PR #78 (2026-12-04), merge commit `229b0c2`; Nghe chép card pinned in the footer via PR #79 (2026-12-04), merge commit `e5d350a`; README screenshots via `f16dc51` (2026-12-05). v1.20 (`Tự động` tries YouTube before on-device, version `1.20.0`) merged to `main` via PR #80 (2026-12-05), merge commit `7868bba`. v1.21 (opt-in `Ưu tiên AI trong Tự động`: native VI → AI → `tlang=vi` → on-device, fallback hints, provenance hints, version `1.21.0`) merged to `main` via PR #82 (2026-12-05), merge commit `bc67a54`; issue #81 closed. v1.22 (Settings popup from the toolbar icon + **Mở side panel**, shared `SettingsContent`, fixed-height side-panel dialog, version `1.22.0`) merged to `main` via PR #84 (2026-12-05), merge commit `8867c47`; issue #83 closed. v1.22.1 (popup Dịch readiness probe resolving native VI/`tlang=vi`, AI and on-device fallbacks, version `1.22.1`) merged to `main` via PR #85 (2026-12-05), merge commit `ce50232`. v1.23.0 (YouTube-style caption character edges + intensity, Drop Shadow default in the player, version `1.23.0`) merged to `main` via PR #86 (2026-12-05), merge commit `4608603`. v1.24.0 (in-page panel surface, popup **Hiện trên trang**, one active surface with dormant Chrome side panel, YouTube-only `sidepanel.html` WAR, `allow="microphone; translator"` and Permissions-Policy mic fallback; spec #87, tickets #88–#92, version `1.24.0`) merged to `main` via PR #97 (2026-12-05), merge commit `22a3f39`; issues #87–#92 closed. Dictation sessions are panel-memory only; only settings such as `practiceMode`, `pageSubtitle`, `pageSubtitleInVideo`, `pageSubtitleStyle`, `panelSurface` and `inPagePanelWidth` persist. v1.5 widens content-script access to `<all_urls>`; v1.6 adds `https://opencode.ai/*` host access for BYOK AI. v1.25.0 replaces the retired Gọn skin with five skins (Comic / Phòng thu / Sổ tay / Tạp chí / Băng từ) and migrates old `minimal` profiles to Studio. v1.26.0 (lookup: dictionary-only host, VI gloss on-device/AI, page cache by AI signature; issue #93) merged via PR #101 (2026-12-05), merge commit `95efc41`; issue #93 closed. v1.27.0 (manual OpenAI-compatible AI provider: Base URL + free-text Model ID + optional key, per-origin optional permission, no catalog/usage/effort, base-URL-keyed translation cache; issue #94) merged via PR #102 (2026-12-05), merge commit `203eb3a`; issue #94 closed. Keep both permission warnings and privacy docs honest.

## Workflow — MANDATORY

**Matt Pocock's skills (`mattpocock/skills`) are this repo's workflow.** Superpowers is not used here.

- **Skills and slash commands:** skill bodies live in `.agents/skills`. OpenCode discovers that path directly; Claude Code reads the `.claude/skills` symlinks. The `/grill-me`, `/grill-with-docs`, `/to-spec`, `/to-tickets`, `/implement`, `/implement-spec`, `/tdd`, and `/code-review` entry points exist in both harnesses: Claude Code maps the skills to slash commands, OpenCode uses the thin `.opencode/commands/*.md` wrappers, which load the same skill by ID. Never fork a skill body into a wrapper.
- **Issues, specs and tickets live in GitHub Issues of [`nam278/riff`](https://github.com/nam278/riff)**; code, branches and PRs stay in the same repo. **Use the `gh` CLI for every GitHub operation** — `gh issue`, `gh pr`, `gh api`, `gh auth setup-git` — never paste tokens into the repo or chat. `gh` infers the repo inside the checkout, but pass `--repo nam278/riff` to any command that may run outside it.
- **Start from the tracker** when the task has an issue: read it before touching code.
- **New, large work:** settle intent (`/grill-me` or `/grill-with-docs`; product truth → `maintain-product-truth-skill` when available), then `/to-spec` (issue) → `/to-tickets` → spec run. **One ticket:** `/implement`. **Small, clear work without an issue:** do it directly; the controller's brief stands in for the ticket. The review table below says what each of these gets.
- **Gates:** the **ticket gate** is non-mutating typecheck + the focused tests for the touched area; the **full lane** is typecheck + all tests + production build. Commands below. Run a gate after the ticket, not after every edit.
- **Spec run (adapts `/implement-spec`):** one branch in the checkout, tickets run one at a time along the frontier (parallel only when tickets touch disjoint files and the user asks). Each ticket: `/tdd` → ticket gate → local commit → ticket review. After the last ticket: full lane → final review when the branch got 2+ tickets → one fix dispatch for all findings → full lane again.
- **Review = `/code-review` with the `task-reviewer` seat.** The controller's range and spec replace the skill's steps 1–2; step 3 (standards sources + smell baseline) stays; step 4 dispatches the `task-reviewer` role instead of generic sub-agents; step 5 keeps the axes side by side, never reranked. The user may ask for two seats anywhere.

  | Work | Gate before the review | Review: seats · range · spec |
  |---|---|---|
  | Strings/docs/config only | ticket gate | none |
  | Small work that changes logic/contract/schema | ticket gate | ONE seat · `BASE..HEAD` · the brief |
  | Lone `/implement` ticket | full lane | ONE seat · `BASE..HEAD` · the ticket |
  | Each ticket of a spec run | ticket gate | ONE seat covering both axes · `BASE..HEAD` · the ticket |
  | End of a branch with 2+ tickets | full lane | TWO seats in parallel, `Spec only` and `Standards only` (smell baseline pasted) · `MERGE_BASE..HEAD` · the parent spec, limited to this branch's tickets |
  | End of a one-ticket branch | full lane | none: its ticket review already saw the same diff |

- **Fixes and re-review:** Critical/Important findings → one fix → rerun the gate that came before that review. Per-ticket fixes get no re-review when a final review follows: they fall inside its range. Any other fix — after a final review, after a one-ticket branch's full lane, on a lone `/implement` ticket, on small work — gets a **scoped re-review** (one seat, range `REVIEWED_TIP..HEAD` from the reviewed tip, plus the earlier findings) only when it fixes a Critical finding, changes logic/contract/schema rather than strings/tests/docs, or is large (about 50+ lines, or files the review did not see); otherwise the gate is enough. The user can always ask for one.
- **Remote gate:** commits stay local on the working branch; never push, open a PR, or merge without explicit user approval. Once approved, use `gh` for the PR/issue/merge work and keep git authenticated with `gh auth setup-git`.
- **Commit style:** conventional commits (`feat:`, `fix:`, `test:`, `chore:`, `docs:`), small and coherent per ticket.

## Agent roster

The implementation roster is used when the parent session delegates work to a named role; the parent session may also implement inline itself. The reviewer contract applies to every review.

| Role | Agent (OpenCode · Claude Code) | Notes |
|---|---|---|
| Implement Riff | `riff-dev` | WXT/MV3/React/TS. Fresh context, ticket-first, TDD, runs the named gate, writes a report |
| Task review (spec compliance + code quality, 1 seat) | `task-reviewer` | **No edit/write, no delegation**; read-only review over the named range; report in the reply |

Rules:
- **Named-agent dispatch:** use `riff-dev` for implementation and `task-reviewer` for every review. Do not substitute generic workers or general-purpose reviewers.
- **Model/thinking inheritance:** dev and reviewer inherit the parent session's model and thinking unless the agent definition or the user explicitly overrides. Do not silently pick a cheaper or stronger model.
- **Context = fresh everywhere**, so a dispatch is self-contained and points at context (ticket/spec, branch, commits) instead of retyping it.
- **Implementer dispatch contract:** the ticket number (`gh issue view <N> --repo nam278/riff`) or the approved brief, the branch, the recorded `BASE` commit, which gate to run, and the report path. Missing fields → `NEEDS_CONTEXT`.
- **Reviewer dispatch contract:** the ticket or spec, the diff range (`BASE..HEAD`; `MERGE_BASE..HEAD` with `MERGE_BASE = git merge-base main HEAD` for the end of a branch; `REVIEWED_TIP..HEAD` plus earlier findings for a scoped re-review), the controller's gate evidence, the reviewer `cwd`, and from `/code-review` the standards sources plus the smell baseline. Review Focus lines are optional. The implementer's self-review never counts.
- **Bounds:** implementer ~30 minutes, ticket review ~15, each end-of-branch seat ~30, enforced with controls the harness exposes (never invented `timeoutMs`/`toolBudget` fields). A slow child is a workflow incident, not evidence against the code.

## Architecture

```
[Side panel: React] --GET_VIDEO_STATE / PLAY_RIFF / STOP--> [Background: router + tab resolve]
        │                                                              │
        │ FETCH_TRANSCRIPT                                             │ chrome.tabs.sendMessage
        ▼                                                              ▼
[Background: fallback fetch]                                 [Content script isolated]
                                                                       │  ▲
                                                                       ▼  │ LOOP_PHASE / VIDEO_CHANGED
                                                              [#movie_player video]
                                                                       │
                                                                       ▼
                                                      [MAIN world: player response + getAudioTrack]
                                                                       │
                                                                       ▼
                                                          fetch timedtext (srv3, same-origin)

[Popup: Hiện trên trang] --write panelSurface + OPEN_IN_PAGE_PANEL--> [Background router]
                                                                       │ strict /watch tab
                                                                       ▼
                                                     [in-page host content script]
                                                                       │ closed Shadow DOM
                                                                       ▼
                                          iframe sidepanel.html?surface=in-page (same React app)
```

AI path (opt-in): `[Side panel: translation + /btw consumer] --fetch + x-opencode-session--> [opencode.ai chat/completions]` and `[page-subtitle content script] --PAGE_SUBTITLE_TRANSLATE_AI--> [background: key + shared AI cache] --> [opencode.ai]`, both under `https://opencode.ai/*`; the API key stays in `chrome.storage.local`, never in the page or logs.

Page subtitle path (read-only, standalone): `[page-subtitle content script] --GET settings / PAGE_SUBTITLE_TRANSCRIPT--> [background router] --Shadow DOM--> [#below row by default; #movie_player overlay when the placement toggle is on]`. It resolves `Settings.pageSubtitleStyle` through the shared CSS-variable resolver, follows `#movie_player video` itself and keeps running while the panel is closed; the panel only toggles `Settings.pageSubtitle` / `Settings.pageSubtitleInVideo` and writes the global style.

In-page panel path (v1.24): `[popup] --write panelSurface=in-page + OPEN_IN_PAGE_PANEL--> [background] --strict watch resolution--> [in-page host content script] --closed Shadow DOM + iframe `sidepanel.html?surface=in-page`--> same React app`. The host asks the background for `panelSurface`/`inPagePanelWidth` (content scripts cannot read trusted storage), follows `IN_PAGE_PANEL_SETTINGS_CHANGED` broadcasts to close on a surface switch, and writes debounced width via `SET_IN_PAGE_PANEL_WIDTH`. It never reads the player; the iframe app sends the same router commands as the side panel.

- **Content script — isolated** (`entrypoints/content.ts`): finds `#movie_player video`, reads `currentTime`, obeys play/pause/seek/rate, plays one riff pass, reports SPA/ads/visibility changes. No UI, no drill logic.
- **Content script — in-page host** (`entrypoints/in-page-panel.content.ts`): fixed right drawer with a closed Shadow DOM, close button, 320–560px resize handle and the `sidepanel.html?surface=in-page` iframe (`allow="microphone; translator"`). Mounts only on an explicit `OPEN_IN_PAGE_PANEL`, unmounts on close/leaving `/watch`, never auto-opens, never reads or drives the player.
- **Content script — page subtitle** (`entrypoints/page-subtitle.content.tsx`): standalone read-only strip in its own Shadow DOM, mounted at the top of `#below` as the under-player row by default, or inside `#movie_player` as a YouTube-caption-style overlay when the placement toggle is on; fetches captions through the background, follows the player clock, translates (YouTube/on-device/AI via background), applies the global subtitle style through the shared resolver/CSS variables and hosts the lookup card. Never reads storage, drives the player, or seeks.
- **Content script — MAIN** (`entrypoints/youtube-main.content.ts`): reads `ytInitialPlayerResponse` and `#movie_player.getAudioTrack()`, posts tracks/metadata to the isolated script. No `chrome.*`, no `eval`.
- **Background** (`entrypoints/background.ts`): message router, resolves active tab, fallback fetch, page-subtitle settings/transcript routing, AI translation proxy, and in-page panel settings/width routing plus broadcasts. Holds no durable state — MV3 kills the worker at any time.
- **Side panel** (`app/sidepanel/` shell + `features/`): shell composition, drill orchestration, recording, `chrome.storage.local`. Feature UI/hooks live under `features/<domain>/`; shared UI stays in `components/`. The same app runs in Chrome's side panel or the in-page iframe; the Chrome side panel renders a dormant handoff while `panelSurface` is `in-page`. Never touches the page's `document`.
- **AI adapter** (`lib/ai/` + `features/ai/`): pure OpenAI-compatible transport, provider presets (OpenCode Go + a learner-configured endpoint), model catalog/usage parsing and failure mapping; Settings UI owns key/model/effort/usage. The side panel calls OpenCode directly under `https://opencode.ai/*` or the manual endpoint under its granted origin; translation and per-video `/btw` chat are consumers, not the adapter's owner.
- **Mic permission page** (`entrypoints/mic-permission/`): grants microphone once from extension origin; side panel cannot reliably prompt.

### Hard rules

1. **`lib/` never imports `chrome.*`** except `lib/storage.ts`; `lib/utils.ts` is the only UI helper (`cn`) allowed there. Pure TS otherwise, Vitest without Chrome. Playback portability depends on this.
2. **Depend only on `#movie_player video` + `getVideoData()`** on YouTube. Never bind to layout class names. `ad-showing`/`ad-interrupting` are the only documented state-class exception.
3. **Loop with `requestAnimationFrame`**, pause at `end - safety` (dynamic by frame/rate), wait for `seeked` before leaving the riff. The product sends one pass (`repeats: 1`, `gapMs: 0`) and leaves replay to the learner; the engine keeps repeat/gap support. Never use `playerVars.end` or `timeupdate`. Pause on `visibilitychange`.
4. **No long-lived state in the service worker.** State lives in `chrome.storage.local` and the side panel; zustand store is UI glue.
5. **Transcript is best-effort.** Capture via MAIN world/runtime `pot`, fallback ANDROID 20.x; `no-captions`/`blocked` still allows drilling via manual A/B. This fallback is mandatory.
6. **Default drill mode `repeat-after` pauses the video before recording.** Never capture speaker bleed.
7. **One panel app, two surfaces.** The side panel is one column and fluid width; Chrome owns its width and the layout stretches. The in-page host embeds the same app at 320–560px (default 360) docked right at full height, and never reflows YouTube. Design mobile-first; no desktop dashboard layout.
8. **No pronunciation scoring, no Riff account or backend.** Transcript, on-device/YouTube translation and TTS stay local/YouTube. Three outbound text paths are opt-in, disclosed, and provider-named: word lookup (`dictionaryapi.dev` for definitions; the VI gloss runs on-device or through the same AI provider when its source is AI/Ưu tiên AI, opt-outable in Settings), AI translation (BYOK OpenAI-compatible provider: OpenCode Go, or a learner-configured base URL whose origin is granted one at a time), and per-video `/btw` chat (same provider; question plus only the chosen context and an optional custom system prompt stored locally). `auto` translation selects AI only when `preferAiOverOnDevice` is on; AI errors fall back with a visible hint in `auto`, while explicit AI never falls back silently. Page-wide lookup runs only while both lookup toggles are on.
9. **All UI primitives come from shadcn copy-ins** (Base UI, `base-nova`); no custom design system.
10. **Microphone permission is granted from `mic-permission.html`**, not directly from the side panel or the in-page iframe. Inside the in-page iframe, a page Permissions-Policy block is classified separately and offers **Ghi trong side panel Chrome** instead of pretending the learner can fix it in place.
11. **Translation is optional; AI is explicit BYOK.** On-device never sends text/audio off-device; YouTube reuses the caption fetch, preferring an existing Vietnamese track and falling back to `tlang=vi`, and never overwrites the English transcript, cache, or drill state. `Tự động` defaults to YouTube (native VI when preferred, then `tlang=vi`) and on-device only when YouTube fails or has no cue; the opt-in `Settings.preferAiOverOnDevice` inserts AI after a native VI track and before `tlang=vi`/on-device, with a visible fallback hint and no silent AI use when off. Explicit sources never switch. AI leaves only the active riff, the sentence shown on the page subtitle, or up to 3 upcoming sentences prefetched in one batch from the panel or the page subtitle for latency, plus the immediately preceding English sentence as context (never translated or displayed), keeps the key local/unsynced (optional for a manual endpoint), never logs it, and caches translations per video (`provider|model|effort|baseUrl|fnv1a(context + separator + text)`, 30 days, 50 videos/2,000 entries) with a clear-cache action.
12. **Luyện and Xem are usage modes, not drills.** Capabilities live in `lib/modes.ts`; Xem never starts a loop or records, only polls state, auto-scrolls the playing riff (toggleable in Settings) and sends `SEEK_TO`. New techniques add a mode entry, not layout forks.
13. **Lookup is opt-outable outbound text.** Only user-selected text goes to `dictionaryapi.dev`; the VI gloss runs on-device (never downloads from lookup) or through the configured AI provider only when the effective source is AI or `auto` + Ưu tiên AI, with no silent AI. Cache results in the session, never in storage; keep transcript translation and pronunciation TTS local. The page-wide lookup lives in its own `<all_urls>` content script + Shadow DOM and ignores gestures inside `[data-riff-page-subtitle]`; the YouTube controller stays UI-free.
14. **AI is a shared adapter, not a translation client.** `lib/ai/` owns the OpenAI-compatible transport, provider presets, model/usage parsing and failure mapping; `features/ai/` owns settings/usage UI; translation and per-video `/btw` chat are consumers. Adding a provider is a preset, not a fork, and the adapter stays free of `chrome.*`/React/translation types. The `manual` preset keeps non-secret endpoint config in `Settings.aiManualBaseUrl`, asks for one origin via optional host permissions when the learner saves it (HTTPS, or HTTP on localhost/127.0.0.1), keeps the key optional, skips catalog/usage/effort, and clears its key when the endpoint changes.
15. **`/btw` is a per-video AI chat, not persistent history.** It runs only while its Settings toggle is on and the AI provider is configured (an OpenCode Go key, or a manual endpoint plus Model ID); sends the question plus only the context the learner selects (current sentence frozen when the chat opens, or full transcript, truncated), reuses one context block per conversation, and keeps at most 12 turns in panel memory keyed by video. Context locks after the first answer; **New chat** resets it. Never persist questions/answers, never touch translation cache or the lookup stack; Stop, New chat, video change, or panel close aborts the request, while closing the chat lets it finish. The optional custom system prompt is stored locally, sent with each request, and frozen at the first turn; **New chat** picks up changes, and the translation prompt stays fixed.
16. **The page subtitle strip is read-only and standalone.** It is the only read-only Riff strip on the YouTube page; the in-page panel is a separate interactive extension iframe. By default it is the full-width Shadow DOM row at the top of `#below` (EN YouTube text-primary, VI text-secondary, 1px border); `Settings.pageSubtitleInVideo` (default off for new/absent settings; an explicit stored `true` survives) on moves the same host inside `#movie_player` at YouTube-caption height (bottom 64px), white text with a soft black shadow, visible in fullscreen. It is driven by its own caption fetch + `#movie_player video` clock and never reads storage, drives the player, seeks, or persists sentences/translations. In overlay mode only the EN line takes pointer events so empty areas click through to play/pause; selecting EN text opens the lookup card inside the strip (cards keep the extension's tokens/skin and join the top layer while open so player/page chrome cannot cover them), and the page-wide lookup ignores gestures there. It hides in Nghe chép/ads/no sentence. Style is the global `Settings.pageSubtitleStyle` (EN/VI font/weight/italic/colour/size/character edge + shared background): auto resolves the edge to Drop Shadow in the player and None on the row, keeps the v1.16 defaults and YouTube row theme otherwise, custom applies to both surfaces, custom background forces auto text white and drops the row border, and explicit line colours win. Resets only touch style; the debounced write flushes on Settings close, panel hide (`pagehide`/`visibilitychange`) and unmount. Settings has six tabs; master, placement, preview and style live in Settings → Phụ đề (`Settings.pageSubtitle` default on), and Học keeps only auto-scroll. Bangers has one real 400 face (UI hint). No new permissions, outbound paths or per-video style storage.
17. **The toolbar popup mirrors Cài đặt and chooses a surface; it is not a second controller.** The action opens `popup.html` (six Settings tabs) instead of the side panel; `setPanelBehavior({ openPanelOnActionClick: false })` keeps older behavior from stealing the click. The **Mở side panel** button calls `chrome.sidePanel.open({ windowId })` inside the click gesture (Chrome 116+, with a visible message on 114–115) and closes the popup; **Hiện trên trang** is enabled only on a YouTube `/watch` tab, writes `panelSurface: 'in-page'`, best-effort closes the Chrome side panel (Chrome 141+), routes `OPEN_IN_PAGE_PANEL` to that tab and closes the popup on success. Both surfaces render the same `SettingsContent` and write the same `chrome.storage.local` settings. The popup owns no video/drill session: the Dịch tab probes readiness read-only (active tab `GET_VIDEO_STATE`, a `FETCH_TRANSCRIPT` `translateTo=vi` caption probe to resolve native VI vs `tlang=vi` for YouTube/Tự động, AI key presence, `Translator.availability()`) and shows a real status/label/hint in the popup without requiring the side panel; it may fetch the video's caption track (including YouTube `tlang=vi`) to resolve the source, but never requests an AI translation, downloads a model, retries, or sends text to an AI provider. No status is persisted; no new permissions or outbound paths.
18. **Two panel surfaces, one active.** `Settings.panelSurface` (`side` default) and `Settings.inPagePanelWidth` (default 360, clamp 320–560) are global, not per-video. Every entry point writes the surface before acting; the side panel app renders a dormant handoff (no polling/loop/recording/lookup) while the in-page iframe owns the drill. The in-page host (`entrypoints/in-page-panel.content.ts`) only mounts on an explicit `OPEN_IN_PAGE_PANEL`, runs in a closed Shadow DOM with the iframe `allow="microphone; translator"`, paints its own bar/gutter from `theme`/`themeStyle` (including `system`), never auto-opens, and unmounts on close or leaving `/watch`. The static WAR adds only `sidepanel.html` for YouTube (WXT's pre-existing dynamic CSS entries remain); the iframe is cross-origin, so the page cannot read storage or panel content (clickjacking tradeoff documented in the design spec). No new host permissions, outbound paths or per-video surface storage.

### File layout

```
riff/
├── wxt.config.ts                  # manifest; static WAR sidepanel.html on YouTube (v1.24)
├── vitest.config.ts               # @/ alias for tests
├── entrypoints/
│   ├── background.ts              # router + tab resolve + fallback fetch + page-subtitle/AI proxy + in-page settings
│   ├── background/ai-translation.ts # page-subtitle AI translation (key + shared cache)
│   ├── content.ts                 # video controller + loop + SPA/ads/visibility
│   ├── content/transcript.ts      # runtime caption fetch + srv3 parse
│   ├── youtube-main.content.ts    # MAIN world: player response + getAudioTrack
│   ├── lookup.content.tsx         # page-wide lookup Shadow DOM (all sites)
│   ├── in-page-panel.content.ts   # in-page host: closed Shadow DOM + iframe + resize/close (v1.24)
│   ├── page-subtitle.content.tsx  # standalone read-only subtitle row (default) / in-player overlay
│   ├── mic-permission/{index.html,main.tsx,page.css}
│   ├── popup/{index.html,main.tsx,popup.css}   # Settings popup + Mở side panel / Hiện trên trang (v1.22, v1.24)
│   └── sidepanel/{index.html,main.tsx}
├── app/popup/
│   ├── App.tsx                    # popup shell + two surface buttons
│   ├── rules.ts                   # watch gate, surface plans, error copy (pure)
│   └── use-popup-controller.ts    # composes preference hooks, no video state
├── app/sidepanel/
│   ├── App.tsx                    # wires the controller, renders PanelView / DormantPanel
│   ├── panel-view.tsx             # composition shell
│   ├── use-panel-controller.ts    # state + drill + cross-feature actions
│   ├── use-panel-state.ts         # store view, prefs, session, lookup, translation
│   ├── use-panel-drill.ts         # drill/recorder/A-B-A wiring + transport actions
│   ├── components/                # panel-{header,content,footer,dialogs}, dormant-panel, loading-riffs
│   ├── store/                     # one shared zustand store, split by slice
│   ├── rules/                     # pure range/copy/guard/panel-surface helpers, split by concern
│   ├── guards.ts                  # runtime reply guards
│   ├── progress.ts                # storage boundary + debounce
│   ├── messaging.ts               # sendRouteMessage
│   ├── apply-theme.ts             # .dark + localStorage mirror
│   ├── fonts.css, style.css
│   └── hooks/                     # usePracticeModePreference, usePanelSurface, useMicPolicyHandoff
├── features/
│   ├── ai/{btw.ts,components,hooks} # /btw parser+prompt, BtwDialog, useBtwChat · useAiSettings, useAiConfig, useBtwPreference
│   ├── drill/{components,hooks}   # GuidedDrillCard, LoopBar, ManualAbPanel · drill-playback-policy, useDrill, useDrillPlayback, useRecorder + hooks/recorder/
│   ├── dictation/{components,hooks} # DictationCard, DictationSummary, DictationEmptyState · useDictation
│   ├── lookup/{components,hooks}  # LookupCard, PageLookupOverlay · useTextLookup, useLookupPreference
│   ├── page-subtitle/{components,hooks} # PageSubtitleBar, PageSubtitlePreview, PageSubtitleSettings · usePageSubtitlePreference, usePageSubtitleStylePreference; page-subtitle-settings-view.ts (pure)
│   ├── session/{components,hooks} # VideoHeader, SavedVideosDialog · useRiffSession + hooks/riff-session/, useProgressPersistence
│   ├── settings/{components,hooks,popup-settings-view.ts,settings-types.ts} # SettingsDialog + shared SettingsContent · useSettingsTabs, useThemePreference · popup readiness state
│   ├── transcript/{components,hooks} # SegmentList · useAutoScrollPreference
│   └── translation/{ai-translation.ts,ai-translation-cache.ts,popup-translation-readiness.ts,hooks/} # active/visible/prefetch lifecycle, prompt/cache key, per-video persistence, popup readiness probe
├── components/
│   ├── ui/                        # shadcn copy-ins (Base UI, base-nova)
│   ├── EmptyState.tsx
│   ├── EmptyStateCard.tsx
│   ├── ModeToggle.tsx
│   ├── PreferenceToggle.tsx       # shared on/off row for Settings tabs
│   └── TranslationBar.tsx         # shared by panel + SettingsDialog
├── lib/ai/{client,providers,types,manual-endpoint}.ts # OpenAI-compatible adapter + manual URL/permission rules (no chrome/React/translation types)
├── lib/{messages,in-page-panel,page-subtitle,page-subtitle-style,background-router,background-transcript,player-relay,youtube,youtube-dom,loop,drill,drill-steps,dictation,modes,cues,lru,lookup,lookup-stack,translation,recorder,storage,theme,format,utils}.ts
├── public/theme-init.js           # áp theme + skin trước paint (CSP-safe)
├── styles/page-lookup.css         # token/utility dùng chung cho card trên trang
├── styles/page-subtitle.css       # page subtitle tokens + style CSS vars (under-player row / in-player overlay)
└── tests/
    ├── app/popup/rules.test.ts
    ├── app/sidepanel/{apply-theme,guards,polling,store,takes,panel-surface}.test.ts
    ├── entrypoints/content/transcript.test.ts
    ├── features/ai/{btw,copy,settings-view}.test.ts   # btw: parser, context block, history window
    ├── features/drill/drill-playback-policy.test.ts
    ├── features/page-subtitle/settings-view.test.ts    # controls, patches, resets, Bangers, hex
    ├── features/settings/popup-settings-view.test.ts  # popup keeps settings only
    ├── features/translation/{ai-translation,ai-translation-cache,popup-translation-readiness}.test.ts
    ├── lib/ai/{client,providers,manual-endpoint}.test.ts
    ├── lib/{youtube,loop,drill,drill-steps,dictation,modes,cues,lru,lookup,lookup-settings,lookup-stack,recorder,storage,format,transcript-retry,background-transcript,background-router,translation,shared-translator,utils,page-subtitle,page-subtitle-style,in-page-panel}.test.ts
    └── fixtures/youtube.ts
```

## Commands

```bash
pnpm install           # first time
pnpm dev               # WXT dev (Chrome, HMR)
pnpm run compile       # tsc --noEmit — ticket-gate typecheck
pnpm test              # Vitest, full lane
pnpm exec vitest run tests/lib/youtube.test.ts  # focused ticket-gate test
pnpm run build         # production build → .output/chrome-mv3
pnpm dlx shadcn@latest add <component>       # add a shadcn (Base UI) component
gh auth setup-git      # git credential helper for github.com (once)
gh pr create --repo nam278/riff --base main --head <branch>
gh pr merge <n> --repo nam278/riff --merge
```

Load `.output/chrome-mv3` via `chrome://extensions` → Developer mode → Load unpacked. Requires Chrome/Edge 114+ (side panel API).

## Agent skills

### Issue tracker

Issues and specs live in GitHub Issues of this repo (`nam278/riff`); code and PRs stay here too. See [`docs/agents/issue-tracker.md`](docs/agents/issue-tracker.md).

### Triage labels

Five canonical labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See [`docs/agents/triage-labels.md`](docs/agents/triage-labels.md).

### Domain docs

Single-context: product truth lives in `docs/product-truth/` (overview, glossary, project, roadmap, design spec, flow); `docs/adr/` appears lazily when a decision needs a home. See [`docs/agents/domain.md`](docs/agents/domain.md).
