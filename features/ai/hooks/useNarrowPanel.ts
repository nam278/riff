/**
 * Drawer vs dialog breakpoint for the side panel.
 *
 * The panel is its own viewport, so a viewport media query is also a panel
 * width query: narrow panels get bottom drawers, wide panels keep dialogs.
 */

import { useEffect, useState } from 'react';

const NARROW_PANEL_QUERY = '(max-width: 767px)';

function matches(): boolean {
  return typeof window !== 'undefined'
    ? window.matchMedia(NARROW_PANEL_QUERY).matches
    : false;
}

export function useNarrowPanel(): boolean {
  const [narrow, setNarrow] = useState(matches);

  useEffect(() => {
    const query = window.matchMedia(NARROW_PANEL_QUERY);
    const update = () => setNarrow(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  return narrow;
}
