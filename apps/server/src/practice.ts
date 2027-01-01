import { CLASSES, MAX_LEVEL, SUBCLASS_LEVEL, classesOf, cryptoRng, longRest, type Character, type Rng } from '@dnd/rules-engine';
import { encounterMapsOn, partyBudget } from '@dnd/scenarios';
import type { PracticeOptions, PracticeSetup, User } from '@dnd/shared';
import { allMonsters, findMonster } from '@dnd/srd-data';
import type { WebSocket } from 'ws';
import { AccountError } from './accounts.ts';
import { EventLog } from './event-log.ts';
import { Game, MAX_MONSTERS, type CombatSetup } from './game.ts';
import { READY_HEROES, content, hero, type HeroId } from './heroes.ts';
import { Hub, type Logger } from './hub.ts';
import { unsavedParty, type SavedCharacter } from './party-save.ts';
import { installLanguage, type Language } from './phrases.ts';
import { GameStore } from './store.ts';

/** The "party" a connection names to sit down at its own practice fight. */
export const PRACTICE_ID = 'practice';

/** The maps of the scenarios have two or three zones. */
const ZONE_NAMES: Readonly<Record<Language, readonly string[]>> = { tr: ['Yakın', 'Orta', 'Uzak'], en: ['Near', 'Middle', 'Far'] };

interface PracticeTable {
  game: Game;
  hub: Hub;
  /** The fight that begins once its player sits down, so that they roll their own Initiative. */
  waiting: CombatSetup | null;
}

interface PracticeSettings {
  logger: Logger;
  rng?: Rng | undefined;
  language?: Language | undefined;
  /** The user's own characters, wherever they are, as they stand now. */
  charactersOf: (user: User) => Promise<Array<{ uid: string; character: Character }>>;
}

/**
 * Fights for trying the rules out: one player, heroes and enemies of their
 * choice, and no Game Master, neither AI nor human. The game plays the
 * enemies. Nothing is saved: own characters take part as copies, and a user
 * has one such fight at a time.
 */
export class Practice {
  private readonly tables = new Map<string, PracticeTable>();
  private readonly rng: Rng;

  constructor(private readonly settings: PracticeSettings) {
    this.rng = settings.rng ?? cryptoRng();
  }

  async options(user: User): Promise<PracticeOptions> {
    const own = await this.settings.charactersOf(user);
    return {
      running: this.tables.get(user.id)?.game.inCombat ?? false,
      maxLevel: MAX_LEVEL,
      maxMonsters: MAX_MONSTERS,
      heroes: READY_HEROES.map((id) => {
        const { classId, subclassId } = hero(id, SUBCLASS_LEVEL).build;
        const { name, subclasses } = CLASSES[classId];
        return { id, className: name, subclassName: (subclasses.find((entry) => entry.id === subclassId) ?? subclasses[0])?.name ?? '' };
      }),
      characters: own.map(({ uid, character: { build, dead } }) => ({ id: uid, name: build.name, className: CLASSES[build.classId].name, level: build.level, ...(build.classes?.length ? { classLine: classesOf(build).map((part) => `${CLASSES[part.classId].name} ${part.level}`).join(' / ') } : {}), dead })),
      monsters: allMonsters()
        .map(({ index, name, challengeRating, xp }) => ({ index, name, cr: challengeRating, xp }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      budgets: Array.from({ length: MAX_LEVEL }, (_, index) => partyBudget([index + 1])),
    };
  }

  /** Draws the fight up. It takes the place of the one the user had. */
  async prepare(user: User, setup: PracticeSetup): Promise<void> {
    const unknown = setup.monsters.find(({ monster }) => !findMonster(monster));
    if (unknown) throw new AccountError('invalid', 'Bu yaratık kural verisinde yok.');
    if (setup.monsters.reduce((sum, { count }) => sum + count, 0) > MAX_MONSTERS) throw new AccountError('invalid', `Bir dövüşte en çok ${MAX_MONSTERS} düşman olabilir.`);
    const characters = await this.heroes(user, setup);
    const { logger, language } = this.settings;
    const save = unsavedParty(characters);
    const game = new Game({ log: new EventLog(save), rng: this.rng, store: new GameStore(save), ...(language !== undefined ? { language } : {}) });
    const hub = new Hub(game, { id: PRACTICE_ID, name: game.language === 'en' ? 'Practice fight' : 'Deneme dövüşü', members: [user] }, logger, null);
    this.tables.get(user.id)?.hub.close('Yeni bir deneme dövüşü kuruldu.');
    this.tables.set(user.id, { game, hub, waiting: this.fight(setup) });
  }

  /** Seats the user at their fight, which begins the first time they sit down. */
  seat(socket: WebSocket, user: User, characterId?: string): void {
    const table = this.tables.get(user.id);
    if (!table) throw new AccountError('no-party', 'Süren bir deneme dövüşün yok. Yenisini kur.', 404);
    table.hub.connect(socket, user, characterId);
    const { waiting } = table;
    table.waiting = null;
    if (waiting) table.game.startCombat(waiting);
  }

  private async heroes(user: User, { heroes, level }: PracticeSetup): Promise<SavedCharacter[]> {
    const own = heroes.some((entry) => 'character' in entry) ? await this.settings.charactersOf(user) : [];
    const used = new Map<string, number>();
    return heroes.map((entry, index) => {
      let character: Character;
      if ('character' in entry) {
        const found = own.find(({ uid }) => uid === entry.character);
        if (!found || found.character.dead) throw new AccountError('no-character', 'Bu karakter ölmüş ya da artık yok. Başka birini seç.', 409);
        character = structuredClone(found.character);
      } else {
        if (!READY_HEROES.includes(entry.ready as HeroId)) throw new AccountError('invalid', 'Bu hazır kahraman yok.');
        character = hero(entry.ready as HeroId, level);
      }
      // Two of a kind keep their names apart.
      const { name } = character.build;
      const nth = (used.get(name) ?? 0) + 1;
      used.set(name, nth);
      character = { ...character, id: `hero-${index + 1}`, build: { ...character.build, name: nth > 1 ? `${name} ${nth}` : name } };
      // Everyone comes rested, whatever their own story has done to them.
      return { uid: character.id, ownerId: user.id, character: 'character' in entry ? longRest(character, content, this.rng).character : character };
    });
  }

  private fight({ monsters, theme, light }: PracticeSetup): CombatSetup {
    // The ground is that of one of the scenarios' own maps, another one each time.
    const maps = encounterMapsOn(theme);
    const { light: _light, lair: _lair, ...map } = maps[this.rng.die(maps.length) - 1]!;
    const [near, ...further] = ZONE_NAMES[this.settings.language ?? installLanguage()];
    const zones = [near!, ...further.slice(-(map.zones.length - 1))];
    return { monsters, zones, map, ...(light === 'bright' ? {} : { light }) };
  }
}
