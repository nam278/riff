/**
 * Paint the stored theme before the side panel's module scripts run.
 *
 * MV3 extension pages block inline scripts, so this is a classic file loaded
 * synchronously from <head>. It duplicates the tiny resolve rule in
 * `lib/theme.ts`; `riff-theme` must stay in sync with THEME_COOKIE_KEY there.
 */
(function () {
  var mode = 'system';
  try {
    var stored = window.localStorage.getItem('riff-theme');
    if (stored === 'light' || stored === 'dark' || stored === 'system') {
      mode = stored;
    }
  } catch (error) {
    // Blocked storage: fall back to the OS preference.
  }

  var style = 'comic';
  try {
    var storedStyle = window.localStorage.getItem('riff-theme-style');
    if (storedStyle === 'minimal') {
      // Retired Gọn skin: paint Studio while storage migrates the value.
      style = 'studio';
    } else if (
      storedStyle === 'comic' ||
      storedStyle === 'studio' ||
      storedStyle === 'notebook' ||
      storedStyle === 'editorial' ||
      storedStyle === 'cassette'
    ) {
      style = storedStyle;
    }
  } catch (error) {
    // Blocked storage: fall back to the comic skin.
  }

  var prefersDark = false;
  try {
    prefersDark =
      window.matchMedia('(prefers-color-scheme: dark)').matches === true;
  } catch (error) {
    prefersDark = false;
  }

  var dark = mode === 'dark' || (mode === 'system' && prefersDark);
  var root = document.documentElement;
  root.classList.toggle('dark', dark);
  root.dataset.theme = mode;
  root.dataset.themeStyle = style;
  root.style.colorScheme = dark ? 'dark' : 'light';
})();
