import { BuildError, CharacterError, DiceSyntaxError, RestError, RuleError, type CombatCommand, type RollHelp } from '@dnd/rules-engine';
import { ScenarioError, ScenarioLookupError } from '@dnd/scenarios';
import { ClientMessageSchema, LEFT_TABLE, PROTOCOL_VERSION, asOnlookersSee, asOthersSee, type ClientMessage, type CombatView, type ErrorCode, type SeenCharacter, type ServerMessage, type TableView, type User } from '@dnd/shared';
import type { WebSocket } from 'ws';
import { GameError, type CombatReport, type Game } from './game.ts';
import { runGmTurn, type GmTurnResult } from './gm/gm.ts';
import { PHRASES, type Phrases } from './phrases.ts';

const HISTORY_ON_JOIN = 100;
/** How long a player whose connection dropped keeps the place and the character. */
const HOLD_SEAT_MS = 5 * 60_000;
/** How often every connection is asked whether it is still there. */
const HEARTBEAT_MS = 30_000;
/** How long a connection has to answer that question before it is taken for dead. */
const ANSWER_WITHIN_MS = 5_000;

interface Logger {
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

/** The browsers connected to one party's table, and the one GM turn that may run there at a time. */
export class Hub {
  private readonly sockets = new Map<WebSocket, Player>();
  /** By user id: the places of those whose connection dropped. They count as at the table. */
  private readonly held = new Map<string, HeldSeat>();
  private heartbeat: ReturnType<typeof setInterval> | undefined;
  /** Why nobody can sit here any more, once the table was closed for good. */
  private closedFor: string | undefined;
  private gmBusy = false;
  private gmTurns = 0;
  /** Something happened while the GM was busy that it should narrate next. */
  private gmQueued = false;
  /** Makes the roll the game waits for when its player does not. */
  private rollTimer: ReturnType<typeof setTimeout> | undefined;
  private rollDeadline: number | undefined;
  /** The sentences of the game's language. */
  private readonly say: Phrases;

  constructor(
    private readonly game: Game,
    private party: PartyInfo,
    private readonly logger: Logger,
    private readonly gmTurn: typeof runGmTurn = runGmTurn,
    /** How long a player has to roll before the game rolls for them, where a test sets it: the table's settings say it otherwise. */
    private readonly rollTimeoutMs?: number,
    private readonly holdSeatMs = HOLD_SEAT_MS,
  ) {
    this.say = PHRASES[game.language];
    game.log.subscribe((event) => this.broadcast({ type: 'event', event }));
    game.subscribe((change) => {
      if (change === 'party') this.broadcastParty();
      if (change === 'shop') this.broadcastShop();
      if (change === 'combat') this.broadcastCombat();
      if (change === 'suggestions') this.broadcast({ type: 'suggestions', actions: this.game.suggestions });
      if (change === 'scenario') this.broadcast({ type: 'scenario', scenario: this.game.scenarioView(), shelved: this.game.shelvedScenarios() });
      if (change === 'roll') this.announceRoll();
      if (change === 'settings') this.broadcast({ type: 'settings', ...this.game.settingsView() });
      if (change === 'time') this.broadcast({ type: 'time', time: this.game.timeView() });
    });
    // A roll waits for a player only while someone who may make it is at the table.
    game.attended = (characterId) => this.isOnline(game.ownerOf(characterId) ?? '') || this.claims()[characterId] !== undefined;
  }

  /** Tells the table which roll the game waits for, and makes it when its player takes too long. */
  private announceRoll(): void {
    clearTimeout(this.rollTimer);
    const request = this.game.rollRequest();
    // A table that set no time waits for as long as the roll's player is at it.
    const seconds = this.game.settingsView().current.rollTimeoutSeconds;
    const wait = this.rollTimeoutMs ?? (seconds === null ? null : seconds * 1000);
    this.rollDeadline = request && wait !== null ? Date.now() + wait : undefined;
    if (request && wait !== null) {
      this.rollTimer = setTimeout(() => this.settleRoll(), wait);
      this.rollTimer.unref();
    }
    const help = this.game.rollHelp();
    for (const [socket, player] of this.sockets) {
      this.send(socket, { type: 'roll_request', request, ...(this.rollDeadline ? { deadline: this.rollDeadline } : {}), ...this.helpFor(player, help, 'help') });
    }
  }

  /** The spells that could help the waiting roll, for the characters this player may play: what a character can still cast is its own player's to know. */
  private helpFor<Key extends string>(player: Player, help: RollHelp[], key: Key): { [K in Key]?: RollHelp[] } {
    const own = help.filter((entry) => this.mayPlay(player.user, entry.casterId));
    return (own.length > 0 ? { [key]: own } : {}) as { [K in Key]?: RollHelp[] };
  }

  /** The roll's player is gone or silent: the game makes the roll. */
  private settleRoll(): void {
    try {
      this.afterRoll(this.game.settleRoll());
    } catch (error) {
      this.logger.error({ err: error }, 'Settling a roll failed');
    }
  }

  private afterRoll(report: CombatReport | undefined): void {
    // The fight ended with this roll: the GM tells how, without waiting to be asked.
    if (report?.over) this.requestGm();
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
    return { id, name, founder: members[0]?.username ?? '', members: members.map(seen) };
  }

  /** Sends everyone away for good and lets nobody in again. The game is not played on: no more GM turns, no roll is waited for. */
  close(message: string): void {
    this.closedFor = message;
    this.gmQueued = false;
    clearTimeout(this.rollTimer);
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

  /** Someone joined the party. */
  setMembers(members: readonly User[]): void {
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
  }

  /** The seller's wares, and what the seller pays for what the characters carry. */
  private broadcastShop(): void {
    this.broadcast({ type: 'shop', shop: this.game.shopView() });
  }

  private broadcastCombat(): void {
    for (const [socket, player] of this.sockets) this.send(socket, { type: 'combat', combat: this.combatFor(player) });
  }

  /** The party as this player is shown it: what a character has left to spend is for whoever may play it. */
  private partyFor(player: Player): SeenCharacter[] {
    return this.game.views().map((view) => (this.mayPlay(player.user, view.id) ? view : asOthersSee(view)));
  }

  /** The fight as this player is shown it: the options of the turn are for whoever may take it. */
  private combatFor(player: Player): CombatView | null {
    const combat = this.game.combatView();
    return combat?.options && !this.mayPlay(player.user, combat.currentId) ? asOnlookersSee(combat) : combat;
  }

  /** Whether another user speaks for the character. The same user in a second tab does not count. */
  private claimedByOther(user: User, characterId: string): boolean {
    return [...this.seats()].some((player) => player.user.id !== user.id && player.characterId === characterId);
  }

  /** Seats a signed-in member of the party. */
  connect(socket: WebSocket, user: User, characterId?: string): void {
    if (socket.readyState !== socket.OPEN) return;
    if (this.closedFor !== undefined) return this.turnAway(socket, this.closedFor);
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
    this.heartbeat ??= setInterval(() => this.askAll(), HEARTBEAT_MS).unref();
    this.welcome(socket, player, characterId ?? kept?.characterId ?? undefined, arrived);
    socket.on('pong', () => delete player.asked);
    socket.on('close', (code?: number, reason?: Buffer) => {
      if (this.closedFor !== undefined) return;
      this.sockets.delete(socket);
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
      if (this.closedFor !== undefined) return;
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
    const owed = this.game.rollRequest();
    if (owed && !this.game.attended(owed.characterId)) this.settleRoll();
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
      if (other.user.id !== user.id && other.characterId && this.game.ownerOf(other.characterId) === user.id) other.characterId = null;
    }
    // The player goes on with the character this browser played last, or else with one of their own.
    const own = this.game.party.filter((character) => this.game.ownerOf(character.id) === user.id);
    const wanted = this.game.party.find((character) => character.id === characterId && this.mayPlay(user, character.id));
    player.characterId = (wanted ?? own.find((character) => !character.dead) ?? own[0])?.id ?? null;
    this.send(socket, {
      type: 'welcome',
      protocol: PROTOCOL_VERSION,
      name: user.username,
      characterId: player.characterId,
      history: this.game.log.latest(HISTORY_ON_JOIN),
      gmBusy: this.gmBusy,
      party: this.partyFor(player),
      claims: this.claims(),
      owners: this.owners(),
      table: this.tableView(),
      combat: this.combatFor(player),
      suggestions: this.game.suggestions,
      scenario: this.game.scenarioView(),
      shelved: this.game.shelvedScenarios(),
      language: this.game.language,
      settings: this.game.settingsView(),
      shop: this.game.shopView(),
      time: this.game.timeView(),
      roll: this.game.rollRequest(),
      ...(this.rollDeadline ? { rollDeadline: this.rollDeadline } : {}),
      ...this.helpFor(player, this.game.rollHelp(), 'rollHelp'),
    });
    if (arrived) this.broadcast({ type: 'table', table: this.tableView() });
    if (arrived || player.characterId) this.broadcastParty();
  }

  private handle(socket: WebSocket, player: Player, message: ClientMessage): void {
    switch (message.type) {
      case 'hello':
        return this.fail(socket, 'bad-message', this.say.alreadySeated);
      case 'ping':
        return this.send(socket, { type: 'pong' });
      case 'claim':
        if (message.characterId === null) player.characterId = null;
        else this.claim(player, message.characterId);
        return this.broadcastParty();
      case 'roll':
        this.game.rollDice(player.user.username, message.expression, message.reason);
        return;
      case 'action': {
        if (this.gmBusy) return this.fail(socket, 'gm-busy', this.say.gmBusy);
        const say = (): void => {
          this.game.log.append({
            type: 'player_action',
            actor: player.user.username,
            ...(player.characterId ? { characterId: player.characterId } : {}),
            text: message.text,
          });
        };
        // A spell the words speak of is cast first: what the rules refuse is not said either.
        if (!message.cast) say();
        else if (!player.characterId) throw new OwnershipError(this.say.pickCharacter);
        else this.game.command({ type: 'cast', actorId: player.characterId, ...message.cast } as CombatCommand, say);
        this.game.setSuggestions([]);
        void this.runGm();
        return;
      }
      case 'command': {
        if (!this.mayPlay(player.user, message.command.actorId)) throw new OwnershipError();
        const report = this.game.command(message.command as CombatCommand);
        // The fight just ended, or a spell was cast that only the story can answer: the GM tells, without waiting to be asked.
        if (report.over || report.story) this.requestGm();
        return;
      }
      case 'help_roll':
        if (!this.mayPlay(player.user, message.characterId)) throw new OwnershipError();
        return this.game.helpRoll(message.characterId, message.spell, message.slotLevel);
      case 'answer_roll':
        if (!this.mayPlay(player.user, message.characterId)) throw new OwnershipError();
        return this.afterRoll(this.game.answerRoll(message.characterId, message.accept));
      case 'create_character': {
        // A new character is made the way the table allows.
        this.game.checkAbilityMethod(message.build);
        const character = this.game.createCharacter(message.build, player.user.id, message.replaces);
        if (!player.characterId) {
          player.characterId = character.id;
          this.broadcastParty();
        }
        return;
      }
      case 'remove_character':
        this.own(player, message.characterId);
        return this.game.removeCharacter(message.characterId);
      case 'level_up':
        this.own(player, message.characterId);
        this.game.levelUp(message.characterId, message.choices);
        return;
      case 'prepare_spells':
        this.own(player, message.characterId);
        this.game.prepareSpells(message.characterId, message.spells);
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
      case 'start_scenario':
        if (this.gmBusy) return this.fail(socket, 'gm-busy', this.say.gmBusy);
        if (!this.mayChangeScenario(player.user, message.id, message.resume === true)) return this.fail(socket, 'rule', this.say.founderChangesScenario);
        if (message.resume && message.id !== null) this.game.resumeScenario(message.id);
        else this.game.startScenario(message.id);
        // The GM opens the scenario with its first scene, or takes it up where it was left.
        if (message.id !== null) this.requestGm();
        return;
      case 'raise_party':
        if (this.gmBusy) return this.fail(socket, 'gm-busy', this.say.gmBusy);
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
   * anew, is up to the table's founder.
   */
  private mayChangeScenario(user: User, id: string | null, resume: boolean): boolean {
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
    // What a character called into a fight is played by whoever plays that character.
    const characterId = this.game.speakerFor(actorId);
    const owner = this.game.ownerOf(characterId);
    if (owner === user.id) return true;
    return (owner === null || !this.isOnline(owner)) && !this.claimedByOther(user, characterId);
  }

  /** What stays with a character, such as its levels and spells, is for its owner alone. */
  private own(player: Player, characterId: string): void {
    const owner = this.game.ownerOf(characterId);
    if (owner === null ? this.claimedByOther(player.user, characterId) : owner !== player.user.id) {
      throw new OwnershipError(this.say.ownerOnly);
    }
  }

  private report(socket: WebSocket, error: unknown): void {
    if (error instanceof BuildError) {
      return this.send(socket, { type: 'error', code: 'invalid-build', message: this.say.invalidBuild, issues: error.issues });
    }
    if (error instanceof OwnershipError) return this.fail(socket, 'not-your-character', error.message || this.say.playedByOther);
    if (error instanceof DiceSyntaxError) return this.fail(socket, 'dice-syntax', this.say.diceSyntax);
    if (error instanceof RuleError || error instanceof CharacterError || error instanceof RestError) {
      return this.fail(socket, 'rule', error.message);
    }
    if (error instanceof ScenarioError || error instanceof ScenarioLookupError) return this.fail(socket, 'rule', error.message);
    if (error instanceof GameError) {
      const code: ErrorCode = error.code === 'unknown-character' ? 'unknown-character' : error.code === 'in-combat' ? 'in-combat' : 'rule';
      return this.fail(socket, code, error.message);
    }
    this.logger.error({ err: error }, 'Message handling failed');
    this.fail(socket, 'bad-message', this.say.unexpected);
  }

  /** Runs a GM turn now, or right after the one in progress. */
  private requestGm(): void {
    if (this.closedFor !== undefined) return;
    if (this.gmBusy) this.gmQueued = true;
    else void this.runGm();
  }

  private async runGm(): Promise<void> {
    this.gmTurns += 1;
    const turn = this.gmTurns;
    this.setGmBusy(true, turn);
    try {
      const result: GmTurnResult = await this.gmTurn(this.game, (text) =>
        this.broadcast({ type: 'narration_delta', text, turn }),
      );
      this.game.log.append({ type: 'narration', text: result.narration });
      this.game.setSuggestions(result.suggestions);
      this.logger.info(
        {
          ms: result.durationMs,
          modelCalls: result.modelCalls,
          costUsd: result.costUsd,
          inputTokens: result.inputTokens,
          cacheReadTokens: result.cacheReadTokens,
          outputTokens: result.outputTokens,
        },
        'GM turn finished',
      );
    } catch (error) {
      this.logger.error({ err: error }, 'GM turn failed');
      this.broadcast({
        type: 'error',
        code: 'gm-failed',
        message: this.say.gmFailed,
      });
    } finally {
      this.setGmBusy(false, turn);
    }
    if (this.gmQueued) {
      this.gmQueued = false;
      void this.runGm();
    }
  }

  private setGmBusy(busy: boolean, turn: number): void {
    this.gmBusy = busy;
    this.broadcast({ type: 'gm_status', busy, turn });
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
