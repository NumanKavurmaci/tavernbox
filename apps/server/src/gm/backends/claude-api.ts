import Anthropic from '@anthropic-ai/sdk';
import { toolLoop } from './loop.ts';

/** Claude through the Messages API with an API key. */
export const claudeApi = toolLoop(({ system, prompt, settings, signal }, gameTools) => {
  const client = new Anthropic({ apiKey: settings.apiKey! });
  const tools: Anthropic.Tool[] = gameTools.map(({ name, description, parameters }) => ({
    name,
    description,
    input_schema: parameters as Anthropic.Tool.InputSchema,
  }));
  // The told part of the log is the same next turn but for what is added, so it is kept for as long as the system prompt.
  const told: Anthropic.TextBlockParam[] = prompt.told.map((text, index) => ({
    type: 'text',
    text,
    ...(index === prompt.told.length - 1 ? { cache_control: { type: 'ephemeral', ttl: '1h' } } : {}),
  }));
  const messages: Anthropic.MessageParam[] = [{ role: 'user', content: [...told, { type: 'text', text: prompt.now }] }];

  return async (results, onText) => {
    if (results.length > 0) {
      messages.push({
        role: 'user',
        content: results.map(({ call, text, isError }) => ({
          type: 'tool_result',
          tool_use_id: call.id,
          content: text,
          is_error: isError,
        })),
      });
    }
    const stream = client.messages.stream({
      model: settings.model,
      max_tokens: 16_000,
      output_config: { effort: settings.effort },
      // The tools and the system prompt stay the same between turns; an hour outlasts a long fight.
      system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral', ttl: '1h' } }],
      // The rest of the turn prompt is read again by each model call of the same turn.
      cache_control: { type: 'ephemeral' },
      tools,
      messages,
    }, { signal });
    let blocks = 0;
    stream.on('streamEvent', (event) => {
      if (event.type === 'content_block_start' && event.content_block.type === 'text') {
        if (blocks > 0) onText('\n\n');
        blocks += 1;
      }
    });
    stream.on('text', onText);
    const message = await stream.finalMessage();
    // Anything else (a refusal, a cut-off answer) can hold half a tool call, so nothing of it is run.
    if (message.stop_reason !== 'end_turn' && message.stop_reason !== 'tool_use') {
      throw new Error(`GM turn failed: Claude stopped with "${message.stop_reason}"`);
    }
    messages.push({ role: 'assistant', content: message.content });
    const { usage } = message;
    const cacheReadTokens = usage.cache_read_input_tokens ?? 0;
    const cacheWriteTokens = usage.cache_creation_input_tokens ?? 0;
    return {
      text: message.content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('\n\n'),
      calls: message.content.flatMap((block) =>
        block.type === 'tool_use' ? [{ id: block.id, name: block.name, args: block.input }] : [],
      ),
      usage: {
        inputTokens: usage.input_tokens + cacheReadTokens + cacheWriteTokens,
        cacheReadTokens,
        cacheWriteTokens,
        longCacheWriteTokens: usage.cache_creation?.ephemeral_1h_input_tokens ?? 0,
        outputTokens: usage.output_tokens,
      },
    };
  };
});
