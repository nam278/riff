import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';

export default function App() {
  return (
    <main className="min-h-screen p-4">
      <section className="comic-panel p-5">
        <p className="text-[0.7rem] font-extrabold tracking-[0.22em] text-muted-foreground uppercase">
          Setup smoke test
        </p>
        <h1 className="comic-title mt-1 text-5xl leading-none">Riff!</h1>
        <p className="mt-3 text-sm font-semibold">
          Shadow real speech, one riff at a time.
        </p>

        <div className="mt-5 flex flex-wrap gap-3">
          <Button>Start riff</Button>
          <Button variant="secondary">Maybe later</Button>
        </div>

        <div className="mt-6">
          <div className="mb-2 flex items-center justify-between text-xs font-extrabold uppercase">
            <span>Speed</span>
            <span className="comic-shadow-sm rounded-md border-2 border-foreground bg-card px-2 py-0.5">
              1.0x
            </span>
          </div>
          <Slider defaultValue={[50]} aria-label="Playback speed" />
        </div>
      </section>
    </main>
  );
}
