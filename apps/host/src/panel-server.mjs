import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { Problem } from './problem.mjs';

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const FILES = new Set(['index.html', 'panel.css', 'panel.js', 'translate.mjs', 'en.json', 'tavernbox.svg', 'tavernbox.ico']);
const PAGE = new URL('../page/', import.meta.url);
const MAX_BODY = 64 * 1024;
export const PING = 'dnd-masasi-paneli';

async function readBody(request) {
  let text = '';
  for await (const chunk of request) {
    text += chunk;
    if (text.length > MAX_BODY) throw new Problem('İstek çok büyük');
  }
  return text ? JSON.parse(text) : {};
}

/**
 * Serves the panel to this computer only. It can start programs and holds keys,
 * so another website open in the browser must not reach it: the address has to
 * be the local one (no other name that points here), and every request carries
 * a token that only the panel's own page is given.
 */
export function createPanelServer(host, { port, onSeen, onLeft, onQuit }) {
  const token = randomBytes(32).toString('base64url');
  const names = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
  const allowed = (request) => {
    const given = Buffer.from(String(request.headers['x-panel-token'] ?? ''));
    const right = Buffer.from(token);
    return given.length === right.length && timingSafeEqual(given, right);
  };

  return createServer(async (request, response) => {
    const answer = (status, body, type = 'application/json; charset=utf-8') => {
      response.writeHead(status, {
        'content-type': type,
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
        'x-frame-options': 'DENY',
        'referrer-policy': 'no-referrer',
        'content-security-policy': "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      });
      response.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
    };
    try {
      if (!names.has(request.headers.host ?? '')) return answer(403, 'Yalnız bu bilgisayardan açılır.', 'text/plain; charset=utf-8');
      const { pathname } = new URL(request.url, `http://127.0.0.1:${port}`);
      if (request.method === 'GET' && pathname === '/ping') return answer(200, { panel: PING, root: host.project.root });
      if (request.method === 'GET' && !pathname.startsWith('/api/')) {
        const name = pathname === '/' ? 'index.html' : pathname.slice(1);
        if (!FILES.has(name)) return answer(404, 'Yok', 'text/plain; charset=utf-8');
        const file = readFileSync(new URL(name, PAGE));
        return answer(200, name === 'index.html' ? file.toString('utf8').replace('%TOKEN%', token) : file, TYPES[extname(name)]);
      }
      if (!allowed(request)) return answer(403, { title: 'Panel yenilendi', help: 'Sayfayı yenile.' });
      if (request.method === 'POST' && pathname === '/api/left') {
        answer(200, {});
        return onLeft();
      }
      onSeen();
      if (request.method === 'GET' && pathname === '/api/state') {
        void host.look();
        return answer(200, host.state());
      }
      if (request.method === 'POST' && pathname === '/api/upload') return answer(200, await host.upload(request));
      if (request.method === 'POST' && pathname === '/api/quit') {
        await host.act('close');
        answer(200, {});
        return onQuit();
      }
      const action = /^\/api\/do\/(\w+)$/.exec(pathname)?.[1];
      if (request.method === 'POST' && action) return answer(200, await host.act(action, await readBody(request)));
      return answer(404, { title: 'Bulunamadı', help: '' });
    } catch (error) {
      return answer(error instanceof Problem ? 409 : 500, Problem.from(error).toJSON());
    }
  });
}
