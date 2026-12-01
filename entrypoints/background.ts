export default defineBackground(() => {
  // Open the side panel when the toolbar icon is clicked. The MV3 worker can
  // be killed at any time, so this only registers browser-level behavior.
  chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((error: unknown) =>
      console.error('Failed to set side panel behavior', error),
    );
});
