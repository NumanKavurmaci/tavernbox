import type { AbilityCheckEvent, GameEvent, NewGameEvent } from '@dnd/shared';
import type { PartyMember, RoundStatus, Suggestion } from '../model.ts';
import {
  MOCK_BEATS,
  MOCK_ENDING,
  MOCK_OPENING,
  MOCK_PARTY,
  MOCK_RESTART,
  type MockBeat,
} from './script.ts';

export interface MockSnapshot {
  events: readonly GameEvent[];
  gmBusy: boolean;
  draft: string;
  error: string | null;
  liveCheck: AbilityCheckEvent | null;
  party: readonly PartyMember[];
  suggestions: readonly Suggestion[];
  round: RoundStatus | null;
}

const OTHER_PLAYER_DELAY_MS = 1400;
const GM_THINK_MS = 900;
const DICE_MOMENT_MS = 2200;
const STREAM_TICK_MS = 28;
const STREAM_CHARS = 4;
const ERROR_VISIBLE_MS = 7000;

const DICE = /^(\d{0,2})d(\d{1,4})\s*(?:([+-])\s*(\d{1,4}))?$/i;

function die(sides: number): number {
  return 1 + Math.floor(Math.random() * sides);
}

/**
 * A pretend game table that runs in the browser. It plays a fixed scene with two
 * scripted fellow players, so the screens can be exercised without a server.
 * Its dice come from Math.random; in the real game every die is rolled by the server.
 */
export class MockTable {
  private state: MockSnapshot = {
    events: [],
    gmBusy: false,
    draft: '',
    error: null,
    liveCheck: null,
    party: MOCK_PARTY,
    suggestions: [],
    round: null,
  };
  private readonly listeners = new Set<() => void>();
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  private seq = 0;
  private beatIndex = 0;
  /** Scripted players who have not sent their action for this round yet. */
  private pendingOthers: MockBeat['others'][number][] = [];

  constructor(private readonly playerName: string) {
    this.narrate(MOCK_OPENING.narration, MOCK_OPENING.suggestions);
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): MockSnapshot => this.state;

  dispose(): void {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
    this.listeners.clear();
  }

  act(text: string): boolean {
    if (this.state.gmBusy || this.state.round?.myAction) return false;
    if (text === MOCK_RESTART) {
      this.restart();
      return true;
    }
    const beat = MOCK_BEATS[this.beatIndex];
    this.append({ type: 'player_action', actor: this.playerName, text });
    if (!beat) {
      this.resolve();
      return true;
    }
    if (!this.state.round) this.pendingOthers = [...beat.others];
    const total = this.state.party.length;
    this.set({
      party: this.state.party.map((member) => (member.isMe ? { ...member, submitted: true } : member)),
      round: { submitted: total - this.pendingOthers.length, total, myAction: text },
    });
    this.scheduleOthers();
    return true;
  }

  retract(): void {
    const round = this.state.round;
    if (!round?.myAction || this.state.gmBusy) return;
    this.clearTimers();
    this.set({
      party: this.state.party.map((member) => (member.isMe ? { ...member, submitted: false } : member)),
      round: { ...round, submitted: round.submitted - 1, myAction: null },
    });
  }

  proceed(): void {
    if (!this.state.round?.myAction || this.state.gmBusy) return;
    this.resolve();
  }

  roll(expression: string, reason?: string): void {
    const match = DICE.exec(expression.trim());
    const count = match ? Number(match[1] || 1) : 0;
    const sides = match ? Number(match[2]) : 0;
    if (!match || count < 1 || count > 20 || sides < 2) {
      this.fail(`Zar ifadesi anlaşılamadı: ${expression}`);
      return;
    }
    const rolls = Array.from({ length: count }, () => die(sides));
    const subtotal = rolls.reduce((sum, value) => sum + value, 0);
    const modifier = match[4] ? Number(match[4]) * (match[3] === '-' ? -1 : 1) : 0;
    this.append({
      type: 'dice_roll',
      actor: this.playerName,
      ...(reason ? { reason } : {}),
      result: {
        expression: expression.trim(),
        terms: [{ count, sides, sign: 1, rolls, subtotal }],
        modifier,
        total: subtotal + modifier,
      },
    });
  }

  dismissCheck(): void {
    if (this.state.liveCheck) this.set({ liveCheck: null });
  }

  private restart(): void {
    this.clearTimers();
    this.beatIndex = 0;
    this.pendingOthers = [];
    this.set({ events: [], suggestions: [], round: null, liveCheck: null });
    this.narrate(MOCK_OPENING.narration, MOCK_OPENING.suggestions);
  }

  private scheduleOthers(): void {
    if (this.pendingOthers.length === 0) {
      this.resolve();
      return;
    }
    this.after(OTHER_PLAYER_DELAY_MS, () => {
      const next = this.pendingOthers.shift();
      const round = this.state.round;
      if (!next || !round) return;
      const character = this.state.party.find((member) => member.id === next.characterId);
      this.append({ type: 'player_action', actor: character?.name ?? next.characterId, text: next.text });
      this.set({
        party: this.state.party.map((member) =>
          member.id === next.characterId ? { ...member, submitted: true } : member,
        ),
        round: { ...round, submitted: round.submitted + 1 },
      });
      this.scheduleOthers();
    });
  }

  /** The GM takes the collected actions: one check, then the narration of its outcome. */
  private resolve(): void {
    this.clearTimers();
    this.pendingOthers = [];
    const beat = MOCK_BEATS[this.beatIndex];
    this.set({
      gmBusy: true,
      round: null,
      suggestions: [],
      party: this.state.party.map((member) => ({ ...member, submitted: false })),
    });
    if (!beat) {
      this.after(GM_THINK_MS, () => this.stream(MOCK_ENDING.narration, MOCK_ENDING.suggestions));
      return;
    }
    this.beatIndex += 1;
    this.after(GM_THINK_MS, () => {
      const check = this.rollCheck(beat);
      this.after(DICE_MOMENT_MS, () =>
        this.stream(check.success ? beat.success : beat.failure, beat.suggestions),
      );
    });
  }

  private rollCheck(beat: MockBeat): AbilityCheckEvent {
    const character = this.state.party.find((member) => member.id === beat.check.characterId);
    const modifier = character?.skills.find((skill) => skill.key === beat.check.skill)?.modifier ?? 0;
    const natural = die(20);
    const total = natural + modifier;
    const event = this.append({
      type: 'ability_check',
      characterId: beat.check.characterId,
      characterName: character?.name ?? beat.check.characterId,
      ability: beat.check.ability,
      skill: beat.check.skill,
      reason: beat.check.reason,
      mode: 'normal',
      rolls: [natural],
      natural,
      modifier,
      total,
      dc: beat.check.dc,
      success: total >= beat.check.dc,
    }) as AbilityCheckEvent;
    this.set({ liveCheck: event });
    return event;
  }

  private narrate(text: string, suggestions: readonly string[]): void {
    this.set({ gmBusy: true, suggestions: [] });
    this.after(GM_THINK_MS, () => this.stream(text, suggestions));
  }

  private stream(text: string, suggestions: readonly string[]): void {
    let shown = 0;
    const tick = () => {
      shown = Math.min(text.length, shown + STREAM_CHARS);
      if (shown < text.length) {
        this.set({ draft: text.slice(0, shown) });
        this.after(STREAM_TICK_MS, tick);
        return;
      }
      this.append({ type: 'narration', text });
      this.set({
        draft: '',
        gmBusy: false,
        suggestions: suggestions.map((suggestion, index) => ({ id: `${this.seq}-${index}`, text: suggestion })),
      });
    };
    tick();
  }

  private append(event: NewGameEvent): GameEvent {
    this.seq += 1;
    const stored = { ...event, seq: this.seq, at: new Date().toISOString() } as GameEvent;
    this.set({ events: [...this.state.events, stored] });
    return stored;
  }

  private fail(message: string): void {
    this.set({ error: message });
    this.after(ERROR_VISIBLE_MS, () => {
      if (this.state.error === message) this.set({ error: null });
    });
  }

  private after(ms: number, run: () => void): void {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      run();
    }, ms);
    this.timers.add(timer);
  }

  private clearTimers(): void {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
  }

  private set(patch: Partial<MockSnapshot>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }
}
