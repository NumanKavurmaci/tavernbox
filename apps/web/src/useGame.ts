import {
  PROTOCOL_VERSION,
  ServerMessageSchema,
  type CharacterBuild,
  type CharacterView,
  type ClientMessage,
  type CombatView,
  type GameEvent,
  type ScenarioView,
  type TableView,
} from '@dnd/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { StoredSession } from './account/session.ts';
import { currentLanguage, fromServer, switchLanguage, t } from './i18n.ts';
import { rollInFight, toPartyMembers } from './live/adapt.ts';
import type { AutomaticId, ConnectionStatus, EquipChange, GameView, LandedRoll, LevelUpChoices, PlayerCommand, RestChoices, RollRequest } from './model.ts';
import { sceneImage } from './scenes.ts';
import { toWebSocketUrl } from './serverUrl.ts';

const MAX_RETRY_MS = 15_000;
const ERROR_VISIBLE_MS = 7_000;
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
  party: CharacterView[];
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
  const [pendingRoll, setPendingRoll] = useState<{ request: RollRequest; deadline: number | null } | null>(null);
  /** Whose roll this player just made: a fight reports it only among its own events. */
  const rolledRef = useRef<RollRequest | null>(null);
  const [table, setTable] = useState<Table>(EMPTY_TABLE);
  const [myCharacterId, setMyCharacterId] = useState<string | null>(null);
  const [room, setRoom] = useState<TableView | null>(null);
  const [combat, setCombat] = useState<CombatView | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [scenario, setScenario] = useState<ScenarioView | null>(null);
  const socketRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    let stopped = false;
    let attempt = 0;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let socket: WebSocket | undefined;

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
            setMyCharacterId(message.characterId);
            if (message.characterId) storeCharacterId(partyId, message.characterId);
            setCombat(message.combat);
            setSuggestions(message.suggestions);
            setScenario(message.scenario);
            setPendingRoll(message.roll ? { request: message.roll, deadline: message.rollDeadline ?? null } : null);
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
                setLiveCheck(made);
              }
            }
            return;
          }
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
          case 'scenario':
            setScenario(message.scenario);
            return;
          case 'roll_request':
            setPendingRoll(message.request ? { request: message.request, deadline: message.deadline ?? null } : null);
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

      current.addEventListener('close', () => {
        if (stopped || socket !== current) return;
        setStatus('closed');
        setGmBusy(false);
        setDraft('');
        const wait = Math.min(1000 * 2 ** attempt, MAX_RETRY_MS);
        attempt += 1;
        retryTimer = setTimeout(connect, wait);
      });
    };

    connect();
    return () => {
      stopped = true;
      clearTimeout(retryTimer);
      socket?.close();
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
    socket.send(JSON.stringify(message));
    return true;
  }, []);

  const act = useCallback((text: string) => send({ type: 'action', text }), [send]);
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
  const claim = useCallback(
    (characterId: string | null) => {
      send({ type: 'claim', characterId });
    },
    [send],
  );
  const createCharacter = useCallback(
    (build: CharacterBuild) => {
      // The server hands a new character to a player who has none, so let go of the old one first.
      if (myCharacterId && !send({ type: 'claim', characterId: null })) return false;
      return send({ type: 'create_character', build });
    },
    [send, myCharacterId],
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
    (characterId: string, change: EquipChange) => {
      send({ type: 'equip', characterId, ...change });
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
    (id: string | null) => {
      send({ type: 'start_scenario', id });
    },
    [send],
  );
  const command = useCallback(
    (combatCommand: PlayerCommand) => {
      send({ type: 'command', command: combatCommand });
    },
    [send],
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
    partyName: room?.name ?? null,
    scenarioId: scenario?.id ?? null,
    scene: scenario ? `${scenario.title} · ${scenario.locationName}` : null,
    sceneImage: sceneImage(scenario?.scene),
    party,
    claim,
    createCharacter,
    partyFull: party.length >= MAX_PARTY,
    removeCharacter,
    levelUp,
    prepareSpells,
    chooseAfterRest,
    craft,
    equip,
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
