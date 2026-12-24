import {
  LEFT_TABLE,
  PROTOCOL_VERSION,
  ServerMessageSchema,
  type CharacterBuild,
  type ClientMessage,
  type CombatView,
  type GameEvent,
  type ScenarioView,
  type ShelvedScenarioView,
  type SeenCharacter,
  type ShopView,
  type TableSettings,
  type TableSettingsView,
  type TableView,
  type TimeView,
} from '@dnd/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { accountApi, wentWrong } from './account/api.ts';
import type { StoredSession } from './account/session.ts';
import { currentLanguage, fromServer, switchLanguage, t } from './i18n.ts';
import { rollInFight, toPartyMembers } from './live/adapt.ts';
import type { AutomaticId, ConnectionStatus, GameView, ItemChange, LandedRoll, LevelUpChoices, PlayerCommand, RestChoices, RollHelp, RollRequest, SpellCast } from './model.ts';
import { sceneImage } from './scenes.ts';
import { toWebSocketUrl } from './serverUrl.ts';

const MAX_RETRY_MS = 15_000;
const ERROR_VISIBLE_MS = 7_000;
/** How often a line that says nothing is asked whether it is alive, and how long it has to answer. */
const CHECK_EVERY_MS = 25_000;
const ANSWER_MS = 5_000;
/** A new line that has not brought the table by now will not. */
const OPENING_MS = 12_000;
/** The character this browser last played, for each party. */
const characterKey = (partyId: string) => `dnd.characterId.${partyId}`;

function storedCharacterId(partyId: string): string | null {
  try {
    return window.localStorage.getItem(characterKey(partyId));
  } catch {
    return null;
  }
}

function storeCharacterId(partyId: string, characterId: string | null): void {
  try {
    if (characterId) window.localStorage.setItem(characterKey(partyId), characterId);
    else window.localStorage.removeItem(characterKey(partyId));
  } catch {
    // Private browsing: the choice lasts for this page only.
  }
}

interface Table {
  party: SeenCharacter[];
  claims: Record<string, string>;
  owners: Record<string, string>;
}

/** The server will not seat this player here again: the session ended, or the party is not theirs. */
export interface SeatLoss {
  code: 'auth' | 'no-party';
  message: string;
}

/** The table is for one to four players; the server refuses a fifth character. */
const MAX_PARTY = 4;

const EMPTY_TABLE: Table = { party: [], claims: {}, owners: {} };

/**
 * Keeps one WebSocket to the game server open and mirrors what it reports.
 *
 * The server does not collect a round of actions from the party yet, so that
 * part of the view stays empty and the screens that need it hide.
 */
export function useGame(serverUrl: string, { token, username }: StoredSession, partyId: string, onSeatLost: (loss: SeatLoss) => void): GameView {
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [everConnected, setEverConnected] = useState(false);
  const [events, setEvents] = useState<GameEvent[]>([]);
  const [gmBusy, setGmBusy] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [liveCheck, setLiveCheck] = useState<LandedRoll | null>(null);
  const [pendingRoll, setPendingRoll] = useState<{ request: RollRequest; deadline: number | null; help: RollHelp[] } | null>(null);
  /** Whose roll this player just made: a fight reports it only among its own events. */
  const rolledRef = useRef<RollRequest | null>(null);
  const [table, setTable] = useState<Table>(EMPTY_TABLE);
  const [myCharacterId, setMyCharacterId] = useState<string | null>(null);
  const [room, setRoom] = useState<TableView | null>(null);
  const [settings, setSettings] = useState<TableSettingsView | null>(null);
  const [combat, setCombat] = useState<CombatView | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [shop, setShop] = useState<ShopView | null>(null);
  const [time, setTime] = useState<TimeView | null>(null);
  const [scenario, setScenario] = useState<ScenarioView | null>(null);
  const [shelved, setShelved] = useState<ShelvedScenarioView[]>([]);
  const socketRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    let stopped = false;
    let attempt = 0;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let socket: WebSocket | undefined;
    /** Runs out when the server does not answer a ping. */
    let silence: ReturnType<typeof setTimeout> | undefined;
    /** Gives up on the line without waiting for the browser to notice. */
    let drop = () => {};

    const connect = () => {
      setStatus('connecting');
      const current = new WebSocket(toWebSocketUrl(serverUrl));
      socket = current;
      socketRef.current = current;

      current.addEventListener('open', () => {
        const characterId = storedCharacterId(partyId);
        current.send(JSON.stringify({ type: 'hello', token, partyId, ...(characterId ? { characterId } : {}) } satisfies ClientMessage));
      });

      current.addEventListener('message', (incoming) => {
        // The last words of a line that was given up on.
        if (socket !== current) return;
        // Whatever arrives shows that the line is alive.
        clearTimeout(silence);
        silence = undefined;
        let message;
        try {
          message = ServerMessageSchema.parse(JSON.parse(String(incoming.data)));
        } catch {
          return;
        }
        switch (message.type) {
          case 'welcome':
            if (message.language && message.language !== currentLanguage()) return switchLanguage(message.language);
            attempt = 0;
            setStatus('open');
            setEverConnected(true);
            setEvents(message.history);
            setGmBusy(message.gmBusy);
            setDraft('');
            setTable({ party: message.party, claims: message.claims, owners: message.owners });
            setRoom(message.table);
            setSettings(message.settings ?? null);
            setMyCharacterId(message.characterId);
            if (message.characterId) storeCharacterId(partyId, message.characterId);
            setCombat(message.combat);
            setSuggestions(message.suggestions);
            setShop(message.shop ?? null);
            setTime(message.time ?? null);
            setScenario(message.scenario);
            setShelved(message.shelved ?? []);
            setPendingRoll(message.roll ? { request: message.roll, deadline: message.rollDeadline ?? null, help: message.rollHelp ?? [] } : null);
            setNotice(
              message.protocol === PROTOCOL_VERSION
                ? null
                : t('Sunucu ile arayüz farklı sürümde (sunucu {protocol}, arayüz {PROTOCOL_VERSION}). Bazı şeyler çalışmayabilir; ikisini de güncelle.', { protocol: message.protocol, PROTOCOL_VERSION }),
            );
            return;
          case 'event': {
            const event = message.event;
            setEvents((previous) =>
              previous.some((known) => known.seq === event.seq) ? previous : [...previous, event],
            );
            if (event.type === 'narration') setDraft('');
            if (event.type === 'ability_check' || event.type === 'saving_throw') setLiveCheck(event);
            if (event.type === 'combat' && rolledRef.current) {
              const made = rollInFight(event, rolledRef.current);
              if (made) {
                rolledRef.current = null;
                setLiveCheck({ ...made, inFight: true });
              }
            }
            return;
          }
          case 'pong':
            return;
          case 'party': {
            const { party, claims, owners, characterId } = message;
            setTable({ party, claims, owners });
            setMyCharacterId(characterId);
            storeCharacterId(partyId, characterId);
            return;
          }
          case 'table':
            setRoom(message.table);
            return;
          case 'combat':
            setCombat(message.combat);
            return;
          case 'settings':
            setSettings({ current: message.current, pending: message.pending });
            return;
          case 'time':
            setTime(message.time);
            return;
          case 'shop':
            setShop(message.shop);
            return;
          case 'scenario':
            setScenario(message.scenario);
            setShelved(message.shelved ?? []);
            return;
          case 'roll_request':
            setPendingRoll(message.request ? { request: message.request, deadline: message.deadline ?? null, help: message.help ?? [] } : null);
            return;
          case 'suggestions':
            setSuggestions(message.actions);
            return;
          case 'gm_status':
            setGmBusy(message.busy);
            setDraft('');
            return;
          case 'narration_delta':
            setDraft((previous) => previous + message.text);
            return;
          case 'error':
            if (message.code === 'auth' || message.code === 'no-party') {
              stopped = true;
              onSeatLost({ code: message.code, message: fromServer(message.message) });
              return;
            }
            setError(fromServer(message.message));
            return;
        }
      });

      const lost = () => {
        if (stopped || socket !== current) return;
        socket = undefined;
        clearTimeout(silence);
        silence = undefined;
        setStatus('closed');
        setGmBusy(false);
        setDraft('');
        const wait = Math.min(1000 * 2 ** attempt, MAX_RETRY_MS);
        attempt += 1;
        retryTimer = setTimeout(connect, wait);
      };
      current.addEventListener('close', lost);
      drop = () => {
        lost();
        current.close();
      };
      clearTimeout(silence);
      silence = setTimeout(drop, OPENING_MS);
    };

    const retryNow = () => {
      clearTimeout(retryTimer);
      attempt = 0;
      connect();
    };
    // A phone that slept, or a network that changed, can leave a line that looks open and carries nothing.
    const check = () => {
      if (stopped || document.visibilityState !== 'visible' || socket?.readyState !== WebSocket.OPEN || silence !== undefined) return;
      socket.send(JSON.stringify({ type: 'ping' } satisfies ClientMessage));
      silence = setTimeout(() => {
        drop();
        retryNow();
      }, ANSWER_MS);
    };
    const checking = setInterval(check, CHECK_EVERY_MS);
    // A phone that wakes up, or a network that is back, need not wait for the next try.
    const hurry = () => {
      if (stopped || document.visibilityState !== 'visible') return;
      if (!socket) retryNow();
      else check();
    };
    document.addEventListener('visibilitychange', hurry);
    window.addEventListener('online', hurry);

    connect();
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', hurry);
      window.removeEventListener('online', hurry);
      clearTimeout(retryTimer);
      clearTimeout(silence);
      clearInterval(checking);
      // The server keeps the seat of a player whose line drops; this one gets up from the table.
      socket?.close(1000, LEFT_TABLE);
    };
  }, [serverUrl, token, partyId, onSeatLost]);

  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(null), ERROR_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [error]);

  const send = useCallback((message: ClientMessage) => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      setError(t('Sunucuya bağlı değilsin.'));
      return false;
    }
    // What went wrong before is over; the same words coming back are news again.
    setError(null);
    socket.send(JSON.stringify(message));
    return true;
  }, []);

  const act = useCallback((text: string, cast?: SpellCast) => send({ type: 'action', text, ...(cast ? { cast } : {}) }), [send]);
  const roll = useCallback(
    (expression: string, reason?: string) => {
      send({ type: 'roll', expression, ...(reason ? { reason } : {}) });
    },
    [send],
  );
  const answerRoll = useCallback(
    (characterId: string, accept: boolean) => {
      const request = pendingRoll?.request;
      // A roll left as it was has been seen already.
      rolledRef.current = request && (accept || request.kind !== 'inspiration') ? request : null;
      send({ type: 'answer_roll', characterId, accept });
    },
    [send, pendingRoll],
  );
  const helpRoll = useCallback(
    ({ casterId, spell }: RollHelp) => {
      send({ type: 'help_roll', characterId: casterId, spell });
    },
    [send],
  );
  const claim = useCallback(
    (characterId: string | null) => {
      send({ type: 'claim', characterId });
    },
    [send],
  );
  const fallenId = table.party.find((view) => view.id === myCharacterId && view.dead)?.id;
  const createCharacter = useCallback(
    (build: CharacterBuild) => {
      // The server hands a new character to a player who has none, so let go of the old one first. A dead one gives up its place.
      if (myCharacterId && !fallenId && !send({ type: 'claim', characterId: null })) return false;
      return send({ type: 'create_character', build, ...(fallenId ? { replaces: fallenId } : {}) });
    },
    [send, myCharacterId, fallenId],
  );
  const removeCharacter = useCallback(
    (characterId: string) => {
      send({ type: 'remove_character', characterId });
    },
    [send],
  );
  const levelUp = useCallback(
    (characterId: string, choices: LevelUpChoices) => send({ type: 'level_up', characterId, choices }),
    [send],
  );
  const prepareSpells = useCallback(
    (characterId: string, spells: string[]) => send({ type: 'prepare_spells', characterId, spells }),
    [send],
  );
  const chooseAfterRest = useCallback(
    (characterId: string, choices: RestChoices) => {
      send({ type: 'rest_choice', characterId, choices });
    },
    [send],
  );
  const craft = useCallback(
    (characterId: string, item: string) => {
      send({ type: 'craft', characterId, item });
    },
    [send],
  );
  const equip = useCallback(
    (characterId: string, change: ItemChange) => {
      send({ type: 'equip', characterId, ...change });
    },
    [send],
  );
  const trade = useCallback(
    (kind: 'buy' | 'sell', characterId: string, item: string, count: number) => {
      send({ type: kind, characterId, item, count });
    },
    [send],
  );
  const attune = useCallback(
    (characterId: string, change: ItemChange) => {
      send({ type: 'attune', characterId, ...change });
    },
    [send],
  );
  const setAutomatic = useCallback(
    (characterId: string, id: AutomaticId, on: boolean) => {
      send({ type: 'settings', characterId, settings: id.startsWith('auto') ? { [id]: on } : { reactions: { [id]: on } } });
    },
    [send],
  );
  const raiseParty = useCallback(
    (scenarioId: string) => {
      send({ type: 'raise_party', scenarioId });
    },
    [send],
  );
  const startScenario = useCallback(
    (id: string | null, resume = false) => {
      send({ type: 'start_scenario', id, ...(resume ? { resume } : {}) });
    },
    [send],
  );
  const command = useCallback(
    (combatCommand: PlayerCommand) => {
      send({ type: 'command', command: combatCommand });
    },
    [send],
  );
  // The server tells the whole table what changed, this player included.
  const saveSettings = useCallback(
    (next: TableSettings) => accountApi(serverUrl, token).saveSettings(partyId, next).then(() => null, wentWrong),
    [serverUrl, token, partyId],
  );
  const dismissCheck = useCallback(() => setLiveCheck(null), []);

  const party = useMemo(
    () => toPartyMembers(table.party, { me: username, myCharacterId, claims: table.claims, owners: table.owners, members: room?.members ?? [] }, combat),
    [table, room, combat, myCharacterId, username],
  );
  const suggestionList = useMemo(
    () => suggestions.map((text, index) => ({ id: `${index}:${text}`, text })),
    [suggestions],
  );

  return {
    status,
    everConnected,
    mock: false,
    events,
    gmBusy,
    draft,
    error,
    notice,
    liveCheck,
    dismissCheck,
    rollRequest: pendingRoll?.request ?? null,
    rollDeadline: pendingRoll?.deadline ?? null,
    answerRoll,
    rollHelp: pendingRoll?.help ?? [],
    helpRoll,
    partyName: room?.name ?? null,
    ...(settings ? { settings } : {}),
    ...(settings && room?.founder === username ? { saveSettings } : {}),
    scenarioId: scenario?.id ?? null,
    shelved,
    ...(room && room.founder !== username ? { founder: room.founder } : {}),
    scene: scenario ? `${scenario.title} · ${scenario.locationName}` : null,
    sceneImage: sceneImage(scenario?.scene),
    ...(time ? { time } : {}),
    ...(scenario?.journal ? { journal: scenario.journal } : {}),
    party,
    claim,
    createCharacter,
    partyFull: party.length >= MAX_PARTY,
    removeCharacter,
    levelUp,
    prepareSpells,
    chooseAfterRest,
    craft,
    shop,
    trade,
    equip,
    attune,
    setAutomatic,
    raiseParty,
    startScenario,
    combat,
    command,
    suggestions: suggestionList,
    round: null,
    act,
    roll,
  };
}
