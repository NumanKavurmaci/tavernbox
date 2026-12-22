/** The `local` provider's default: whichever model is loaded. */
export const ANY_LOCAL_MODEL = 'auto';

/**
 * Which AI runs the Game Master, read from the .env file. Whatever is chosen
 * gets the same prompt and the same game tools; dice and rules never leave the
 * rules engine.
 */
export const GM_PROVIDERS = {
  claude: {
    label: 'Claude (Agent SDK, bu bilgisayardaki Claude Code girişi)',
    keyName: undefined,
    defaultModel: 'claude-sonnet-5-6',
    modelPattern: /^claude-/,
  },
  'claude-api': {
    label: 'Claude (API anahtarı)',
    keyName: 'ANTHROPIC_API_KEY',
    defaultModel: 'claude-sonnet-5-6',
    modelPattern: /^claude-/,
  },
  openai: {
    label: 'ChatGPT (OpenAI API)',
    keyName: 'OPENAI_API_KEY',
    defaultModel: 'gpt-6.2-sol',
    modelPattern: /^(gpt-|o\d|chatgpt-)/,
  },
  gemini: {
    label: 'Gemini (Google API)',
    keyName: 'GEMINI_API_KEY',
    defaultModel: 'gemini-3.8-flash',
    modelPattern: /^gemini-/,
  },
  grok: {
    label: 'Grok (xAI API)',
    keyName: 'XAI_API_KEY',
    defaultModel: 'grok-4.7',
    modelPattern: /^grok-/,
  },
  local: {
    label: 'Yerel yapay zekâ (LM Studio)',
    keyName: undefined,
    defaultModel: ANY_LOCAL_MODEL,
    // Any name goes but those of another provider; OpenAI's open models are called gpt-oss.
    modelPattern: /^gpt-oss/,
  },
} as const;

export type GmProvider = keyof typeof GM_PROVIDERS;

const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;
export type GmEffort = (typeof EFFORTS)[number];

export interface GmSettings {
  provider: GmProvider;
  model: string;
  effort: GmEffort;
  /** Set for every provider except `claude`, which uses the Claude Code login, and `local`, where it is rarely needed. */
  apiKey?: string;
  /** Where the `local` AI answers, when it is not LM Studio's usual address. */
  baseUrl?: string;
}

type Env = Readonly<Record<string, string | undefined>>;

const read = (env: Env, name: string): string | undefined => env[name]?.trim() || undefined;

function provider(env: Env): GmProvider {
  const value = read(env, 'GM_PROVIDER')?.toLowerCase();
  // An ANTHROPIC_API_KEY alone has always been enough to move the GM onto the key.
  if (!value) return read(env, 'ANTHROPIC_API_KEY') ? 'claude-api' : 'claude';
  if (Object.hasOwn(GM_PROVIDERS, value)) return value as GmProvider;
  throw new Error(`.env: GM_PROVIDER şunlardan biri olmalı: ${Object.keys(GM_PROVIDERS).join(', ')}. Yazılan: "${value}"`);
}

function effort(env: Env): GmEffort {
  const value = read(env, 'GM_EFFORT');
  if (!value) return 'medium';
  if ((EFFORTS as readonly string[]).includes(value)) return value as GmEffort;
  throw new Error(`.env: GM_EFFORT şunlardan biri olmalı: ${EFFORTS.join(', ')}. Yazılan: "${value}"`);
}

function localServer(env: Env): Pick<GmSettings, 'apiKey' | 'baseUrl'> {
  const apiKey = read(env, 'LOCAL_AI_KEY');
  const baseUrl = read(env, 'LOCAL_AI_URL');
  if (baseUrl && !/^https?:\/\/[^\s/]/.test(baseUrl)) throw new Error(`.env: LOCAL_AI_URL http:// ile başlayan bir adres olmalı. Yazılan: "${baseUrl}"`);
  return { ...(apiKey ? { apiKey } : {}), ...(baseUrl ? { baseUrl } : {}) };
}

/** Reads and checks the GM settings, so a wrong one stops the server at start-up and not in the middle of a game. */
export function gmSettings(env: Env): GmSettings {
  const chosen = provider(env);
  const { defaultModel, modelPattern, keyName } = GM_PROVIDERS[chosen];
  const model = read(env, 'GM_MODEL') ?? defaultModel;
  // Easy to forget when switching providers: a model name left over from the last one.
  const owner = Object.values(GM_PROVIDERS).find((entry) => entry.modelPattern.test(model));
  if (owner && !modelPattern.test(model)) {
    throw new Error(`.env: GM_MODEL="${model}", GM_PROVIDER=${chosen} ile çalışmaz. GM_MODEL satırını sil (varsayılan: ${defaultModel}) ya da bu sağlayıcının bir modelini yaz.`);
  }
  const settings: GmSettings = { provider: chosen, model, effort: effort(env) };
  if (chosen === 'local') return { ...settings, ...localServer(env) };
  if (!keyName) return settings;
  const apiKey = read(env, keyName);
  if (!apiKey) throw new Error(`.env: GM_PROVIDER=${chosen} için ${keyName} gerekli.`);
  return { ...settings, apiKey };
}
