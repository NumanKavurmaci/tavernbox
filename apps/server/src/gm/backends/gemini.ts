import { GoogleGenAI, type Interactions } from '@google/genai';
import { promptText } from '../prompt.ts';
import type { GmEffort } from '../settings.ts';
import { parseArgs, toolLoop, type ToolCall } from './loop.ts';

const THINKING: Record<GmEffort, 'low' | 'medium' | 'high'> = {
  low: 'low',
  medium: 'medium',
  high: 'high',
  xhigh: 'high',
  max: 'high',
};

/**
 * Gemini through Google's Interactions API. Google keeps the conversation of a
 * turn between its model calls, which is the documented way to continue after a
 * tool call.
 */
export const gemini = toolLoop(({ system, prompt, settings, signal }, gameTools) => {
  const client = new GoogleGenAI({ apiKey: settings.apiKey! });
  const tools: Interactions.Tool[] = gameTools.map(({ name, description, parameters }) => ({
    type: 'function',
    name,
    description,
    parameters,
  }));
  let previous: string | undefined;

  return async (results, onText) => {
    const stream = await client.interactions.create({
      model: settings.model,
      system_instruction: system,
      tools,
      generation_config: { thinking_level: THINKING[settings.effort], max_output_tokens: 32_768 },
      ...(previous ? { previous_interaction_id: previous } : {}),
      input:
        results.length > 0
          ? results.map(({ call, text, isError }) => ({
              type: 'function_result' as const,
              call_id: call.id,
              name: call.name,
              result: [{ type: 'text' as const, text }],
              is_error: isError,
            }))
          : promptText(prompt),
      stream: true,
    }, { ...(signal ? { signal } : {}) });

    const text: string[] = [];
    const say = (part: string): void => {
      text.push(part);
      onText(part);
    };
    const open = new Map<number, { id: string; name: string; start: unknown; json: string }>();
    let done: Interactions.InteractionCompletedEvent['interaction'] | undefined;
    for await (const event of stream) {
      switch (event.event_type) {
        case 'interaction.created':
          previous = event.interaction.id;
          break;
        case 'step.start':
          if (event.step.type === 'function_call') {
            open.set(event.index, { id: event.step.id, name: event.step.name, start: event.step.arguments, json: '' });
          } else if (event.step.type === 'model_output') {
            if (text.length > 0) say('\n\n');
            for (const part of event.step.content ?? []) if (part.type === 'text') say(part.text);
          }
          break;
        case 'step.delta': {
          const { delta } = event;
          if (delta.type === 'text') say(delta.text);
          else if (delta.type === 'arguments_delta') {
            const call = open.get(event.index);
            if (call) call.json += delta.arguments ?? '';
          }
          break;
        }
        case 'interaction.completed':
          done = event.interaction;
          break;
        case 'error':
          throw new Error(`GM turn failed: Gemini: ${event.error?.message ?? 'unknown error'}`);
      }
    }
    if (done?.status !== 'completed' && done?.status !== 'requires_action') {
      throw new Error(`GM turn failed: Gemini: ${done?.status ?? 'the stream ended early'}`);
    }
    const { usage } = done;
    return {
      text: text.join(''),
      calls: [...open.values()].map(
        ({ id, name, start, json }): ToolCall => ({ id, name, args: json ? parseArgs(json) : (start ?? {}) }),
      ),
      usage: {
        inputTokens: usage?.total_input_tokens ?? 0,
        cacheReadTokens: usage?.total_cached_tokens ?? 0,
        cacheWriteTokens: 0,
        outputTokens: (usage?.total_output_tokens ?? 0) + (usage?.total_thought_tokens ?? 0),
      },
    };
  };
});
