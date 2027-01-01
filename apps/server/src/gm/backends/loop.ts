import { gmPrice } from './pricing.ts';
import { apiTools, type ApiTool, type ToolOutcome } from './tools.ts';
import { MAX_MODEL_CALLS, type GmBackend, type GmRequest, type GmUsage } from './types.ts';

export interface ToolCall {
  id: string;
  name: string;
  args: unknown;
  /** Asked right before the tool runs. An answer is why it may not, and the tool is left alone. */
  refuse?: () => Promise<string | undefined>;
}

export interface ToolResult extends ToolOutcome {
  call: ToolCall;
}

/** One answer of the model: text for the players, tool calls, or both. */
export interface ModelReply {
  text: string;
  calls: ToolCall[];
  usage: GmUsage;
}

/**
 * One turn's conversation with a provider. The first call sends the prompt and
 * gets no results; each later one sends the results of the tools just run.
 */
export type Conversation = (results: ToolResult[], onText: (text: string) => void) => Promise<ModelReply>;

/** Opens the conversation of a turn. All that differs between the plain APIs is in here. */
export type OpenConversation = (request: GmRequest, tools: ApiTool[]) => Conversation;

/** Parses tool arguments that arrive as JSON text. Broken JSON comes back to the model as invalid arguments. */
export function parseArgs(json: string): unknown {
  try {
    return JSON.parse(json || '{}');
  } catch {
    return json;
  }
}

/**
 * Builds a backend for an API that answers one call at a time: asks the model,
 * runs the game tools it calls and asks again until it narrates. The model is
 * given the game's tools and no others, and a call to any other name is refused.
 * `guard` may put a check of its own around the tools of each turn.
 */
export function toolLoop(open: OpenConversation, guard: (tools: ApiTool[], game: GmRequest['game']) => ApiTool[] = (tools) => tools): GmBackend {
  return async (request) => {
    const started = Date.now();
    const tools = guard(apiTools(request.game), request.game);
    const byName = new Map(tools.map((tool) => [tool.name, tool]));
    const ask = open(request, tools);
    const usage: Required<GmUsage> = { inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, longCacheWriteTokens: 0, outputTokens: 0 };
    const parts: string[] = [];
    let firstTokenMs: number | undefined;
    let results: ToolResult[] = [];

    for (let modelCalls = 1; modelCalls <= MAX_MODEL_CALLS; modelCalls += 1) {
      request.signal?.throwIfAborted();
      let startsPart = parts.length > 0;
      const reply = await ask(results, (text) => {
        if (!text) return;
        firstTokenMs ??= Date.now() - started;
        request.onText(startsPart ? `\n\n${text}` : text);
        startsPart = false;
      });
      request.trace?.usage(reply.usage);
      usage.inputTokens += reply.usage.inputTokens;
      usage.cacheReadTokens += reply.usage.cacheReadTokens;
      usage.cacheWriteTokens += reply.usage.cacheWriteTokens;
      usage.longCacheWriteTokens += reply.usage.longCacheWriteTokens ?? 0;
      usage.outputTokens += reply.usage.outputTokens;
      if (reply.text.trim()) parts.push(reply.text.trim());

      if (reply.calls.length === 0) {
        if (parts.length === 0) throw new Error('GM turn failed: the model returned no narration');
        return {
          ...usage,
          text: parts.join('\n\n'),
          durationMs: Date.now() - started,
          ...(firstTokenMs !== undefined ? { firstTokenMs } : {}),
          costUsd: gmPrice(request.settings, usage),
          modelCalls,
          sessionTools: tools.map((tool) => tool.name),
          sessionMcpServers: [],
        };
      }

      results = [];
      // One after the other: a later call may depend on what an earlier one changed.
      for (const call of reply.calls) {
        request.signal?.throwIfAborted();
        const tool = byName.get(call.name);
        const refusal = await call.refuse?.();
        request.signal?.throwIfAborted();
        const outcome =
          refusal !== undefined
            ? { text: refusal, isError: true }
            : tool
              ? await tool.run(call.args)
              : { text: `${call.name} is not a game tool. Use only the game tools.`, isError: true };
        request.trace?.tool({ name: call.name, args: call.args, ...outcome });
        results.push({ call, ...outcome });
      }
    }
    throw new Error(`GM turn failed: no narration after ${MAX_MODEL_CALLS} model calls`);
  };
}
