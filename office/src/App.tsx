import { useEffect, useMemo, useRef, useState } from 'react';
import type { AppState, OfficeSnapshot, Role } from '../../src/mastra/office/protocol';
import { Chat } from './Chat';
import { SampleSource } from './sample';
import { OfficeScene, teamColor, type View } from './scene/office-scene';
import { LiveSource, type Connection } from './source';

// A static copy of the page has no server behind it, so it opens on the sample.
const wantsSample = import.meta.env.VITE_SAMPLE === '1' || new URLSearchParams(location.search).has('sample');

function prefersEvening(): boolean {
  const theme = document.documentElement.dataset.theme;
  return theme ? theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
}

export function App() {
  const [sample, setSample] = useState(wantsSample);
  const source = useMemo(() => (sample ? new SampleSource() : new LiveSource()), [sample]);
  const [snapshot, setSnapshot] = useState<OfficeSnapshot>();
  const [connection, setConnection] = useState<Connection>('connecting');
  const [view, setView] = useState<View>('all');
  const [target, setTarget] = useState<{ app: string; role?: Role }>();
  const [evening, setEvening] = useState(prefersEvening);
  const [noWebGL, setNoWebGL] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const scene = useRef<OfficeScene>(null);

  useEffect(() => {
    try {
      scene.current = new OfficeScene(stage.current!, (app, role) => setTarget({ app, role }));
    } catch (error) {
      console.error(error);
      setNoWebGL(true);
    }
    return () => {
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  useEffect(() => source.start(setSnapshot, setConnection), [source]);
  useEffect(() => {
    if (snapshot) scene.current?.update(snapshot.apps);
  }, [snapshot]);
  useEffect(() => scene.current?.focus(view), [view]);
  useEffect(() => {
    scene.current?.setEvening(evening);
    document.documentElement.dataset.mood = evening ? 'evening' : 'day';
  }, [evening]);

  const apps = snapshot?.apps ?? [];
  const chatApp = target?.app ?? apps.find((app) => app.run?.status === 'waiting')?.id ?? apps[0]?.id;

  function look(next: View) {
    setView(next);
    if (apps.some((app) => app.id === next)) setTarget({ app: next });
  }

  return (
    <div className="page">
      <section className="office" aria-label="Office">
        <div className="stage" ref={stage} />
        {noWebGL && <p className="notice">This browser can't draw 3D. The chat still works.</p>}
        <header>
          <h1>Feature factory office</h1>
          <p>{sample ? 'Sample data, no AI is running' : connection === 'live' ? 'Live from your Mastra server' : 'Not connected'}</p>
        </header>
        <button type="button" className="mood" onClick={() => setEvening(!evening)}>
          {evening ? 'Day' : 'Evening'}
        </button>
        <nav aria-label="Rooms">
          <button type="button" aria-pressed={view === 'all'} onClick={() => look('all')}>
            Whole office
          </button>
          {apps.map((app, index) => (
            <button type="button" key={app.id} aria-pressed={view === app.id} onClick={() => look(app.id)}>
              <i style={{ background: teamColor(index) }} />
              {app.name}
              <small data-needs-you={app.run?.status === 'waiting' || undefined}>{summary(app)}</small>
            </button>
          ))}
          <button type="button" aria-pressed={view === 'lounge'} onClick={() => look('lounge')}>
            Dining and chill
          </button>
        </nav>
        {!sample && connection === 'offline' && (
          <div className="notice">
            <p>
              The factory server isn't answering. Start it with <code>pnpm office</code> and this page connects by itself.
            </p>
            <button type="button" onClick={() => setSample(true)}>
              Open the sample office
            </button>
          </div>
        )}
      </section>
      {snapshot && chatApp && (
        <Chat
          key={sample ? 'sample' : 'live'}
          source={source}
          apps={apps}
          messages={snapshot.messages}
          target={{ app: chatApp, role: target?.role }}
          onTarget={setTarget}
        />
      )}
    </div>
  );
}

function summary({ run, agents }: AppState): string {
  if (run?.status === 'waiting') return 'needs you';
  if (run?.status === 'running') return agents.find((agent) => agent.status === 'working')?.activity.toLowerCase() ?? 'starting';
  if (run?.status === 'failed') return 'stuck';
  return 'on a break';
}
