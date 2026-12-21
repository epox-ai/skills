import { z } from 'zod';

/**
 * A minimal client for the workspace MCP endpoint (`POST /api/mcp`, JSON-RPC 2.0, stateless).
 * The CLI calls the same tools an MCP host does, so every rule the server enforces (scopes, the
 * upload-terms gate, the dry-run → confirmToken spend gate, rate limits) applies unchanged.
 */

export const DEFAULT_BASE_URL = 'https://app.epox.ai';

const rpcResponseSchema = z.object({
  jsonrpc: z.literal('2.0'),
  result: z.unknown().optional(),
  error: z.object({ code: z.number(), message: z.string(), data: z.unknown().optional() }).optional(),
});

const toolResultSchema = z.object({
  content: z.array(z.object({ type: z.string(), text: z.string().optional() }).loose()),
  structuredContent: z.unknown().optional(),
});

/** Text results are `{ notice, data }` JSON (`mcpToolText` on the server). */
const textEnvelopeSchema = z.object({ data: z.unknown() });

export class EpoxApiError extends Error {
  readonly code: number | null;
  readonly data: unknown;
  constructor(message: string, code: number | null = null, data: unknown = undefined) {
    super(message);
    this.name = 'EpoxApiError';
    this.code = code;
    this.data = data;
  }
}

export interface EpoxClient {
  callTool(name: string, args: Record<string, unknown>): Promise<unknown>;
}

export interface ClientOptions {
  apiKey: string;
  baseUrl?: string;
  fetch?: typeof fetch;
}

export function createClient({ apiKey, baseUrl = DEFAULT_BASE_URL, fetch: fetchImpl = fetch }: ClientOptions): EpoxClient {
  const endpoint = `${baseUrl.replace(/\/+$/, '')}/api/mcp`;
  let nextId = 1;

  return {
    async callTool(name, args) {
      const response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: nextId++, method: 'tools/call', params: { name, arguments: args } }),
      });
      if (response.status === 401) {
        throw new EpoxApiError('Epox rejected this API key. Create one in Epox under Settings → API Keys, then run `epox login`.', 401);
      }
      if (response.status === 429) throw new EpoxApiError('Epox is rate-limiting this API key. Wait a minute and try again.', 429);
      const parsed = rpcResponseSchema.safeParse(await response.json().catch(() => null));
      if (!parsed.success) throw new EpoxApiError(`Unexpected answer from ${endpoint} (HTTP ${response.status}).`, response.status);
      const { error, result } = parsed.data;
      if (error) throw new EpoxApiError(error.message, error.code, error.data);

      const tool = toolResultSchema.parse(result);
      if (tool.structuredContent !== undefined) return tool.structuredContent;
      const text = tool.content.find((block) => block.type === 'text')?.text;
      if (!text) return null;
      return textEnvelopeSchema.parse(JSON.parse(text)).data;
    },
  };
}
