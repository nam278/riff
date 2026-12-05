import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

// See https://wxt.dev/api/reference/wxt/interfaces/inlineconfig.html
export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  vite: () => ({
    plugins: [tailwindcss()],
  }),
  manifest: {
    name: 'Riff',
    description:
      'Practice English with short YouTube riffs — repeat-after, bilingual transcript, and watch mode.',
    permissions: ['storage', 'sidePanel'],
    host_permissions: [
      'https://www.youtube.com/*',
      'https://api.dictionaryapi.dev/*',
      // AI adapter: model catalog, usage and OpenAI-compatible chat.
      'https://opencode.ai/*',
    ],
    // The manual AI provider asks for one origin at a time when the learner
    // saves its base URL; nothing is granted until that gesture.
    optional_host_permissions: [
      'https://*/*',
      'http://localhost/*',
      'http://127.0.0.1/*',
    ],
    action: {
      default_title: 'Open Riff',
    },
    // The in-page host embeds the existing side panel app from a YouTube
    // content script. Keep the exposure scoped to YouTube (the host itself
    // only mounts on `/watch`); the iframe is cross-origin, so the page cannot
    // read the panel's extension storage.
    web_accessible_resources: [
      {
        resources: ['sidepanel.html'],
        matches: ['https://www.youtube.com/*'],
      },
    ],
  },
});
