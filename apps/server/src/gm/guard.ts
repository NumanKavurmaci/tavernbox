/**
 * The GM session must hold the game's own tools and nothing else. A Claude login
 * can bring account connectors (mail, drive, calendar) with it, and player text
 * must never reach a model that has those in front of it.
 */
export interface SessionSurface {
  tools: readonly string[];
  mcpServers: readonly string[];
}

/** Tools and MCP servers in the session that are not the game's own. */
export function foreignSurface(
  surface: SessionSurface,
  allowedTools: readonly string[],
  allowedServer: string,
): { tools: string[]; mcpServers: string[] } {
  const allowed = new Set(allowedTools);
  return {
    tools: surface.tools.filter((name) => !allowed.has(name)),
    mcpServers: surface.mcpServers.filter((name) => name !== allowedServer),
  };
}

export class GmSurfaceError extends Error {
  readonly tools: string[];
  readonly mcpServers: string[];

  constructor(foreign: { tools: string[]; mcpServers: string[] }) {
    const shown = foreign.tools.slice(0, 8).join(', ');
    const more = foreign.tools.length > 8 ? ` and ${foreign.tools.length - 8} more` : '';
    super(
      `GM session refused: it loaded ${foreign.tools.length} tool(s) and ${foreign.mcpServers.length} MCP server(s) that are not the game's own` +
        (foreign.tools.length ? ` (tools: ${shown}${more})` : '') +
        (foreign.mcpServers.length ? ` (servers: ${foreign.mcpServers.join(', ')})` : ''),
    );
    this.name = 'GmSurfaceError';
    this.tools = foreign.tools;
    this.mcpServers = foreign.mcpServers;
  }
}
