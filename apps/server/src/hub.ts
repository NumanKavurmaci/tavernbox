import { BuildError, CharacterError, DiceSyntaxError, RestError, RuleError, type CombatCommand, type RollHelp } from '@dnd/rules-engine';
import { ScenarioError, ScenarioLookupError } from '@dnd/scenarios';
import { ClientMessageSchema, LEFT_TABLE, MAX_ACTION_LENGTH, PROTOCOL_VERSION, asOnlookersSee, asOthersSee, type ClientMessage, type CombatView, type ErrorCode, type GmInboxItem, type RollRequestView, type SeenCharacter, type ServerMessage, type TableView, type User } from '@dnd/shared';
import type { WebSocket } from 'ws';
import { GameError, type CombatReport, type Game } from './game.ts';
import { Gathering, type Said } from './gathering.ts';
import { AiSeat } from './gm/ai-seat.ts';
import { runGmTurn } from './gm/gm.ts';
import { suggestionsFor } from './gm/suggestions.ts';
import { gmActionForms, gmActionNames, narrate, runGmAction } from './gm/human-seat.ts';
import { PHRASES, type Phrases } from './phrases.ts';
import { refusal } from './refusals.ts';

/** Choosing what to do with a rest takes longer than pressing a die: it is waited for at least this long. */
const REST_WAIT_MS = 120_000;
const HISTORY_ON_JOIN = 100;
/** How long a player whose connection dropped keeps the place and the character. */
const HOLD_SEAT_MS = 5 * 60_000;
/** How often every connection is asked whether it is still there. */
const HEARTBEAT_MS = 30_000;
/** How long a connection has to answer that question before it is taken for dead. */
const ANSWER_WITHIN_MS = 5_000;

export interface Logger {
  info(details: object, message: string): void;
  error(details: object, message: string): void;
}

interface Player {
  user: User;
  /** The character this connection speaks for. */
  characterId: string | null;
  /** When the connection was asked whether it is still there, while it has not answered. */
  asked?: number;
}

/** What a player sends for a Game Master to answer, or to take the seat. */
const NEEDS_GM: ReadonlySet<ClientMessage['type']> = new Set(['action', 'gm_seat', 'start_scenario', 'raise_party']);

/** The place of a player whose connection dropped, kept until they are back or the time is up. */
interface HeldSeat extends Player {
  timer: ReturnType<typeof setTimeout>;
}

/** The party a table belongs to. */
export interface PartyInfo {
  id: string;
  name: string;
  members: readonly User[];
}

/**
 * The browsers connected to one party's table, and its Game Master's seat: the AI, whose one turn at a time runs
 * in `ai`, or a player, who is sent what only the GM may know and whose actions are let through.
 */
export class Hub {
  private readonly sockets = new Map<WebSocket, Player>();
  /** By user id: the places of those whose connection dropped. They count as at the table. */
  private readonly held = new Map<string, HeldSeat>();
  private heartbeat: ReturnType<typeof setInterval> | undefined;
  /** Why nobody can sit here any more, once the table was closed for good. */
  private closedFor: string | undefined;
  /** The Game Master's seat while the AI sits in it. */
  private readonly ai: AiSeat | null;
  /** Makes the roll the game waits for when its player does not. */
  private rollTimer: ReturnType<typeof setTimeout> | undefined;
  private restTimer: ReturnType<typeof setTimeout> | undefined;
  /** What the party wants to do, collected for one answer where the table asks for that. */
  private readonly gathering = new Gathering(() => this.speakers(), (said) => this.resolveRound(said));
  /** The sentences of the game's language. */
  private readonly say: Phrases;

  constructor(
    private readonly game: Game,
    private party: PartyInfo,
    private readonly logger: Logger,
    /** The AI's turn; null at a table that is there for its fight alone and has no Game Master at all. */
    gmTurn: typeof runGmTurn | null = runGmTurn,
    /** How long a player has to roll before the game rolls for them, where a test sets it: the table's settings say it otherwise. */
    private readonly rollTimeoutMs?: number,
    private readonly holdSeatMs = HOLD_SEAT_MS,
  ) {
    this.say = PHRASES[game.language];
    this.ai = gmTurn && new AiSeat(game, gmTurn, logger, this.say, (message) => this.broadcast(message));
    // A table that opens with a fight waiting for its Game Master gives them as long as a dropped connection gets.
    if (game.humanGm && holdSeatMs > 0) {
      setTimeout(() => {
        const seat = this.game.gmSeat;
        if (this.closedFor === undefined && seat !== null && !this.isOnline(seat)) this.game.setGmAway(true);
      }, holdSeatMs).unref();
    }
    game.log.subscribe((event) => this.broadcast({ type: 'event', event }));
    game.subscribe((change) => {
      if (change === 'party') this.broadcastParty();
      if (change === 'shop') this.broadcastShop();
      if (change === 'combat') this.broadcastCombat();
      if (change === 'combat') this.releaseSoon();
      if (change === 'suggestions') this.broadcastSuggestions();
      if (change === 'scenario') this.broadcast({ type: 'scenario', scenario: this.game.scenarioView(), shelved: this.game.shelvedScenarios() });
      if (change === 'roll') this.announceRoll();
      if (change === 'rest') this.announceRest();
      if (change === 'settings') {
        this.broadcast({ type: 'settings', ...this.game.settingsView() });
        // What the GM's forms take, and what things cost, may have changed with them.
        this.toGm({ type: 'gm_forms', forms: gmActionForms(this.game) });
        this.broadcastShop();
        // Nobody waits for the others any more.
        if (this.game.settingsView().current.gatherActions === null) this.gathering.close();
      }
      // Whether a Long Rest has to be waited for is one of the settings, and stands with the clock.
      if (change === 'time' || change === 'settings') this.broadcast({ type: 'time', time: this.game.timeView() });
      if (change === 'gm') this.toGm({ type: 'gm_inbox', inbox: this.game.gmInbox });
      if (change === 'scenario') this.toGm({ type: 'gm_scenario', scenario: this.game.gmScenario() });
      // What stands behind the GM's screen moves with nearly everything.
      if (change === 'party' || change === 'combat' || change === 'scenario') this.tellGmState();
    });
    // Somebody may have left in a fight that was still going on when the server stopped.
    this.releaseSoon();
    // A roll waits for a player only while someone who may make it is at the table.
    game.attended = (characterId) => this.isOnline(this.ownerOf(characterId) ?? '') || this.claims()[characterId] !== undefined;
  }

  /** How long a roll waits for its player, in milliseconds; null for as long as the player is at the table. */
  private get rollWait(): number | null {
    const seconds = this.game.settingsView().current.rollTimeoutSeconds;
    return this.rollTimeoutMs ?? (seconds === null ? null : seconds * 1000);
  }

  /** Tells the table which rolls the game waits for, and makes each when its player takes too long. */
  private announceRoll(): void {
    clearTimeout(this.rollTimer);
    const waiting = this.game.rollRequests();
    const wait = this.rollWait;
    if (waiting.length > 0 && wait !== null) {
      const first = waiting.reduce((sooner, other) => (other.since < sooner.since ? other : sooner));
      this.rollTimer = setTimeout(() => this.settleRoll(first.request.characterId), Math.max(0, first.since + wait - Date.now()));
      this.rollTimer.unref();
    }
    for (const [socket, player] of this.sockets) {
      const { roll, rollDeadline, rollHelp } = this.rollFor(player);
      this.send(socket, { type: 'roll_request', request: roll, ...(rollDeadline ? { deadline: rollDeadline } : {}), ...(rollHelp ? { help: rollHelp } : {}) });
    }
  }

  /** When the game chooses for whoever has not chosen what to do with the Short Rest; undefined where the table waits as long as it takes. */
  private restDeadline(since: number): number | undefined {
    const wait = this.rollWait;
    return wait === null ? undefined : since + (this.rollTimeoutMs ?? Math.max(wait, REST_WAIT_MS));
  }

  /** Asks every player what their character does with the Short Rest that waits, or tells them it is over. */
  private announceRest(): void {
    clearTimeout(this.restTimer);
    const rest = this.game.restAsked();
    const deadline = rest && this.restDeadline(rest.since);
    if (deadline) {
      this.restTimer = setTimeout(() => this.game.settleRest(), Math.max(0, deadline - Date.now()));
      this.restTimer.unref();
    }
    for (const [socket, player] of this.sockets) this.send(socket, this.restFor(player));
  }

  /** The Short Rest as this player is told of it: what their own characters may choose, and whom else it waits for. */
  private restFor(player: Player): ServerMessage {
    const rest = this.game.restAsked();
    if (!rest) return { type: 'rest_asked', rest: null };
    const offers = rest.offers.filter((offer) => this.mayPlay(player.user, offer.characterId));
    const deadline = this.restDeadline(rest.since);
    return { type: 'rest_asked', rest: { offers, waiting: rest.offers.filter((offer) => !offers.includes(offer)).map((offer) => offer.characterName) }, ...(deadline ? { deadline } : {}) };
  }

  /** Whether the user answers for the creature a roll waits for: its player, or the Game Master for an enemy. */
  private mayAnswer(user: User, id: string): boolean {
    const enemy = this.game.gmPlays(id);
    return this.isGm(user) ? enemy : !enemy && this.mayPlay(user, id);
  }

  /**
   * The question as this player gets it: of several, one of their own. What a Reaction would spend is for the
   * character's own player to know, and what an enemy could do is for the Game Master alone.
   */
  private rollFor(player: Player): { roll: RollRequestView | null; rollDeadline?: number; rollHelp?: RollHelp[] } {
    const waiting = this.game.rollRequests();
    const asked = waiting.find(({ request }) => this.mayAnswer(player.user, request.characterId)) ?? waiting[0];
    if (!asked) return { roll: null };
    const wait = this.rollWait;
    const others = waiting.filter((other) => other !== asked).map(({ request }) => request.characterName);
    const help = this.game.rollHelp(asked.request.characterId).filter((entry) => this.mayPlay(player.user, entry.casterId));
    return {
      roll: { ...this.told(player, asked.request), ...(others.length > 0 ? { others } : {}) },
      ...(wait !== null ? { rollDeadline: asked.since + wait } : {}),
      ...(help.length > 0 ? { rollHelp: help } : {}),
    };
  }

  private told(player: Player, request: RollRequestView): RollRequestView {
    if (!request.reaction || this.mayAnswer(player.user, request.characterId)) return request;
    const { reaction, ...bare } = request;
    if (this.game.gmPlays(request.characterId)) return { ...bare, characterId: '', characterName: '', source: '' };
    const { slot: _slot, left: _left, ...seen } = reaction;
    return { ...bare, reaction: seen };
  }

  /** The roll's player is gone or silent: the game makes the roll. */
  private settleRoll(characterId: string): void {
    try {
      this.afterRoll(this.game.settleRoll(characterId));
    } catch (error) {
      this.logger.error({ err: error }, 'Settling a roll failed');
    }
  }

  private afterRoll(report: CombatReport | undefined): void {
    // The fight ended with this roll: the GM tells how, without waiting to be asked.
    if (report?.over) this.gmWanted({ kind: 'fight' });
  }

  /* ------------------------------ the party speaks together ------------------------------ */

  /** The living characters with a player at the table right now: the ones a round waits for. */
  private speakers(): string[] {
    const alive = new Set(this.game.party.filter(({ dead }) => !dead).map(({ id }) => id));
    return [...new Set([...this.sockets.values()].map(({ characterId }) => characterId).filter((id) => id !== null && alive.has(id)))] as string[];
  }

  /** How long a round waits, where this player's words belong to one; null where the GM answers them at once. */
  private gathers(player: Player): number | null {
    const seconds = this.game.settingsView().current.gatherActions;
    const speakers = this.speakers();
    return !this.game.humanGm && !this.game.inCombat && speakers.length > 1 && player.characterId !== null && speakers.includes(player.characterId) ? seconds : null;
  }

  /** Everyone has spoken, or the table waits no longer: the words go to the log, and the GM answers them all: together, or one after the other where a small model plays. */
  private resolveRound(said: Said[]): void {
    if (this.closedFor !== undefined) return;
    const lines = said.flatMap(({ actor, characterId, text, fixed }) => (fixed ? [] : [() => void this.game.log.append({ type: 'player_action', actor, characterId, text })]));
    const oneByOne = !this.game.humanGm && this.ai?.oneByOne === true;
    if (!oneByOne) for (const say of lines) say();
    if (this.game.humanGm) for (const { actor, characterId, text } of said) this.game.noteForGm({ kind: 'action', actor, characterId, text });
    this.tellRound();
    this.game.setSuggestions([]);
    if (this.game.humanGm) return;
    // A spell stands in the log since it was cast: it is told first.
    if (!oneByOne || lines.length < said.length) this.ai?.request();
    if (oneByOne) this.ai?.answerEach(lines);
  }

  /** Who plays whom has changed: an open round may have nobody left to wait for. */
  private countSpeakers(): void {
    if (!this.gathering.open) return;
    this.gathering.check();
    this.tellRound();
  }

  private tellRound(): void {
    for (const [socket, player] of this.sockets) this.send(socket, { type: 'round', round: this.gathering.view(player.characterId) });
  }

  /* ------------------------------ the Game Master's seat ------------------------------ */

  /** Whether the user is the player in the Game Master's seat. */
  private isGm(user: User): boolean {
    return this.game.gmSeat === user.id;
  }

  /** The user a character belongs to as far as playing it goes: the Game Master plays none, so theirs is free for others to play. */
  private ownerOf(characterId: string): string | null {
    const owner = this.game.ownerOf(characterId);
    return owner !== null && owner === this.game.gmSeat ? null : owner;
  }

  /** Something happened that the GM answers: the AI takes a turn, a player finds it in the inbox. */
  private gmWanted(item: Omit<GmInboxItem, 'id'>): void {
    if (this.closedFor !== undefined) return;
    if (this.game.humanGm) this.game.noteForGm(item);
    else this.ai?.request();
  }

  /** Sends to the Game Master's connections alone. What only the GM may know goes this way and never through `broadcast`. */
  private toGm(message: ServerMessage): void {
    const seat = this.game.gmSeat;
    if (seat === null) return;
    for (const [socket, player] of this.sockets) {
      if (player.user.id === seat) this.send(socket, message);
    }
  }

  private gmStateSoon = false;

  /** Tells the GM where the game stands, once for everything that changed in one step. */
  private tellGmState(): void {
    if (this.gmStateSoon || this.game.gmSeat === null) return;
    this.gmStateSoon = true;
    queueMicrotask(() => {
      this.gmStateSoon = false;
      this.toGm({ type: 'gm_state', state: { ...this.game.gmState(), actions: gmActionNames(this.game) } });
    });
  }

  /** The player sees every set of scores they have rolled for a new character, on each of their connections. */
  private tellAbilityRolls(player: Player): void {
    for (const [socket, { user }] of this.sockets) if (user.id === player.user.id) this.send(socket, { type: 'ability_rolls', sets: this.game.abilityRolls(user.id) });
  }

  /** Everything only the GM is sent, for a GM who sits down. */
  private briefGm(socket: WebSocket): void {
    this.send(socket, { type: 'gm_forms', forms: gmActionForms(this.game) });
    this.send(socket, { type: 'gm_scenario', scenario: this.game.gmScenario() });
    this.send(socket, { type: 'gm_state', state: { ...this.game.gmState(), actions: gmActionNames(this.game) } });
    this.send(socket, { type: 'gm_inbox', inbox: this.game.gmInbox });
    this.send(socket, { type: 'gm_notes', notes: this.game.gmNotes });
    this.send(socket, { type: 'gm_monsters', monsters: this.game.gmMonsters() });
  }

  /**
   * The seat changes hands. The GM gives it away; the founder takes or gives it where the AI is the GM or the GM is
   * away from the table. `summary` is written to the log, so that an AI that takes over knows what was told aloud.
   */
  private seatGm(player: Player, to: { username: string } | 'ai', summary: string | undefined): void {
    const founder = this.party.members[0]?.id === player.user.id;
    const seat = this.game.gmSeat;
    const vacant = seat === null || !this.isOnline(seat);
    if (!(this.isGm(player.user) || (founder && vacant))) throw new SeatError(this.say.gmSeatNotYours);
    const next = to === 'ai' ? null : this.party.members.find((member) => member.username === to.username);
    if (next === undefined) throw new SeatError(this.say.gmSeatUnknown);
    this.game.seatGm(next?.id ?? null);
    this.gathering.close();
    if (summary) this.game.log.append({ type: 'narration', text: this.say.gmHandover(summary) });
    // The new GM plays no character; whoever it was theirs to play may be played by others.
    for (const other of this.seats()) {
      if (other.user.id === next?.id) other.characterId = null;
    }
    this.broadcast({ type: 'table', table: this.tableView() });
    this.broadcastParty();
    this.broadcastCombat();
    if (next) {
      this.ai?.stop();
      for (const [socket, other] of this.sockets) {
        if (other.user.id === next.id) this.briefGm(socket);
      }
    } else {
      this.ai?.open();
      // What the players did and nobody answered is the AI's to answer now.
      const waiting = this.game.gmInbox.length > 0;
      this.game.gmDone();
      if (waiting) this.ai?.request();
    }
  }

  /** One of the GM's actions, sent from the GM screen. The answer follows when the game has it: a roll waits for its player. */
  private async gmAct(socket: WebSocket, message: Extract<ClientMessage, { type: 'gm_action' }>): Promise<void> {
    const { id } = message;
    try {
      const before = this.game.log.lastSeq;
      this.game.takeGmLines();
      const text = await runGmAction(this.game, this.say, message.name, message.args, message.force === true);
      // The player in the seat reads what the table was told, in the game's language; the text of the action is written for an AI.
      const logged = this.game.log.recent(60).flatMap((event): string[] => {
        if (event.seq <= before) return [];
        if (event.type === 'narration' || event.type === 'character') return [event.text];
        if (event.type === 'combat') return event.lines;
        if (event.type === 'ability_check' || event.type === 'saving_throw') return [this.say.rolled(event.characterName, event.type === 'ability_check' ? (event.skill ?? event.ability) : event.ability, event.type === 'saving_throw', event.total, event.dc, event.success)];
        return [];
      });
      const told = [...this.game.takeGmLines(), ...logged];
      this.send(socket, { type: 'gm_result', id, ok: true, text, ...(told.length > 0 ? { told: told.slice(-12) } : {}) });
    } catch (error) {
      const known = error instanceof GameError || error instanceof RuleError || error instanceof CharacterError || error instanceof RestError || error instanceof DiceSyntaxError || error instanceof ScenarioError || error instanceof ScenarioLookupError;
      if (!known) this.logger.error({ err: error }, 'GM action failed');
      this.send(socket, {
        type: 'gm_result',
        id,
        ok: false,
        text: known ? (error as Error).message : this.say.unexpected,
        // The refusals are written for an AI GM, in English: the player in the seat reads first what kind of refusal it is.
        ...(known ? { told: [this.refused(error as Error) ?? this.say.gmRefused(error instanceof GameError ? error.code : 'invalid')] } : {}),
        ...(error instanceof GameError && error.code === 'waivable' ? { warning: true } : {}),
      });
    }
    // A find that waits or a poison that hides changes nothing the table is told of.
    this.tellGmState();
  }

  /** Everyone at the table: each connection, and each place kept for a connection that dropped. */
  private *seats(): Iterable<Player> {
    yield* this.sockets.values();
    yield* this.held.values();
  }

  /** Character id to the name of the player who speaks for it. */
  private claims(): Record<string, string> {
    const claims: Record<string, string> = {};
    for (const player of this.seats()) {
      if (player.characterId) claims[player.characterId] = player.user.username;
    }
    return claims;
  }

  /** Character id to the name of the user it belongs to. */
  private owners(): Record<string, string> {
    const names = new Map(this.party.members.map((member) => [member.id, member.username]));
    return Object.fromEntries(
      this.game.party.flatMap(({ id }) => {
        const name = names.get(this.game.ownerOf(id) ?? '');
        return name === undefined ? [] : [[id, name]];
      }),
    );
  }

  private connected(userId: string): boolean {
    return [...this.sockets.values()].some((player) => player.user.id === userId);
  }

  /** At the table: connected, or with a place kept after the connection dropped. */
  private isOnline(userId: string): boolean {
    return this.held.has(userId) || this.connected(userId);
  }

  private tableView(): TableView {
    const { id, name, members } = this.party;
    const seen = (member: User) => ({ username: member.username, online: this.isOnline(member.id), ...(this.held.has(member.id) ? { away: true as const } : {}) });
    const gm = members.find((member) => member.id === this.game.gmSeat);
    return { id, name, founder: members[0]?.username ?? '', members: members.map(seen), ...(gm ? { gm: gm.username } : {}) };
  }

  /** Sends everyone away for good and lets nobody in again. The game is not played on: no more GM turns, no roll is waited for. */
  close(message: string): void {
    this.closedFor = message;
    this.ai?.stop();
    clearTimeout(this.rollTimer);
    clearTimeout(this.restTimer);
    clearInterval(this.heartbeat);
    for (const { timer } of this.held.values()) clearTimeout(timer);
    this.held.clear();
    const sockets = [...this.sockets.keys()];
    this.sockets.clear();
    for (const socket of sockets) this.turnAway(socket, message);
  }

  private turnAway(socket: WebSocket, message: string): void {
    this.fail(socket, 'no-party', message);
    socket.close(1008, 'no-party');
  }

  /** Players who are no longer in the party. A connection of theirs that is only now being opened is turned away too. */
  private readonly gone = new Map<string, string>();

  /** Somebody left the party, or was taken out of it: their connections close with this message, and their characters go with them, or stay for the others. */
  dismiss(user: User, members: readonly User[], message: string, charactersStay = false): void {
    const wasGm = this.isGm(user);
    this.gone.set(user.id, message);
    this.party = { ...this.party, members };
    const theirs = [...this.sockets].filter(([, player]) => player.user.id === user.id);
    const held = this.held.get(user.id);
    clearTimeout(held?.timer);
    this.held.delete(user.id);
    for (const [socket] of theirs) {
      this.sockets.delete(socket);
      this.turnAway(socket, message);
    }
    if (charactersStay) this.game.keepCharactersOf(user.id);
    if (wasGm) this.game.emptyGmSeat();
    // What waited for them goes on without them, as for anyone who leaves the table.
    this.vacated({ user, characterId: theirs[0]?.[1].characterId ?? held?.characterId ?? null });
    if (charactersStay) this.broadcastParty();
    this.releaseSoon();
  }

  private releasing = false;

  /** Lets the characters of those who left go, once what is happening now is done: a fight that ends still has its experience to give. */
  private releaseSoon(): void {
    const members = new Set(this.party.members.map(({ id }) => id));
    if (this.releasing || this.game.party.every(({ id }) => members.has(this.game.ownerOf(id) ?? '') || this.game.ownerOf(id) === null)) return;
    this.releasing = true;
    setImmediate(() => {
      this.releasing = false;
      if (this.closedFor !== undefined) return;
      const still = new Set(this.party.members.map(({ id }) => id));
      this.game.releaseLeavers((userId) => still.has(userId));
    });
  }

  /** Someone joined the party. */
  setMembers(members: readonly User[]): void {
    for (const { id } of members) this.gone.delete(id);
    this.party = { ...this.party, members };
    this.broadcast({ type: 'table', table: this.tableView() });
  }

  private broadcastParty(): void {
    // A removed character frees whoever had picked it.
    const known = new Set(this.game.party.map((character) => character.id));
    for (const player of this.seats()) {
      if (player.characterId && !known.has(player.characterId)) player.characterId = null;
    }
    const claims = this.claims();
    const owners = this.owners();
    // Each connection also hears which character is its own.
    for (const [socket, player] of this.sockets) this.send(socket, { type: 'party', party: this.partyFor(player), claims, owners, characterId: player.characterId });
    // Who may take the turn changes with who sits where.
    if (this.game.combatView()?.options) this.broadcastCombat();
    // So does whom an option is meant for.
    if (this.game.suggestions.some((option) => option.includes(':'))) this.broadcastSuggestions();
  }

  /** What this player could do next: the options for everyone and for their own character. The GM sees them as they were written. */
  private suggestionsOf(player: Player): { actions: string[]; mine: number } {
    if (this.isGm(player.user)) return { actions: this.game.suggestions, mine: 0 };
    const party = this.game.party.map(({ id, build }) => ({ id, name: build.name }));
    const played = new Set([...this.seats()].flatMap(({ characterId }) => (characterId ? [characterId] : [])));
    return suggestionsFor(this.game.suggestions, party, player.characterId, played, this.game.language);
  }

  private broadcastSuggestions(): void {
    for (const [socket, player] of this.sockets) {
      const { actions, mine } = this.suggestionsOf(player);
      this.send(socket, { type: 'suggestions', actions, ...(mine > 0 ? { own: mine } : {}) });
    }
  }

  /** The seller's wares, and what the seller pays for what the characters carry. */
  private broadcastShop(): void {
    this.broadcast({ type: 'shop', shop: this.game.shopView() });
  }

  private broadcastCombat(): void {
    for (const [socket, player] of this.sockets) this.send(socket, { type: 'combat', combat: this.combatFor(player) });
  }

  /** The party as this player is shown it: what a character has left to spend is for whoever may play it, and for the GM. */
  private partyFor(player: Player): SeenCharacter[] {
    return this.game.views().map((view) => (this.isGm(player.user) || this.mayPlay(player.user, view.id) ? view : asOthersSee(view)));
  }

  /** The fight as this player is shown it: the options of the turn are for whoever may take it. The GM sees behind the screen and takes no turn of the party's. */
  private combatFor(player: Player): CombatView | null {
    if (this.isGm(player.user)) {
      const behind = this.game.combatView(true);
      // The options that come with it are an enemy's, whose turn is the GM's to play; a character's are its player's.
      return behind && (this.game.gmPlays(behind.currentId) ? behind : asOnlookersSee(behind));
    }
    const combat = this.game.combatView();
    return combat?.options && (this.game.gmPlays(combat.currentId) || !this.mayPlay(player.user, combat.currentId)) ? asOnlookersSee(combat) : combat;
  }

  /** Whether another user speaks for the character. The same user in a second tab does not count. */
  private claimedByOther(user: User, characterId: string): boolean {
    return [...this.seats()].some((player) => player.user.id !== user.id && player.characterId === characterId);
  }

  /** Seats a signed-in member of the party. */
  connect(socket: WebSocket, user: User, characterId?: string): void {
    if (socket.readyState !== socket.OPEN) return;
    const away = this.closedFor ?? this.gone.get(user.id);
    if (away !== undefined) return this.turnAway(socket, away);
    const player: Player = { user, characterId: null };
    // Back after a dropped connection: the place was kept, with the character played from it.
    const kept = this.held.get(user.id);
    if (kept) {
      clearTimeout(kept.timer);
      this.held.delete(user.id);
    }
    const arrived = kept !== undefined || !this.isOnline(user.id);
    // A connection of theirs that died without saying so would sit beside the new one: it is asked, and goes if it does not answer.
    for (const [other, earlier] of this.sockets) {
      if (earlier.user.id === user.id) this.ask(other, earlier, true);
    }
    this.sockets.set(socket, player);
    if (this.isGm(user)) this.game.setGmAway(false);
    this.heartbeat ??= setInterval(() => this.askAll(), HEARTBEAT_MS).unref();
    this.welcome(socket, player, characterId ?? kept?.characterId ?? undefined, arrived);
    socket.on('pong', () => delete player.asked);
    socket.on('close', (code?: number, reason?: Buffer) => {
      // One that was sent away has nothing left to give up.
      if (this.closedFor !== undefined || !this.sockets.delete(socket)) return;
      if (this.sockets.size === 0) {
        clearInterval(this.heartbeat);
        this.heartbeat = undefined;
      }
      // Only who says they leave is gone at once. A phone that slept or a network that failed keeps the place.
      const left = code === 1000 && String(reason ?? '') === LEFT_TABLE;
      if (left || this.holdSeatMs <= 0 || this.connected(user.id)) return this.vacated(player);
      const timer = setTimeout(() => {
        this.held.delete(user.id);
        this.vacated(player);
      }, this.holdSeatMs);
      timer.unref();
      this.held.set(user.id, { user, characterId: player.characterId, timer });
      this.broadcast({ type: 'table', table: this.tableView() });
    });
    socket.on('message', (data) => {
      if (this.closedFor !== undefined || !this.sockets.has(socket)) return;
      let parsed;
      try {
        parsed = ClientMessageSchema.safeParse(JSON.parse(String(data)));
      } catch {
        return this.fail(socket, 'bad-message', this.say.unreadable);
      }
      if (!parsed.success) return this.fail(socket, 'bad-message', this.say.invalidMessage);
      try {
        this.handle(socket, player, parsed.data);
      } catch (error) {
        this.report(socket, error);
      }
    });
  }

  /** A player is gone from the table: nothing waits for them any more, and others may play what was theirs. */
  private vacated(player: Player): void {
    // With the Game Master gone for long the game plays the enemies, so that a fight does not stand still.
    if (this.isGm(player.user) && !this.isOnline(player.user.id)) this.game.setGmAway(true);
    for (const { request } of this.game.rollRequests()) if (!this.game.answers(request.characterId)) this.settleRoll(request.characterId);
    // Nobody chooses for them any more: the rest goes on once everyone still at the table has chosen.
    this.game.releaseRest();
    this.countSpeakers();
    if (player.characterId) this.broadcastParty();
    if (!this.isOnline(player.user.id)) this.broadcast({ type: 'table', table: this.tableView() });
  }

  /** Asks a connection whether it is still there. One that was asked long enough ago and did not answer is closed; `wait` looks again by itself. */
  private ask(socket: WebSocket, player: Player, wait = false): void {
    if (socket.readyState !== socket.OPEN) return;
    if (player.asked !== undefined && Date.now() - player.asked >= ANSWER_WITHIN_MS) return socket.terminate();
    if (player.asked === undefined) {
      player.asked = Date.now();
      socket.ping();
    }
    if (wait) setTimeout(() => this.sockets.has(socket) && player.asked !== undefined && socket.terminate(), ANSWER_WITHIN_MS).unref();
  }

  private askAll(): void {
    for (const [socket, player] of this.sockets) this.ask(socket, player);
  }

  private welcome(socket: WebSocket, player: Player, characterId: string | undefined, arrived: boolean): void {
    const { user } = player;
    // Whoever stood in for this player's characters gives them back.
    for (const other of this.seats()) {
      if (other.user.id !== user.id && other.characterId && this.ownerOf(other.characterId) === user.id) other.characterId = null;
    }
    // The player goes on with the character this browser played last, or else with one of their own. The GM plays none.
    const own = this.game.party.filter((character) => this.ownerOf(character.id) === user.id);
    const wanted = this.game.party.find((character) => character.id === characterId && this.mayPlay(user, character.id));
    player.characterId = (wanted ?? own.find((character) => !character.dead) ?? own[0])?.id ?? null;
    const offered = this.suggestionsOf(player);
    this.send(socket, {
      type: 'welcome',
      protocol: PROTOCOL_VERSION,
      name: user.username,
      characterId: player.characterId,
      history: this.game.log.latest(HISTORY_ON_JOIN),
      gmBusy: this.ai?.busy ?? false,
      party: this.partyFor(player),
      claims: this.claims(),
      owners: this.owners(),
      table: this.tableView(),
      combat: this.combatFor(player),
      suggestions: offered.actions,
      ...(offered.mine > 0 ? { ownSuggestions: offered.mine } : {}),
      scenario: this.game.scenarioView(),
      shelved: this.game.shelvedScenarios(),
      language: this.game.language,
      settings: this.game.settingsView(),
      shop: this.game.shopView(),
      time: this.game.timeView(),
      ...this.rollFor(player),
    });
    if (this.game.restAsked()) this.send(socket, this.restFor(player));
    if (this.gathering.open) this.tellRound();
    if (this.game.shown) this.send(socket, { type: 'shown', picture: this.game.shown });
    const kept = this.game.secretNotes.filter((note) => note.to === user.username);
    if (kept.length > 0) this.send(socket, { type: 'secret_notes', notes: kept.map(({ from, text }) => ({ from, text })) });
    const sets = this.game.abilityRolls(user.id);
    if (sets.length > 0) this.send(socket, { type: 'ability_rolls', sets });
    if (this.isGm(user)) this.briefGm(socket);
    if (arrived) this.broadcast({ type: 'table', table: this.tableView() });
    if (arrived || player.characterId) this.broadcastParty();
  }

  private handle(socket: WebSocket, player: Player, message: ClientMessage): void {
    if (!this.ai && NEEDS_GM.has(message.type)) return this.fail(socket, 'rule', this.say.noGm);
    switch (message.type) {
      case 'hello':
        return this.fail(socket, 'bad-message', this.say.alreadySeated);
      case 'ping':
        return this.send(socket, { type: 'pong' });
      case 'gm_seat':
        if (this.ai?.busy) return this.fail(socket, 'gm-busy', this.say.gmBusy);
        return this.seatGm(player, message.to, message.summary || undefined);
      case 'gm_stop':
        if (!this.game.settingsView().current.gmCancel) return this.fail(socket, 'rule', this.say.gmNotCancelled);
        return this.ai?.cancel(player.user.username);
      case 'round':
        // Only who has spoken may hurry the others.
        if (!player.characterId || !this.gathering.has(player.characterId)) return;
        if (message.do === 'proceed') this.gathering.close();
        else if (this.gathering.retract(player.characterId)) this.tellRound();
        return;
      case 'gm_action':
      case 'gm_narrate':
      case 'gm_done':
        if (!this.isGm(player.user)) return this.fail(socket, 'not-gm', this.say.notGm);
        if (message.type === 'gm_action') return void this.gmAct(socket, message);
        if (message.type === 'gm_done') return this.game.gmDone(message.ids);
        return narrate(this.game, this.say, message.text, message.suggestions, message.answers);
      case 'claim':
        if (this.isGm(player.user)) throw new OwnershipError(this.say.gmPlaysNoCharacter);
        if (message.characterId === null) player.characterId = null;
        else this.claim(player, message.characterId);
        this.countSpeakers();
        return this.broadcastParty();
      case 'roll':
        this.game.rollDice(player.user.username, message.expression, message.reason);
        return;
      case 'action': {
        if (this.isGm(player.user)) return this.fail(socket, 'rule', this.say.gmNarrates);
        if (this.ai?.busy) return this.fail(socket, 'gm-busy', this.say.gmBusy);
        // An AI GM reads every word of it at a price: the longer message is for a table with a player as its GM.
        if (!this.game.humanGm && message.text.length > MAX_ACTION_LENGTH) return this.fail(socket, 'rule', this.say.actionTooLong(MAX_ACTION_LENGTH));
        const barred = this.game.humanGm ? undefined : this.ai?.barred;
        if (barred) return this.fail(socket, 'gm-limit', barred);
        const wait = this.gathers(player);
        if (wait !== null && this.gathering.has(player.characterId!)) return this.fail(socket, 'rule', this.say.alreadySpoken);
        const say = (): void => {
          this.game.log.append({
            type: 'player_action',
            actor: player.user.username,
            ...(player.characterId ? { characterId: player.characterId } : {}),
            text: message.text,
          });
        };
        // A spell the words speak of is cast first: what the rules refuse is not said either.
        if (!message.cast) {
          if (wait === null) say();
        } else if (!player.characterId) throw new OwnershipError(this.say.pickCharacter);
        else this.game.command({ type: 'cast', actorId: player.characterId, ...message.cast } as CombatCommand, say);
        if (wait !== null) {
          this.gathering.add({ actor: player.user.username, characterId: player.characterId!, text: message.text, ...(message.cast ? { fixed: true as const } : {}) }, wait);
          return this.tellRound();
        }
        this.game.setSuggestions([]);
        // The AI answers at once and the players wait for it; a player who is the GM finds it in the inbox, and nobody waits.
        if (this.game.humanGm) this.game.noteForGm({ kind: 'action', actor: player.user.username, ...(player.characterId ? { characterId: player.characterId } : {}), text: message.text });
        else void this.ai?.run();
        return;
      }
      case 'gm_note': {
        if (!this.isGm(player.user)) throw new SeatError(this.say.notGm);
        // To the connections of that one member, and to nobody else: it is neither logged nor kept.
        const theirs = [...this.sockets].filter(([, other]) => other.user.username === message.to && other.user.id !== player.user.id);
        if (theirs.length === 0) return this.fail(socket, 'rule', this.say.gmNoteAway(message.to));
        for (const [other] of theirs) this.send(other, { type: 'secret_note', from: player.user.username, text: message.text });
        // Kept with the table for the two of them, and in nobody else's log.
        this.game.keepSecretNote({ to: message.to, from: player.user.username, text: message.text });
        this.tellGmState();
        return;
      }
      case 'gm_show':
        if (!this.isGm(player.user)) throw new SeatError(this.say.notGm);
        this.game.show(message.picture);
        return this.broadcast({ type: 'shown', picture: message.picture });
      case 'gm_notes':
        if (!this.isGm(player.user)) throw new SeatError(this.say.notGm);
        this.game.keepGmNotes(message.notes);
        // The GM's other screens follow; the one that wrote already has them.
        for (const [other, seat] of this.sockets) if (other !== socket && this.isGm(seat.user)) this.send(other, { type: 'gm_notes', notes: message.notes });
        return;
      case 'gm_search':
        if (!this.isGm(player.user)) throw new SeatError(this.say.notGm);
        return void this.game
          .gmSearch(message.text, message.kind, message.before)
          .then((found) => this.send(socket, { type: 'gm_found', id: message.id, ...found }))
          .catch((error: unknown) => {
            this.logger.error({ err: error }, 'GM search failed');
            this.send(socket, { type: 'gm_found', id: message.id, lines: [], more: false });
          });
      case 'gm_typing':
        if (this.isGm(player.user)) this.broadcast({ type: 'gm_writing' });
        return;
      case 'gm_auto': {
        if (!this.isGm(player.user)) throw new SeatError(this.say.notGm);
        if (this.game.gmAuto().over) this.gmWanted({ kind: 'fight', actor: player.user.username });
        return;
      }
      case 'command': {
        // The Game Master's command is an enemy's move; a character's is its player's.
        const mine = this.isGm(player.user);
        if (!mine && !this.mayPlay(player.user, message.command.actorId)) throw new OwnershipError();
        const report = mine ? this.game.gmCommand(message.command as CombatCommand) : this.game.command(message.command as CombatCommand);
        // The fight just ended, or a spell was cast that only the story can answer: the GM tells, without waiting to be asked.
        if (report.over || report.story) this.gmWanted({ kind: report.over ? 'fight' : 'spell', actor: player.user.username, characterId: message.command.actorId });
        return;
      }
      case 'help_roll':
        if (!this.mayPlay(player.user, message.characterId)) throw new OwnershipError();
        return this.game.helpRoll(message.characterId, message.spell, message.slotLevel, message.for);
      case 'answer_roll':
        if (!this.mayAnswer(player.user, message.characterId)) throw new OwnershipError();
        return this.afterRoll(this.game.answerRoll(message.characterId, message.accept, message.askId));
      case 'short_rest':
        if (!this.mayPlay(player.user, message.characterId)) throw new OwnershipError();
        return this.game.chooseRest(message.characterId, { hitDice: message.hitDice, slotRecovery: message.slots });
      case 'roll_abilities':
        this.game.rollAbilities(player.user.id);
        return this.tellAbilityRolls(player);
      case 'create_character': {
        if (this.isGm(player.user)) throw new OwnershipError(this.say.gmPlaysNoCharacter);
        // A new character is made the way the table allows.
        this.game.checkAbilityMethod(message.build, player.user.id);
        const rolled = this.game.abilityRolls(player.user.id).length > 0;
        const character = this.game.createCharacter(message.build, player.user.id, message.replaces);
        if (rolled) this.tellAbilityRolls(player);
        if (!player.characterId) {
          player.characterId = character.id;
          this.broadcastParty();
        }
        return;
      }
      case 'remove_character':
        this.own(player, message.characterId);
        this.game.removeCharacter(message.characterId);
        return this.countSpeakers();
      case 'level_up':
        this.own(player, message.characterId);
        this.game.levelUp(message.characterId, message.choices);
        return;
      case 'prepare_spells':
        this.own(player, message.characterId);
        this.game.prepareSpells(message.characterId, message.spells, message.classId);
        return;
      case 'rest_choice': {
        this.own(player, message.characterId);
        const choices = Object.fromEntries(Object.entries(message.choices).filter(([, value]) => value !== undefined));
        this.game.restChoice(message.characterId, choices);
        return;
      }
      case 'craft':
        this.own(player, message.characterId);
        this.game.craft(message.characterId, message.item);
        return;
      case 'copy_scroll':
        this.own(player, message.characterId);
        // The check is its player's to roll: the answer, or the refusal, comes once the die has.
        void this.game.copyScroll(message.characterId, message.item).catch((error: unknown) => this.report(socket, error));
        return;
      case 'equip': {
        this.own(player, message.characterId);
        const { armor, shield, item, on } = message;
        return this.game.equip(message.characterId, {
          ...(armor !== undefined ? { armor } : {}),
          ...(shield !== undefined ? { shield } : {}),
          ...(item !== undefined ? { item } : {}),
          ...(on !== undefined ? { on } : {}),
        });
      }
      case 'attune':
        this.own(player, message.characterId);
        return this.game.attune(message.characterId, message.item, message.on);
      case 'buy':
        this.own(player, message.characterId);
        this.game.buy(message.characterId, message.item, message.count ?? 1);
        return;
      case 'sell':
        this.own(player, message.characterId);
        this.game.sell(message.characterId, message.item, message.count ?? 1);
        return;
      case 'give':
        this.own(player, message.characterId);
        this.game.handItem(message.characterId, message.item, message.to, message.count ?? 1);
        return;
      case 'give_gold':
        this.own(player, message.characterId);
        this.game.handGold(message.characterId, message.to, message.gp);
        return;
      case 'start_scenario':
        if (this.ai?.busy) return this.fail(socket, 'gm-busy', this.say.gmBusy);
        if (!this.mayChangeScenario(player.user, message.id, message.resume === true)) return this.fail(socket, 'rule', this.game.humanGm ? this.say.gmChangesScenario : this.say.founderChangesScenario);
        if (message.resume && message.id !== null) this.game.resumeScenario(message.id);
        else this.game.startScenario(message.id);
        // The GM opens the scenario with its first scene, or takes it up where it was left.
        if (message.id !== null) this.gmWanted({ kind: 'scenario' });
        return;
      case 'raise_party':
        if (this.ai?.busy) return this.fail(socket, 'gm-busy', this.say.gmBusy);
        return this.game.raiseParty(message.scenarioId);
      case 'settings': {
        this.own(player, message.characterId);
        const settings = Object.fromEntries(Object.entries(message.settings).filter(([, value]) => value !== undefined));
        return this.game.setSettings(message.characterId, settings);
      }
    }
  }

  /**
   * Anyone may choose what to play while no scenario is on. To leave the one
   * being played, or to throw away the place kept in another by starting it
   * anew, is up to whoever rules the table: its founder, or the player who is
   * its Game Master, who also is the only one to choose what is played.
   */
  private mayChangeScenario(user: User, id: string | null, resume: boolean): boolean {
    if (this.game.humanGm) return this.isGm(user) || (this.game.gmSeat === null && this.party.members[0]?.id === user.id);
    if (this.party.members[0]?.id === user.id) return true;
    return this.game.scenario === null && (resume || !this.game.shelvedScenarios().some((kept) => kept.id === id));
  }

  private claim(player: Player, characterId: string): void {
    const { id } = this.game.character(characterId);
    if (!this.mayPlay(player.user, id)) throw new OwnershipError();
    player.characterId = id;
  }

  /**
   * Players play their own characters. While the owner is away anyone may stand
   * in, so that a fight does not wait for someone who has left.
   */
  private mayPlay(user: User, actorId: string): boolean {
    if (this.isGm(user)) return false;
    // What a character called into a fight is played by whoever plays that character.
    const characterId = this.game.speakerFor(actorId);
    const owner = this.ownerOf(characterId);
    if (owner === user.id) return true;
    return (owner === null || !this.isOnline(owner)) && !this.claimedByOther(user, characterId);
  }

  /** What stays with a character, such as its levels and spells, is for its owner alone. */
  private own(player: Player, characterId: string): void {
    const owner = this.ownerOf(characterId);
    if (this.isGm(player.user)) throw new OwnershipError(this.say.gmPlaysNoCharacter);
    if (owner === null ? this.claimedByOther(player.user, characterId) : owner !== player.user.id) {
      throw new OwnershipError(this.say.ownerOnly);
    }
  }

  private report(socket: WebSocket, error: unknown): void {
    if (error instanceof BuildError) {
      return this.send(socket, { type: 'error', code: 'invalid-build', message: this.say.invalidBuild, issues: error.issues });
    }
    if (error instanceof OwnershipError) return this.fail(socket, 'not-your-character', error.message || this.say.playedByOther);
    if (error instanceof SeatError) return this.fail(socket, 'not-gm', error.message);
    if (error instanceof DiceSyntaxError) return this.fail(socket, 'dice-syntax', this.say.diceSyntax);
    if (error instanceof RuleError || error instanceof CharacterError || error instanceof RestError) {
      return this.fail(socket, 'rule', this.refused(error) ?? error.message);
    }
    if (error instanceof ScenarioError || error instanceof ScenarioLookupError) return this.fail(socket, 'rule', error.message);
    if (error instanceof GameError) {
      const code: ErrorCode = error.code === 'unknown-character' ? 'unknown-character' : error.code === 'in-combat' ? 'in-combat' : 'rule';
      return this.fail(socket, code, this.refused(error) ?? error.message);
    }
    this.logger.error({ err: error }, 'Message handling failed');
    this.fail(socket, 'bad-message', this.say.unexpected);
  }

  /** A refusal of the rules or of the game in the table's own language, where there are words for it. */
  private refused(error: Error): string | undefined {
    return refusal(this.game.language, error.message, error instanceof GameError ? undefined : (error as { code?: string }).code);
  }

  private fail(socket: WebSocket, code: ErrorCode, message: string): void {
    this.send(socket, { type: 'error', code, message });
  }

  private send(socket: WebSocket, message: ServerMessage): void {
    if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message));
  }

  private broadcast(message: ServerMessage): void {
    const data = JSON.stringify(message);
    for (const socket of this.sockets.keys()) {
      if (socket.readyState === socket.OPEN) socket.send(data);
    }
  }
}

/** A character someone else plays or owns; without a message of its own, the player is told the first. */
class OwnershipError extends Error {}

/** The Game Master's seat was asked for by someone who may not have it, or for someone who cannot take it. */
class SeatError extends Error {}
