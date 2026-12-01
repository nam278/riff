import { Settings, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';

import { LoopBar } from '@/components/LoopBar';
import { Recorder } from '@/components/Recorder';
import { SegmentList, type RiffSegment } from '@/components/SegmentList';
import { VideoHeader } from '@/components/VideoHeader';

const DEMO_VIDEO = {
  title: 'How to speak so that people want to listen',
  channel: 'Julian Treasure · TED',
  duration: '9:58',
  thumbnailUrl: 'https://i.ytimg.com/vi/eIho2S0ZahI/hqdefault.jpg',
};

const DEMO_SEGMENTS: RiffSegment[] = [
  {
    id: 's1',
    start: 12,
    end: 17,
    text: 'The human voice is the most powerful sound in the world.',
    repeats: 3,
    done: true,
  },
  {
    id: 's2',
    start: 17,
    end: 22,
    text: 'It can start a war, or say I love you.',
    repeats: 3,
  },
  {
    id: 's3',
    start: 22,
    end: 28,
    text: "And yet, most people don't use it well.",
    repeats: 2,
  },
  {
    id: 's4',
    start: 31,
    end: 37,
    text: 'Today I want to show you how to speak with impact.',
    repeats: 3,
  },
  {
    id: 's5',
    start: 37,
    end: 43,
    text: "Let's start with the four things that ruin a speech.",
    repeats: 2,
  },
];

export default function App() {
  const [activeId, setActiveId] = useState('s2');
  const [repeats, setRepeats] = useState(3);
  const [speed, setSpeed] = useState(0.9);
  const [playing, setPlaying] = useState(false);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [hasTake, setHasTake] = useState(false);

  useEffect(() => {
    if (!recording) {
      return;
    }

    const timer = window.setInterval(() => {
      setElapsed((seconds) => seconds + 1);
    }, 1000);

    return () => window.clearInterval(timer);
  }, [recording]);

  const activeSegment =
    DEMO_SEGMENTS.find((segment) => segment.id === activeId) ??
    DEMO_SEGMENTS[0]!;
  const practiced = DEMO_SEGMENTS.filter((segment) => segment.done).length;

  const handleSelect = (id: string) => {
    setActiveId(id);
    setPlaying(false);
    setRecording(false);
    setElapsed(0);
    setHasTake(false);
  };

  const handleTogglePlay = () => {
    setRecording(false);
    setPlaying((current) => !current);
  };

  const handleToggleRecord = () => {
    if (recording) {
      setRecording(false);
      setHasTake(elapsed > 0);
      return;
    }

    setPlaying(false);
    setElapsed(0);
    setHasTake(false);
    setRecording(true);
  };

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-[440px] flex-col gap-3 p-3 pb-6">
      <header className="flex items-center justify-between">
        <div className="flex items-end gap-2">
          <h1 className="comic-title text-4xl leading-none">RIFF!</h1>
          <span className="comic-shadow-sm mb-0.5 flex items-center gap-1 rounded-full border-2 border-foreground bg-secondary px-2 py-0.5 text-[0.55rem] font-black tracking-[0.14em] uppercase">
            <Sparkles className="size-3" />
            shadow lab
          </span>
        </div>

        <span
          className="comic-shadow-sm grid size-8 place-items-center rounded-full border-2 border-foreground bg-card"
          title="Settings — UI preview"
        >
          <Settings className="size-4" />
        </span>
      </header>

      <VideoHeader
        channel={DEMO_VIDEO.channel}
        duration={DEMO_VIDEO.duration}
        practiced={practiced}
        riffCount={DEMO_SEGMENTS.length}
        thumbnailUrl={DEMO_VIDEO.thumbnailUrl}
        title={DEMO_VIDEO.title}
      />

      <SegmentList
        activeId={activeSegment.id}
        onSelect={handleSelect}
        segments={DEMO_SEGMENTS}
      />

      <LoopBar
        end={activeSegment.end}
        onRepeatsChange={setRepeats}
        onRestart={() => setPlaying(false)}
        onSpeedChange={setSpeed}
        onTogglePlay={handleTogglePlay}
        playing={playing}
        repeats={repeats}
        speed={speed}
        start={activeSegment.start}
      />

      <Recorder
        elapsed={elapsed}
        hasTake={hasTake}
        onToggleRecord={handleToggleRecord}
        recording={recording}
      />

      <p className="px-1 text-center text-[0.55rem] font-extrabold tracking-[0.14em] text-muted-foreground uppercase">
        UI preview · demo video · drill engine next
      </p>
    </main>
  );
}
