import type { RoundView } from '@dnd/shared';

/** What one player wants to do, held until the whole party has spoken. */
export interface Said {
  actor: string;
  characterId: string;
  text: string;
  /** A spell was cast with it: the words are in the log already and cannot be taken back. */
  fixed?: true;
}

/**
 * The actions of a party collected for one answer of the GM (the table rule `gatherActions`). They wait here, out of
 * the log, until every player has spoken, somebody who has asks to go on, or the time is up.
 */
export class Gathering {
  private readonly said = new Map<string, Said>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private until = 0;

  /** `voters`: the characters the GM waits for right now. `settle`: hands what was said to the GM. */
  constructor(
    private readonly voters: () => string[],
    private readonly settle: (said: Said[]) => void,
  ) {}

  get open(): boolean {
    return this.said.size > 0;
  }

  has(characterId: string): boolean {
    return this.said.has(characterId);
  }

  add(said: Said, seconds: number): void {
    if (!this.open) {
      this.until = Date.now() + seconds * 1000;
      this.timer = setTimeout(() => this.close(), seconds * 1000);
      this.timer.unref();
    }
    this.said.set(said.characterId, said);
    this.check();
  }

  /** Takes back what was said for a character, unless a spell went with it. */
  retract(characterId: string): boolean {
    const mine = this.said.get(characterId);
    if (!mine || mine.fixed) return false;
    this.said.delete(characterId);
    if (!this.open) clearTimeout(this.timer);
    return true;
  }

  /** Everyone at the table has spoken, perhaps because somebody left it: the GM begins. */
  check(): void {
    if (this.open && this.voters().every((id) => this.said.has(id))) this.close();
  }

  close(): void {
    clearTimeout(this.timer);
    if (!this.open) return;
    const said = [...this.said.values()];
    this.said.clear();
    this.settle(said);
  }

  view(characterId: string | null): RoundView | null {
    if (!this.open) return null;
    const mine = characterId === null ? undefined : this.said.get(characterId);
    return {
      said: [...this.said.values()].map(({ characterId, text }) => ({ characterId, text })),
      total: new Set([...this.voters(), ...this.said.keys()]).size,
      mine: mine?.text ?? null,
      ...(mine?.fixed ? { fixed: true as const } : {}),
      until: this.until,
    };
  }
}
