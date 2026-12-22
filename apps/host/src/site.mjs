import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { Problem } from './problem.mjs';

/**
 * The shared website (apps/web on Vercel), when the host uses one. Its addresses
 * stay the same while the tunnel's change, because its directory is told the
 * new one each time: game.app/games/numans-game always leads to this computer.
 */
export class Site {
  constructor(project, env) {
    this.env = env;
    this.keyFile = project.path('data/masa-anahtari.txt');
  }

  url() {
    return this.env.values().SITE_URL?.trim().replace(/\/+$/, '') || undefined;
  }

  /** Whether the site is this host's alone. Then having the link is enough to play there. */
  isOwn() {
    return this.env.values().SITE_OWN === '1';
  }

  /** Whether an invitation carries the table's code: only on a site shared with other hosts, where names can be guessed. */
  needsCode() {
    return this.url() !== undefined && !this.isOwn();
  }

  /** Proves that a table's name on the site belongs to this computer. */
  key() {
    if (!existsSync(this.keyFile)) {
      mkdirSync(dirname(this.keyFile), { recursive: true });
      writeFileSync(this.keyFile, `${randomBytes(32).toString('base64url')}\n`, { mode: 0o600 });
    }
    return readFileSync(this.keyFile, 'utf8').trim();
  }

  /** Remembers the site, and lets its pages talk to the game server. An empty address goes back to the tunnel's own. */
  choose(text, own) {
    let origin = null;
    if (text.trim()) {
      try {
        origin = new URL(text.includes('://') ? text.trim() : `https://${text.trim()}`).origin;
      } catch {
        throw new Problem('Site adresi okunamadı', 'Adresi tarayıcıda göründüğü gibi yaz.');
      }
    }
    const values = this.env.values();
    const others = (values.WEB_ORIGINS || 'http://localhost:5173').split(',').map((item) => item.trim()).filter((item) => item && item !== this.url() && item !== origin);
    this.env.change({ SITE_URL: origin, SITE_OWN: origin && own ? '1' : null, WEB_ORIGINS: [...others, ...(origin ? [origin] : [])].join(',') });
  }

  /** Tells the site where a table is now. */
  async publish(slug, server) {
    const answer = await fetch(`${this.url()}/api/where/${slug}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ server, key: this.key() }),
      signal: AbortSignal.timeout(15_000),
    }).catch((error) => {
      throw new Problem('Masa siteye bağlanamadı', 'Site adresini ve internet bağlantını kontrol et.', error.message);
    });
    if (answer.status === 409) throw new Problem('“{slug}” adı sitede başka birinin', 'Oyunda, partinin “Adres ve kod” bölümünden başka bir ad seç.', '', { slug });
    if (!answer.ok) throw new Problem('Masa siteye bağlanamadı', 'Site adresini kontrol et.', `${answer.status}`);
  }
}
