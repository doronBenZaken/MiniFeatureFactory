import type { ChatRequest, DecisionRequest, OfficeSnapshot } from '../../src/mastra/office/protocol';
import { Pacer } from './pace';

export type Connection = 'connecting' | 'live' | 'offline';

/** Where the office gets its state: the Mastra server, or the built-in sample. */
export interface OfficeSource {
  readonly sample: boolean;
  start(onSnapshot: (snapshot: OfficeSnapshot) => void, onConnection: (state: Connection) => void): () => void;
  chat(message: ChatRequest): Promise<void>;
  decide(decision: DecisionRequest): Promise<void>;
}

export class LiveSource implements OfficeSource {
  readonly sample = false;

  start(onSnapshot: (snapshot: OfficeSnapshot) => void, onConnection: (state: Connection) => void): () => void {
    const pacer = new Pacer(onSnapshot);
    const events = new EventSource('/office/events');
    events.onmessage = (event: MessageEvent<string>) => {
      onConnection('live');
      pacer.push(JSON.parse(event.data) as OfficeSnapshot);
    };
    // The browser gives up when the proxy answers with an error, so retry those ourselves.
    let retry: ReturnType<typeof setTimeout> | undefined;
    let inner = () => {};
    events.onerror = () => {
      onConnection('offline');
      if (events.readyState !== EventSource.CLOSED) return;
      retry = setTimeout(() => (inner = this.start(onSnapshot, onConnection)), 3000);
    };
    return () => {
      clearTimeout(retry);
      inner();
      events.close();
      pacer.stop();
    };
  }

  chat(message: ChatRequest): Promise<void> {
    return post('/office/chat', message);
  }

  decide(decision: DecisionRequest): Promise<void> {
    return post('/office/decision', decision);
  }
}

async function post(path: string, body: unknown): Promise<void> {
  const response = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error(`The factory server answered ${response.status}.`);
}
