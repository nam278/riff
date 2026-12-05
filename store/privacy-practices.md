# Chrome Web Store — Privacy practices answers

Use these answers in **Developer Dashboard → Privacy practices**. Keep them in
sync with `store/privacy-policy.md` and the code.

## Single purpose

Riff helps people practise English with YouTube videos: it turns captions into
short speaking riffs, supports repeat-after, watch and dictation practice,
shows a bilingual subtitle strip, and looks up selected words. The subtitle
style controls, page-wide lookup and the optional in-page panel (the same
learning UI docked beside the video) are part of that same learning
experience, not separate purposes.

## Permission justifications

| Permission / host | Why Riff needs it | What it never does |
|---|---|---|
| `storage` | Saves settings, saved videos, progress, riff status, loop marks, transcript cache, the optional BYOK key and the custom AI Base URL in `chrome.storage.local`. | No cloud sync, no Riff account, no remote copy. |
| `sidePanel` | Riff's full learning UI runs in Chrome's side panel or, on a YouTube watch page, in the **in-page panel** docked beside the video; the toolbar action opens a Settings popup whose **Mở side panel** and **Hiện trên trang** buttons open the chosen surface. | No new host permission or outbound path; the in-page panel is the extension's own iframe. |
| `web_accessible_resources` (`sidepanel.html`, YouTube only) | Lets the in-page host load Riff's own panel document as a cross-origin iframe on `youtube.com`. | Exposes only `sidepanel.html` to YouTube; the page cannot read the iframe (extension origin) or extension storage. The host is a closed shadow root and mounts only after **Hiện trên trang**. No new host permissions or outbound paths. |
| `https://www.youtube.com/*` | Reads the current video's captions/player clock, shows the read-only subtitle strip, and runs page-wide lookup on YouTube. | Does not read or modify the page outside Riff's own UI and the selected text. |
| `https://api.dictionaryapi.dev/*` | Fetches English definitions for text the learner explicitly selects for lookup. | No request unless lookup runs. |
| `https://opencode.ai/*` | Optional AI translation, AI lookup gloss, and `/btw` chat using the learner's own OpenCode Go key. | Does not run unless the learner enables AI, adds a key, and chooses the AI source/Ưu tiên AI or chat. |
| `optional_host_permissions` (`https://*/*`, `http://localhost/*`, `http://127.0.0.1/*`) | Lets the learner use a custom OpenAI-compatible endpoint for AI translation, lookup gloss and `/btw`. Riff requests only the saved endpoint's origin when the learner presses **Lưu endpoint**. | No origin is granted without an explicit prompt; no request goes to any host the learner did not configure. |
| Content script on `<all_urls>` | Page-wide lookup: lets the learner look up a selected word on any site, not only in the transcript. | Only reacts to a text selection while the feature is enabled; ignores gestures inside Riff's subtitle strip; does not read or change page content otherwise. |

Riff requests no `tabs`, `webRequest`, `cookies`, `history`, `bookmarks`,
`downloads` or remote-code permissions.

## Data handled

Select every category that applies in the dashboard. Riff's handling:

| Category | Applies? | Detail |
|---|---|---|
| Personally identifiable information | No | No name, email, address, phone or account. |
| Health information | No | — |
| Financial and payment information | No | Riff is free; no payments. |
| Authentication information | **Yes** | Optional OpenCode Go API key, and an optional key for the custom endpoint. Stored locally, sent only to the configured provider origin, never logged or sent to Riff. |
| Personal communications | **Yes** | Optional `/btw` questions and the context the learner chooses. Sent to the configured AI provider only while chat is used; kept in panel memory at most 12 turns; never persisted. |
| Location | No | — |
| Web history | No | Riff stores the current/saved YouTube video and progress, not general browsing history. |
| User activity | **Yes** | Practice progress, riff status, loop marks and saved videos, stored locally in Chrome storage. Not transmitted. |
| Website content | **Yes** | YouTube captions/transcript, the current sentence, the preceding sentence as AI context, up to 3 upcoming sentences prefetched in one batch for panel and page-subtitle AI translation, and text the learner selects for lookup. Processed locally; sent only to the service the learner chose for that feature. |

### Data use certifications

- Riff does **not** sell or rent user data.
- Riff does **not** use or transfer user data for advertising, profiling, or
  creditworthiness/lending.
- Riff does **not** use analytics or telemetry.
- Riff does **not** allow humans to read user data, except when the user asks
  for support and shares it, or when required for security/legal compliance.
- Data is transferred to third parties only to provide the feature the learner
  requested: YouTube (captions/player), `dictionaryapi.dev` (definitions), and
  the configured AI provider (OpenCode Go, or the custom OpenAI-compatible
  endpoint the learner saved) for optional AI translation, lookup gloss and
  `/btw`. Each has its own privacy policy.
- Riff complies with the Chrome Web Store User Data Policy, including the
  Limited Use requirements.

## Remote code

**No.** All JavaScript is bundled in the extension package. AI responses are
data, not code; Riff never evaluates remote code.

## Privacy policy URL

<https://nam278.github.io/riff/store/privacy-policy.html>

`store/privacy-policy.html` is the public page; `store/privacy-policy.md` is
the source. The Markdown fallback is
<https://github.com/nam278/riff/blob/main/store/privacy-policy.md>.

## Reviewer instructions

1. Install Riff and open <https://www.youtube.com/watch?v=H14bBuluwB8> (a TED
   talk with English captions). Click the Riff toolbar icon. Choose **Mở side
   panel** for Chrome's side panel, or **Hiện trên trang** to dock the same panel
   beside the video; the in-page panel can be resized from its left edge and
   closed with its × button.
2. Try **Xem** (watch), **Luyện** (repeat-after) and **Nghe chép** (dictation)
   in either surface. For recording, click **Ghi âm**; Chrome asks for
   microphone permission from the extension's own page. Audio never leaves the
   device. If YouTube's Permissions-Policy blocks the mic in the in-page panel,
   Riff offers **Ghi trong side panel Chrome** instead.
3. Select a word in the transcript or the page subtitle row to open the lookup
   card. Lookup is on by default and can be disabled in **Cài đặt → Tra từ**.
4. AI translation and `/btw` chat require a configured provider: a reviewer
   OpenCode Go API key, or any OpenAI-compatible endpoint (Base URL + Model ID,
   key optional); they are not needed to verify the core learning features. On-device
   translation inside the in-page panel is available when the browser supports
   the Translator API.
5. No account, login, payment or invite code is required.
