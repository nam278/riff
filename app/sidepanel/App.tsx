import { PanelView } from './panel-view';
import { usePanelController } from './use-panel-controller';

export default function App() {
  const panel = usePanelController();
  return <PanelView panel={panel} />;
}
