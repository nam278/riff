# Riff store package

Everything needed to submit Riff 1.17.0 to the Chrome Web Store.

| File | Use |
|---|---|
| `listing-en.md` | Default (English) store listing copy |
| `listing-vi.md` | Vietnamese locale copy |
| `privacy-practices.md` | Single purpose, permission justifications, data-usage answers, reviewer test path |
| `submission-checklist.md` | Step-by-step dashboard checklist, preflight commands, optional Pages/API notes |
| `privacy-policy.md` | Privacy policy source (GitHub blob URL) |
| `privacy-policy.html` | Standalone page, ready for GitHub Pages or any static host |
| `assets/screenshot-hero.png` | 1280×800 — YouTube page, side panel and bilingual row |
| `assets/screenshot-drill.png` | 1280×800 — repeat-after drill and recorder |
| `assets/screenshot-dictation.png` | 1280×800 — Nghe chép dictation and word-level diff |
| `assets/screenshot-style.png` | 1280×800 — subtitle style controls |
| `assets/screenshot-lookup.png` | 1280×800 — in-context lookup |
| `assets/promo-440x280.png` | 440×280 small promo tile |
| `assets/icon-128.png` | Store icon copy (source: `public/icon/128.png`) |

## Notes

- Screenshots were captured from the production build (`1.17.0`) at 1280×800
  with a fresh Chrome profile, a stable captions fixture and a real TED talk.
  They show the default under-player row, the watch, drill and dictation
  panels, the Settings → Phụ đề style tab and the lookup card. No personal account data is
  visible.
- The promo tile and screenshots use the same cream/ink/red/yellow palette and
  the bundled Bangers/Nunito fonts.
- Do not upload the `.output` folder or the raw profile. The only package to
  upload is `.output/riff-1.17.0-chrome.zip`.
- Keep the privacy policy URL in the listing pointed at a live page. After the
  docs branch merges, the GitHub blob URL in `listing-en.md` is live.
