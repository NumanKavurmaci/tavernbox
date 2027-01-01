import { randomUUID } from 'node:crypto';
import type { Character } from '@dnd/rules-engine';
import type { PartySave, SavedAdventure, SavedCharacter } from './party-save.ts';

/** What the game keeps between restarts: its characters, single values such as the fight in progress, and the adventure being played. */
export class GameStore {
  /** Characters of the party by their id in the game. */
  private readonly records = new Map<string, { uid: string; ownerId: string | null; position: number }>();
  private readonly state: Map<string, unknown>;
  private adventure: SavedAdventure | null;

  constructor(private readonly save: PartySave) {
    for (const { uid, ownerId, character } of save.loaded.characters) this.register(character.id, { uid, ownerId });
    this.state = new Map(Object.entries(save.loaded.state));
    this.adventure = save.loaded.adventure;
  }

  loadCharacters(): Character[] {
    return this.save.loaded.characters.map((entry) => entry.character);
  }

  ownerOf(characterId: string): string | null {
    return this.records.get(characterId)?.ownerId ?? null;
  }

  /** Says who a character belongs to before it is first saved, and which stored character it is when there already is one. */
  register(characterId: string, record: Pick<SavedCharacter, 'ownerId'> & Partial<Pick<SavedCharacter, 'uid'>>): void {
    // New characters go to the end of the party.
    const position = Math.max(-1, ...[...this.records.values()].map((entry) => entry.position)) + 1;
    this.records.set(characterId, { uid: record.uid ?? randomUUID(), ownerId: record.ownerId, position });
  }

  saveCharacter(character: Character): void {
    if (!this.records.has(character.id)) this.register(character.id, { ownerId: null });
    const { uid, ownerId, position } = this.records.get(character.id)!;
    this.save.write(
      `INSERT INTO characters (id, user_id, party_id, position, data) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET party_id = excluded.party_id, position = excluded.position, data = excluded.data`,
      [uid, ownerId, this.save.partyId, position, JSON.stringify(character)],
    );
    this.meetHero(uid, character);
  }

  /** Takes a character out of the party. Its owner keeps it; one that belongs to nobody is deleted. */
  releaseCharacter(characterId: string): void {
    const record = this.records.get(characterId);
    if (!record) return;
    this.records.delete(characterId);
    this.save.write(record.ownerId ? 'UPDATE characters SET party_id = NULL WHERE id = ?' : 'DELETE FROM characters WHERE id = ?', [record.uid]);
  }

  /** The character belongs to nobody from now on, and stays in the party. */
  disown(characterId: string): void {
    const record = this.records.get(characterId);
    if (!record?.ownerId) return;
    record.ownerId = null;
    this.save.write('UPDATE characters SET user_id = NULL WHERE id = ?', [record.uid]);
  }

  get<T>(key: string): T | undefined {
    return this.state.get(key) as T | undefined;
  }

  set(key: string, value: unknown): void {
    if (value === undefined || value === null) {
      this.state.delete(key);
      this.save.write('DELETE FROM party_state WHERE party_id = ? AND key = ?', [this.save.partyId, key]);
      return;
    }
    this.state.set(key, value);
    this.save.write(
      'INSERT INTO party_state (party_id, key, value) VALUES (?, ?, ?) ON CONFLICT (party_id, key) DO UPDATE SET value = excluded.value',
      [this.save.partyId, key, JSON.stringify(value)],
    );
  }

  /** Opens a new entry in the party's list of adventures. */
  startAdventure(scenario: { id: string; title: string }, heroes: readonly Character[]): void {
    this.endAdventure();
    this.adventure = { id: randomUUID(), heroes: {} };
    this.save.write('INSERT INTO adventures (id, party_id, scenario_id, title, heroes, started_at) VALUES (?, ?, ?, ?, ?, ?)', [
      this.adventure.id,
      this.save.partyId,
      scenario.id,
      scenario.title,
      '{}',
      new Date().toISOString(),
    ]);
    for (const hero of heroes) this.meetHero(this.records.get(hero.id)!.uid, hero);
  }

  /** Goes on with an adventure that was left, in the entry it already has. */
  resumeAdventure(adventure: SavedAdventure, heroes: readonly Character[]): void {
    this.endAdventure();
    this.adventure = structuredClone(adventure);
    this.save.write('UPDATE adventures SET ended_at = NULL WHERE id = ?', [adventure.id]);
    for (const hero of heroes) this.meetHero(this.records.get(hero.id)!.uid, hero);
  }

  /** The entry of the adventure being played. */
  get currentAdventure(): SavedAdventure | null {
    return this.adventure ? structuredClone(this.adventure) : null;
  }

  endAdventure(): void {
    if (!this.adventure) return;
    this.save.write('UPDATE adventures SET ended_at = ? WHERE id = ?', [new Date().toISOString(), this.adventure.id]);
    this.adventure = null;
  }

  /** Keeps the adventure's list of heroes, with the level each has reached. One who leaves stays on it. */
  private meetHero(uid: string, { build: { name, classId, level, classes } }: Character): void {
    if (!this.adventure) return;
    const known = this.adventure.heroes[uid];
    if (known?.name === name && known.level === level) return;
    this.adventure.heroes[uid] = { name, classId, level, ...(classes?.length ? { classes: classes.map((part) => ({ classId: part.classId, level: part.level })) } : {}) };
    this.save.write('UPDATE adventures SET heroes = ? WHERE id = ?', [JSON.stringify(this.adventure.heroes), this.adventure.id]);
  }
}
