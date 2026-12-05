# Riff Privacy Policy

**Last updated:** 5 December 2026

Riff is a Chrome extension for practising English with YouTube videos. There is no
Riff account and no Riff server. This policy explains what data Riff handles, where
it goes, and the choices you have.

## In short

- Learning data stays on your device.
- Riff sends text off your device only for the features you choose: word lookup,
  AI translation, and `/btw` chat.
- No analytics, no advertising, and no sale of data.
- Riff does not read or change page content except to show its own UI and to read
  the text you select for lookup.

## Data stored on your device

Riff uses `chrome.storage.local` (and `localStorage` for the theme mirror) to store:

- settings such as practice mode, translation source, lookup toggles, subtitle
  placement and style, and theme;
- saved videos, progress, riff status, and loop marks;
- cached transcripts (up to 7 days) and the current video/transcript state used by
  the open panel;
- your own AI credentials, if you add them, in the extension's trusted local
  storage: the OpenCode Go API key and, for a custom OpenAI-compatible endpoint,
  its Base URL and optional API key;
- AI translation cache (up to 30 days, capped at 50 videos and 2,000 entries per
  video).

Dictation sessions stay in the panel's memory and are not written to storage.
You can delete saved videos/progress in the extension, clear the AI cache in
Settings, remove the API key, or uninstall the extension to remove its local data.

## Data sent off your device

Riff does not send data to a Riff server. It sends data only to the services needed
for the features you use:

- **YouTube.** Riff runs on `youtube.com`, reads the current video's caption track,
  player state, and metadata to build riffs and show the subtitle strip. These
  requests use your YouTube session; YouTube's privacy policy applies.
- **Word lookup.** When you select text and use lookup, the selected word or phrase
  is sent to `dictionaryapi.dev` for English definitions. The Vietnamese gloss
  runs on-device when the language pack is already available, or through the AI
  provider only when the effective translation source is AI or `auto` + Ưu tiên
  AI. Lookup never downloads a language pack and never calls AI silently. The
  page-wide lookup is optional; it is enabled by default and can be turned off in
  **Settings → Tra từ**. Lookup results are cached in the page/panel session only.
- **AI translation (optional).** When you choose the AI source and configure a
  provider, the active riff or current sentence is sent to that provider,
  together with the immediately preceding sentence as context. The provider is
  either OpenCode Go (`opencode.ai`) with your key, or a custom
  OpenAI-compatible endpoint you save in Settings (Base URL + Model ID, API key
  optional), reachable only after you grant that origin. In the panel and on the
  page subtitle, up to 3 upcoming sentences are translated ahead of time in one
  batch request to reduce latency. Credentials are stored locally and sent only
  to the provider you configured; they are not sent to Riff. AI translations are
  cached locally per video.
- **`/btw` chat (optional).** When enabled and configured, your question, the
  context you choose (current sentence or full transcript, truncated), and an
  optional custom system prompt are sent to the configured AI provider (OpenCode
  Go or your custom endpoint). Chat history stays in the panel's memory and is
  not stored.
- **On-device translation and speech.** Translation through Chrome's Translator API
  and pronunciation through the browser's speech synthesis stay on your device,
  subject to Chrome's implementation. YouTube translation reuses YouTube's caption
  track.

Riff does not use analytics, telemetry, or advertising. Riff does not sell data, use
it for creditworthiness or lending, or allow humans to read it except as needed for
security, legal compliance, or with your consent.

## Permissions

- **`storage`** — save settings, saved videos, progress, and local caches.
- **`sidePanel`** — show Riff's main UI in Chrome's side panel. On a YouTube
  watch page you can instead dock the same panel beside the video from the
  toolbar popup (**Hiện trên trang**); only one panel runs at a time.
- **`sidepanel.html` as a web-accessible resource on `youtube.com`** — lets the
  in-page panel host load Riff's own panel document as a cross-origin iframe.
  The page cannot read the iframe's contents or Riff's extension storage; the
  host uses a closed shadow root and mounts only after you choose **Hiện trên
  trang**. This adds no host permission and no outbound data path.
- **`youtube.com`** — read captions and player state and show the subtitle strip.
- **`dictionaryapi.dev`** — look up English definitions for text you select.
- **`opencode.ai`** — AI translation, lookup gloss and `/btw` with your own key.
- **Custom OpenAI-compatible endpoint (optional)** — declared through
  `optional_host_permissions` for HTTPS hosts and local HTTP (`localhost`,
  `127.0.0.1`). Riff asks for one origin when you press **Lưu endpoint**; the
  permission is not granted until you approve it, and requests go only to that
  saved origin.
- **Content script on all sites** — optional page-wide lookup. It reacts only to
  your text selection when the feature is enabled and does not read or modify page
  content otherwise. Turn it off in **Settings → Tra từ**.
- **No remote code.** All JavaScript is bundled in the extension package. AI
  responses are data, not code.

## Third parties

YouTube (Google), `dictionaryapi.dev`, and your configured AI provider have their
own privacy policies. Riff does not control them. If you use AI features, your
text and credentials are processed by that provider (OpenCode Go under your
account, or the endpoint you chose) to return the result you requested.

## Children

Riff is not directed to children under 13 (or the minimum age in your country). Do
not use it to process children's data.

## Changes

We may update this policy when the extension changes. The "last updated" date will
change; continued use after an update means you accept the revised policy.

## Contact

Questions: <https://github.com/nam278/riff/issues>

## Chrome Web Store Limited Use

Riff's use of data is limited to the single purpose of helping you practise English
with YouTube. Riff does not sell data, use it for advertising, or transfer it except
to the service providers described above to provide the feature you requested. Riff
complies with the Chrome Web Store User Data Policy, including the Limited Use
requirements.

## Tóm tắt tiếng Việt

Riff không có tài khoản hay server Riff. Dữ liệu học tập (settings, video đã lưu,
progress, cache, API key) nằm trên máy. Riff chỉ gửi text ra ngoài khi bạn chủ động
dùng: tra từ (`dictionaryapi.dev`; nghĩa VI chạy on-device hoặc qua AI khi bật),
dịch AI hoặc `/btw` (OpenCode Go bằng key của bạn, hoặc endpoint OpenAI-compatible bạn tự cấu hình và cấp quyền). Không analytics, không quảng cáo, không bán dữ liệu. Tra từ toàn trang
bật mặc định và có thể tắt trong **Cài đặt → Tra từ**.
