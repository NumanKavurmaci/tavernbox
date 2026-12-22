import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { EnvFile } from './env-file.mjs';
import { inviteLink } from './host.mjs';
import { Site } from './site.mjs';

const folder = mkdtempSync(join(tmpdir(), 'dnd-site-'));
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(folder, { recursive: true, force: true });
});

it('puts the code in an invitation only on a site shared with other hosts', () => {
  for (const name of ['SITE_URL', 'SITE_OWN', 'WEB_ORIGINS']) vi.stubEnv(name, undefined);
  const site = new Site({ path: (...parts: string[]) => join(folder, ...parts) }, new EnvFile(join(folder, '.env')));
  const link = () => inviteLink(site.url() ?? 'https://ejder-kule.trycloudflare.com', { slug: 'numans-game', signupCode: '1234' }, site.needsCode());
  expect(link()).toBe('https://ejder-kule.trycloudflare.com/games/numans-game');
  site.choose('game.app', false);
  expect(link()).toBe('https://game.app/games/numans-game?signup-code=1234');
  site.choose('game.app', true);
  expect(link()).toBe('https://game.app/games/numans-game');
  // Going back to the tunnel's own address forgets whose the site was.
  site.choose('', true);
  expect(site.isOwn()).toBe(false);
});
