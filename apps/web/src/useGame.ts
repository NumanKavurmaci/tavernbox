import {
  LEFT_TABLE,
  PROTOCOL_VERSION,
  ServerMessageSchema,
  isAskedReaction,
  mayRule,
  type CharacterBuild,
  type ClientMessage,
  type CombatView,
  type GameEvent,
  type GmInboxItem,
  type GmMonster,
  type GmNote,
  type GmSearchKind,
  type ShownPicture,
  type GmScenario,
  type GmState,
  type ScenarioView,
  type ShelvedScenarioView,
  type SeenCharacter,
  type ShopView,
  type TableSettings,
  type TableSettingsView,
  type TableView,
  type TimeView,
  type RoundView,
} from '@dnd/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { accountApi, wentWrong } from './account/api.ts';
import type { StoredSession } from './account/session.ts';
import { currentLanguage, fromServer, switchLanguage, t } from './i18n.ts';
import { rollInFight, toPartyMembers } from './live/adapt.ts';
import type { AutomaticId, AutomaticUse, ConnectionStatus, GameView, GmDesk, GmFound, GmForm, GmResult, ItemChange, LandedRoll, LevelUpChoices, PlayerCommand, RestChoices, RollHelp, RollRequest, RoundStatus, SpellCast } from './model.ts';
import { sceneImage } from './scenes.ts';
import { toWebSocketUrl } from './serverUrl.ts';

const MAX_RETRY_MS = 15_000;
const ERROR_VISIBLE_MS = 7_000;
/** How often a line that says nothing is asked whether it is alive, and how long it has to answer. */
const CHECK_EVERY_MS = 25_000;
const ANSWER_MS = 5_000;
/** How long "the GM is writing" stays up after its last sign. */
const GM_WRITING_MS = 6_000;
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
 */
export function useGame(serverUrl: string, { token, username }: StoredSession, partyId: string, onSeatLost: (loss: SeatLoss) => void): GameView {
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [everConnected, setEverConnected] = useState(false);
  const [events, setEvents] = useState<GameEvent[]>([]);
  const [gmBusy, setGmBusy] = useState(false);
  const [gmWriting, setGmWriting] = useState(false);
  const writingTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [secretNotes, setSecretNotes] = useState<Array<{ id: number; from: string; text: string }>>([]);
  const [keptNotes, setKeptNotes] = useState<Array<{ from: string; text: string }>>([]);
  const dismissNote = useCallback((id: number) => setSecretNotes((known) => known.filter((note) => note.id !== id)), []);
  const [liveCheck, setLiveCheck] = useState<LandedRoll | null>(null);
  const [restAsked, setRestAsked] = useState<NonNullable<GameView['restAsked']> | null>(null);
  const [pendingRoll, setPendingRoll] = useState<{ request: RollRequest; deadline: number | null; help: RollHelp[] } | null>(null);
  /** Whose roll this player just made: a fight reports it only among its own events. */
  const rolledRef = useRef<RollRequest | null>(null);
  const [table, setTable] = useState<Table>(EMPTY_TABLE);
  const [myCharacterId, setMyCharacterId] = useState<string | null>(null);
  const [room, setRoom] = useState<TableView | null>(null);
  const [settings, setSettings] = useState<TableSettingsView | null>(null);
  const [combat, setCombat] = useState<CombatView | null>(null);
  const [round, setRound] = useState<RoundView | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [ownSuggestions, setOwnSuggestions] = useState(0);
  const [shop, setShop] = useState<ShopView | null>(null);
  const [time, setTime] = useState<TimeView | null>(null);
  const [scenario, setScenario] = useState<ScenarioView | null>(null);
  const [shelved, setShelved] = useState<ShelvedScenarioView[]>([]);
  const socketRef = useRef<WebSocket | null>(null);
  // What only the player in the Game Master's seat is sent.
  const [gmScenario, setGmScenario] = useState<GmScenario | null>(null);
  const [gmState, setGmState] = useState<GmState | null>(null);
  const [abilityRolls, setAbilityRolls] = useState<number[][]>([]);
  const [gmInbox, setGmInbox] = useState<GmInboxItem[]>([]);
  const [gmAnswered, setGmAnswered] = useState<GmInboxItem[]>([]);
  const [gmForms, setGmForms] = useState<GmForm[]>([]);
  /** The GM's actions the server has not answered yet, by the number they were sent with. */
  const [gmNotes, setGmNotes] = useState<GmNote[]>([]);
  const [shown, setShown] = useState<ShownPicture | null>(null);
  const [gmMonsters, setGmMonsters] = useState<GmMonster[]>([]);
  const gmSought = useRef(new Map<number, (found: GmFound) => void>());
  const gmAsked = useRef(new Map<number, (result: GmResult) => void>());
  const gmAsks = useRef(0);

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
            setOwnSuggestions(message.ownSuggestions ?? 0);
            setShop(message.shop ?? null);
            setTime(message.time ?? null);
            setScenario(message.scenario);
            setShelved(message.shelved ?? []);
            // A GM is told anew right after this; anyone else is told nothing.
            setGmScenario(null);
            setGmState(null);
            setGmInbox([]);
            setGmAnswered([]);
            setPendingRoll(message.roll ? { request: message.roll, deadline: message.rollDeadline ?? null, help: message.rollHelp ?? [] } : null);
            // A rest that waits is told of right after this, and so is a round.
            setRestAsked(null);
            setRound(null);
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
            if (event.type === 'narration') {
              setDraft('');
              setGmWriting(false);
            }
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
          case 'rest_asked':
            setRestAsked(message.rest ? { rest: message.rest, deadline: message.deadline ?? null } : null);
            return;
          case 'suggestions':
            setSuggestions(message.actions);
            setOwnSuggestions(message.own ?? 0);
            return;
          case 'round':
            setRound(message.round);
            return;
          case 'gm_status':
            setGmBusy(message.busy);
            setDraft('');
            return;
          case 'gm_writing':
            setGmWriting(true);
            clearTimeout(writingTimer.current);
            writingTimer.current = setTimeout(() => setGmWriting(false), GM_WRITING_MS);
            return;
          case 'gm_forms':
            setGmForms(message.forms);
            return;
          case 'gm_scenario':
            setGmScenario(message.scenario);
            return;
          case 'ability_rolls':
            setAbilityRolls(message.sets);
            return;
          case 'gm_state':
            setGmState(message.state);
            return;
          case 'secret_note':
            setSecretNotes((known) => [...known, { id: Date.now() + known.length, from: message.from, text: message.text }]);
            setKeptNotes((known) => [...known, { from: message.from, text: message.text }]);
            return;
          case 'secret_notes':
            setKeptNotes(message.notes);
            return;
          case 'gm_inbox':
            // What went off the list was answered: it stays to be looked up.
            setGmInbox((before) => {
              const gone = before.filter((item) => item.kind === 'action' && !message.inbox.some(({ id }) => id === item.id));
              if (gone.length > 0) setGmAnswered((known) => [...gone.reverse(), ...known.filter(({ id }) => !gone.some((item) => item.id === id))].slice(0, 20));
              return message.inbox;
            });
            return;
          case 'gm_notes':
            setGmNotes(message.notes);
            return;
          case 'gm_monsters':
            setGmMonsters(message.monsters);
            return;
          case 'shown':
            setShown(message.picture);
            return;
          case 'gm_found': {
            const { id, lines, more } = message;
            gmSought.current.get(id)?.({ lines, more });
            gmSought.current.delete(id);
            return;
          }
          case 'gm_result': {
            const { id, ok, text, warning, told } = message;
            // What the table was told comes first; what an AI GM would read of it stays at hand as the detail.
            gmAsked.current.get(id)?.({ ok, text: told ? told.map(fromServer).join('\n') : fromServer(text), ...(told ? { detail: fromServer(text) } : {}), ...(warning ? { warning } : {}) });
            gmAsked.current.delete(id);
            return;
          }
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
        // An action on its way is lost with the line.
        for (const answer of gmAsked.current.values()) answer({ ok: false, text: t('Bağlantı koptu. Yeniden dene.') });
        gmAsked.current.clear();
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
    // The browser knows before the line does.
    const offline = () => {
      if (!stopped && socket) drop();
    };
    window.addEventListener('offline', offline);

    connect();
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', hurry);
      window.removeEventListener('online', hurry);
      window.removeEventListener('offline', offline);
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
      // A roll left as it was has been seen already, and a Reaction is no roll of theirs.
      rolledRef.current = request && request.kind !== 'reaction' && (accept || request.kind !== 'inspiration') ? request : null;
      send({ type: 'answer_roll', characterId, accept, ...(request ? { askId: request.askId } : {}) });
    },
    [send, pendingRoll],
  );
  const rollerId = pendingRoll?.request.characterId;
  const helpRoll = useCallback(
    ({ casterId, spell }: RollHelp) => {
      send({ type: 'help_roll', characterId: casterId, spell, ...(rollerId ? { for: rollerId } : {}) });
    },
    [send, rollerId],
  );
  const chooseRest = useCallback((characterId: string, hitDice: number, slots: number[]) => send({ type: 'short_rest', characterId, hitDice, slots }), [send]);
  const claim = useCallback(
    (characterId: string | null) => {
      send({ type: 'claim', characterId });
    },
    [send],
  );
  const fallenId = table.party.find((view) => view.id === myCharacterId && view.dead)?.id;
  const rollAbilities = useCallback(() => send({ type: 'roll_abilities' }), [send]);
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
    (characterId: string, spells: string[], classId?: CharacterBuild['classId']) => send({ type: 'prepare_spells', characterId, spells, ...(classId ? { classId } : {}) }),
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
  const copyScroll = useCallback(
    (characterId: string, item: string) => {
      send({ type: 'copy_scroll', characterId, item });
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
  const give = useCallback(
    (characterId: string, item: string, to: string, count: number) => {
      send({ type: 'give', characterId, item, to, count });
    },
    [send],
  );
  const giveGold = useCallback(
    (characterId: string, to: string | null, gp: number) => {
      send({ type: 'give_gold', characterId, to, gp });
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
    (characterId: string, id: AutomaticId, use: AutomaticUse) => {
      const on = use !== 'never';
      const ask = isAskedReaction(id) && on ? { ask: { [id]: use === 'ask' } } : {};
      send({ type: 'settings', characterId, settings: { ...(id.startsWith('auto') ? { [id]: on } : { reactions: { [id]: on } }), ...ask } });
    },
    [send],
  );
  const setEmptyHand = useCallback(
    (characterId: string, emptyHand: boolean) => {
      send({ type: 'settings', characterId, settings: { emptyHand } });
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
  const retract = useCallback(() => void send({ type: 'round', do: 'retract' }), [send]);
  const proceed = useCallback(() => void send({ type: 'round', do: 'proceed' }), [send]);
  const stopGm = useCallback(() => void send({ type: 'gm_stop' }), [send]);
  const roundStatus = useMemo((): RoundStatus | null => {
    if (!round) return null;
    const names = new Map(table.party.map(({ id, sheet }) => [id, sheet.name]));
    return {
      submitted: round.said.length,
      total: round.total,
      myAction: round.mine,
      fixed: round.fixed ?? false,
      others: round.said.filter(({ characterId }) => characterId !== myCharacterId).map(({ characterId, text }) => ({ name: names.get(characterId) ?? characterId, text })),
      until: round.until,
    };
  }, [round, table.party, myCharacterId]);
  const saveSettings = useCallback(
    (next: TableSettings) => accountApi(serverUrl, token).saveSettings(partyId, next).then(() => null, wentWrong),
    [serverUrl, token, partyId],
  );
  const dismissCheck = useCallback(() => setLiveCheck(null), []);
  const gmAct = useCallback(
    (name: string, args: Record<string, unknown>, force = false) =>
      new Promise<GmResult>((resolve) => {
        gmAsks.current += 1;
        const id = gmAsks.current;
        gmAsked.current.set(id, resolve);
        if (!send({ type: 'gm_action', id, name, args, ...(force ? { force } : {}) })) {
          gmAsked.current.delete(id);
          resolve({ ok: false, text: t('Sunucuya bağlı değilsin.') });
        }
      }),
    [send],
  );
  const gmNarrate = useCallback((text: string, offered?: string[], answers?: number[]) => send({ type: 'gm_narrate', text, ...(offered ? { suggestions: offered } : {}), ...(answers?.length ? { answers } : {}) }), [send]);
  const gmDone = useCallback(
    (ids?: number[]) => {
      send({ type: 'gm_done', ...(ids ? { ids } : {}) });
    },
    [send],
  );
  const gmAuto = useCallback(() => {
    send({ type: 'gm_auto' });
  }, [send]);
  const keepGmNotes = useCallback(
    (notes: GmNote[]) => {
      setGmNotes(notes);
      send({ type: 'gm_notes', notes });
    },
    [send],
  );
  const searches = useRef(0);
  const gmSearch = useCallback(
    (text: string, kind: GmSearchKind, before?: number) =>
      new Promise<GmFound>((resolve) => {
        const id = (searches.current += 1);
        gmSought.current.set(id, resolve);
        if (!send({ type: 'gm_search', id, text, kind, ...(before ? { before } : {}) })) {
          gmSought.current.delete(id);
          resolve({ lines: [], more: false });
        }
      }),
    [send],
  );
  const show = useCallback(
    (picture: ShownPicture | null) => {
      send({ type: 'gm_show', picture });
    },
    [send],
  );
  const lastTyping = useRef(0);
  const gmTyping = useCallback(() => {
    if (Date.now() - lastTyping.current < GM_WRITING_MS / 2) return;
    lastTyping.current = Date.now();
    send({ type: 'gm_typing' });
  }, [send]);
  const gmNote = useCallback((to: string, text: string) => send({ type: 'gm_note', to, text }), [send]);
  const seatGm = useCallback(
    (to: { username: string } | 'ai', summary?: string) => {
      send({ type: 'gm_seat', to, ...(summary ? { summary } : {}) });
    },
    [send],
  );
  const isGm = room?.gm === username;
  const gm = useMemo<GmDesk | undefined>(
    () => (isGm ? { scenario: gmScenario, state: gmState, inbox: gmInbox, answered: gmAnswered, forms: gmForms, act: gmAct, narrate: gmNarrate, done: gmDone, auto: gmAuto, note: gmNote, typing: gmTyping, notes: gmNotes, keepNotes: keepGmNotes, search: gmSearch, monsters: gmMonsters } : undefined),
    [gmMonsters, isGm, gmScenario, gmState, gmInbox, gmAnswered, gmForms, gmAct, gmNarrate, gmDone, gmAuto, gmNote, gmTyping, gmNotes, keepGmNotes, gmSearch],
  );
  // Whoever rules the table: its Game Master where a player is one, and otherwise its founder.
  const rules = room !== null && mayRule(room, username);
  // The GM gives the seat away; the founder takes or gives it where the AI is the GM or the GM is away.
  const gmAway = room?.gm !== undefined && !room.members.some((member) => member.username === room.gm && member.online);
  const maySeat = isGm || (room?.founder === username && (room.gm === undefined || gmAway));

  const party = useMemo(
    () => toPartyMembers(table.party, { me: username, myCharacterId, claims: table.claims, owners: table.owners, members: room?.members ?? [] }, combat, new Set(round?.said.map(({ characterId }) => characterId))),
    [round, table, room, combat, myCharacterId, username],
  );
  const suggestionList = useMemo(
    () => suggestions.map((text, index) => ({ id: `${index}:${text}`, text, ...(index < ownSuggestions ? { own: true } : {}) })),
    [suggestions, ownSuggestions],
  );

  return {
    status,
    everConnected,
    mock: false,
    events,
    gmBusy,
    gmWriting: gmWriting && !isGm,
    draft,
    error,
    notice,
    secretNotes,
    dismissNote,
    keptNotes,
    shown,
    ...(isGm ? { show } : {}),
    liveCheck,
    dismissCheck,
    rollRequest: pendingRoll?.request ?? null,
    rollDeadline: pendingRoll?.deadline ?? null,
    answerRoll,
    rollHelp: pendingRoll?.help ?? [],
    helpRoll,
    restAsked,
    chooseRest,
    partyName: room?.name ?? null,
    ...(settings ? { settings } : {}),
    ...(settings && rules ? { saveSettings } : {}),
    ...(room?.gm ? { gmName: room.gm } : {}),
    ...(gm ? { gm } : {}),
    ...(room ? { members: room.members.map((member) => member.username) } : {}),
    ...(maySeat ? { seatGm } : {}),
    scenarioId: scenario?.id ?? null,
    shelved,
    ...(room && !rules ? { founder: room.gm ?? room.founder } : {}),
    scene: scenario ? `${scenario.title} · ${scenario.locationName}` : null,
    sceneImage: sceneImage(scenario?.scene),
    ...(time ? { time } : {}),
    ...(scenario?.journal ? { journal: scenario.journal } : {}),
    ...(scenario?.supplies ? { supplies: scenario.supplies } : {}),
    party,
    // The Game Master plays no character.
    ...(isGm ? {} : { claim, createCharacter, rollAbilities, abilityRolls }),
    partyFull: party.length >= MAX_PARTY,
    removeCharacter,
    levelUp,
    prepareSpells,
    chooseAfterRest,
    craft,
    copyScroll,
    shop,
    trade,
    give,
    giveGold,
    equip,
    attune,
    setAutomatic,
    setEmptyHand,
    raiseParty,
    startScenario,
    combat,
    command,
    suggestions: suggestionList,
    round: roundStatus,
    ...(round && !round.fixed ? { retract } : {}),
    proceed,
    ...(settings?.current.gmCancel && !isGm ? { stopGm } : {}),
    act,
    roll,
  };
}
