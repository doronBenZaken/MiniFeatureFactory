import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

/** One scripted reply: tool calls, or the final structured answer. */
export type Reply = { tools: { name: string; input: object }[] } | { answer: object };
export interface ClaudeRequest {
  model: string;
  system: { text: string }[];
  messages: { role: string; content: unknown }[];
  tools?: { name: string }[];
  output_config?: { format?: { schema: object } };
}
export type Role = 'product' | 'testing' | 'coder';

function roleOf(request: ClaudeRequest): Role {
  const system = JSON.stringify(request.system);
  if (system.includes('product manager')) return 'product';
  return system.includes('You write tests first') ? 'testing' : 'coder';
}

/**
 * A stand-in for the Claude API on localhost. The real agents, Mastra's model router and the real
 * file tools all run against it; only the model's replies are scripted, in order, per agent.
 */
export async function startFakeClaude() {
  let script: Record<Role, Reply[]> = { product: [], testing: [], coder: [] };
  let requests: Record<Role, ClaudeRequest[]> = { product: [], testing: [], coder: [] };
  const server = createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const request = JSON.parse(raw) as ClaudeRequest;
    const role = roleOf(request);
    const reply = script[role][requests[role].length];
    requests[role].push(request);
    if (!reply) {
      res.writeHead(400, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: `No reply left for ${role}` } }));
      return;
    }
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const send = (event: { type: string; [key: string]: unknown }) =>
      res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
    const usage = { input_tokens: 10, output_tokens: 20 };
    send({ type: 'message_start', message: { id: 'msg', type: 'message', role: 'assistant', model: request.model, content: [], stop_reason: null, usage } });
    const blocks =
      'answer' in reply
        ? [{ start: { type: 'text', text: '' }, delta: { type: 'text_delta', text: JSON.stringify(reply.answer) } }]
        : reply.tools.map(({ name, input }, i) => ({
            start: { type: 'tool_use', id: `toolu_${role}_${requests[role].length}_${i}`, name: `mastra_workspace_${name}`, input: {} },
            delta: { type: 'input_json_delta', partial_json: JSON.stringify(input) },
          }));
    blocks.forEach(({ start, delta }, index) => {
      send({ type: 'content_block_start', index, content_block: start });
      send({ type: 'content_block_delta', index, delta });
      send({ type: 'content_block_stop', index });
    });
    send({ type: 'message_delta', delta: { stop_reason: 'answer' in reply ? 'end_turn' : 'tool_use', stop_sequence: null }, usage });
    send({ type: 'message_stop' });
    res.end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  server.unref();
  return {
    url: `http://127.0.0.1:${port}/v1`,
    /** Loads the replies for one run and returns the requests it will receive. */
    play(next: Record<Role, Reply[]>) {
      script = next;
      requests = { product: [], testing: [], coder: [] };
      return requests;
    },
  };
}
