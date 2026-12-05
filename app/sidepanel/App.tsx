import { DormantPanel } from './components/dormant-panel';
import { usePanelSurface } from './hooks/usePanelSurface';
import { PanelView } from './panel-view';
import { decidePanelAppMode } from './rules';
import { usePanelController } from './use-panel-controller';

/**
 * Two surfaces share this document. Only `ActivePanel` calls the controller
 * hooks, so the dormant Chrome side panel never polls the player, starts a
 * loop/drill or opens the recorder.
 */
export default function App() {
  const panelSurface = usePanelSurface();
  const mode = decidePanelAppMode({
    surface: panelSurface.surface,
    inPageFrame: panelSurface.inPageFrame,
  });

  if (mode === 'loading') {
    return (
      <div className="grid h-dvh w-full place-items-center bg-background text-sm font-bold text-muted-foreground">
        Đang mở panel…
      </div>
    );
  }

  if (mode === 'dormant') {
    return (
      <DormantPanel
        error={panelSurface.error}
        onSwitchToSidePanel={panelSurface.switchToSidePanel}
        switching={panelSurface.switching}
      />
    );
  }

  return <ActivePanel inPageFrame={panelSurface.inPageFrame} />;
}

function ActivePanel({ inPageFrame }: { inPageFrame: boolean }) {
  const panel = usePanelController({ inPageFrame });
  return <PanelView panel={panel} />;
}
