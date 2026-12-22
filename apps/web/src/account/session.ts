/** Who is signed in. */
export interface StoredSession {
  /** The server that gave the token, by its id. It is never sent to another one. */
  serverId: string;
  token: string;
  username: string;
}

const SESSION_KEY = 'dnd.session';
const RETURNING_KEY = 'dnd.returning';

export function readSession(serverId: string): StoredSession | null {
  try {
    const session = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null') as StoredSession | null;
    return session?.serverId === serverId ? session : null;
  } catch {
    return null;
  }
}

export function storeSession(session: StoredSession | null): void {
  try {
    if (session) {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      localStorage.setItem(RETURNING_KEY, '1');
    } else localStorage.removeItem(SESSION_KEY);
  } catch {
    // Private browsing: it lasts for this visit.
  }
}

/** Whether someone signed in on this browser before, so an invitation need not lead to registering again. */
export function hasSignedInBefore(): boolean {
  try {
    return localStorage.getItem(RETURNING_KEY) !== null;
  } catch {
    return false;
  }
}
