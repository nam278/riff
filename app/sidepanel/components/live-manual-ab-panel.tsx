import type { ComponentProps } from 'react';

import { ManualAbPanel } from '@/features/drill/components/ManualAbPanel';

import { useRiffStore } from '../store';

type ManualAbPanelProps = ComponentProps<typeof ManualAbPanel>;

/**
 * The manual A/B editor is the only view that needs the live video clock.
 * Subscribing here keeps the poll from re-rendering the whole panel.
 */
export function LiveManualAbPanel(
  props: Omit<ManualAbPanelProps, 'currentTimeMs'>,
) {
  const currentTimeMs = useRiffStore((state) => state.currentTimeMs);
  return <ManualAbPanel {...props} currentTimeMs={currentTimeMs} />;
}
