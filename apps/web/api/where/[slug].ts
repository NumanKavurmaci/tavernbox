/**
 * The directory of the shared website: which server the table /games/<slug> is on.
 *
 *   GET  /api/where/numans-game                    { "server": "https://…" }
 *   PUT  /api/where/numans-game  {"server","key"}  the host's setup panel, each time its address changes
 *
 * The first host to ask for a name gets it, with a key only its panel knows. A
 * name nobody has used for a while is free again. Game data never comes here.
 */
const KEEP_SECONDS = 180 * 24 * 60 * 60;
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const KEY = /^[A-Za-z0-9_-]{32,100}$/;
/** Only tunnel addresses, so that nobody turns a name into a link to some other website. */
const SERVER = /^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/;

interface Entry {
  server: string;
  keyHash: string;
}

declare const process: { env: Record<string, string | undefined> };

async function redis(...command: Array<string | number>): Promise<unknown> {
  const answer = await fetch(process.env.KV_REST_API_URL!, {
    method: 'POST',
    headers: { authorization: `Bearer ${process.env.KV_REST_API_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify(command),
  });
  if (!answer.ok) throw new Error(`Redis answered ${answer.status}`);
  return ((await answer.json()) as { result: unknown }).result;
}

const read = async (slug: string): Promise<Entry | null> => JSON.parse(((await redis('GET', `where:${slug}`)) as string | null) ?? 'null') as Entry | null;

async function hash(text: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

const say = (status: number, body: object) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const slugOf = (request: Request) => decodeURIComponent(new URL(request.url).pathname.split('/').at(-1) ?? '').toLowerCase();

export async function GET(request: Request): Promise<Response> {
  const slug = slugOf(request);
  const entry = SLUG.test(slug) && slug.length <= 40 ? await read(slug) : null;
  return entry ? say(200, { server: entry.server }) : say(404, { error: 'unknown' });
}

export async function PUT(request: Request): Promise<Response> {
  const slug = slugOf(request);
  const { server, key } = ((await request.json().catch(() => null)) ?? {}) as { server?: unknown; key?: unknown };
  if (!SLUG.test(slug) || slug.length < 3 || slug.length > 40 || typeof server !== 'string' || !SERVER.test(server) || typeof key !== 'string' || !KEY.test(key)) {
    return say(400, { error: 'invalid' });
  }
  const entry: Entry = { server, keyHash: await hash(key) };
  const value = JSON.stringify(entry);
  // NX: of two hosts asking for a new name at once, one gets it.
  if (await redis('SET', `where:${slug}`, value, 'NX', 'EX', KEEP_SECONDS)) return say(200, { ok: true });
  if ((await read(slug))?.keyHash !== entry.keyHash) return say(409, { error: 'taken' });
  await redis('SET', `where:${slug}`, value, 'EX', KEEP_SECONDS);
  return say(200, { ok: true });
}
