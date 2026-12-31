import type { OfficeSnapshot } from '../../src/mastra/office/protocol';

/** How long each workflow step stays on screen at least. Placeholder steps finish in milliseconds. */
export const MIN_STEP_MS = 3500;

/**
 * Shows quick runs at a speed you can follow. Nothing is dropped or invented: every state
 * from the server is shown in order, and only the ones where someone is working are held.
 */
export class Pacer {
  private readonly queue: OfficeSnapshot[] = [];
  private timer?: ReturnType<typeof setTimeout>;
  private step = '';

  constructor(private readonly show: (snapshot: OfficeSnapshot) => void) {}

  push(snapshot: OfficeSnapshot): void {
    this.queue.push(snapshot);
    if (!this.timer) this.next();
  }

  stop(): void {
    clearTimeout(this.timer);
    this.queue.length = 0;
  }

  private next(): void {
    this.timer = undefined;
    for (;;) {
      const snapshot = this.queue.shift();
      if (!snapshot) return;
      const step = activeStep(snapshot);
      const changed = step !== this.step;
      this.step = step;
      this.show(snapshot);
      if (step && changed) {
        this.timer = setTimeout(() => this.next(), MIN_STEP_MS);
        return;
      }
    }
  }
}

function activeStep(snapshot: OfficeSnapshot): string {
  return snapshot.apps
    .flatMap((app) => app.run?.stages.filter((stage) => stage.status === 'active').map((stage) => `${app.id}/${app.run?.id}/${stage.id}`) ?? [])
    .join();
}
