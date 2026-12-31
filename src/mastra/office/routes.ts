import type { Mastra } from '@mastra/core/mastra';
import { registerApiRoute } from '@mastra/core/server';
import { z } from 'zod';
import { AppName } from '../config';
import { Office } from './office';
import { ROLES, type OfficeSnapshot } from './protocol';

/**
 * The 3D office's own endpoints on the Mastra server (port 4111):
 *   GET  /office/events    the whole office as server-sent events, one snapshot per change
 *   POST /office/chat      a message to a team or to one agent
 *   POST /office/decision  approve, edit or reject a waiting spec
 */

const ChatBody = z.object({ app: AppName, to: z.enum(ROLES).optional(), text: z.string().trim().min(1).max(4000) });
const DecisionBody = z.object({
  app: AppName,
  runId: z.string().min(1),
  decision: z.enum(['approve', 'reject', 'edit']),
  notes: z.string().max(2000).optional(),
});

let office: Office | undefined;
async function getOffice(mastra: Mastra): Promise<Office> {
  office ??= new Office(mastra);
  await office.restore();
  return office;
}

function eventStream(office: Office, signal: AbortSignal): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  let stop = () => {};
  return new ReadableStream({
    start(controller) {
      const send = (snapshot: OfficeSnapshot) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(snapshot)}\n\n`));
      const unsubscribe = office.subscribe(send);
      const heartbeat = setInterval(() => controller.enqueue(encoder.encode(': still here\n\n')), 20_000);
      stop = () => {
        clearInterval(heartbeat);
        unsubscribe();
      };
      signal.addEventListener('abort', stop, { once: true });
      send(office.snapshot());
    },
    cancel: () => stop(),
  });
}

export const officeRoutes = [
  registerApiRoute('/office/events', {
    method: 'GET',
    handler: async (c) =>
      new Response(eventStream(await getOffice(c.get('mastra')), c.req.raw.signal), {
        headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' },
      }),
  }),
  registerApiRoute('/office/chat', {
    method: 'POST',
    handler: async (c) => {
      const body = ChatBody.safeParse(await c.req.json().catch(() => undefined));
      if (!body.success) return c.json({ error: z.prettifyError(body.error) }, 400);
      // The answer arrives over /office/events, so a long run does not hold this request open.
      void (await getOffice(c.get('mastra'))).chat(body.data);
      return c.json({ ok: true }, 202);
    },
  }),
  registerApiRoute('/office/decision', {
    method: 'POST',
    handler: async (c) => {
      const body = DecisionBody.safeParse(await c.req.json().catch(() => undefined));
      if (!body.success) return c.json({ error: z.prettifyError(body.error) }, 400);
      void (await getOffice(c.get('mastra'))).decide(body.data);
      return c.json({ ok: true }, 202);
    },
  }),
];
