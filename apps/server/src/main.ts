import { buildApp } from './app.ts';
import { config } from './config.ts';
import { backupBeforeUpdate } from './update-backup.ts';
import { VERSION } from './version.ts';

/** Where friends reach the server from outside. The setup panel opens the tunnel, so it is the one that knows. */
let publicUrl: string | undefined;

// A version that opens the saves for the first time copies them before it touches them.
const backup = await backupBeforeUpdate(config.database, VERSION, config.backupFolder);

const app = await buildApp({
  database: config.database,
  // Not noted when the copy failed, so that the next start tries again.
  ...(backup.failed === undefined ? { version: VERSION } : {}),
  legacySavePath: config.legacySavePath,
  webOrigins: config.webOrigins,
  webDistPath: config.webDistPath,
  openTables: config.openTables,
  language: config.language,
  publicUrl: () => publicUrl,
  // The setup panel shows the host what the players cannot mend.
  onGm: (gm) => {
    if (process.connected) process.send?.({ gm });
  },
});

if (backup.file) app.log.info({ file: backup.file }, 'Backed up the saved games before this version opened them for the first time');
if (backup.failed !== undefined) app.log.error({ err: backup.failed }, 'The backup before the update failed');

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
