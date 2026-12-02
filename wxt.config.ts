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
      'https://api.mymemory.translated.net/*',
      // AI adapter: model catalog, usage and OpenAI-compatible chat.
      'https://opencode.ai/*',
    ],
    action: {
      default_title: 'Open Riff',
    },
  },
});
