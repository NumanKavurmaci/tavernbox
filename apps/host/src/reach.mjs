import { Resolver, lookup, resolveNs } from 'node:dns/promises';
import { get as getHttp } from 'node:http';
import { get as getHttps } from 'node:https';

const EVERY_MS = 3000;
const GIVE_UP_MS = 3 * 60_000;
/** Without Cloudflare's own name servers, how long to leave this computer's DNS unasked. */
const BLIND_MS = 60_000;

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Finds the address of a name that was made seconds ago. It asks the name
 * servers of the domain itself: this computer and its DNS service would
 * remember an early "no such name" for many minutes, also after it exists.
 */
export async function newNames(domain) {
  const resolver = new Resolver({ timeout: 3000, tries: 1 });
  try {
    const names = (await resolveNs(domain)).slice(0, 3);
    const servers = await Promise.all(names.map((name) => lookup(name, { family: 4 })));
    resolver.setServers(servers.map(({ address }) => address));
    await resolver.resolveSoa(domain);
  } catch {
    // Some networks let no other DNS service through.
    const since = Date.now();
    return async (host) => (Date.now() - since < BLIND_MS ? undefined : (await lookup(host, { family: 4 }).catch(() => undefined))?.address);
  }
  return async (host) => (await resolver.resolve4(host).catch(() => []))[0];
}

/** Whether the game server answers at this public address, reached through `ip` without asking DNS for the name. */
export function isHealthy(url, ip) {
  return new Promise((resolve) => {
    const target = new URL('/health', url);
    const get = target.protocol === 'https:' ? getHttps : getHttp;
    const pinned = (_host, options, done) => (options.all ? done(null, [{ address: ip, family: 4 }]) : done(null, ip, 4));
    const call = get(target, { lookup: pinned, agent: false, timeout: 5000 }, (answer) => {
      answer.resume();
      resolve(answer.statusCode === 200);
    });
    call.once('timeout', () => call.destroy());
    call.once('error', () => resolve(false));
    call.once('close', () => resolve(false));
  });
}

/** Waits until the address works from the outside; false when it still does not after a few minutes. */
export async function becomesReachable(url, { find, wanted = () => true, everyMs = EVERY_MS, giveUpMs = GIVE_UP_MS }) {
  const { hostname } = new URL(url);
  const end = Date.now() + giveUpMs;
  while (wanted() && Date.now() < end) {
    const ip = await find(hostname);
    if (ip && (await isHealthy(url, ip))) return true;
    await pause(everyMs);
  }
  return false;
}
