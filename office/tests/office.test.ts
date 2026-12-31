import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OfficeSnapshot, StageStatus } from '../../src/mastra/office/protocol';
import { MIN_STEP_MS, Pacer } from '../src/pace';
import { SampleSource } from '../src/sample';
import { makePlan } from '../src/scene/plan';

describe('floor plan', () => {
  it.each([1, 3, 5, 9])('lets everyone walk between every desk, board and break spot with %i apps', (count) => {
    const plan = makePlan(Array.from({ length: count }, (_, i) => `app-${i}`));
    const lounge = plan.breaks[0]!;
    const places = plan.rooms.filter((room) => room.app).flatMap((room) => [...Object.values(room.desks), room.board]);
    for (const place of [...places, ...plan.breaks]) {
      const path = plan.grid.path(lounge, place);
      expect(path.at(-1)).toEqual({ x: place.x, z: place.z });
      // Everything but the last step, onto the seat itself, stays on open floor.
      for (const point of path.slice(0, -1)) expect(plan.grid.isFree(point)).toBe(true);
      const [beside, seat] = [path.at(-2)!, path.at(-1)!];
      expect(Math.hypot(beside.x - seat.x, beside.z - seat.z)).toBeLessThan(1.6);
    }
  });

  it('has a break spot for every member of the first five teams', () => {
    expect(makePlan(['a']).breaks.length).toBeGreaterThanOrEqual(30);
  });
});

describe('with a fake clock', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const at = (id: string, status: StageStatus): OfficeSnapshot => ({
    messages: [],
    apps: [{ id: 'todo', name: 'Todo', agents: [], run: { id: 'r', request: '', status: 'running', stages: [{ id, label: id, role: 'coder', status }] } }],
  });

  it('holds each quick step long enough to see, in order, and drops nothing', () => {
    const seen: string[] = [];
    const pacer = new Pacer((s) => seen.push(`${s.apps[0]!.run!.stages[0]!.id}:${s.apps[0]!.run!.stages[0]!.status}`));
    for (const id of ['spec', 'tests']) for (const status of ['active', 'done'] as const) pacer.push(at(id, status));
    expect(seen).toEqual(['spec:active']);
    vi.advanceTimersByTime(MIN_STEP_MS);
    expect(seen).toEqual(['spec:active', 'spec:done', 'tests:active']);
    vi.advanceTimersByTime(MIN_STEP_MS);
    expect(seen.at(-1)).toBe('tests:done');
  });

  it('runs a sample request from approval through to a finished run', async () => {
    let now!: OfficeSnapshot;
    const source = new SampleSource();
    const stop = source.start((s) => (now = s), () => {});
    const recipes = () => now.apps.find((app) => app.id === 'recipes')!;
    expect(recipes().run?.status).toBe('waiting');
    await source.decide({ app: 'recipes', runId: recipes().run!.id, decision: 'approve' });
    expect(recipes().agents.find((a) => a.role === 'ux')?.status).toBe('working');
    vi.advanceTimersByTime(90_000);
    expect(recipes().run?.status).toBe('done');
    expect(recipes().agents.every((a) => a.status === 'idle')).toBe(true);
    stop();
  });
});
