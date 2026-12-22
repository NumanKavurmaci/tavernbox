import { buildApp } from './app.ts';
import { config } from './config.ts';

/** Where friends reach the server from outside. The setup panel opens the tunnel, so it is the one that knows. */
let publicUrl: string | undefined;

const app = await buildApp({
  database: config.database,
  legacySavePath: config.legacySavePath,
  webOrigins: config.webOrigins,
  webDistPath: config.webDistPath,
  openTables: config.openTables,
  language: config.language,
  publicUrl: () => publicUrl,
});

// Closing the server stores what is still waiting to be saved.
let closing = false;
const close = () => {
  if (closing) return;
  closing = true;
  void app.close().finally(() => process.exit(0));
};
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, close);

// The setup panel (apps/host) starts the server as its child. Windows can only end a
// process, not ask it to finish, so the panel asks with a message; it going away counts too.
if (process.channel) {
  process.on('message', (message: 'shutdown' | { publicUrl: string | null }) => {
    if (message === 'shutdown') close();
    else publicUrl = message.publicUrl ?? undefined;
  });
  process.once('disconnect', close);
}

try {
  await app.listen({ host: config.host, port: config.port });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
