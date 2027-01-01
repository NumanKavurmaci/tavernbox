import OpenAI from 'openai';
import { promptText } from '../prompt.ts';
import type { GmEffort } from '../settings.ts';
import { parseArgs, toolLoop } from './loop.ts';

type InputItem = OpenAI.Responses.ResponseInputItem;

interface Flavor {
  name: string;
  baseURL?: string;
  effort: (effort: GmEffort) => OpenAI.ReasoningEffort;
  /** The message that carries the system prompt, marked for the prompt cache where the provider supports marks. */
  system: (text: string) => InputItem;
}

/** OpenAI's Responses API, which xAI also speaks. The conversation is kept here and not stored by the provider. */
const responsesApi = (flavor: Flavor) =>
  toolLoop(({ system, prompt, settings, signal }, gameTools) => {
    const client = new OpenAI({ apiKey: settings.apiKey!, ...(flavor.baseURL ? { baseURL: flavor.baseURL } : {}) });
    const tools: OpenAI.Responses.FunctionTool[] = gameTools.map(({ name, description, parameters }) => ({
      type: 'function',
      name,
      description,
      parameters,
      // Strict mode would make every optional field required.
      strict: false,
    }));
    const input: InputItem[] = [flavor.system(system), { role: 'user', content: promptText(prompt) }];

    return async (results, onText) => {
      for (const { call, text, isError } of results) {
        input.push({ type: 'function_call_output', call_id: call.id, output: isError ? `ERROR: ${text}` : text });
      }
      const stream = await client.responses.create({
        model: settings.model,
        input,
        tools,
        reasoning: { effort: flavor.effort(settings.effort) },
        max_output_tokens: 25_000,
        store: false,
        include: ['reasoning.encrypted_content'],
        prompt_cache_key: 'dnd-game-master',
        stream: true,
      }, { signal });

      // Notes the model writes to itself between tool calls are not narration.
      const hidden = new Set<number>();
      let shown = 0;
      let response: OpenAI.Responses.Response | undefined;
      for await (const event of stream) {
        switch (event.type) {
          case 'response.output_item.added':
            if (event.item.type !== 'message') break;
            if (event.item.phase === 'commentary') hidden.add(event.output_index);
            else {
              if (shown > 0) onText('\n\n');
              shown += 1;
            }
            break;
          case 'response.output_text.delta':
            if (!hidden.has(event.output_index)) onText(event.delta);
            break;
          case 'response.completed':
          case 'response.incomplete':
          case 'response.failed':
            response = event.response;
            break;
          case 'error':
            throw new Error(`GM turn failed: ${flavor.name}: ${event.message}`);
        }
      }
      if (response?.status !== 'completed') {
        const why = response?.error?.message ?? response?.incomplete_details?.reason ?? 'the stream ended early';
        throw new Error(`GM turn failed: ${flavor.name}: ${why}`);
      }

      // The reasoning items go back too; the model needs them to go on after a tool call.
      input.push(...(response.output as InputItem[]));
      const text: string[] = [];
      const calls = [];
      for (const item of response.output) {
        if (item.type === 'function_call') calls.push({ id: item.call_id, name: item.name, args: parseArgs(item.arguments) });
        if (item.type !== 'message' || item.phase === 'commentary') continue;
        for (const part of item.content) {
          if (part.type === 'refusal') throw new Error(`GM turn failed: ${flavor.name} refused: ${part.refusal}`);
          text.push(part.text);
        }
      }
      const { usage } = response;
      return {
        text: text.join('\n\n'),
        calls,
        usage: {
          inputTokens: usage?.input_tokens ?? 0,
          cacheReadTokens: usage?.input_tokens_details?.cached_tokens ?? 0,
          // xAI has no cache write count.
          cacheWriteTokens: usage?.input_tokens_details?.cache_write_tokens ?? 0,
          outputTokens: usage?.output_tokens ?? 0,
        },
      };
    };
  });

export const openai = responsesApi({
  name: 'OpenAI',
  effort: (effort) => effort,
  system: (text) => ({
    role: 'developer',
    content: [{ type: 'input_text', text, prompt_cache_breakpoint: { mode: 'explicit' } }],
  }),
});

export const grok = responsesApi({
  name: 'xAI',
  baseURL: process.env.XAI_BASE_URL || 'https://api.grok.com/v1',
  effort: (effort) => (effort === 'max' ? 'xhigh' : effort),
  system: (text) => ({ role: 'system', content: text }),
});
