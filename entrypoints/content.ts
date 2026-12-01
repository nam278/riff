export default defineContentScript({
  matches: ['*://*.youtube.com/*'],
  main() {
    // Replaced by the video controller in the v1 implementation.
    console.log('Riff content script loaded');
  },
});
