import type { Session } from '@dnd/shared';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AuthScreen } from './account/AuthScreen.tsx';
import { Lobby } from './account/Lobby.tsx';
import { readSession, storeSession, type StoredSession } from './account/session.ts';
import { TableGate } from './account/TableGate.tsx';
import { Play } from './components/Play.tsx';
import { RollPrompt } from './components/RollPrompt.tsx';
import { t } from './i18n.ts';
import type { GameView } from './model.ts';
import { useMockGame } from './mock/useMockGame.ts';
import { useRoute, type Route } from './route.ts';
import { findServer, isMockMode, isServerFromAddress, type GameServer } from './serverUrl.ts';
import { useGame, type SeatLoss } from './useGame.ts';
import { useFightOpening } from './useFightOpening.ts';
import { useHeldResult } from './useHeldResult.ts';
import { setPace } from './pace.ts';
import { useQuietDice } from './useQuietDice.ts';
import { usePacedFight } from './usePacedFight.ts';

export function App() {
  return useMemo(isMockMode, []) ? <MockGame /> : <LiveApp />;
}

/** Finds the server first; everything else happens on it. */
function LiveApp() {
  const { route, goTo, forgetCode } = useRoute();
  const [server, setServer] = useState<GameServer | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    let current = true;
    findServer(route.slug).then(
      // The same server as before must stay the same object: a table in play hangs on it.
      (found) => current && setServer((known) => (known?.url === found.url && known.id === found.id ? known : found)),
      (error: unknown) => current && setProblem((error as Error).message),
    );
    return () => {
      current = false;
    };
  }, [route.slug, tries]);

  if (server) return <OnServer key={server.id} server={server} route={route} goTo={goTo} forgetCode={forgetCode} />;
  return (
    <main className="gate">
      <div className="gate-card">
        <h1>Tavernbox</h1>
        {problem ? <p className="notice notice-warn">{problem}</p> : <p className="hint">{t('Masa aranıyor…')}</p>}
        {problem && (
          <button
            type="button"
            onClick={() => {
              setProblem(null);
              setTries((count) => count + 1);
            }}
          >
            {t('Yeniden dene')}
          </button>
        )}
      </div>
    </main>
  );
}

/** Signing in, then the player's parties, then the table of one of them. */
function OnServer(props: { server: GameServer; route: Route; goTo: (slug: string | null, signupCode?: string) => void; forgetCode: () => void }) {
  const { server, route, goTo, forgetCode } = props;
  const [session, setSession] = useState<StoredSession | null>(() => readSession(server.id));
  /** Why the player was sent back a screen. */
  const [notice, setNotice] = useState<string | null>(null);

  const play = useCallback(
    (slug: string | null, signupCode?: string) => {
      setNotice(null);
      goTo(slug, signupCode);
    },
    [goTo],
  );
  const signIn = ({ token, user }: Session) => {
    const next = { serverId: server.id, token, username: user.username };
    storeSession(next);
    setSession(next);
    setNotice(null);
  };
  /** The address stays, so signing in again leads back to the same table. */
  const signOut = useCallback((reason?: string) => {
    storeSession(null);
    setSession(null);
    setNotice(reason ?? null);
  }, []);
  const onSeatLost = useCallback(
    ({ code, message }: SeatLoss) => {
      if (code === 'auth') return signOut(message);
      goTo(null);
      setNotice(message);
    },
    [signOut, goTo],
  );

  const { slug, signupCode } = route;
  if (!session) {
    return (
      <AuthScreen
        key={slug}
        serverUrl={server.url}
        showServer={isServerFromAddress()}
        notice={notice}
        slug={slug}
        signupCode={signupCode}
        onSignedIn={signIn}
      />
    );
  }
  if (!slug) return <Lobby serverUrl={server.url} session={session} notice={notice} onPlay={play} onSignOut={signOut} />;
  return (
    <TableGate
      key={slug}
      serverUrl={server.url}
      session={session}
      slug={slug}
      signupCode={signupCode}
      onSeated={forgetCode}
      onSignOut={signOut}
      onLeave={() => play(null)}
    >
      {(partyId) => <LiveGame serverUrl={server.url} session={session} partyId={partyId} onSeatLost={onSeatLost} onLeave={() => play(null)} />}
    </TableGate>
  );
}

/** Has the hooks after it play as fast as the table wants. */
function useAtPace(game: GameView): GameView {
  setPace(game.settings);
  useEffect(() => () => setPace(undefined), []);
  return game;
}

function LiveGame(props: { serverUrl: string; session: StoredSession; partyId: string; onSeatLost: (loss: SeatLoss) => void; onLeave: () => void }) {
  const { serverUrl, session, partyId, onSeatLost, onLeave } = props;
  const game = usePacedFight(useFightOpening(useHeldResult(useQuietDice(useAtPace(useGame(serverUrl, session, partyId, onSeatLost))))));
  return (
    <>
      <Play game={game} name={session.username} serverLabel={serverUrl} serverUrl={serverUrl} onLeave={onLeave} />
      <RollPrompt game={game} />
    </>
  );
}

const MOCK_NAME = t('Oyuncu');

function MockGame() {
  const game = useHeldResult(useMockGame(MOCK_NAME));
  return (
    <>
      <Play game={game} name={MOCK_NAME} serverLabel={t('yok (deneme kipi)')} />
      <RollPrompt game={game} />
    </>
  );
}
