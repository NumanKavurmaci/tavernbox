import { Problem } from './problem.mjs';

/** Where LM Studio's server listens unless told otherwise. */
export const LM_STUDIO = 'http://127.0.0.1:1234/v1';
/** A model loaded with less room than this cannot hold the game; the same limit as in apps/server/src/gm/backends/local.ts. */
const LEAST_CONTEXT = 16_384;

/** The address of a local AI server as the game needs it, from however the host wrote it. */
export function localAddress(text = '') {
  const typed = text.trim();
  if (!typed) throw new Problem('Sunucu adresi gerekli', 'LM Studio aynı bilgisayardaysa adresi http://127.0.0.1:1234/v1 olur.');
  const full = /^[a-z]+:\/\//i.test(typed) ? typed : `http://${typed}`;
  const url = URL.canParse(full) ? new URL(full) : undefined;
  if (!url || !/^https?:$/.test(url.protocol)) throw new Problem('Sunucu adresi okunamadı', 'LM Studio’nun Developer sekmesinde yazan adresi olduğu gibi yapıştır.');
  const path = url.pathname.replace(/\/+$/, '');
  return `${url.origin}${path || '/v1'}`;
}

/**
 * Asks a local AI server which models it has. LM Studio tells more about them
 * than Ollama and llama.cpp, which only have a list of names.
 *
 * @returns {Promise<{ id: string, loaded: boolean, problem: 'tools' | 'context' | null }[]>}
 */
export async function listLocalModels(address, key) {
  const ask = async (url) => {
    const answer = await fetch(url, { headers: key ? { authorization: `Bearer ${key}` } : {}, signal: AbortSignal.timeout(8000) }).catch((error) => {
      throw new Problem('Yerel yapay zekâya ulaşılamadı', 'LM Studio’yu aç, Developer sekmesinden sunucuyu başlat ve adresi kontrol et.', `${url}: ${error.cause ?? error.message}`);
    });
    if (answer.status === 401 || answer.status === 403) throw new Problem('Yerel sunucu bir anahtar istiyor', 'Anahtarı aşağıdaki kutuya yapıştırıp yeniden dene.');
    return answer.ok ? await answer.json().catch(() => undefined) : undefined;
  };
  const known = (await ask(`${address.replace(/\/v1$/, '')}/api/v1/models`))?.models;
  if (Array.isArray(known)) {
    return known
      .filter(({ type }) => type === 'llm')
      .map(({ key: id, loaded_instances: loaded = [], max_context_length: most, capabilities }) => {
        const room = loaded[0]?.config?.context_length ?? most ?? LEAST_CONTEXT;
        return { id, loaded: loaded.length > 0, problem: capabilities?.trained_for_tool_use === false ? 'tools' : room < LEAST_CONTEXT ? 'context' : null };
      });
  }
  const names = (await ask(`${address}/models`))?.data;
  if (!Array.isArray(names)) throw new Problem('Bu adreste bir yapay zekâ sunucusu bulunamadı', 'LM Studio’nun Developer sekmesinde yazan adresi olduğu gibi yapıştır.');
  return names.map(({ id }) => ({ id, loaded: false, problem: null }));
}
