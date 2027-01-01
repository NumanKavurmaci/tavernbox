import type { AccountErrorCode, AccountHome, CharacterOfLeaver, Invite, PracticeOptions, PracticeSetup, Session, SignupInfo, TableDoor, TableSettings } from '@dnd/shared';
import { fromServer, t } from '../i18n.ts';

/** A refusal from the server, in words for the player. */
export class ApiError extends Error {
  constructor(
    readonly code: AccountErrorCode | 'unreachable',
    message: string,
  ) {
    super(message);
  }
}

/** What to tell the player about a request that failed. */
export const wentWrong = (problem: unknown): string =>
  problem instanceof ApiError ? problem.message : t('Beklenmeyen bir hata oldu. Yeniden dene.');

async function request<T>(serverUrl: string, path: string, options: { token?: string; method?: string; body?: object } = {}): Promise<T> {
  const { token, method = options.body ? 'POST' : 'GET', body } = options;
  let response: Response;
  try {
    response = await fetch(new URL(path, serverUrl), {
      method,
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new ApiError('unreachable', t('Sunucuya ulaşılamıyor. Ev sahibinin bilgisayarı kapalı ya da oyun sunucusu çalışmıyor olabilir.'));
  }
  const answer = (await response.json().catch(() => ({}))) as T & { code?: AccountErrorCode; error?: string };
  if (!response.ok) throw new ApiError(answer.code ?? 'invalid', answer.error ? fromServer(answer.error) : t('Sunucu isteği geri çevirdi.'));
  return answer;
}

export const signupInfo = (serverUrl: string) => request<SignupInfo>(serverUrl, '/api/auth/signup');

/** Whose table an address leads to. */
export const tableDoor = (serverUrl: string, slug: string) => request<TableDoor>(serverUrl, `/api/games/${slug}`);

export const login = (serverUrl: string, body: { username: string; password: string }) =>
  request<Session>(serverUrl, '/api/auth/login', { body });

export const register = (serverUrl: string, body: { username: string; password: string; game?: string; code?: string }) =>
  request<Session>(serverUrl, '/api/auth/register', { body });

/** What a signed-in player can ask for. */
export function accountApi(serverUrl: string, token: string) {
  const call = <T>(path: string, options: { method?: string; body?: object } = {}) => request<T>(serverUrl, path, { ...options, token });
  return {
    home: () => call<AccountHome>('/api/me'),
    logout: () => call('/api/auth/logout', { method: 'POST' }),
    practice: () => call<PracticeOptions>('/api/practice'),
    startPractice: (setup: PracticeSetup) => call('/api/practice', { body: setup }),
    createParty: (name: string, settings: TableSettings) => call<{ partyId: string; slug: string }>('/api/parties', { body: { name, settings } }),
    saveSettings: (partyId: string, settings: TableSettings) => call(`/api/parties/${partyId}/settings`, { body: settings }),
    joinParty: (game: string, code?: string) => call<{ partyId: string }>('/api/parties/join', { body: { game, code } }),
    setInvite: (partyId: string, invite: Invite) => call(`/api/parties/${partyId}/invite`, { body: invite }),
    deleteParty: (partyId: string) => call(`/api/parties/${partyId}`, { method: 'DELETE' }),
    /** Takes a player out of the party, or oneself. */
    removeMember: (partyId: string, username: string, character?: CharacterOfLeaver) =>
      call(`/api/parties/${partyId}/members/${encodeURIComponent(username)}${character ? `?character=${character}` : ''}`, { method: 'DELETE' }),
    /** Lets one who was taken out come back. */
    readmit: (partyId: string, username: string) => call(`/api/parties/${partyId}/removed/${encodeURIComponent(username)}`, { method: 'DELETE' }),
    bringCharacter: (partyId: string, characterId: string) => call(`/api/parties/${partyId}/characters/${characterId}`, { method: 'POST' }),
    deleteCharacter: (characterId: string) => call(`/api/characters/${characterId}`, { method: 'DELETE' }),
  };
}
