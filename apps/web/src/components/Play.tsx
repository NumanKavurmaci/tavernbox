import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { t, tx } from '../i18n.ts';
import { optionOf, type CastDraft } from '../casting.ts';
import type { ConnectionStatus, GameView } from '../model.ts';
import { battleOf } from '../battle/contract.ts';
import { useSounds } from '../useSounds.ts';
import { FightOpening } from '../battle/FightOpening.tsx';
import { AppearanceDialog, CalmDialog, SettingsTabs, type SettingsTab } from './Appearance.tsx';
import { MuteButton, SoundDialog } from './SoundSettings.tsx';
import { mayRejoin } from './Fallen.tsx';
import { Icon } from './Icon.tsx';
import { LevelUps } from './LevelUps.tsx';
import { LootCards } from './LootCards.tsx';
import { restoreWidths } from './Resizer.tsx';
import { PartyPanel } from './PartyPanel.tsx';
import { RestPrompt } from './RestPrompt.tsx';
import { Shop, ShopButton } from './Shop.tsx';
import { SidePanel, type TabId } from './SidePanel.tsx';
import { Story } from './Story.tsx';
import { TableSettingsDialog } from './TableSettings.tsx';
import { SeatHandover } from '../gm/SeatHandover.tsx';

// Character creation brings its own rule texts, so it loads only when someone opens it.
import { ShownPicture } from '../gm/ShownPicture.tsx';
const CreateCharacter = lazy(() => import('../creation/CreateCharacter.tsx'));
const PrepareSpells = lazy(() => import('../creation/PrepareSpells.tsx'));
// The battle map comes with its drawings, so it loads with the first fight.
const BattleScreen = lazy(() => import('../battle/BattleScreen.tsx'));
const Scenarios = lazy(() => import('./Scenarios.tsx'));
// Only the Game Master's browser loads the Game Master's screen.
const GmDesk = lazy(() => import('../gm/GmDesk.tsx').then((module) => ({ default: module.GmDesk })));
const GmNarrate = lazy(() => import('../gm/GmNarrate.tsx').then((module) => ({ default: module.GmNarrate })));

restoreWidths();

/** Wide enough for the side panel to stand next to a fight's map instead of over it: the same width as in battle.css. */
const DOCKED = '(min-width: 1181px) and (min-height: 521px)';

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
  /** The button that copies the table's invitation link, where there is a table to invite to. */
  invite?: ReactNode;
  /** What stands in place of the message box, at a table with no Game Master to write to. */
  composer?: ReactNode;
}) {
  const { game, name, serverLabel, serverUrl, onLeave, invite, composer } = props;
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
  useSounds(game);
  const typed = useRef('');
  const [cast, setCast] = useState<CastDraft | null>(null);
  const drafted = useMemo(() => ({ cast, setCast }), [cast]);
  const [settling, setSettling] = useState<SettingsTab | null>(null);
  const [sideOpen, setSideOpen] = useState(false);
  const [tab, setTab] = useState<TabId>('character');
  const [shopping, setShopping] = useState(false);
  const leaveShop = useCallback(() => setShopping(false), []);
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
  // A spell waits for the message only while its caster could still cast it, and never into a fight.
  const castGone = cast !== null && (game.combat !== null || cast.casterId !== me?.id || (!cast.declined && (me.casts ?? me.lacking) !== undefined && !optionOf(me.casts, cast)));
  useEffect(() => {
    if (castGone) setCast(null);
  }, [castGone]);
  const addCast = (added: CastDraft) => {
    setCast(added);
    closeSide();
    // Within the tap itself, or a phone keeps its keyboard down.
    document.getElementById('action')?.focus();
  };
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
  // A character that takes a dead one's place gets its experience, so its level-ups open one after another too.
  const [catchUp, setCatchUp] = useState<number | null>(null);
  const startRejoin =
    game.createCharacter && serverUrl && me?.dead && mayRejoin(game) && game.combat === null
      ? () => {
          setCatchUp(me.level);
          setCreating({ kind: 'new' });
        }
      : undefined;
  useEffect(() => {
    if (catchUp === null || creating || !me || me.dead) return;
    if (me.level >= catchUp) setCatchUp(null);
    else if (me.progress?.levelUpFields != null) setCreating({ kind: 'level', characterId: me.id });
  }, [catchUp, creating, me]);
  const goal = raising?.level ?? catchUp;
  // Levelling up is each player's own to do, so it is said here too: the button on the sheet alone was missed.
  const canRise = game.combat === null ? game.party.filter((member) => !member.dead && member.progress?.levelUpFields != null) : [];
  const iCanRise = me !== null && me.mine && canRise.includes(me);
  // The same fight stays the same object, so that the map can tell when it changed.
  const field = game.combat ?? game.fightOver?.combat ?? null;
  const battle = useMemo(() => battleOf(field), [field]);
  // A fight takes the screen: what was open beside the story would lie over the map.
  const fighting = game.combat !== null;
  const isGm = game.gm !== undefined;
  useEffect(() => {
    if (!fighting) return;
    // The Game Master's screen stays, where it does not cover the map.
    setSideOpen(isGm && window.matchMedia(DOCKED).matches);
    setShopping(false);
  }, [fighting, isGm]);
  const hasParty = game.party.length > 0;
  const unreachable = !game.everConnected && game.status === 'closed';
  const dropped = game.everConnected && game.status !== 'open';

  const chooseScenario = () => {
    setCreating(null);
    setWarnAbout(null);
    setChoosingScenario(true);
  };
  const settingsTabs = settling ? { tabs: <SettingsTabs open={settling} table={game.settings !== undefined} onOpen={setSettling} /> } : {};
  const fullScreen = !unreachable && serverUrl !== undefined && (choosingScenario || creating !== null);

  const gmComposer = game.gm ? (
    <Suspense fallback={null}>
      <GmNarrate game={game} gm={game.gm} typed={typed} />
    </Suspense>
  ) : (
    composer
  );
  const sidePanel = game.gm ? (
    <Suspense fallback={null}>
      <GmDesk game={game} gm={game.gm} open={sideOpen} onClose={closeSide} />
    </Suspense>
  ) : (
    <SidePanel
      game={game}
      me={me}
      open={sideOpen}
      selected={tab}
      onSelect={setTab}
      onClose={closeSide}
      serverUrl={serverUrl}
      {...(startLevelUp && me?.mine ? { onLevelUp: startLevelUp } : {})}
      {...(startPreparing && me?.mine ? { onPrepare: startPreparing } : {})}
      {...(game.command && game.combat === null ? { onAddCast: addCast } : {})}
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
                <span className="scene-name">{game.scene ?? t('Senaryo seç')}</span>
                {game.scene && <span className="scene-change">{t('Değiştir')}</span>}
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
              {game.gm ? t('GM ekranı') : me ? t('Karakter') : t('Zarlar')}
            </button>
            <MuteButton />
            {invite}
            <button type="button" className="ghost player-name" onClick={() => setSettling('look')} title={t('Ayarlar')}>
              <Icon name="gears" />
              <span>{t('Ayarlar')}</span>
            </button>
            {onLeave && (
              <button type="button" className="ghost player-name" onClick={onLeave} title={t('{name}: partilerine dön', { name })}>
                <Icon name="camping-tent" />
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
      <ShownPicture game={game} />
      {game.secretNotes?.map((note) => (
        <div key={note.id} className="notice notice-rise" role="status">
          <span>
            <strong>{t('{from} yalnız sana yazdı:', { from: note.from })}</strong> {note.text}
          </span>
          <button type="button" className="small" onClick={() => game.dismissNote?.(note.id)}>
            {t('Tamam')}
          </button>
        </div>
      ))}
      {game.keptNotes && game.keptNotes.length > 0 && (
        <details className="kept-notes">
          <summary>{t('GM’in yalnız sana yazdıkları ({count})', { count: game.keptNotes.length })}</summary>
          {game.keptNotes.map((note, index) => (
            <p key={index}>{note.text}</p>
          ))}
        </details>
      )}
      {game.notice && (
        <p className="notice notice-warn" role="status">
          {game.notice}
        </p>
      )}
      {!fullScreen && startLevelUp && canRise.length > 0 && (
        <div className="notice notice-rise" role="status">
          <span>
            {iCanRise
              ? t('{name} yeni seviyeye hazır.', { name: me.name })
              : t('Seviye atlamayı bekleyen: {names}.', { names: canRise.map((member) => member.name).join(', ') })}
          </span>
          {iCanRise && (
            <button type="button" className="small" onClick={() => startLevelUp(me.id)}>
              {t('Seviye atla')}
            </button>
          )}
        </div>
      )}
      <LootCards game={game} />
      <LevelUps game={game} />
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
              {...(goal !== null ? { goal } : {})}
              onClose={() => {
                setCatchUp(null);
                backToWarning();
              }}
            />
          )}
        </Suspense>
      ) : battle && field ? (
        <Suspense fallback={<main className="cc"><p className="hint">{t('Yükleniyor…')}</p></main>}>
          <BattleScreen game={game} combat={field} battle={battle} side={sidePanel} {...(serverUrl && !game.gm && game.act ? { onTruce: () => game.act?.(t('Düşmanların hepsi etkisiz kaldı. Dövüşü bitirelim mi?')) } : {})}>
            {/* The fight has the stage, so the story keeps to its own column without the combat panel. */}
            <Story game={{ ...game, combat: null }} typed={typed} drafted={drafted} name={name} fighting {...(gmComposer ? { composer: gmComposer } : {})} />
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
            typed={typed}
            drafted={drafted}
            name={name}
            onShop={() => setShopping(true)}
            {...(gmComposer ? { composer: gmComposer } : {})}
            {...(startCreating ? { onCreate: startCreating } : {})}
            {...(startRejoin ? { onRejoin: startRejoin } : {})}
            {...(canChooseScenario ? { onChooseScenario: chooseScenario } : {})}
          />
          {sidePanel}
        </main>
      )}

      {shopping && (
        <Shop
          game={game}
          onClose={leaveShop}
          onSell={() => {
            leaveShop();
            setTab('inventory');
            setSideOpen(true);
          }}
        />
      )}
      {settling === 'look' && <AppearanceDialog {...settingsTabs} onClose={() => setSettling(null)} />}
      {settling === 'sound' && <SoundDialog {...settingsTabs} onClose={() => setSettling(null)} />}
      {settling === 'calm' && <CalmDialog {...settingsTabs} onClose={() => setSettling(null)} />}
      {settling === 'table' && game.settings && (
        <TableSettingsDialog
          title={t('Masa ayarları')}
          view={game.settings}
          inFight={game.combat !== null}
          gmName={game.gmName ?? null}
          {...(game.saveSettings ? { onSave: game.saveSettings } : {})}
          {...(game.seatGm && !game.gm ? { seat: <SeatHandover game={game} /> } : {})}
          {...settingsTabs}
          onClose={() => setSettling(null)}
        />
      )}
      <RestPrompt game={game} />
      {game.fightOpening && <FightOpening foes={game.fightFoes ?? []} onClose={game.fightOpening} />}
    </div>
  );
}
