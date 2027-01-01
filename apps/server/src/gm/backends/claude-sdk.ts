import { createSdkMcpServer, query, tool } from '@anthropic-ai/claude-agent-sdk';
import type { Game } from '../../game.ts';
import { GmSurfaceError, foreignSurface } from '../guard.ts';
import { promptText } from '../prompt.ts';
import { GM_SERVER_NAME, buildGmTools, gmToolNames } from '../tools.ts';
import { MAX_MODEL_CALLS, type GmBackend } from './types.ts';

/** The game's tools as an MCP server, all of them always in the prompt. */
function createGmToolServer(game: Game, stopped: AbortSignal) {
  const tools = buildGmTools(game).map(({ name, description, inputSchema, handler }) => {
    // A call that was on its way when the table stopped the turn changes nothing any more.
    const run: typeof handler = async (args, extra) => (stopped.aborted ? { content: [{ type: 'text', text: 'The turn was stopped.' }], isError: true } : handler(args, extra));
    return tool(name, description, inputSchema, run, { alwaysLoad: true });
  });
  const expected = gmToolNames(game);
  if (tools.length !== expected.length || tools.some((entry, index) => `mcp__${GM_SERVER_NAME}__${entry.name}` !== expected[index])) {
    throw new Error('GM tool list and tool names are out of step');
  }
  return createSdkMcpServer({ name: GM_SERVER_NAME, version: '0.1.0', tools });
}

/**
 * Claude through the Agent SDK, on the Claude Code login of this computer.
 *
 * The session is locked to the game's own tools in three ways, because a Claude
 * login otherwise brings the account's connectors (mail, drive, calendar) along:
 * 1. `tools: []` switches Claude Code's built-in tools off and `strictMcpConfig`
 *    loads no MCP server except the one passed here.
 * 2. `canUseTool` refuses any call to a tool that is not a game tool.
 * 3. The tool list the session reports at start-up is checked; if it holds
 *    anything else the turn is aborted with a GmSurfaceError.
 */
export const claudeSdk: GmBackend = async ({ game, system, prompt, settings, onText, trace, signal }) => {
  const parts: string[] = [];
  let streamedText = false;
  let sessionTools: string[] = [];
  let sessionMcpServers: string[] = [];
  let surfaceError: GmSurfaceError | undefined;
  const abortController = new AbortController();
  signal?.throwIfAborted();
  signal?.addEventListener('abort', () => abortController.abort(signal.reason), { once: true });
  const toolNames = gmToolNames(game);
  const toolSet = new Set(toolNames);

  const stream = query({
    prompt: promptText(prompt),
    options: {
      systemPrompt: system,
      // Without a title the SDK makes an extra model call each turn to name the session.
      title: 'Game Master',
      model: settings.model,
      effort: settings.effort,
      // Always the login on this computer: a key in .env belongs to the claude-api provider.
      env: { ...process.env, ANTHROPIC_API_KEY: undefined },
      tools: [],
      mcpServers: { [GM_SERVER_NAME]: createGmToolServer(game, abortController.signal) },
      allowedTools: toolNames,
      strictMcpConfig: true,
      canUseTool: async (toolName) =>
        toolSet.has(toolName)
          ? { behavior: 'allow' }
          : { behavior: 'deny', message: `${toolName} is not a game tool. Use only the game tools.` },
      settingSources: [],
      abortController,
      persistSession: false,
      includePartialMessages: true,
      maxTurns: MAX_MODEL_CALLS,
    },
  });

  try {
    for await (const message of stream) {
      if (message.type === 'system' && message.subtype === 'init') {
        sessionTools = [...message.tools];
        // A server that failed or is switched off holds no tools; the rest count.
        sessionMcpServers = message.mcp_servers
          .filter((server) => server.status === 'connected' || server.status === 'pending')
          .map((server) => server.name);
        const foreign = foreignSurface(
          { tools: sessionTools, mcpServers: sessionMcpServers },
          toolNames,
          GM_SERVER_NAME,
        );
        if (foreign.tools.length > 0 || foreign.mcpServers.length > 0) {
          surfaceError = new GmSurfaceError(foreign);
          abortController.abort();
          throw surfaceError;
        }
      } else if (message.type === 'stream_event' && message.parent_tool_use_id === null) {
        const event = message.event;
        if (event.type === 'content_block_start' && event.content_block.type === 'text' && streamedText) {
          onText('\n\n');
        } else if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
          streamedText = true;
          onText(event.delta.text);
        } else if (event.type === 'message_start') {
          const { input_tokens, output_tokens: _begun, cache_read_input_tokens, cache_creation_input_tokens, cache_creation } = event.message.usage;
          const cacheReadTokens = cache_read_input_tokens ?? 0;
          const cacheWriteTokens = cache_creation_input_tokens ?? 0;
          trace?.usage({ inputTokens: input_tokens + cacheReadTokens + cacheWriteTokens, cacheReadTokens, cacheWriteTokens, longCacheWriteTokens: cache_creation?.ephemeral_1h_input_tokens ?? 0, outputTokens: 0 });
        } else if (event.type === 'message_delta') {
          trace?.usage({ inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: event.usage.output_tokens });
        }
      } else if (message.type === 'assistant' && message.parent_tool_use_id === null) {
        for (const block of message.message.content) {
          if (block.type === 'text' && block.text.trim()) parts.push(block.text.trim());
        }
      } else if (message.type === 'result') {
        if (message.subtype !== 'success' || message.is_error) {
          const detail = message.subtype === 'success' ? message.result : message.subtype;
          throw new Error(`GM turn failed: ${detail}`);
        }
        return {
          text: parts.join('\n\n') || message.result,
          durationMs: message.duration_ms,
          ...(message.ttft_ms !== undefined ? { firstTokenMs: message.ttft_ms } : {}),
          costUsd: message.total_cost_usd,
          modelCalls: message.num_turns,
          inputTokens:
            message.usage.input_tokens +
            message.usage.cache_read_input_tokens +
            message.usage.cache_creation_input_tokens,
          cacheReadTokens: message.usage.cache_read_input_tokens,
          cacheWriteTokens: message.usage.cache_creation_input_tokens,
          outputTokens: message.usage.output_tokens,
          sessionTools,
          sessionMcpServers,
        };
      }
    }
  } catch (error) {
    // An abort surfaces as the SDK's own error; report the reason for it instead.
    throw surfaceError ?? (signal?.aborted ? signal.reason : error);
  }
  throw new Error('GM turn ended without a result');
};
