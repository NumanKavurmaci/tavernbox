import { Resolver, lookup, resolveNs } from 'node:dns/promises';
import { get as getHttp } from 'node:http';
import { get as getHttps } from 'node:https';
import * as tls from 'node:tls';

const EVERY_MS = 3000;
/** How long an address that exists may stay silent before the host hears that something is wrong. */
const GIVE_UP_MS = 3 * 60_000;
/** Cloudflare mostly makes the name within ten seconds. When it has not by now, it can take it half an hour. */
const SLOW_MS = 45_000;
/** Without an answer from Cloudflare's own name servers, how long to leave every other DNS service unasked. */
const BLIND_MS = 40_000;
/** The other services remember a "no" for up to half an hour, so they are asked seldom. */
const ASK_AGAIN_MS = 60_000;

/** DNS services that answer over HTTPS, for networks that keep other DNS servers out. */
const OVER_HTTPS = ['https://1.1.1.1/dns-query', 'https://8.8.8.8/resolve'];

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Asks the domain's own name servers, which never remember an early "no such name". */
export async function ownServers(domain) {
  const names = (await resolveNs(domain)).slice(0, 3);
  const servers = await Promise.all(names.map((name) => lookup(name, { family: 4 })));
  const resolver = new Resolver({ timeout: 3000, tries: 1 });
  resolver.setServers(servers.map(({ address }) => address));
  await resolver.resolveSoa(domain);
  return async (host) => (await resolver.resolve4(host))[0];
}

/** Asks a DNS service over HTTPS. */
export async function overHttps(host, services = OVER_HTTPS) {
  for (const service of services) {
    try {
      const answer = await fetch(`${service}?name=${encodeURIComponent(host)}&type=A`, { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(5000) });
      const found = (await answer.json()).Answer?.find(({ type }) => type === 1)?.data;
      if (found) return found;
    } catch {
      // The next one may be reachable.
    }
  }
  return undefined;
}

/**
 * Finds a name that Tailscale is making public, as `newNames` does. This
 * computer is never asked, because Tailscale leads it to itself, past the
 * public way that friends take.
 */
export const lastingNames = (domain, options) => newNames(domain, { others: [overHttps], ...options });

const thisComputer = async (host) => (await lookup(host, { family: 4 })).address;

/** What a name server says when it has no such name, unlike when it does not answer at all. */
const NO_NAME = new Set(['ENOTFOUND', 'ENODATA']);
/** So many questions in a row have to stay unanswered before a name server that did answer counts as out of reach. */
const LOST_AFTER = 10;

/**
 * Finds the address of a name that is being made. It asks the name servers of
 * the domain itself: every other DNS service remembers an early "no such name"
 * for up to half an hour, also after the name exists, and friends may use the
 * same service. Only where the domain's own servers cannot be asked, it asks
 * the others: late, and seldom.
 */
export async function newNames(domain, { own = ownServers, others = [overHttps, thisComputer], blindMs = BLIND_MS, againMs = ASK_AGAIN_MS } = {}) {
  let next = Date.now() + blindMs;
  let direct;
  /** Questions the domain's own servers may still leave open. One that never answered has no credit. */
  let credit = 0;
  return async (host) => {
    try {
      direct ??= await own(domain);
      return await direct(host);
    } catch (error) {
      if (direct && NO_NAME.has(error.code)) credit = LOST_AFTER;
      else credit -= 1;
      if (credit > 0) return undefined;
    }
    if (Date.now() < next) return undefined;
    next = Date.now() + againMs;
    for (const other of others) {
      const address = await other(host).catch(() => undefined);
      if (address) return address;
    }
    return undefined;
  };
}

/** Certificates this computer trusts too: a virus scanner that reads HTTPS puts its own there, and browsers accept it. */
let trusted;
function certificates() {
  trusted ??= tls.getCACertificates ? [...new Set([...tls.getCACertificates('default'), ...tls.getCACertificates('system')])] : null;
  return trusted ?? undefined;
}

/**
 * What stands between the outside and the game server at this public address,
 * in a few words; undefined when it answers. It goes through `ip` without
 * asking DNS for the name.
 */
export function whatIsWrong(url, ip, timeoutMs = 8000) {
  return new Promise((resolve) => {
    const target = new URL('/health', url);
    const secure = target.protocol === 'https:';
    const pinned = (_host, options, done) => (options.all ? done(null, [{ address: ip, family: 4 }]) : done(null, ip, 4));
    const options = { lookup: pinned, agent: false, signal: AbortSignal.timeout(timeoutMs), ...(secure ? { ca: certificates() } : {}) };
    const call = (secure ? getHttps : getHttp)(target, options, (answer) => {
      let body = '';
      answer.setEncoding('utf8').on('data', (text) => (body = (body + text).slice(0, 4000)));
      answer.once('error', (error) => resolve(error.message));
      answer.once('end', () => {
        if (answer.statusCode !== 200) return resolve(`HTTP ${answer.statusCode} ${/error code: \d+/.exec(body)?.[0] ?? ''}`.trim());
        // A page that an internet provider shows in place of a blocked one is a 200 too.
        try {
          resolve(JSON.parse(body).ok === true ? undefined : 'another page answered');
        } catch {
          resolve('another page answered');
        }
      });
    });
    call.once('error', (error) => resolve(error.code ?? error.message));
  });
}

/**
 * Waits until the address works from the outside; false when it exists and
 * still does not work after a few minutes. For the name itself it waits as long
 * as it is wanted: a new address would only start the wait again. `slow` is
 * called once when the name takes long, `note` hears what is wrong each time
 * that changes.
 */
export async function becomesReachable(url, { find, wrongAt = whatIsWrong, wanted = () => true, note = () => {}, slow = () => {}, everyMs = EVERY_MS, giveUpMs = GIVE_UP_MS, slowMs = SLOW_MS }) {
  const { hostname } = new URL(url);
  const began = Date.now();
  let exists;
  let told = false;
  let last;
  while (wanted()) {
    const ip = await find(hostname);
    const wrong = ip ? await wrongAt(url, ip) : 'the name does not exist yet';
    if (!wrong) return wanted();
    if (wrong !== last) note(wrong);
    last = wrong;
    if (ip) {
      exists ??= Date.now();
      if (Date.now() - exists >= giveUpMs) return false;
    } else if (!told && Date.now() - began >= slowMs) {
      told = true;
      slow();
    }
    await pause(everyMs);
  }
  return false;
}
