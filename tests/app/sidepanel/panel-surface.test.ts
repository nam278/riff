import { describe, expect, it } from 'vitest';

import {
  decidePanelAppMode,
  isInPagePanelFrame,
  panelSurfaceFromIndex,
} from '@/app/sidepanel/rules';

describe('isInPagePanelFrame', () => {
  it('recognizes the host iframe query', () => {
    expect(isInPagePanelFrame('?surface=in-page')).toBe(true);
    expect(isInPagePanelFrame('?foo=bar&surface=in-page')).toBe(true);
    expect(isInPagePanelFrame('?surface=side')).toBe(false);
    expect(isInPagePanelFrame('')).toBe(false);
  });
});

describe('panelSurfaceFromIndex', () => {
  it('reads only a valid stored surface', () => {
    expect(
      panelSurfaceFromIndex({ settings: { panelSurface: 'in-page' } }),
    ).toBe('in-page');
    expect(panelSurfaceFromIndex({ settings: { panelSurface: 'side' } })).toBe(
      'side',
    );
    expect(
      panelSurfaceFromIndex({ settings: { panelSurface: 'overlay' } }),
    ).toBeNull();
    expect(panelSurfaceFromIndex({ settings: {} })).toBeNull();
    expect(panelSurfaceFromIndex({})).toBeNull();
    expect(panelSurfaceFromIndex(null)).toBeNull();
  });
});

describe('decidePanelAppMode', () => {
  it('waits for the stored surface in the Chrome side panel', () => {
    expect(decidePanelAppMode({ surface: null, inPageFrame: false })).toBe(
      'loading',
    );
  });

  it('renders the handoff for the Chrome side panel at in-page', () => {
    expect(
      decidePanelAppMode({ surface: 'in-page', inPageFrame: false }),
    ).toBe('dormant');
  });

  it('runs the normal app in the Chrome side panel at side', () => {
    expect(decidePanelAppMode({ surface: 'side', inPageFrame: false })).toBe(
      'active',
    );
  });

  it('keeps the host-owned iframe active, but stops it while side wins', () => {
    expect(decidePanelAppMode({ surface: null, inPageFrame: true })).toBe(
      'active',
    );
    expect(
      decidePanelAppMode({ surface: 'in-page', inPageFrame: true }),
    ).toBe('active');
    expect(decidePanelAppMode({ surface: 'side', inPageFrame: true })).toBe(
      'loading',
    );
  });
});
