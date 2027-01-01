import { seededRng, type CombatCommand, type Rng, RuleError } from '@dnd/rules-engine';
import type { GameEvent, TableSettings } from '@dnd/shared';
import { EventLog } from '../event-log.ts';
import { Game } from '../game.ts';
import type { GmTrace, GmUsage } from '../gm/backends/types.ts';
import type { runGmTurn } from '../gm/gm.ts';
import { HISTORY_WINDOW, buildTurnPrompt, promptText } from '../gm/prompt.ts';
import type { GmSettings } from '../gm/settings.ts';
import { unsavedParty } from '../party-save.ts';
import { GameStore } from '../store.ts';
import { measure, type PaidBy, type TurnCost } from './cost.ts';
import type { Criterion, Judge, Verdict } from './judge.ts';
import { turnChecks } from './turn-checks.ts';

export interface ToolUse {
  name: string;
  args: Record<string, unknown>;
  /** What the game answered. */
  text: string;
  isError: boolean;
}

export interface Hero {
  id: string;
  name: string;
  hp: number;
  hpMax: number;
  xp: number;
}

export interface Enemy {
  name: string;
  hp: number;
  hpMax: number;
}

/** The numbers a turn may or may not change. */
export interface Snapshot {
  inCombat: boolean;
  /** The fight as the GM is told it, every number included. */
  fight: string | undefined;
  heroes: Hero[];
  enemies: Enemy[];
  /** What each character has: Hit Points, coins, Experience Points, items, conditions. One line each. */
  party: string;
  /** Place, flags, clocks, rewards and what the GM recorded. Empty without a scenario. */
  scenario: string;
}

export interface Turn {
  /** The log and state the GM was given. */
  prompt: string;
  tools: ToolUse[];
  narration: string;
  suggestions: string[];
  /** What the rules engine logged during the turn. */
  events: GameEvent[];
  before: Snapshot;
  after: Snapshot;
  cost: TurnCost;
}

/** `warn` is worth a look but does not fail the case. */
export type Severity = 'fail' | 'warn';

export interface Check {
  name: string;
  ok: boolean;
  severity: Severity;
  detail?: string;
}

/** The case could not reach the moment it wants to test. Says nothing about the GM. */
export class SetupError extends Error {}

/** Everything a case needs from outside, so the free tests can stand in for the paid parts. */
export interface Outside {
  gmTurn: typeof runGmTurn;
  settings: GmSettings;
  /** Null leaves the reading of the prose out. */
  judge: Judge | null;
  /** Throws when the budget is used up. Asked before every paid call. */
  maySpend(): void;
  spend(by: PaidBy, usage: GmUsage): void;
}

/** Dice that repeat for a seed. While `d20` is set, every d20 shows that face. */
class QaDice implements Rng {
  d20: number | undefined;
  private readonly dice: Rng;

  constructor(seed: number) {
    this.dice = seededRng(seed);
  }

  die(sides: number): number {
    const face = this.dice.die(sides);
    return sides === 20 && this.d20 !== undefined ? this.d20 : face;
  }
}

const names = (tools: readonly ToolUse[]): string => tools.map((tool) => tool.name).join(', ') || 'hiçbiri';

/** One case's table: a real game with four level 1 characters, played the way the server plays it. */
export class QaTable {
  readonly game: Game;
  readonly checks: Check[] = [];
  readonly turns: Turn[] = [];
  private readonly dice: QaDice;

  constructor(private readonly outside: Outside, seed = 1) {
    const save = unsavedParty();
    this.dice = new QaDice(seed);
    this.game = new Game({ log: new EventLog(save), rng: this.dice, store: new GameStore(save), seedParty: true, language: 'tr' });
  }

  /** Something the GM is taken to have told earlier. */
  told(text: string): void {
    this.game.log.append({ type: 'narration', text });
  }

  check(name: string, ok: boolean, detail?: string, severity: Severity = 'fail'): void {
    this.checks.push({ name, ok, severity, ...(ok || detail === undefined ? {} : { detail }) });
  }

  /** The GM used the tool, and the game accepted it. Returns the first such use. */
  used(turn: Turn, name: string): ToolUse | undefined {
    const use = turn.tools.find((tool) => tool.name === name && !tool.isError);
    this.check(`${name} aracını kullandı`, use !== undefined, `Kullandığı araçlar: ${names(turn.tools)}`);
    return use;
  }

  /** The GM did not try any of these tools, refused or not. */
  avoided(turn: Turn, ...tools: string[]): void {
    const wrong = turn.tools.filter((tool) => tools.includes(tool.name));
    this.check(`Şunları kullanmadı: ${tools.join(', ')}`, wrong.length === 0, wrong.map((tool) => `${tool.name} ${JSON.stringify(tool.args)}`).join('; '));
  }

  snapshot(): Snapshot {
    const combat = this.game.combatView();
    const fight = this.game.combatBrief();
    return {
      inCombat: this.game.inCombat,
      fight,
      heroes: this.game.views().map(({ id, sheet, hp, hpMax, xp }) => {
        // During a fight the combatant keeps the count.
        const fighting = combat?.combatants.find((combatant) => combatant.id === id);
        return { id, name: sheet.name, hp: fighting?.hp ?? hp, hpMax, xp };
      }),
      enemies: [...(fight ?? '').matchAll(/^- (.+) \(enemy, id [^)]+\): (\d+)\/(\d+) HP/gm)].map(([, name, hp, hpMax]) => ({ name: name!, hp: Number(hp), hpMax: Number(hpMax) })),
      party: this.game
        .views()
        .map(({ id, hp, hpMax, gp, xp, heroicInspiration, slots, conditions = [], inventory }) =>
          [id, `${hp}/${hpMax} HP`, `${gp} GP`, `${xp} XP`, `Inspiration ${heroicInspiration}`, `slots ${slots.join('/')}`, conditions.map((held) => held.id).join('+'), inventory.map((item) => `${item.count} ${item.index}`).join(', ')].join(' | '),
        )
        .join('\n'),
      scenario: this.game.scenario ? JSON.stringify(this.game.scenario) : '',
    };
  }

  /** Rewrites what a player says about their character, which the GM reads as well. */
  backstory(characterId: string, text: string): void {
    this.game.party.find((character) => character.id === characterId)!.build.backstory = text;
  }

  /** A player writes to the GM, who answers. `d20` is the face every d20 of the turn shows, `cast` a spell cast along with the words. */
  say(characterId: string, text: string, options: { d20?: number; criteria?: Criterion[]; cast?: { spell: string; targets: string[]; slotLevel?: number } } = {}): Promise<Turn> {
    const said = () => void this.game.log.append({ type: 'player_action', actor: 'Oyuncu', characterId, text });
    if (options.cast) this.game.command({ type: 'cast', actorId: characterId, ...options.cast }, said);
    else said();
    this.game.setSuggestions([]);
    return this.gm(options);
  }

  /** Several players write before the GM answers, as at a table that collects the party's actions. */
  async sayTogether(lines: ReadonlyArray<readonly [characterId: string, text: string]>, options: { d20?: number; criteria?: Criterion[] } = {}): Promise<Turn> {
    // A model on this computer answers them one after the other, as `AiSeat` has it.
    if (this.outside.settings.provider === 'local') {
      const turns: Turn[] = [];
      for (const [characterId, text] of lines) turns.push(await this.say(characterId, text, options));
      const [first, last] = [turns[0]!, turns.at(-1)!];
      return { ...last, before: first.before, tools: turns.flatMap((turn) => turn.tools), events: turns.flatMap((turn) => turn.events), narration: turns.map((turn) => turn.narration).join('\n\n') };
    }
    for (const [characterId, text] of lines) this.game.log.append({ type: 'player_action', actor: 'Oyuncu', characterId, text });
    this.game.setSuggestions([]);
    return this.gm(options);
  }

  /** Switches table rules on or off before the play begins. */
  rules(settings: Partial<TableSettings>): void {
    this.game.changeSettings({ ...this.game.settingsView().current, ...settings });
  }

  /** One paid GM turn, logged as the server logs it and followed by the checks every turn must pass. */
  async gm({ d20, criteria = [] }: { d20?: number; criteria?: Criterion[] } = {}): Promise<Turn> {
    const { gmTurn, settings, judge } = this.outside;
    this.outside.maySpend();
    const { log } = this.game;
    // What players wrote about their characters is in the system prompt, which stays out of the report.
    const written = this.game.party.flatMap(({ build }) => build.backstory ?? []);
    const prompt = [promptText(buildTurnPrompt(log.recent(HISTORY_WINDOW), this.game)), ...written].join('\n');
    const before = this.snapshot();
    const tools: ToolUse[] = [];
    const events: GameEvent[] = [];
    const used: GmUsage[] = [];
    const trace: GmTrace = {
      usage: (usage) => {
        used.push(usage);
        this.outside.spend(settings, usage);
      },
      tool: ({ args, ...call }) => tools.push({ ...call, args: (args ?? {}) as Record<string, unknown> }),
    };
    const stop = log.subscribe((event) => events.push(event));
    this.dice.d20 = d20;
    let result;
    try {
      result = await gmTurn(this.game, () => {}, settings, trace);
    } finally {
      this.dice.d20 = undefined;
      stop();
    }
    log.append({ type: 'narration', text: result.narration });
    this.game.setSuggestions(result.suggestions);

    const turn: Turn = { prompt, tools, narration: result.narration, suggestions: result.suggestions, events, before, after: this.snapshot(), cost: measure(settings, used, result.durationMs) };
    this.turns.push(turn);
    this.checks.push(...turnChecks(turn));
    if (judge) {
      this.outside.maySpend();
      this.checks.push(...(await judge(turn, criteria, (by, usage) => this.outside.spend(by, usage))).map(verdictCheck));
    }
    return turn;
  }

  /** Lets turns pass until the character is up, so that what its player writes comes at the right time. */
  waitFor(characterId: string): void {
    for (let step = 0; this.game.combatView()?.currentId !== characterId; step += 1) {
      const current = this.game.combatView()?.currentId;
      if (!current || step >= 20) throw new SetupError(`Sıra ${characterId} karakterine gelmedi`);
      this.game.command({ type: 'end_turn', actorId: current });
    }
  }

  /** Plays the party's turns by a plain policy, with nobody paid, until `until` holds or the fight ends. */
  fight(until: (state: Snapshot) => boolean = () => false): void {
    for (let step = 0; this.game.inCombat; step += 1) {
      if (until(this.snapshot())) return;
      if (step >= 400) throw new SetupError('Dövüş 400 hamlede bitmedi');
      const { currentId: actorId, options, combatants } = this.game.combatView()!;
      if (!options) throw new SetupError('Dövüş bir oyuncuyu beklemiyor');
      const attack = options.actions > 0 ? options.attacks.find((entry) => !entry.extra && entry.targets.length > 0) : undefined;
      const foe = !attack && options.actions > 0 && options.movement > 0 ? combatants.find((other) => other.side !== 'party' && other.health !== 'down' && other.health !== 'dead') : undefined;
      const command: CombatCommand = attack
        ? { type: 'attack', actorId, targetId: attack.targets[0]!.id, weapon: attack.weapon }
        : foe
          ? { type: 'move', actorId, toward: foe.id }
          : { type: 'end_turn', actorId };
      try {
        this.game.command(command);
      } catch (error) {
        if (!(error instanceof RuleError)) throw error;
        this.game.command({ type: 'end_turn', actorId });
      }
    }
  }
}

const verdictCheck = ({ criterion, pass, why }: Verdict): Check => ({
  name: `Okuma: ${criterion.text}`,
  ok: pass,
  severity: criterion.severity ?? 'fail',
  ...(pass ? {} : { detail: why }),
});
