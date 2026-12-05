# Chrome Web Store — Privacy practices answers

Use these answers in **Developer Dashboard → Privacy practices**. Keep them in
sync with `store/privacy-policy.md` and the code.

## Single purpose

Riff helps people practise English with YouTube videos: it turns captions into
short speaking riffs, supports repeat-after, watch and dictation practice,
shows a bilingual subtitle strip, and looks up selected words. The subtitle
style controls and page-wide lookup are part of that same learning experience,
not separate purposes.

## Permission justifications

| Permission / host | Why Riff needs it | What it never does |
|---|---|---|
| `storage` | Saves settings, saved videos, progress, riff status, loop marks, transcript cache and the optional BYOK key in `chrome.storage.local`. | No cloud sync, no Riff account, no remote copy. |
| `sidePanel` | Riff's full learning UI lives in Chrome's side panel; the toolbar action opens a Settings popup whose **Open side panel** button opens it. | Does not inject the panel into the page. |
| `https://www.youtube.com/*` | Reads the current video's captions/player clock, shows the read-only subtitle strip, and runs page-wide lookup on YouTube. | Does not read or modify the page outside Riff's own UI and the selected text. |
| `https://api.dictionaryapi.dev/*` | Fetches English definitions for text the learner explicitly selects for lookup. | No request unless lookup runs. |
| `https://api.mymemory.translated.net/*` | Fetches a Vietnamese translation for text the learner explicitly selects for lookup. | No request unless lookup runs. |
| `https://opencode.ai/*` | Optional AI translation and `/btw` chat using the learner's own OpenCode Go key. | Does not run unless the learner enables AI, adds a key, and chooses the AI source or chat. |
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
| Authentication information | **Yes** | Optional OpenCode Go API key. Stored locally, sent only to `opencode.ai`, never logged or sent to Riff. |
| Personal communications | **Yes** | Optional `/btw` questions and the context the learner chooses. Sent to OpenCode Go only while chat is used; kept in panel memory at most 12 turns; never persisted. |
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
  requested: YouTube (captions/player), `dictionaryapi.dev` and MyMemory
  (lookup), and OpenCode Go (optional AI). Each has its own privacy policy.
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
   talk with English captions). Click the Riff toolbar icon to open the side
   panel.
2. Try **Xem** (watch), **Luyện** (repeat-after) and **Nghe chép** (dictation).
   For recording, click **Ghi âm**; Chrome asks for microphone permission from
   the extension's own page. Audio never leaves the device.
3. Select a word in the transcript or the page subtitle row to open the lookup
   card. Lookup is on by default and can be disabled in **Cài đặt → Tra từ**.
4. AI translation and `/btw` chat require the reviewer to supply an OpenCode Go
   API key; they are not needed to verify the core learning features.
5. No account, login, payment or invite code is required.
