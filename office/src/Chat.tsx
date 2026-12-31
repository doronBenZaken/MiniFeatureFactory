import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { ROLES, ROLE_NAMES, type AppState, type ChatMessage, type Role } from '../../src/mastra/office/protocol';
import { teamColor } from './scene/office-scene';
import type { OfficeSource } from './source';

interface Target {
  app: string;
  role?: Role;
}

interface Props {
  source: OfficeSource;
  apps: AppState[];
  messages: ChatMessage[];
  target: Target;
  onTarget: (target: Target) => void;
}

export function Chat({ source, apps, messages, target, onTarget }: Props) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const list = useRef<HTMLOListElement>(null);
  const app = apps.find((candidate) => candidate.id === target.app)!;
  const shown = messages.filter((message) => message.app === app.id);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [shown.length, app.id]);

  async function attempt(action: () => Promise<void>) {
    setError('');
    try {
      await action();
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      return false;
    }
  }

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    const message = text.trim();
    if (!message) return;
    if (await attempt(() => source.chat({ app: app.id, to: target.role, text: message }))) setText('');
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void submit();
  }

  return (
    <aside className="chat" aria-label="Chat">
      <div className="teams" role="tablist" aria-label="Team">
        {apps.map((each, index) => (
          <button type="button" role="tab" key={each.id} aria-selected={each.id === app.id} onClick={() => onTarget({ app: each.id })} style={{ '--team': teamColor(index) } as React.CSSProperties}>
            {each.name}
            {each.run?.status === 'waiting' && <em aria-label="needs you" />}
          </button>
        ))}
      </div>
      <ol ref={list}>
        {shown.length === 0 && (
          <li className="empty">
            {app.name}'s team is on a break. Describe a feature below and watch them walk to their desks.
          </li>
        )}
        {shown.map((message) => (
          <li key={message.id} className={message.from === 'you' ? 'you' : undefined}>
            {message.from !== 'you' && <b>{message.from === 'office' ? 'Office' : ROLE_NAMES[message.from]}</b>}
            {message.from === 'you' && message.to && <b>To {ROLE_NAMES[message.to]}</b>}
            <p>{message.text}</p>
            {message.spec && (
              <div className="spec">
                <strong>{message.spec.title}</strong>
                <ul>
                  {message.spec.criteria.map((criterion) => (
                    <li key={criterion}>{criterion}</li>
                  ))}
                </ul>
                {message.spec.decision ? (
                  <span>{{ approve: 'You approved this', reject: 'You rejected this', edit: 'You asked for changes' }[message.spec.decision]}</span>
                ) : (
                  <div>
                    {(['approve', 'reject'] as const).map((decision) => (
                      <button type="button" key={decision} onClick={() => void attempt(() => source.decide({ app: app.id, runId: message.spec!.runId, decision }))}>
                        {decision === 'approve' ? 'Approve' : 'Reject'}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </li>
        ))}
      </ol>
      <form onSubmit={(event) => void submit(event)}>
        <label>
          To
          <select id="chat-to" value={target.role ?? ''} onChange={(event) => onTarget({ app: app.id, role: (event.target.value || undefined) as Role | undefined })}>
            <option value="">the whole team</option>
            {ROLES.map((role) => (
              <option key={role} value={role}>
                {ROLE_NAMES[role]}
              </option>
            ))}
          </select>
        </label>
        <textarea
          id="chat-text"
          rows={2}
          value={text}
          aria-label="Message"
          placeholder={target.role ? `Ask ${ROLE_NAMES[target.role]} something` : 'Describe a feature, or ask how it is going'}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKeyDown}
        />
        <button type="submit" disabled={!text.trim()}>
          Send
        </button>
        {error && <p role="alert">{error}</p>}
      </form>
    </aside>
  );
}
