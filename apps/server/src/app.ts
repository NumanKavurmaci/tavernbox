import { existsSync } from 'node:fs';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import websocket from '@fastify/websocket';
import {
  BACKGROUNDS,
  CLASSES,
  CLASS_IDS,
  ELEMENTAL_ADEPT_TYPES,
  ELEMENTAL_AFFINITIES,
  ELEMENTAL_FURIES,
  FAST_CRAFTING,
  FIENDISH_RESILIENCE_TYPES,
  ENERGY_RESISTANCE_TYPES,
  EPIC_BOONS,
  EPIC_BOON_LEVEL,
  GENERAL_FEATS,
  GENERAL_FEAT_DEFS,
  INVOCATIONS,
  MANEUVERS,
  MUSICAL_INSTRUMENTS,
  MULTICLASSING,
  SKILL_FEATURES,
  TOOL_FEATURES,
  combatSuperiority,
  COMPANIONS,
  SAVANT_SCHOOLS,
  savantSpells,
  spellbookSize,
  LANDS,
  MAX_LEVEL,
  METAMAGIC,
  ORIGIN_FEATS,
  POINT_BUY_BUDGET,
  SCHOLAR_SKILLS,
  POINT_BUY_COST,
  PRIMAL_ORDERS,
  SPECIES,
  TOOLS,
  STANDARD_LANGUAGES,
  STANDARD_ARRAY,
  SUPPORTED_SPELLS,
  XP_FOR_LEVEL,
  classLevel,
  cryptoRng,
  deriveSheet,
  implementedFeatures,
  validateBuild,
  wildShapeProblem,
  type CharacterBuild,
  type ClassId,
  type Rng,
} from '@dnd/rules-engine';
import { CharacterDraftSchema, PROTOCOL_VERSION, type BuildPreview } from '@dnd/shared';
import { getLocation, listScenarios, loadScenario, pregens, renderWorldPrimer } from '@dnd/scenarios';
import { allMonsters, allSpells, allWeapons, findArmor, findEquipment, formatChallenge, spellsForClass, srdContent, srdSummary, type SrdSpell } from '@dnd/srd-data';
import Fastify, { type FastifyInstance } from 'fastify';
import { accountRoutes } from './account-routes.ts';
import { Accounts } from './accounts.ts';
import { config } from './config.ts';
import { openDatabase } from './db.ts';
import { gateway } from './gateway.ts';
import { runGmTurn } from './gm/gm.ts';
import { gmTrouble, type GmTrouble } from './gm/trouble.ts';
import { fightMapBoards } from './fight-maps.ts';
import { guideRoutes, highestSpell } from './guide.ts';
import { importLegacySave } from './legacy-save.ts';
import { lostPage } from './lost-page.ts';
import { Parties } from './parties.ts';
import { Practice } from './practice.ts';
import { PHRASES, installLanguage, type Language } from './phrases.ts';
import { noteInSave } from './save-format.ts';
import { SAMPLE_BUILDS } from './sample-party.ts';
import { VERSION } from './version.ts';

export interface AppOptions {
  /** A SQLite file, or a `postgres://` address. */
  database: string;
  /** The version of the game, noted in the saves as the last that opened them. Left out, nothing is noted. */
  version?: string;
  /** The save from before there were users; copied into an empty database when the file exists. */
  legacySavePath?: string;
  /** Where friends reach the server from outside, once the host has opened it. */
  publicUrl?: () => string | undefined;
  webOrigins: readonly string[];
  /** Lets everyone who has the link register and sit down without a table's signup code. Off unless asked for. */
  openTables?: boolean;
  /** Built web app to serve, if the folder exists. */
  webDistPath?: string;
  rng?: Rng;
  gmTurn?: typeof runGmTurn;
  /** Hears after each turn of the AI what kept it from answering; null when it answered. */
  onGm?: (trouble: GmTrouble | null) => void;
  logger?: boolean;
  /** Fill every new table with the four sample characters. Off unless asked for: a new table starts empty. */
  seedParty?: boolean;
  /** The language the game is played in. GAME_LANGUAGE in .env when left out. */
  language?: Language;
}

/**
 * A browser may connect from an allowed origin or from the page this server
 * itself serves. This stops other websites from using a player's browser to
 * reach the game; who the player is, the session token says.
 */
export function isAllowedOrigin(
  origin: string | undefined,
  host: string | undefined,
  allowed: readonly string[],
): boolean {
  if (!origin) return true;
  if (allowed.includes(origin)) return true;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** The turns of the AI, with someone listening to how each went. */
function watched({ gmTurn = runGmTurn, onGm }: AppOptions): typeof runGmTurn {
  if (!onGm) return gmTurn;
  return async (...turn) => {
    try {
      const result = await gmTurn(...turn);
      // The way between the fights of an arena is told without an AI, so it says nothing about one.
      if (result.modelCalls > 0) onGm(null);
      return result;
    } catch (error) {
      // A turn the table stopped itself says nothing about the AI.
      if (!turn[4]?.aborted) onGm(gmTrouble(error, config.gm.provider));
      throw error;
    }
  };
}

export async function buildApp(options: AppOptions): Promise<FastifyInstance> {
  const app = Fastify({ logger: options.logger ?? true });
  const db = await openDatabase(options.database);
  if (options.version) await db.batch([noteInSave('version', options.version)]);
  if (options.legacySavePath && (await importLegacySave(db, options.legacySavePath))) {
    app.log.info('Copied the earlier save into the new database; the first user to register gets it');
  }
  const rng = options.rng ?? cryptoRng();
  const language = options.language ?? installLanguage();
  const content = srdContent();
  const accounts = new Accounts(db);
  const parties = new Parties({ db, logger: app.log, rng, gmTurn: watched(options), seedParty: options.seedParty, openTables: options.openTables, language });
  const practice = new Practice({ logger: app.log, rng, language, charactersOf: (user) => parties.charactersOf(user) });
  app.addHook('onClose', async () => {
    await parties.close();
    await db.close();
  });

  await app.register(cors, { origin: [...options.webOrigins], methods: ['GET', 'POST', 'DELETE'] });
  await app.register(websocket, { options: { maxPayload: 16 * 1024 } });

  accountRoutes(app, accounts, parties, practice, options.publicUrl);
  guideRoutes(app);

  // The language is part of the answer so that the sign-in screen can speak it before anyone signs in.
  app.get('/health', async () => ({ ok: true, language, version: VERSION }));
  app.get('/api/srd', async () => srdSummary());

  // Everything a character creation screen offers. The rules live in the engine's
  // tables; spells and weapons come from the SRD data.
  const spellOptions = (classId: ClassId) => spellsForClass(classId, highestSpell(classId)).map(spellOption);
  const spellOption = (spell: SrdSpell) => ({
      index: spell.index,
      name: spell.name,
      level: spell.level,
      school: spell.school,
      castingTime: spell.castingTime,
      ritual: spell.ritual,
      concentration: spell.concentration,
      /** False when the engine has no mechanics for the spell and the GM decides what it does. */
      supported: SUPPORTED_SPELLS.includes(spell.index),
  });
  /** Fey-Touched, Shadow-Touched: the level 1 spells of the feat's schools, from any class list. */
  const featSpells = (schools: readonly string[]) =>
    allSpells()
      .filter((spell) => spell.level === 1 && schools.includes(spell.school))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(spellOption);
  // Everything a starting kit can hold, by SRD index: the kits' items, the tools a class or a background lets the player pick, and what Fast Crafting makes.
  const kitItems = [
    ...[...Object.values(CLASSES).flatMap((cls) => cls.kits), ...Object.values(BACKGROUNDS).map((background) => background.kit)].flatMap((kit) =>
      kit.items.map((item) => item.index),
    ),
    ...TOOLS,
    ...Object.values(BACKGROUNDS).flatMap((background) => background.toolChoice ?? []),
    ...Object.entries(FAST_CRAFTING).flatMap(([tool, items]) => [tool, ...items]),
  ];
  const kitIndexes = [...new Set(kitItems)].sort();
  const itemNames = Object.fromEntries(kitIndexes.map((index) => [index, findEquipment(index)?.name ?? index]));
  const itemDetails = Object.fromEntries(
    kitIndexes.flatMap((index) => {
      const item = findEquipment(index);
      const armor = findArmor(index);
      if (!item) return [];
      const { category, baseAc, dexBonus, maxDexBonus, strMinimum, stealthDisadvantage } = armor ?? {};
      return [
        [
          index,
          {
            kind: item.kind,
            costGp: item.costGp,
            ...(armor ? { armor: { category, baseAc, dexBonus, maxDexBonus, strMinimum, stealthDisadvantage } } : {}),
            ...(item.contents ? { contents: item.contents } : {}),
          },
        ],
      ];
    }),
  );
  // Beasts a Druid can turn into, with the Druid level that opens each.
  const druidLevels = Array.from({ length: MAX_LEVEL }, (_, index) => index + 1);
  const formsOf = (subclassId?: string) =>
    allMonsters().flatMap((beast) => {
      const minLevel = druidLevels.find((level) => (classLevel('druid', level).wildShapeForms ?? 0) > 0 && !wildShapeProblem(beast.index, level, content, subclassId));
      return minLevel === undefined
        ? []
        : [{ index: beast.index, name: beast.name, challenge: formatChallenge(beast.challengeRating), size: beast.size, minLevel }];
    });
  const wildShapeForms = formsOf();
  const moonForms = formsOf('circle-of-the-moon');
  app.get('/api/creation', async () => ({
    protocol: PROTOCOL_VERSION,
    maxLevel: MAX_LEVEL,
    standardArray: STANDARD_ARRAY,
    pointBuy: { budget: POINT_BUY_BUDGET, cost: POINT_BUY_COST },
    /** The skills a Wizard's Scholar may be picked from. */
    scholarSkills: SCHOLAR_SKILLS,
    /** The languages a new character picks two of, beside Common. */
    languages: STANDARD_LANGUAGES,
    /** The Wizard's rows also say how many level 1+ spells the spellbook holds at that level, a Savant feature's not counted. */
    classes: { ...CLASSES, wizard: { ...CLASSES.wizard, levels: CLASSES.wizard.levels.map((row, index) => ({ ...row, spellbook: spellbookSize(index + 1, false) })) } },
    /** Wizard subclasses: the school each Savant feature adds spellbook spells of, and how many it has added by each Wizard level (index is the level). */
    savants: Object.fromEntries(
      Object.entries(SAVANT_SCHOOLS).map(([feature, school]) => [feature, { school, spells: Array.from({ length: MAX_LEVEL + 1 }, (_, level) => savantSpells(1, level)) }]),
    ),
    /** Experience Points needed for each level; index is the level. */
    xpForLevel: XP_FOR_LEVEL,
    /** Feats a class level can give: the Ability Score Improvement and General feats; Origin feats can be taken too. */
    generalFeats: GENERAL_FEATS,
    /** Epic Boons, for the feat of level 19: listed once the game plays that high. Their definitions are in `generalFeatDefs`, marked `epic`. */
    epicBoons: MAX_LEVEL >= EPIC_BOON_LEVEL ? EPIC_BOONS : [],
    energyResistanceTypes: ENERGY_RESISTANCE_TYPES,
    originFeats: ORIGIN_FEATS,
    /** What each General feat asks for: the abilities it can raise, a score of 13, training, and the spells it brings. */
    generalFeatDefs: GENERAL_FEAT_DEFS,
    /** The level 1 spells a feat lets the player choose from, by feat. */
    featSpells: Object.fromEntries(Object.entries(GENERAL_FEAT_DEFS).flatMap(([id, def]) => (def.magic ? [[id, featSpells(def.magic.schools)]] : []))),
    elementalAdeptTypes: ELEMENTAL_ADEPT_TYPES,
    musicalInstruments: MUSICAL_INSTRUMENTS,
    /** Every tool there is, for a feat that trains any (Skilled). */
    tools: TOOLS,
    /** Crafter: what each kind of Artisan's Tools makes with Fast Crafting; the feat trains three of these tools. */
    fastCrafting: FAST_CRAFTING,
    /** Every class feature and subclass the engine has mechanics for, with its SRD index. */
    implemented: implementedFeatures(),
    species: SPECIES,
    backgrounds: BACKGROUNDS,
    /** The spell list of every class that casts spells, up to the highest spell level it reaches. */
    spells: Object.fromEntries(CLASS_IDS.filter((classId) => CLASSES[classId].spellcastingAbility).map((classId) => [classId, spellOptions(classId)])),
    /** Names of the items in starting kits and of the tools a class lets the player pick, by index. */
    items: itemNames,
    /** What each of those items is: its kind and price, the Armor Class numbers of armor, the contents of a pack. */
    itemDetails,
    /** The options of the build fields that are one pick from a list, by build field. */
    choices: {
      primalOrder: PRIMAL_ORDERS,
      elementalFury: ELEMENTAL_FURIES,
      landType: LANDS,
      elementalAffinity: ELEMENTAL_AFFINITIES,
      fiendishResilience: FIENDISH_RESILIENCE_TYPES,
    },
    /** Battle Master: every maneuver with how it is used, and maneuvers known, Superiority Dice and the sides of one by Fighter level (index is the level). */
    maneuvers: MANEUVERS,
    combatSuperiority: Array.from({ length: MAX_LEVEL + 1 }, (_, level) => combatSuperiority(level)),
    /** Features that add skills or tools of the player's choice (build fields bonusSkills and bonusTools), by feature id. */
    skillFeatures: SKILL_FEATURES,
    /** What each class gives of its starting proficiencies to a character that takes it up later. */
    multiclassing: MULTICLASSING,
    toolFeatures: TOOL_FEATURES,
    /** Sorcerer: Metamagic options with their cost in Sorcery Points. */
    metamagic: METAMAGIC,
    /** Warlock: Eldritch Invocations with the level each needs, the invocation it builds on and the spell it gives. */
    invocations: INVOCATIONS,
    /** Druid: the Beasts Wild Shape can take the form of, and the Druid level each opens at. */
    wildShapeForms,
    /** The same list for a Circle of the Moon Druid, whose forms reach a higher Challenge Rating. */
    moonForms,
    /** Beast Master: the Primal Companions to choose from, with the dice and damage types of Beast's Strike. */
    companions: COMPANIONS,
    weapons: allWeapons().map((weapon) => ({
      index: weapon.index,
      name: weapon.name,
      category: weapon.category,
      ranged: weapon.ranged,
      damageDice: weapon.damageDice,
      damageType: weapon.damageType,
      properties: weapon.properties,
      mastery: weapon.mastery,
    })),
    samples: SAMPLE_BUILDS,
    /** Ready-made characters with a tagline and a play style, from the scenarios package. */
    pregens: pregens(language),
  }));

  // Scenarios to pick from, without spoilers, and what everyone knows about the world.
  // `scene` is the scene tag of the place each one opens at, for its picture.
  app.get('/api/fight-maps', async () => fightMapBoards());
  app.get('/api/scenarios', async () => ({
    scenarios: listScenarios(language).map((summary) => {
      const scenario = loadScenario(summary.id, language);
      return { ...summary, scene: getLocation(scenario, scenario.start.location).scene };
    }),
    world: renderWorldPrimer({ secrets: false, language }),
  }));

  // The sheet a build gives so far and what is still missing. Nothing is saved.
  app.post('/api/characters/preview', async (request, reply): Promise<BuildPreview | { error: string }> => {
    const parsed = CharacterDraftSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: PHRASES[language].invalidDraft });
    const draft = { name: '', level: 1, ...parsed.data } as CharacterBuild;
    return { sheet: deriveSheet(draft, content), issues: validateBuild(draft, content) };
  });

  app.get(
    '/ws',
    {
      websocket: true,
      preValidation: async (request, reply) => {
        if (!isAllowedOrigin(request.headers.origin, request.headers.host, options.webOrigins)) {
          await reply.code(403).send({ error: 'Origin not allowed' });
        }
      },
    },
    (socket) => gateway(socket, accounts, parties, practice, app.log),
  );

  if (options.webDistPath && existsSync(options.webDistPath)) {
    await app.register(fastifyStatic, { root: options.webDistPath });
    // Every table has an address of its own; the page reads it and shows that table.
    app.get('/games/:slug', async (_request, reply) => reply.sendFile('index.html'));
    for (const url of ['/guide', '/guide/*']) app.get(url, async (_request, reply) => reply.sendFile('index.html'));
    // Someone who follows a mistyped link is told so on a page that leads back; a program is answered as ever.
    app.setNotFoundHandler(async (request, reply) => {
      reply.code(404);
      if (request.method === 'GET' && !request.url.startsWith('/api/') && request.headers.accept?.includes('text/html')) return reply.type('text/html; charset=utf-8').send(lostPage(language));
      return reply.send({ message: `Route ${request.method}:${request.url} not found`, error: 'Not Found', statusCode: 404 });
    });
  }

  return app;
}
