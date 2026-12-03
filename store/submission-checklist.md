# Chrome Web Store submission checklist — Riff 1.17.0

The developer account already exists. Work through this after the docs branch
(`store/`) is merged to `main`, so the privacy-policy URL is live.

## 0. Preflight (local)

```bash
git switch main
git pull --ff-only
pnpm install
pnpm run compile
pnpm test
pnpm run build
pnpm zip
node -e "console.log(require('./.output/chrome-mv3/manifest.json').version)"
```

Expected: typecheck passes, 683 tests pass, build succeeds, manifest `1.17.0`,
and `.output/riff-1.17.0-chrome.zip` exists. Do not upload a zip built from a
dirty tree.

## 1. Create the store item

1. Open <https://chrome.google.com/webstore/devconsole>.
2. **New item** → upload `.output/riff-1.17.0-chrome.zip`.
3. Copy the **item ID** from the dashboard; keep the tab open.
4. If prompted, accept the developer agreement and complete any account/2FA
   checks (already done).

## 2. Store listing

Use `store/listing-en.md` as the default locale. Add `store/listing-vi.md` as a
Vietnamese locale.

| Field | Value |
|---|---|
| Name | `Riff — YouTube speaking drills` |
| Short description | `Turn YouTube videos into short speaking drills with bilingual subtitles, dictation, and word lookup.` |
| Category | Education |
| Language | English (default) + Vietnamese locale |
| Homepage | <https://github.com/nam278/riff> |
| Support | <https://github.com/nam278/riff/issues> |
| Privacy policy | <https://github.com/nam278/riff/blob/main/store/privacy-policy.md> |

Upload graphics:

- Icon 128×128: `public/icon/128.png`
- Screenshots 1280×800, in order:
  1. `store/assets/screenshot-hero.png`
  2. `store/assets/screenshot-drill.png`
  3. `store/assets/screenshot-dictation.png`
  4. `store/assets/screenshot-style.png`
  5. `store/assets/screenshot-lookup.png`
- Small promo tile 440×280: `store/assets/promo-440x280.png` (optional but
  recommended)

No YouTube demo video is required. If the dashboard asks for one, skip it; the
screenshots cover the core flow.

## 3. Privacy practices

Use `store/privacy-practices.md` for the exact wording.

- **Single purpose:** practising English with YouTube videos (repeat-after,
  watch, dictation, bilingual subtitles, lookup).
- **Permission justifications:** `storage`, `sidePanel`, YouTube,
  `dictionaryapi.dev`, MyMemory, `opencode.ai`, and the `<all_urls>` content
  script. Explain that page-wide lookup is opt-out and only reads selected text.
- **Data usage:** check **Authentication information**, **Personal
  communications**, **User activity**, and **Website content**. Do not check
  PII, health, financial, location, or web history.
- **Remote code:** No.
- Certify: no sale, no ads, no creditworthiness/lending, no human reading
  outside support/security/legal, Limited Use compliance.

## 4. Distribution

- Visibility: **Public** (use **Unlisted** only if you want a soft launch; the
  review is the same).
- Regions: all regions.
- Pricing: Free.

## 5. Submit for review

1. Click **Submit for review**.
2. Watch the developer email for questions. The `<all_urls>` content script and
   the three outbound text paths are the most likely review questions; the
   justifications in `store/privacy-practices.md` answer both.
3. If rejected, fix the flagged issue, bump the version if the package changes,
   rebuild, re-zip, and resubmit.

### Reviewer test path (also in `store/privacy-practices.md`)

1. Install, open <https://www.youtube.com/watch?v=H14bBuluwB8> (TED talk with
   English captions), click the Riff toolbar icon.
2. Try **Xem**, **Luyện** and **Nghe chép**. Recording uses the extension's own
   mic-permission page and never leaves the device.
3. Select a word in the transcript or the subtitle row to open lookup. It is on
   by default and can be disabled in **Cài đặt → Tra từ**.
4. AI translation and `/btw` need a reviewer-supplied OpenCode Go key; they are
   optional for the core test.
5. No account, login, payment or invite code.

## 6. Optional — standalone privacy-policy URL

The GitHub blob URL above is public and valid. If you want a cleaner page,
`store/privacy-policy.html` is ready to host.

**GitHub Pages from the repo root (publishes the public repo):**

```bash
printf '%s' '{"source":{"branch":"main","path":"/"}}' \
  | gh api repos/nam278/riff/pages -X POST --input -
gh api repos/nam278/riff/pages --jq '.html_url'
```

If Pages already exists, use `-X PUT` with the same JSON. If the API returns
`409`, the site is already configured; just wait for the build.

Then use:

```text
https://nam278.github.io/riff/store/privacy-policy.html
```

Wait for the Pages build to finish before submitting. If you prefer not to
publish the repo root, use the blob URL or host the HTML on any static host.

## 7. After publishing

- Update `AGENTS.md`/`README.md` with the store URL if you want it in the repo.
- For each release: bump `package.json`, run the full lane, `pnpm zip`, upload
  the new zip, submit. The store listing and privacy answers usually stay the
  same.
- Optional automation: the Chrome Web Store API needs an OAuth client ID,
  client secret and refresh token. Keep them in a password manager/CI secret,
  never in the repo. A future `chrome-webstore-upload-cli` job can upload the
  zip; the first submission and listing still need the dashboard.
