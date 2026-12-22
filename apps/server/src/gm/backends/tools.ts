import { z } from 'zod';
import type { Game } from '../../game.ts';
import { buildGmTools } from '../tools.ts';

/** A game tool in the form the plain APIs take: a JSON Schema and a function. */
export interface ApiTool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  run: (args: unknown) => Promise<ToolOutcome>;
}

export interface ToolOutcome {
  text: string;
  isError: boolean;
}

interface GameTool {
  name: string;
  description: string;
  inputSchema: z.ZodRawShape;
  handler: (args: never, extra: unknown) => Promise<{ content: Array<{ type: string; text?: string }>; isError?: boolean }>;
}

/** The same tools the Agent SDK gets, so a tool added in ../tools.ts works with every provider. */
export function apiTools(game: Game): ApiTool[] {
  return (buildGmTools(game) as unknown as GameTool[]).map((tool) => {
    const schema = z.object(tool.inputSchema);
    const { $schema: _, ...parameters } = z.toJSONSchema(schema, { io: 'input' }) as Record<string, unknown>;
    return {
      name: tool.name,
      description: tool.description,
      parameters,
      run: async (args) => {
        const parsed = schema.safeParse(args);
        if (!parsed.success) return { text: `Invalid arguments: ${z.prettifyError(parsed.error)}`, isError: true };
        const result = await tool.handler(parsed.data as never, {});
        return { text: result.content.map((part) => part.text ?? '').join('\n'), isError: result.isError === true };
      },
    };
  });
}
