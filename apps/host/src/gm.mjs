import { spawn } from 'node:child_process';
import { Problem } from './problem.mjs';
import { listLocalModels, localAddress, LM_STUDIO } from './local-ai.mjs';
import { run } from './run.mjs';

const CLAUDE_MODELS = [
  { id: 'claude-sonnet-5-6', name: 'Claude Sonnet 5.6', note: 'önerilen' },
  { id: 'claude-opus-5-6', name: 'Claude Opus 5.6', note: 'daha pahalı' },
  { id: 'claude-fable-5-2', name: 'Claude Fable 5.2', note: 'en pahalı' },
  { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', note: 'en ucuz, anlatımı zayıf' },
];

/**
 * The Game Masters to choose from; the ids, the key names and the first model,
 * which plays when none is chosen, are those of apps/server/src/gm/settings.ts.
 */
export const GAME_MASTERS = {
  claude: { name: 'Claude', keyName: undefined, models: CLAUDE_MODELS },
  'claude-api': { name: 'Claude (API anahtarı)', keyName: 'ANTHROPIC_API_KEY', models: CLAUDE_MODELS },
  openai: {
    name: 'ChatGPT',
    keyName: 'OPENAI_API_KEY',
    models: [
      { id: 'gpt-6.2-sol', name: 'GPT-6.2 Sol', note: 'önerilen' },
      { id: 'gpt-6.3-astra', name: 'GPT-6.3 Astra', note: 'en pahalı' },
      { id: 'gpt-6.1-terra', name: 'GPT-6.1 Terra', note: 'daha ucuz' },
      { id: 'gpt-6-luna', name: 'GPT-6 Luna', note: 'en ucuz' },
    ],
  },
  gemini: { name: 'Gemini', keyName: 'GEMINI_API_KEY', models: [{ id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash', note: 'önerilen' }] },
  grok: {
    name: 'Grok',
    keyName: 'XAI_API_KEY',
    models: [
      { id: 'grok-4.7', name: 'Grok 4.7', note: 'önerilen' },
      { id: 'grok-4.3', name: 'Grok 4.3', note: 'daha ucuz' },
    ],
  },
  /** Its models are whatever the host has downloaded; without a chosen one, the loaded one plays. */
  local: { name: 'Yerel yapay zekâ', keyName: undefined, models: [] },
};

/** What the host can do about each reason for a turn that failed (apps/server/src/gm/trouble.ts). */
const TROUBLES = {
  'sign-in': 'Claude hesabına girişinin süresi dolmuş. Game Master bölümünden hesabını yeniden bağla.',
  key: 'API anahtarın kabul edilmedi. Game Master bölümünde “Değiştir”e basıp yeni bir anahtar gir.',
  credit: 'Hesabındaki bakiye ya da kota bitmiş. Sağlayıcının sitesinden bakiye ekle ya da başka bir Game Master seç.',
  limit: 'Kullanım sınırın dolmuş. Bir süre bekle ya da başka bir Game Master seç.',
  busy: 'Sağlayıcının sunucuları yoğun ya da arızalı. Sorun sende değil; birazdan yeniden deneyin.',
  model: 'Seçtiğin model bulunamadı ya da hesabına açık değil. Game Master bölümünden başka bir model seç.',
  refused: 'Yapay zekâ bu sahneyi anlatmayı kabul etmedi. Oyuncular ne yaptıklarını başka sözlerle yazsın.',
  network: 'Yapay zekâya ulaşılamadı. İnternet bağlantını kontrol et.',
  local: 'LM Studio’nun açık, modelinin yüklü ve sunucusunun çalışır olduğuna bak. Ne olduğu aşağıda yazıyor.',
  unknown: 'Oyuncular bir kez daha yazsın. Sürerse “Sorun bildir” ile bir dosya hazırlayıp gönder.',
};

const MODEL_NAME = /^[\w./:@+-]{1,200}$/;

/** A key as the host pasted it; undefined when the field was left empty. */
function readKey(text) {
  const typed = text?.trim() || undefined;
  if (typed && !/^[\x21-\x7e]{3,500}$/.test(typed)) throw new Problem('Anahtar okunamadı', 'Boşluk ya da eksik kısım kalmadan, olduğu gibi yapıştır.');
  return typed;
}

const SIGN_IN_MS = 5 * 60 * 1000;

/** The AI that runs the game, seen from the panel: which one, whether it can start, and choosing another. */
export class GameMaster {
  constructor(project, env) {
    this.project = project;
    this.env = env;
    /** Whether this computer is signed in to Claude; undefined until it was looked at. */
    this.signedIn = undefined;
  }

  /**
   * The Game Masters this copy of the game can have. Signing in with a Claude
   * subscription needs Claude Code, which the package for players does not hold:
   * Anthropic lets a program made for others use Claude with an API key only.
   */
  offered() {
    return Object.entries(GAME_MASTERS).filter(([id]) => id !== 'claude' || !this.project.isPackage());
  }

  chosen(values = this.env.values()) {
    const id = values.GM_PROVIDER?.trim().toLowerCase();
    if (this.offered().some(([offered]) => offered === id)) return id;
    return values.ANTHROPIC_API_KEY?.trim() || this.project.isPackage() ? 'claude-api' : 'claude';
  }

  /** Says which keys are stored, never what they are. */
  state() {
    const values = this.env.values();
    const id = this.chosen(values);
    const hasKey = (name) => Boolean(values[name]?.trim());
    const { name, keyName, models } = GAME_MASTERS[id];
    const model = values.GM_MODEL?.trim() || models[0]?.id || null;
    return {
      id,
      name,
      /** The model that plays; null is whichever one the local server has loaded. */
      model: id === 'local' && model === 'auto' ? null : model,
      // Whether LM Studio is running shows only when a turn is tried.
      ready: keyName ? hasKey(keyName) : id === 'local' || this.signedIn === true,
      signedIn: this.signedIn,
      options: this.offered().map(([optionId, option]) => ({
        id: optionId,
        name: option.name,
        models: option.models,
        needsKey: Boolean(option.keyName),
        hasKey: hasKey(option.keyName ?? (optionId === 'local' ? 'LOCAL_AI_KEY' : '')),
      })),
      localUrl: values.LOCAL_AI_URL?.trim() || LM_STUDIO,
    };
  }

  async checkSignIn() {
    const claude = this.project.claude();
    if (!claude) return;
    const result = await run(claude, ['auth', 'status'], { env: { ANTHROPIC_API_KEY: undefined }, timeoutMs: 20_000 }).catch(() => undefined);
    try {
      this.signedIn = JSON.parse(result?.stdout ?? '').loggedIn === true;
    } catch {
      this.signedIn = false;
    }
  }

  /** Opens Claude's own sign-in, which continues in the browser. Its window stays visible, because it may ask for a code. */
  signIn() {
    const claude = this.project.claude();
    if (!claude) throw new Problem('Önce masayı kur', 'Claude, oyunun parçalarıyla birlikte geliyor.');
    const env = { ...process.env, ANTHROPIC_API_KEY: undefined };
    const child =
      process.platform === 'win32'
        ? spawn('cmd.exe', ['/d', '/s', '/c', `"start "Claude" "${claude}" auth login"`], { env, windowsHide: true, windowsVerbatimArguments: true, stdio: 'ignore' })
        : spawn(claude, ['auth', 'login'], { env, stdio: 'ignore', detached: true });
    child.once('error', () => {});
    child.unref();
    void this.awaitSignIn();
  }

  /** Looks every few seconds whether the sign-in in the browser is done. */
  async awaitSignIn() {
    const until = (this.waitingUntil = Date.now() + SIGN_IN_MS);
    while (Date.now() < until && this.waitingUntil === until && !this.signedIn) {
      await new Promise((resolve) => setTimeout(resolve, 3000));
      await this.checkSignIn();
    }
  }

  /** Changes the Game Master. A key or a model left out stays as it is, a local server's address is always given. */
  choose({ id, key, model, url }) {
    const option = this.offered().find(([offered]) => offered === id)?.[1];
    if (!option) throw new Problem('Bu Game Master tanınmıyor');
    const typed = readKey(key);
    const name = model?.trim();
    if (name && !MODEL_NAME.test(name)) throw new Problem('Model adı okunamadı', 'Adı sağlayıcının yazdığı gibi, boşluksuz yaz.');
    if (option.keyName && !typed && !this.env.values()[option.keyName]?.trim()) throw new Problem('{name} için anahtar gerekli', 'Anahtarı kutuya yapıştırıp yeniden dene.', '', { name: option.name });
    this.env.change({
      GM_PROVIDER: id,
      // Without a name the server takes its default, which moves on when a better model comes out.
      // A model of the previous Game Master would stop the server at start-up.
      GM_MODEL: name && name !== option.models[0]?.id ? name : null,
      ...(typed && (option.keyName || id === 'local') ? { [option.keyName ?? 'LOCAL_AI_KEY']: typed } : {}),
      ...(id === 'local' ? { LOCAL_AI_URL: localAddress(url) } : {}),
    });
  }

  /** The models that a local server can play with, before the host settles on it. */
  localModels({ url, key }) {
    return listLocalModels(localAddress(url), readKey(key) ?? this.env.values().LOCAL_AI_KEY?.trim());
  }

  /** What the host is told when a turn in the game failed. The players got one sentence about it. */
  trouble({ kind, detail }) {
    return new Problem('{name} oyunda yanıt veremedi', Object.hasOwn(TROUBLES, kind) ? TROUBLES[kind] : TROUBLES.unknown, detail, { name: GAME_MASTERS[this.chosen()].name });
  }

  /** Plays one real turn that is not saved. */
  async rehearse() {
    const id = this.chosen();
    const result = await run(process.execPath, ['--import', 'tsx', 'src/scripts/gm-smoke.ts'], {
      cwd: this.project.path('apps/server'),
      // A local model may have to be read from the disk first.
      timeoutMs: id === 'local' ? 300_000 : 120_000,
    });
    if (result.code === 0) return { seconds: /Toplam süre: ([\d.]+) sn/.exec(result.stdout)?.[1] ?? null };
    const { keyName, name } = GAME_MASTERS[id];
    throw new Problem(
      '{name} yanıt vermedi',
      id === 'local'
        ? 'LM Studio’yu aç, modeli en az 32.000 bağlam uzunluğuyla yükle ve sunucusunu başlat.'
        : keyName
          ? 'Anahtarı ve hesabındaki bakiyeyi kontrol et.'
          : 'Claude hesabına girişini yenile. Kullanım sınırın dolmuşsa bir süre bekle.',
      result.stderr || result.stdout,
      { name },
    );
  }
}
