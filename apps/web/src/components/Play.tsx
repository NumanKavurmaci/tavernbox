import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { t, tx } from '../i18n.ts';
import type { ConnectionStatus, GameView } from '../model.ts';
import { battleOf } from '../battle/contract.ts';
import { DiceMoment } from './DiceMoment.tsx';
import { Icon } from './Icon.tsx';
import { PartyPanel } from './PartyPanel.tsx';
import { SidePanel } from './SidePanel.tsx';
import { Story } from './Story.tsx';

// Character creation brings its own rule texts, so it loads only when someone opens it.
const CreateCharacter = lazy(() => import('../creation/CreateCharacter.tsx'));
const PrepareSpells = lazy(() => import('../creation/PrepareSpells.tsx'));
// The battle map comes with its drawings, so it loads with the first fight.
const BattleScreen = lazy(() => import('../battle/BattleScreen.tsx'));
const Scenarios = lazy(() => import('./Scenarios.tsx'));

const PARTY_KEY = 'dnd.partyExpanded';

function readPartyExpanded(): boolean {
  try {
    return window.localStorage.getItem(PARTY_KEY) === '1';
  } catch {
    return false;
  }
}

const STATUS_LABELS: Record<ConnectionStatus, string> = {
  connecting: t('Bağlanıyor'),
  open: t('Bağlı'),
  closed: t('Bağlantı yok'),
};

export function Play(props: {
  game: GameView;
  name: string;
  serverLabel: string;
  /** Where the game server's own pages live; absent in the demo. */
  serverUrl?: string;
  /** Back to the player's parties; absent in the demo. */
  onLeave?: () => void;
}) {
  const { game, name, serverLabel, serverUrl, onLeave } = props;
  // One side screen at a time: a new character, a level-up or the prepared spells of one character.
  const [creating, setCreating] = useState<
    { kind: 'new' } | { kind: 'level'; characterId: string } | { kind: 'spells'; characterId: string } | null
  >(null);
  const stopCreating = useCallback(() => setCreating(null), []);
  const startCreating = game.createCharacter && serverUrl && !game.partyFull ? () => setCreating({ kind: 'new' }) : undefined;
  const startLevelUp = game.levelUp && serverUrl ? (characterId: string) => setCreating({ kind: 'level', characterId }) : undefined;
  const startPreparing =
    game.prepareSpells && serverUrl ? (characterId: string) => setCreating({ kind: 'spells', characterId }) : undefined;
  const [choosingScenario, setChoosingScenario] = useState(false);
  const stopChoosingScenario = useCallback(() => setChoosingScenario(false), []);
  const canChooseScenario = game.startScenario !== undefined && serverUrl !== undefined;
  const [sideOpen, setSideOpen] = useState(false);
  const closeSide = useCallback(() => setSideOpen(false), []);
  const [partyExpanded, setPartyExpanded] = useState(readPartyExpanded);
  const toggleParty = useCallback(() => {
    setPartyExpanded((expanded) => {
      try {
        window.localStorage.setItem(PARTY_KEY, expanded ? '0' : '1');
      } catch {
        // Private browsing: the choice lasts for this visit.
      }
      return !expanded;
    });
  }, []);
  const me = game.party.find((member) => member.isMe) ?? null;
  // A scenario above the party's level waits here while the level-ups up to it open one after another.
  const [raising, setRaising] = useState<{ scenarioId: string; level: number } | null>(null);
  const [warnAbout, setWarnAbout] = useState<string | null>(null);
  // Nobody can choose for a player who is away, so the others do not wait for their characters.
  const low = raising ? game.party.filter((member) => !member.dead && member.connected && member.level < raising.level) : [];
  const nextUp = low.find((member) => member.isMe || member.player === null);
  const nextReady = nextUp?.progress?.levelUpFields != null ? nextUp.id : null;
  const othersLow = low.length > 0 && !nextUp;
  const allUp = raising !== null && low.length === 0;
  const { startScenario } = game;
  const backToWarning = useCallback(() => {
    setCreating(null);
    if (raising) {
      setWarnAbout(raising.scenarioId);
      setChoosingScenario(true);
    }
    setRaising(null);
  }, [raising]);
  useEffect(() => {
    if (!raising || creating) return;
    if (nextReady) setCreating({ kind: 'level', characterId: nextReady });
    else if (othersLow || game.error) backToWarning();
    else if (allUp) {
      startScenario?.(raising.scenarioId);
      setRaising(null);
    }
  }, [raising, creating, nextReady, othersLow, allUp, game.error, startScenario, backToWarning]);
  // The same fight stays the same object, so that the map can tell when it changed.
  const battle = useMemo(() => battleOf(game.combat), [game.combat]);
  const hasParty = game.party.length > 0;
  const unreachable = !game.everConnected && game.status === 'closed';
  const dropped = game.everConnected && game.status !== 'open';
  // Other characters' checks pass by as a line in the story; only this player's own roll takes the stage.
  // Until the server says which character is ours, every check is shown.
  const ownCheck = game.liveCheck && (!me || game.liveCheck.characterId === me.id) ? game.liveCheck : null;

  const chooseScenario = () => {
    setCreating(null);
    setWarnAbout(null);
    setChoosingScenario(true);
  };
  const fullScreen = !unreachable && serverUrl !== undefined && (choosingScenario || creating !== null);

  const sidePanel = (
    <SidePanel
      game={game}
      me={me}
      open={sideOpen}
      onClose={closeSide}
      {...(startLevelUp && me?.mine ? { onLevelUp: startLevelUp } : {})}
      {...(startPreparing && me?.mine ? { onPrepare: startPreparing } : {})}
    />
  );

  return (
    <div className={`app${fullScreen ? ' app-full' : ''}`}>
      {/* The creation and scenario screens bring their own heading and need the height. */}
      {!fullScreen && (
        <header className="topbar">
          <div className="topbar-title">
            <h1>{game.partyName ?? 'Tavernbox'}</h1>
            {canChooseScenario ? (
              <button
                type="button"
                className="ghost small scene-button"
                title={t('Senaryoları göster')}
                onClick={chooseScenario}
              >
                {game.scene ?? t('Senaryo seç')}
              </button>
            ) : (
              game.scene && <span className="scene">{game.scene}</span>
            )}
          </div>
          <div className="topbar-right">
            <span className={`status status-${game.status}`} role="status">
              <span className="status-dot" aria-hidden="true" />
              <span className="status-text">{game.mock ? t('Deneme kipi') : STATUS_LABELS[game.status]}</span>
            </span>
            <button
              type="button"
              className={`ghost side-toggle${battle ? ' side-toggle-battle' : ''}`}
              aria-expanded={sideOpen}
              aria-controls="side-panel"
              onClick={() => setSideOpen((open) => !open)}
            >
              {me ? t('Karakter') : t('Zarlar')}
            </button>
            {onLeave && (
              <button type="button" className="ghost player-name" onClick={onLeave} title={t('{name}: partilerine dön', { name })}>
                <Icon name="adventurer" />
                <span>{t('Partilerim')}</span>
              </button>
            )}
          </div>
        </header>
      )}

      {game.mock && (
        <p className="notice">
          {t('Deneme kipi: sunucuya bağlı değilsin. Sahne, diğer oyuncular ve zarlar tarayıcıda canlandırılıyor.')}
        </p>
      )}
      {dropped && (
        <p className="notice notice-warn" role="status">
          {t('Bağlantı koptu. Yeniden bağlanmayı deniyorum; oyun kaldığı yerden sürecek.')}
        </p>
      )}
      {game.notice && (
        <p className="notice notice-warn" role="status">
          {game.notice}
        </p>
      )}
      {game.error && (
        <p className="toast" role="alert">
          {game.error}
        </p>
      )}

      {unreachable ? (
        <main className="unreachable">
          <div className="panel">
            <h2>{t('Sunucuya ulaşılamıyor')}</h2>
            <p>
              {t('Ev sahibinin bilgisayarı kapalı ya da oyun sunucusu çalışmıyor olabilir. Sayfayı kapatma; birkaç saniyede bir yeniden deniyorum.')}
            </p>
            <p className="hint">{tx('Denenen adres: {serverLabel}', { serverLabel: <code>{serverLabel}</code> })}</p>
          </div>
        </main>
      ) : choosingScenario && serverUrl ? (
        <Suspense fallback={<main className="cc"><p className="hint">{t('Yükleniyor…')}</p></main>}>
          <Scenarios
            serverUrl={serverUrl}
            game={game}
            {...(warnAbout ? { warnAbout } : {})}
            onRaise={(scenarioId, level) => {
              setRaising({ scenarioId, level });
              setChoosingScenario(false);
            }}
            onClose={stopChoosingScenario}
          />
        </Suspense>
      ) : creating && serverUrl ? (
        <Suspense fallback={<main className="cc"><p className="hint">{t('Yükleniyor…')}</p></main>}>
          {creating.kind === 'spells' ? (
            <PrepareSpells serverUrl={serverUrl} game={game} characterId={creating.characterId} onClose={stopCreating} />
          ) : (
            <CreateCharacter
              key={creating.kind === 'level' ? creating.characterId : 'new'}
              serverUrl={serverUrl}
              game={game}
              {...(creating.kind === 'level' ? { levelUpId: creating.characterId } : {})}
              onDone={stopCreating}
              {...(raising ? { goal: raising.level } : {})}
              onClose={backToWarning}
            />
          )}
        </Suspense>
      ) : battle && game.combat ? (
        <Suspense fallback={<main className="cc"><p className="hint">{t('Yükleniyor…')}</p></main>}>
          <BattleScreen game={game} combat={game.combat} battle={battle} side={sidePanel}>
            {/* The fight has the stage, so the story keeps to its own column without the combat panel. */}
            <Story game={{ ...game, combat: null }} name={name} />
          </BattleScreen>
        </Suspense>
      ) : (
        <main className={`layout${hasParty ? (partyExpanded ? ' layout-party layout-party-wide' : ' layout-party') : ''}`}>
          {hasParty && (
            <PartyPanel
              party={game.party}
              round={game.round}
              expanded={partyExpanded}
              onToggle={toggleParty}
              {...(game.removeCharacter && game.combat === null ? { onRemove: game.removeCharacter } : {})}
              {...(startCreating ? { onCreate: startCreating } : {})}
            />
          )}
          <Story
            game={game}
            name={name}
            {...(startCreating ? { onCreate: startCreating } : {})}
            {...(canChooseScenario ? { onChooseScenario: chooseScenario } : {})}
          />
          {sidePanel}
        </main>
      )}

      <DiceMoment check={ownCheck} onDone={game.dismissCheck} />
    </div>
  );
}
