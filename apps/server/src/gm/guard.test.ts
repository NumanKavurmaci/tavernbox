import { describe, expect, it } from 'vitest';
import { GmSurfaceError, foreignSurface } from './guard.ts';

const GAME_TOOLS = ['mcp__game__ability_check', 'mcp__game__roll_dice'];

describe('GM session surface', () => {
  it('accepts a session that holds only the game tools', () => {
    const foreign = foreignSurface({ tools: GAME_TOOLS, mcpServers: ['game'] }, GAME_TOOLS, 'game');
    expect(foreign).toEqual({ tools: [], mcpServers: [] });
  });

  it('reports account connectors and built-in tools', () => {
    const foreign = foreignSurface(
      { tools: [...GAME_TOOLS, 'mcp__Gmail__send_message', 'Bash'], mcpServers: ['game', 'Gmail'] },
      GAME_TOOLS,
      'game',
    );
    expect(foreign.tools).toEqual(['mcp__Gmail__send_message', 'Bash']);
    expect(foreign.mcpServers).toEqual(['Gmail']);
    expect(new GmSurfaceError(foreign).message).toContain('mcp__Gmail__send_message');
  });
});
