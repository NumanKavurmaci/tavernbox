import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { playSound } from '../sound.ts';
import {
  CharacterBuildSchema,
  CharacterDraftSchema,
  DEFAULT_TABLE_SETTINGS,
  FeatChoiceSchema,
  InvocationChoiceSchema,
  LevelFeatSchema,
  LevelUpChoicesSchema,
  classLine,
  classPart,
  classesOf,
  withPart,
  type BuildIssue,
  type BuildPreview,
  type CharacterBuild,
  type CharacterSheet,
} from '@dnd/shared';
import { Cards, Chips } from '../components/choices.tsx';
import { FeatureList } from '../components/Features.tsx';
import { Icon, abilityIcon, classIcon } from '../components/Icon.tsx';
import { IconChoice, IconPicks, IconStrip, type TileOption } from '../components/IconPicks.tsx';
import { locale, ruleTermOf, t, tx } from '../i18n.ts';
import { METHOD_NAMES, abilityFullName, abilityName, optionName, signed, sizeName, termName } from '../labels.ts';
import type { CharacterProgress, GameView } from '../model.ts';
import {
  ABILITY_IDS,
  abilitiesOf,
  applyRecommended,
  baseScores,
  lowestScore,
  mainAbility,
  pointsLeft,
  recommendedIncreases,
  recommendedScores,
  startAbilities,
  swapPick,
  toggleIncrease,
  type AbilityMethod,
  type AbilityState,
} from './abilities.ts';
import {
  loadCreation,
  previewDraft,
  type BackgroundOption,
  type ClassOption,
  type CastingRow,
  type ManeuverUse,
  type SpeciesOption,
  type SpellOption,
  type SubclassOption,
  type CreationData,
  type Draft,
  type Pregen,
  type WeaponOption,
} from './api.ts';
import {
  ALL_SKILLS,
  FeatPicker,
  Field,
  Issues,
  LevelFeatPicker,
  PickRows,
  SpellList,
  MASTERED_LEVELS,
  asksChoices,
  blankFeat,
  featIsFull,
  masterable,
  masteryOptions,
  toolOption,
  skillOption,
  spellsOf,
  useSpellTile,
  type Held,
  type LevelFeat,
  type Skill,
} from './pickers.tsx';
import { InvocationPicker } from './Invocations.tsx';
import { featureIcon } from '../featureIcons.ts';
import type { IconName } from '../iconPaths.ts';
import { originIcon } from '../originIcons.ts';
import { useBack } from '../route.ts';
import { SUBCLASS_LEVEL, subclassIcon } from '../subclassIcons.ts';
import { dropDraft, readDrafts, saveDraft, type SavedDraft } from './drafts.ts';
import { startsWithoutFocus } from './focus.ts';
import { KitContents } from './Kit.tsx';
import { describe, issueText } from './tr.ts';

type BuildField = keyof CharacterBuild;
type StepId = 'level' | 'class' | 'subclass' | 'species' | 'lineage' | 'background' | 'background-choices' | 'abilities' | 'skills' | 'mastery' | 'choices' | 'spells' | 'identity';
type Step = {
  id: StepId;
  title: string;
  fields: readonly BuildField[];
  /** A half step: what the pick of the step before it still asks for. Left out when that pick asks for nothing. */
  follows?: true;
};

const STEPS: readonly Step[] = [
  { id: 'class', title: t('Sınıf'), fields: ['classId'] },
  { id: 'subclass', title: t('Alt sınıf'), fields: ['subclassId'], follows: true },
  { id: 'species', title: t('Irk'), fields: ['speciesId'] },
  { id: 'lineage', title: t('Soy'), fields: ['lineage', 'size', 'speciesSkill', 'speciesSpellAbility', 'humanFeat'], follows: true },
  { id: 'background', title: t('Geçmiş'), fields: ['backgroundId'] },
  { id: 'background-choices', title: t('Geçmiş'), fields: ['backgroundTool', 'backgroundFeat'], follows: true },
  { id: 'abilities', title: t('Kabiliyetler'), fields: ['abilityMethod', 'baseAbilities', 'backgroundIncreases'] },
  { id: 'skills', title: t('Sınıf becerileri'), fields: ['classSkills', 'classTools'] },
  { id: 'mastery', title: t('Silah Ustalığı'), fields: ['weaponMasteries'] },
  {
    id: 'choices',
    title: t('Seçimler'),
    fields: [
      'expertise',
      'scholarSkill',
      'fightingStyle',
      'additionalFightingStyle',
      'divineOrder',
      'blessedStrikes',
      'primalOrder',
      'elementalFury',
      'landType',
      'elementalAffinity',
      'fiendishResilience',
      'primalSkill',
      'bonusSkills',
      'bonusTools',
      'maneuvers',
      'huntersPrey',
      'defensiveTactics',
      'companion',
      'wildShapeForms',
      'metamagic',
      'invocations',
      'feats',
    ],
  },
  { id: 'spells', title: t('Büyüler'), fields: ['cantrips', 'spellbook', 'preparedSpells', 'magicalDiscoveries', 'mysticArcanum', 'mysticArcana', 'spellMastery', 'signatureSpells'] },
  { id: 'identity', title: t('Ad ve eşya'), fields: ['kit', 'backgroundKit', 'languages', 'name', 'backstory'] },
];

const shape = CharacterBuildSchema.shape;
const FIGHTING_STYLES = shape.fightingStyle.unwrap().options;
/** Features that ask for one pick from a short list: the feature, the build field it fills and what the options are. */
const PICKS: readonly { feature: string; field: BuildField; title?: string; options?: readonly string[] }[] = [
  { feature: 'divine-order', field: 'divineOrder', options: shape.divineOrder.unwrap().options },
  { feature: 'blessed-strikes', field: 'blessedStrikes', options: shape.blessedStrikes.unwrap().options },
  { feature: 'hunters-prey', field: 'huntersPrey', options: shape.huntersPrey.unwrap().options },
  { feature: 'defensive-tactics', field: 'defensiveTactics', options: shape.defensiveTactics.unwrap().options },
  { feature: 'primal-order', field: 'primalOrder' },
  { feature: 'elemental-fury', field: 'elementalFury' },
  { feature: 'circle-of-the-land-spells', field: 'landType', title: 'Circle of the Land' },
  { feature: 'elemental-affinity', field: 'elementalAffinity' },
  { feature: 'fiendish-resilience', field: 'fiendishResilience' },
];
/** The features of the classes themselves that the choices step asks about, beside PICKS. */
const CLASS_CHOICES = ['expertise', 'scholar', 'fighting-style', 'additional-fighting-style', 'primal-knowledge'];
/** Build fields that stand or fall with a feature, so a subclass without the feature does not ask for them. */
const featureFields = (data: CreationData): readonly { feature: string; field: BuildField }[] => [
  ...PICKS,
  ...Object.keys(data.skillFeatures).map((feature) => ({ feature, field: 'bonusSkills' as const })),
  ...Object.keys(data.toolFeatures).map((feature) => ({ feature, field: 'bonusTools' as const })),
  { feature: 'combat-superiority', field: 'maneuvers' },
  { feature: 'primal-companion', field: 'companion' },
  // Stronger Beasts come within reach with the subclass, so the known forms are open to change.
  { feature: 'circle-forms', field: 'wildShapeForms' },
];
const CASTING_FIELDS: readonly BuildField[] = ['cantrips', 'preparedSpells'];
const MANEUVER_USES: Readonly<Record<ManeuverUse, string>> = {
  narrative: t('savaş dışında, GM yorumlar'),
  free: t('hareketinden 5 ft'),
  attack: t('bir saldırının yerine'),
  hit: t('saldırın isabet edince'),
  miss: t('saldırın ıskalayınca'),
  bonus: t('Bonus Aksiyon'),
  reaction: t('Reaksiyon'),
};
const COMPANION_TEXT: Readonly<Record<string, string>> = {
  land: t('Karada hızlı koşar ve tırmanır. En sert vuran yoldaş.'),
  sea: t('Suda yaşar. Vurduğu düşmanı yakalar (Yakalanmış).'),
  sky: t('Uçar ve düşmanın yanından Fırsat Saldırısı yemeden ayrılır. En zayıf vuran yoldaş.'),
};
const COMPANION_ICONS: Readonly<Record<string, IconName>> = { land: 'wolf-head', sea: 'trident', sky: 'eagle-head' };
const DISCOVERIES = 2;
const ARCANUM_LEVEL = 6;
/** The further arcana, by spell level: each comes with the Warlock level after which slots of that level do. */
const HIGHER_ARCANA = [7, 8, 9].map((spell) => ({ spell, from: 2 * spell - 1 }));
/** Wizard: Signature Spells takes two spells of this level. */
const SIGNATURE_LEVEL = 3;
const BLANK_FEAT: LevelFeat = { id: 'ability-score-improvement', increases: {} };
const MENTAL_ABILITIES = shape.speciesSpellAbility.unwrap().options;
const MAX_NAME = 40;
const MAX_BACKSTORY = 600;

/** New characters start here and level up by playing; a scenario that starts higher raises them itself. */
const STARTING_LEVEL = 1;

/** What a player chose apart from the class; everything else in a build starts over with another class. */
const CLASS_FIELDS = (Object.keys(shape) as BuildField[]).filter(
  (field) =>
    !['name', 'backstory', 'level', 'backgroundKit'].includes(field) &&
    !STEPS.some((step) => ['species', 'lineage', 'background', 'background-choices', 'abilities'].includes(step.id) && step.fields.includes(field)),
);

const EMPTY: Draft = { name: '', level: STARTING_LEVEL, abilityMethod: 'point-buy', backgroundIncreases: {}, classSkills: [] };

/** Everything a step needs to show its choices and change the draft. */
interface Ctx {
  data: CreationData;
  serverUrl: string;
  draft: Draft;
  patch: (change: Draft) => void;
  sheet: CharacterSheet | null;
  /** The ways of setting ability scores this table allows. */
  methods: readonly AbilityMethod[];
  /** The sets of scores this player has rolled with 4d6, how many the table allows (null: any number), and the button for one more. */
  rolls: { sets: ReadonlyArray<readonly number[]>; limit: number | null; roll: () => boolean; failed: boolean };
  /** Spells ask for their components at this table. */
  components: boolean;
  /** What the server still misses about these fields. */
  issues: (...fields: BuildField[]) => BuildIssue[];
  /** At a level-up: the character as it is, and the only choices the new level opens. Null for a new character. */
  before: { build: CharacterBuild; fields: ReadonlySet<BuildField> } | null;
  /** The character whose level it is, with all its classes; `before` and the draft are the class the level is in. */
  whole?: CharacterBuild | undefined;
  /** At a level-up of a character that can have several classes: the sheet it has now, what its next level can be in, and the way to pick another. */
  several: { sheet: CharacterSheet; options: readonly LevelUpClass[]; pick: (classId: ClassId) => void } | null;
  /** What the other classes of the character have given it, so that none of it is taken twice. */
  beside: { skills: readonly string[]; expertise: readonly string[]; styles: readonly string[]; spells: readonly string[] };
}

type ClassId = CharacterBuild['classId'];
type LevelUpClass = NonNullable<CharacterProgress['levelUpClasses']>[number];

const NOTHING_BESIDE: Ctx['beside'] = { skills: [], expertise: [], styles: [], spells: [] };

/** What a character has that does not come from this part of its build: its other classes, and the rest of it. */
function besideOf(sheet: CharacterSheet, part: CharacterBuild): Ctx['beside'] {
  const own = (picks: readonly string[] | undefined) => (pick: string) => !picks?.includes(pick);
  return {
    skills: sheet.skillProficiencies.filter(own([...part.classSkills, ...(part.bonusSkills ?? []), ...(part.primalSkill ? [part.primalSkill] : [])])),
    expertise: sheet.skillExpertise.filter(own(part.expertise)),
    styles: sheet.fightingStyles.filter((style) => style !== part.fightingStyle && style !== part.additionalFightingStyle),
    spells: sheet.spells.filter((spell) => spell.level === 0 && (spell.of ?? sheet.classId) !== part.classId).map((spell) => spell.index),
  };
}

/** The class as one that is taken up after another gives it: fewer proficiencies, and weapons as the whole character knows them. */
function asLater(data: CreationData, cls: ClassOption, sheet: CharacterSheet): ClassOption {
  const given = data.multiclassing?.[cls.id];
  const { toolChoices: _all, ...rest } = cls;
  return {
    ...rest,
    skillChoices: given?.skills ?? { choose: 0, from: [] },
    weaponTraining: [...new Set([...sheet.weaponTraining, ...(given?.weapons ?? [])])],
    ...(given?.toolChoices ? { toolChoices: given.toolChoices } : {}),
  };
}

/** The draft as the server accepts it for a preview, or null while the three basics are open. */
function forPreview(draft: Draft): Draft | null {
  if (!draft.classId || !draft.speciesId || !draft.backgroundId) return null;
  const clean: Draft = { ...draft, name: (draft.name ?? '').trim() };
  // A feat with choices still open does not fit the wire format; left out, the server reports it as missing.
  if (!FeatChoiceSchema.safeParse(clean.backgroundFeat).success) delete clean.backgroundFeat;
  if (!FeatChoiceSchema.safeParse(clean.humanFeat).success) delete clean.humanFeat;
  if (clean.feats) clean.feats = clean.feats.filter((feat) => LevelFeatSchema.safeParse(feat).success);
  if (clean.invocations) {
    clean.invocations = clean.invocations.map((entry) => (InvocationChoiceSchema.safeParse(entry).success ? entry : { ...entry, feat: undefined }));
  }
  const parsed = CharacterDraftSchema.safeParse(clean);
  return parsed.success ? (parsed.data as Draft) : null;
}

/** `whole`: at a level-up, the character whose class the draft is. */
function usePreview(serverUrl: string, draft: Draft, whole: CharacterBuild | undefined) {
  const [state, setState] = useState<{ preview: BuildPreview | null; pending: boolean; failed: boolean }>({
    preview: null,
    pending: false,
    failed: false,
  });
  const body = useMemo(() => {
    const payload = forPreview(draft);
    return payload ? JSON.stringify(whole ? withPart(whole, payload as CharacterBuild) : payload) : null;
  }, [draft, whole]);

  useEffect(() => {
    if (!body) {
      setState({ preview: null, pending: false, failed: false });
      return;
    }
    setState((previous) => ({ ...previous, pending: true }));
    const controller = new AbortController();
    const timer = setTimeout(() => {
      previewDraft(serverUrl, JSON.parse(body) as Draft, controller.signal).then(
        (preview) => setState({ preview, pending: false, failed: false }),
        () => {
          if (!controller.signal.aborted) setState((previous) => ({ ...previous, pending: false, failed: true }));
        },
      );
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [serverUrl, body]);

  return state;
}

/** The subclass of a draft: the one it names, or the only one its class has. */
function subclassOf(cls: ClassOption, draft: Draft): SubclassOption | undefined {
  const all = cls.subclasses ?? [];
  return all.find((entry) => entry.id === draft.subclassId) ?? (all.length === 1 ? all[0] : undefined);
}

/** How many kinds of weapon a character of this level has the mastery of. */
const masteriesOf = (cls: ClassOption, draft: Draft): number => cls.levels[(draft.level ?? 1) - 1]?.weaponMasteries ?? 0;

/** Whether the new level asks for a subclass and the player has not picked one yet. */
const subclassUndecided = ({ before, draft }: Pick<Ctx, 'before' | 'draft'>): boolean =>
  before?.fields.has('subclassId') === true && draft.subclassId === undefined;

/** Every feature some subclass of the class gives, at any level. */
const subclassFeatures = (cls: ClassOption): string[] => (cls.subclasses ?? []).flatMap((subclass) => Object.values(subclass.features).flat());

/** The build fields that depend on which subclass a character of this class has. */
function subclassFields(data: CreationData, cls: ClassOption): BuildField[] {
  const given = subclassFeatures(cls);
  return [
    ...featureFields(data).flatMap(({ feature, field }) => (given.includes(feature) ? [field] : [])),
    ...(cls.spellcastingAbility ? [] : CASTING_FIELDS),
  ];
}

/**
 * The choices a new level opens. The server lists them for the build as it was; a subclass picked on the
 * way brings its own in place of those of the subclass the server assumed.
 */
function levelFields(data: CreationData, listed: ReadonlySet<BuildField>, draft: Draft): ReadonlySet<BuildField> {
  const cls = draft.classId ? data.classes[draft.classId] : undefined;
  if (!cls || !listed.has('subclassId')) return listed;
  const subclass = subclassOf(cls, draft);
  const brought = featuresAt(cls, draft.level ?? 1, subclass).filter((feature) => subclassFeatures(cls).includes(feature));
  const dependent = subclassFields(data, cls);
  return new Set([
    ...[...listed].filter((field) => !dependent.includes(field)),
    ...featureFields(data).flatMap(({ feature, field }) => (brought.includes(feature) ? [field] : [])),
    ...(subclass?.casting ? CASTING_FIELDS : []),
  ]);
}

/** Whose spell list a character uses and its row in the casting table: the class's, or that of a subclass that casts. */
function castingOf(cls: ClassOption, draft: Draft): { list: string; row: CastingRow | undefined } | undefined {
  const at = (draft.level ?? 1) - 1;
  if (cls.spellcastingAbility) return { list: cls.id, row: cls.levels[at] };
  const casting = subclassOf(cls, draft)?.casting;
  return casting && { list: casting.list, row: casting.levels[at] };
}

/** Cantrips a build may pick: Thaumaturge and Magician bring one on top of the class table. */
const cantripsOf = (row: CastingRow | undefined, draft: Draft): number =>
  (row?.cantrips ?? 0) + (draft.divineOrder === 'thaumaturge' || draft.primalOrder === 'magician' ? 1 : 0);

/** A build made before its class had a second subclass has the first one, which is how the server reads it. */
function withSubclass(cls: ClassOption | undefined, build: CharacterBuild): CharacterBuild {
  const first = cls?.subclasses?.[0];
  const given = first && Object.keys(first.features).some((at) => Number(at) <= build.level);
  return build.subclassId === undefined && given ? { ...build, subclassId: first.id } : build;
}

/** Features a class and its subclass have given by a level. */
function featuresAt(cls: ClassOption, level: number, subclass?: SubclassOption): string[] {
  const fromSubclass = Object.entries(subclass?.features ?? {})
    .filter(([at]) => Number(at) <= level)
    .flatMap(([, features]) => features);
  return [...cls.levels.slice(0, level).flatMap((row) => row.features), ...fromSubclass];
}

function featureText(data: CreationData, cls: ClassOption, feature: string): string | null {
  return describe.feature(data.implemented.find((entry) => entry.classId === cls.id && entry.feature === feature)?.srdIndex);
}

/** Spells the class, the subclass and a Druid's land keep prepared, on top of the ones the player picks. */
function alwaysPrepared(data: CreationData, draft: Draft): string[] {
  const cls = draft.classId ? data.classes[draft.classId] : undefined;
  if (!cls) return [];
  const lands = data.choices.landType;
  const land = lands && !Array.isArray(lands) && draft.landType ? lands[draft.landType] : undefined;
  return [cls.spells, subclassOf(cls, draft)?.spells, land?.spells].flatMap((table) =>
    Object.entries(table ?? {})
      .filter(([at]) => Number(at) <= (draft.level ?? 1))
      .flatMap(([, spells]) => spells),
  );
}

/** Spells that the species, feats and invocations already give; the class lists may not repeat them. */
function grantedSpells(data: CreationData, draft: Draft): string[] {
  const invocations = draft.invocations ?? [];
  const species = draft.speciesId ? data.species[draft.speciesId] : undefined;
  return [
    ...(species?.cantrip ? [species.cantrip] : []),
    ...(species?.lineages?.find((option) => option.id === draft.lineage)?.cantrips ?? []),
    ...[draft.backgroundFeat, draft.humanFeat, ...(draft.feats ?? []), ...invocations.map((entry) => entry.feat)].flatMap((feat) => {
      if (!feat) return [];
      if (feat.id === 'magic-initiate') return [...feat.cantrips, feat.spell];
      const def = data.generalFeatDefs[feat.id];
      return [def?.magic?.spell, def?.cantrip, 'spell' in feat ? feat.spell : undefined].filter((spell) => spell !== undefined);
    }),
    ...invocations.flatMap((entry) => [...(entry.tome?.cantrips ?? []), ...(entry.tome?.rituals ?? [])]),
  ];
}

/** Everything a build has besides one of its feats, for picking that feat. */
function heldBeside({ data, draft, whole }: Ctx, feat: LevelFeat | undefined, skills: readonly string[]): Held {
  const elsewhere = whole ? classesOf(whole).flatMap((part) => (part.classId === draft.classId ? [] : (part.feats ?? []))) : [];
  const others = [draft.backgroundFeat, draft.humanFeat, ...elsewhere, ...(draft.feats ?? [])].filter((other) => other !== undefined && other !== feat);
  // A background's plain feat is not in the build until something is picked there.
  const background = draft.backgroundId && !draft.backgroundFeat ? data.backgrounds[draft.backgroundId]?.feat : undefined;
  return {
    skills,
    spells: [...(draft.cantrips ?? []), ...(draft.preparedSpells ?? []), ...(draft.spellbook ?? []), ...alwaysPrepared(data, draft), ...grantedSpells(data, draft)],
    feats: [...others, ...(background ? [blankFeat(background, data.backgrounds[draft.backgroundId!]?.magicInitiateList)] : [])],
  };
}

/** The options of a one-pick feature: from the server when it lists them, else from the wire format. */
function pickOptions(data: CreationData, pick: (typeof PICKS)[number]): readonly string[] {
  const offered = data.choices[pick.field];
  return pick.options ?? (Array.isArray(offered) ? offered : Object.keys(offered ?? {}));
}

/** How many feats a class has given by a level. */
function featSlots(cls: ClassOption | undefined, level: number): number[] {
  return (cls?.featLevels ?? []).filter((at) => at <= level);
}

/* ------------------------------------------------------------------ */
/* Steps                                                                */
/* ------------------------------------------------------------------ */

function ClassStep({ ctx }: { ctx: Ctx }) {
  const { data, draft, patch } = ctx;
  const cls = draft.classId ? data.classes[draft.classId] : undefined;
  return (
    <>
      <Field title={t('Sınıf')} issues={ctx.issues('classId')}>
        <IconChoice
          named
          options={Object.values(data.classes).map((option) => ({
            id: option.id,
            name: option.name,
            icon: classIcon(option.name),
            facts: [`${t('Sağlık Zarı')} d${option.hitDie}`, `${t('Kurtarma Atışları')} ${option.savingThrows.map(abilityName).join(', ')}`],
            description: describe.cls(option.id),
          }))}
          value={draft.classId}
          onChange={(id) =>
            patch({
              ...Object.fromEntries(CLASS_FIELDS.map((field) => [field, undefined])),
              classId: id as CharacterBuild['classId'],
              classSkills: [],
              kit: 'a',
            })
          }
        />
      </Field>
      {cls && (
        <Field title={t('{cls} neler yapar?', { cls: cls.name })}>
          <FeatureList features={featuresAt(cls, STARTING_LEVEL)} text={(feature) => featureText(data, cls, feature)} />
        </Field>
      )}
    </>
  );
}

type SkillField = 'classSkills' | 'speciesSkill' | 'backgroundFeat' | 'humanFeat';

/** Skills the character already has from everywhere but the field being picked, so none is given twice. */
const skillsBeside = (ctx: Ctx, field: SkillField): string[] => [...skillSources(ctx, field).keys()];

/** The same skills, each with what gives it. */
function skillSources({ data, draft, beside }: Ctx, field: SkillField): Map<string, string> {
  const given: Record<typeof field, readonly string[]> = {
    classSkills: draft.classSkills ?? [],
    speciesSkill: draft.speciesSkill ? [draft.speciesSkill] : [],
    backgroundFeat: draft.backgroundFeat?.id === 'skilled' ? draft.backgroundFeat.skills : [],
    humanFeat: draft.humanFeat?.id === 'skilled' ? draft.humanFeat.skills : [],
  };
  const background = draft.backgroundId ? data.backgrounds[draft.backgroundId] : undefined;
  const cls = draft.classId ? data.classes[draft.classId] : undefined;
  const species = draft.speciesId ? data.species[draft.speciesId] : undefined;
  const names: Record<SkillField, string> = { classSkills: cls?.name ?? '', speciesSkill: species?.name ?? '', backgroundFeat: termName('skilled'), humanFeat: termName('skilled') };
  return new Map([
    ...beside.skills.map((skill) => [skill, ''] as const),
    ...(Object.keys(given) as SkillField[]).flatMap((from) => (from === field ? [] : given[from].map((skill) => [skill, names[from]] as const))),
    ...(background?.skills ?? []).map((skill) => [skill, background!.name] as const),
  ]);
}

function SpeciesStep({ ctx }: { ctx: Ctx }) {
  const { data, draft, patch } = ctx;
  const species = draft.speciesId ? data.species[draft.speciesId] : undefined;
  return (
    <>
      <Field title={t('Irk')} issues={ctx.issues('speciesId')}>
        <IconChoice
          options={Object.values(data.species).map((option) => ({
            id: option.id,
            name: option.name,
            icon: originIcon(option.id),
            facts: [
              `${t('Hareket Hızı')} ${option.speed} ft`,
              option.darkvision > 0 ? `${ruleTermOf('Darkvision')} ${option.darkvision} ft` : null,
              option.sizes.map(sizeName).join(' / '),
            ].filter((fact): fact is string => fact !== null),
            description: describe.species(option.id),
          }))}
          value={draft.speciesId}
          onChange={(id) =>
            patch({
              speciesId: id as CharacterBuild['speciesId'],
              lineage: undefined,
              size: undefined,
              speciesSkill: undefined,
              speciesSpellAbility: undefined,
              humanFeat: undefined,
            })
          }
        />
      </Field>
      {species && species.traits.length > 0 && (
        <Field title={t('{species} özellikleri', { species: species.name })}>
          <FeatureList features={species.traits} text={describe.trait} />
        </Field>
      )}
    </>
  );
}

/** What the picked species leaves open: its lineage, size, skill, spell ability or feat. */
function LineageStep({ ctx }: { ctx: Ctx }) {
  const { data, draft, patch } = ctx;
  const species = draft.speciesId ? data.species[draft.speciesId] : undefined;
  const known = skillSources(ctx, 'speciesSkill');
  const skillChoices = species?.skillChoice === 'any' ? ALL_SKILLS : (species?.skillChoice ?? []);
  return (
    <>
      {species?.lineages && (
        <Field title={species.lineageLabel ?? 'Lineage'} issues={ctx.issues('lineage')}>
          <Cards
            options={species.lineages.map((lineage) => ({
              id: lineage.id,
              name: lineage.name,
              icon: originIcon(lineage.id),
              description: describe.lineage(lineage.id),
            }))}
            value={draft.lineage}
            onChange={(lineage) => patch({ lineage })}
          />
        </Field>
      )}
      {species && species.sizes.length > 1 && (
        <Field title={t('Boy')} issues={ctx.issues('size')}>
          <Chips
            options={species.sizes.map((size) => ({ id: size, name: sizeName(size) }))}
            value={draft.size ? [draft.size] : []}
            max={1}
            onChange={([size]) => patch({ size: size as CharacterBuild['size'] })}
          />
        </Field>
      )}
      {skillChoices.length > 0 && (
        <Field title={t('Irk becerisi')} hint={t('Bu ırk bir beceride Yeterlilik verir.')} issues={ctx.issues('speciesSkill')}>
          <Chips
            options={skillChoices.map((skill) => skillOption(skill, known.has(skill), known.get(skill)))}
            value={draft.speciesSkill ? [draft.speciesSkill] : []}
            max={1}
            onChange={([skill]) => patch({ speciesSkill: skill as Skill | undefined })}
          />
        </Field>
      )}
      {species?.needsSpellAbility && (
        <Field
          title={t('Irk büyülerinin kabiliyeti')}
          hint={t('Soyundan gelen büyüleri hangi kabiliyet ile yapacaksın?')}
          issues={ctx.issues('speciesSpellAbility')}
        >
          <Chips
            options={MENTAL_ABILITIES.map((ability) => ({
              id: ability,
              name: abilityName(ability),
              description: describe.ability(ability),
            }))}
            value={draft.speciesSpellAbility ? [draft.speciesSpellAbility] : []}
            max={1}
            onChange={([ability]) => patch({ speciesSpellAbility: ability as CharacterBuild['speciesSpellAbility'] })}
          />
        </Field>
      )}
      {species?.extraOriginFeat && (
        <Field title={t('Origin marifeti')} hint={t('Bu ırk fazladan bir Origin marifeti verir.')} issues={ctx.issues('humanFeat')}>
          <FeatPicker
            data={data}
            value={draft.humanFeat}
            onChange={(humanFeat) => patch({ humanFeat })}
            held={heldBeside(ctx, draft.humanFeat, skillsBeside(ctx, 'humanFeat'))}
          />
        </Field>
      )}
    </>
  );
}

function BackgroundStep({ ctx }: { ctx: Ctx }) {
  const { data, draft, patch } = ctx;
  const background = draft.backgroundId ? data.backgrounds[draft.backgroundId] : undefined;
  return (
    <>
      <Field title={t('Geçmiş')} issues={ctx.issues('backgroundId')}>
        <IconChoice
          options={Object.values(data.backgrounds).map((option) => ({
            id: option.id,
            name: option.name,
            icon: originIcon(option.id),
            facts: [
              `${t('Beceriler')} ${option.skills.map(termName).join(', ')}`,
              `${t('Marifet')} ${termName(option.feat)}`,
              `${t('Kabiliyetler')} ${option.abilities.map(abilityName).join(', ')}`,
            ],
            description: describe.background(option.id),
          }))}
          value={draft.backgroundId}
          onChange={(id) => {
            const next = data.backgrounds[id];
            patch({
              backgroundId: id as CharacterBuild['backgroundId'],
              // A feat with choices starts out blank, so its choices show at once.
              backgroundFeat:
                next && asksChoices(next.feat)
                  ? blankFeat(next.feat, next.magicInitiateList)
                  : undefined,
              backgroundTool: undefined,
              backgroundIncreases: {},
            });
          }}
        />
      </Field>
      {background && !asksChoices(background.feat) && <OriginFeat ctx={ctx} background={background} />}
    </>
  );
}

/** The kind of tool a background lets the player pick one of. */
const toolKind = (data: CreationData, tools: readonly string[]): string =>
  tools.some((tool) => data.musicalInstruments.includes(tool)) ? 'Musical Instrument' : tools.includes('dice') ? 'Gaming Set' : 'Artisan’s Tools';

/** What the picked background leaves open: its tool and the choices of its feat. */
function BackgroundChoicesStep({ ctx, background }: { ctx: Ctx; background: BackgroundOption }) {
  const { data, draft, patch } = ctx;
  return (
    <>
      {background.toolChoice && (
        <Field
          title={toolKind(data, background.toolChoice)}
          hint={
            background.tool
              ? t('Başlangıç eşyanda bulunur.')
              : t('Bu alette Yeterlilik kazanırsın ve başlangıç eşyanda bulunur.')
          }
          issues={ctx.issues('backgroundTool')}
        >
          <Chips
            options={background.toolChoice.map((tool) => toolOption(data, tool))}
            value={draft.backgroundTool ? [draft.backgroundTool] : []}
            max={1}
            onChange={([backgroundTool]) => patch({ backgroundTool })}
          />
        </Field>
      )}
      {asksChoices(background.feat) && <OriginFeat ctx={ctx} background={background} />}
    </>
  );
}

/** The feat a background brings, with the choices that feat asks for. */
function OriginFeat({ ctx, background }: { ctx: Ctx; background: BackgroundOption }) {
  const { data, draft, patch } = ctx;
  return (
    <Field title={`${t('Marifet')}: ${termName(background.feat)}`} issues={ctx.issues('backgroundFeat')}>
      <FeatPicker
        data={data}
        value={draft.backgroundFeat}
        onChange={(backgroundFeat) => patch({ backgroundFeat })}
        fixedId={background.feat}
        {...(background.magicInitiateList ? { fixedList: background.magicInitiateList } : {})}
        held={heldBeside(ctx, draft.backgroundFeat, skillsBeside(ctx, 'backgroundFeat'))}
      />
    </Field>
  );
}

/** Whether a species leaves anything to choose, which then gets a step of its own. */
const speciesAsks = (species: SpeciesOption): boolean =>
  Boolean(species.lineages || species.sizes.length > 1 || species.skillChoice || species.needsSpellAbility || species.extraOriginFeat);

/** The features of a new character that the choices step asks about. */
function openChoices(data: CreationData, cls: ClassOption, draft: Draft): string[] {
  const level = draft.level ?? 1;
  const features = featuresAt(cls, level, subclassOf(cls, draft));
  const row = cls.levels[level - 1];
  return [
    ...[...CLASS_CHOICES, ...new Set(featureFields(data).map(({ feature }) => feature))].filter((feature) => features.includes(feature)),
    ...(row?.wildShapeForms ? ['wild-shape'] : []),
    ...(row?.metamagic ? ['metamagic'] : []),
    ...(row?.invocations ? ['eldritch-invocations'] : []),
    ...(featSlots(cls, level).length > 0 ? ['ability-score-improvement'] : []),
  ];
}

/** The steps of a new character: only those its class, species and background have something to ask in. */
function creationSteps(data: CreationData, draft: Draft): Step[] {
  const cls = draft.classId ? data.classes[draft.classId] : undefined;
  const species = draft.speciesId ? data.species[draft.speciesId] : undefined;
  const background = draft.backgroundId ? data.backgrounds[draft.backgroundId] : undefined;
  return STEPS.flatMap((step) => {
    if (step.id === 'subclass') return (cls?.subclasses?.length ?? 0) > 1 ? [step] : [];
    if (step.id === 'mastery') return cls && masteriesOf(cls, draft) > 0 ? [step] : [];
    if (step.id === 'choices') {
      const open = cls ? openChoices(data, cls, draft) : [];
      return open.length > 0 ? [{ ...step, title: open.length === 1 ? termName(open[0]!) : step.title }] : [];
    }
    if (step.id === 'spells') return cls && castingOf(cls, draft) ? [step] : [];
    if (step.id === 'lineage') return species && speciesAsks(species) ? [{ ...step, title: species.lineageLabel ?? t('{species} seçimleri', { species: species.name }) }] : [];
    if (step.id === 'background-choices') {
      if (!background || !(background.toolChoice || asksChoices(background.feat))) return [];
      if (!background.toolChoice) return [{ ...step, title: termName(background.feat) }];
      return [{ ...step, title: asksChoices(background.feat) ? t('{background} seçimleri', { background: background.name }) : toolKind(data, background.toolChoice) }];
    }
    return [step];
  });
}

/** The names of what a build field holds: an index, or a pick with choices of its own such as an invocation. */
function pickNames(data: CreationData, value: unknown): string[] {
  if (typeof value === 'string') return [data.items?.[value] ?? termName(value)];
  if (Array.isArray(value)) return value.flatMap((entry) => pickNames(data, entry));
  return typeof value === 'object' && value !== null && 'id' in value ? pickNames(data, value.id) : [];
}

/** What was picked in a step, in a word or two for the step bar; null while nothing is. */
function pickedIn({ id, fields }: Step, data: CreationData, draft: Draft, before?: CharacterBuild): string | null {
  const cls = draft.classId ? data.classes[draft.classId] : undefined;
  const species = draft.speciesId ? data.species[draft.speciesId] : undefined;
  switch (id) {
    case 'class':
      return cls?.name ?? null;
    case 'subclass':
      if (!draft.subclassId && cls && (draft.level ?? 1) < SUBCLASS_LEVEL) return t('{SUBCLASS_LEVEL}. seviyede', { SUBCLASS_LEVEL });
      return cls?.subclasses?.find((option) => option.id === draft.subclassId)?.name ?? null;
    case 'species':
      return species?.name ?? null;
    case 'lineage':
      return species?.lineages?.find((option) => option.id === draft.lineage)?.name ?? null;
    case 'background':
      return (draft.backgroundId && data.backgrounds[draft.backgroundId]?.name) || null;
    case 'abilities':
      return (
        ABILITY_IDS.filter((ability) => draft.backgroundIncreases?.[ability])
          .map((ability) => `${abilityName(ability)} +${draft.backgroundIncreases?.[ability]}`)
          .join(', ') || null
      );
    case 'identity':
      return draft.name?.trim() || null;
    case 'background-choices':
      return pickNames(data, draft.backgroundTool)[0] ?? null;
    case 'skills':
    case 'mastery':
    case 'choices':
      return (
        fields
          .flatMap((field) => {
            const [now, had] = [draft[field], before?.[field]];
            // A level-up names what this level adds, not what earlier ones did.
            return pickNames(data, Array.isArray(now) && Array.isArray(had) ? now.slice(had.length) : now);
          })
          .join(', ') || null
      );
    default:
      return null;
  }
}

/** A method from its beginning, with what it hands out already given to the class's main abilities. */
function freshAbilities(data: CreationData, method: AbilityMethod, recommended: ReturnType<typeof recommendedScores>): AbilityState {
  const state = startAbilities(data, method);
  return method === 'point-buy' ? state : applyRecommended(state, recommended);
}

const same = (one: readonly number[], other: readonly number[]): boolean => one.length === other.length && one.every((score, index) => score === other[index]);

function AbilitiesStep(props: { ctx: Ctx; state: AbilityState; onChange: (next: AbilityState) => void }) {
  const { ctx, state, onChange } = props;
  const { data, draft, patch, sheet } = ctx;
  const { sets, limit, roll } = ctx.rolls;
  const before = useRef(sets.length);
  useEffect(() => {
    if (sets.length > before.current) playSound('dice');
    before.current = sets.length;
  }, [sets.length]);
  const [rolling, setRolling] = useState(false);
  const spent = limit !== null && sets.length >= limit;
  const background = draft.backgroundId ? data.backgrounds[draft.backgroundId] : undefined;
  const increases = draft.backgroundIncreases ?? {};
  const low = lowestScore(data);
  const high = Math.max(...Object.keys(data.pointBuy.cost).map(Number));
  const left = pointsLeft(data, state);
  const cost = (score: number) => data.pointBuy.cost[String(score)] ?? 0;
  const recommended = recommendedScores(data, draft.classId);
  const main = mainAbility(recommended);

  const take = (scores: readonly number[]) => onChange(applyRecommended(startAbilities(data, 'rolled', [...scores]), recommended));
  // The scores that came in answer to the button are taken at once; earlier ones wait to be picked.
  const known = useRef(sets.length);
  useEffect(() => {
    if (sets.length > known.current && rolling) take(sets.at(-1)!);
    if (sets.length !== known.current) setRolling(false);
    known.current = sets.length;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sets.length]);
  // Refused or cut off: the button is there to be pressed again.
  useEffect(() => {
    if (ctx.rolls.failed) setRolling(false);
  }, [ctx.rolls.failed]);

  return (
    <>
      <Field title={t('Yöntem')} issues={ctx.issues('abilityMethod')}>
        <Chips
          options={ctx.methods.map((method) => ({ id: method, name: METHOD_NAMES[method] }))}
          value={[state.method]}
          max={1}
          onChange={([method]) => {
            if (!method || method === state.method) return;
            onChange(freshAbilities(data, method as AbilityMethod, recommended));
          }}
        />
        {state.method === 'standard-array' && (
          <p className="cc-hint">{tx('{join} sayıları sınıfına göre dağıtılır. Bir sayıyı değiştirince iki kabiliyet yer değiştirir.', { join: data.standardArray.join(', ') })}</p>
        )}
        {state.method === 'point-buy' && (
          <p className="cc-hint">{tx('Her kabiliyet {low} ile başlar; {budget} puanı dağıtarak yükseltirsin. Yüksek değerler daha pahalıdır.', { low, budget: data.pointBuy.budget })}</p>
        )}
        {state.method === 'rolled' && (
          <p className="cc-hint">
            {t('Sunucu altı kez 4d6 atar ve her birinde en yüksek üç zarı toplar.')}{' '}
            <button type="button" className="ghost small" disabled={rolling || spent} onClick={() => setRolling(roll())}>
              {sets.length > 0 ? t('Yeniden at') : t('Zarları at')}
            </button>
            {limit !== null && ` ${t('Bu masada {limit} atış hakkın var, {left} kaldı.', { limit, left: Math.max(0, limit - sets.length) })}`}
            {state.pool.length > 0 &&
              t(' Gelen sayılar: {numbers}. Sınıfına göre dağıtıldı; bir sayıyı değiştirince iki kabiliyet yer değiştirir.', { numbers: state.pool.join(', ') })}
          </p>
        )}
        {state.method === 'rolled' && sets.length > 1 && (
          <div className="cc-chips" role="group" aria-label={t('Attıkların')}>
            {sets.map((scores, index) => {
              const picked = same(scores, state.pool);
              return (
                <button key={index} type="button" className={`cc-chip${picked ? ' picked' : ''}`} aria-pressed={picked} onClick={() => !picked && take(scores)}>
                  {scores.join(', ')}
                </button>
              );
            })}
          </div>
        )}
      </Field>

      <section className="ability-board" aria-label={t('Kabiliyet Puanları')}>
        <div className="ability-board-head">
          <h3>{t('Kabiliyet Puanları')}</h3>
          {state.method === 'point-buy' && (
            <p>{tx('Kalan puan {left}', { left: <strong className={left > 0 ? 'ability-points-left' : undefined}>{left}</strong> })}</p>
          )}
          {sheet && (
            <p>
              {t('Yeterlilik Bonusu')} <strong>{signed(sheet.proficiencyBonus)}</strong>
            </p>
          )}
        </div>
        <Issues issues={ctx.issues('baseAbilities', 'backgroundIncreases')} />
        <div className="ability-row ability-head" aria-hidden="true">
          <span className="ability-bonus-title">Bonus</span>
          <span>+2</span>
          <span>+1</span>
        </div>
        <ul className="ability-list">
          {ABILITY_IDS.map((ability) => {
            const icon = abilityIcon(ability);
            const name = abilityFullName(ability);
            const bought = state.bought[ability];
            const pick = state.picks[ability];
            const bonus = increases[ability] ?? 0;
            const raisable = background?.abilities.includes(ability) ?? false;
            return (
              <li key={ability} className="ability-row" title={describe.ability(ability) ?? undefined}>
                {icon && <Icon name={icon} className="ability-row-icon" />}
                <span className="ability-row-name" lang="en">
                  {ability === main && (
                    <span className="ability-star" role="img" aria-label={t('Bu sınıfın ana kabiliyeti')}>
                      ★
                    </span>
                  )}
                  {name}
                </span>
                {state.method === 'point-buy' ? (
                  <span className="ability-stepper">
                    <button
                      type="button"
                      className="round"
                      aria-label={t('{name} azalt', { name })}
                      disabled={bought <= low}
                      onClick={() => onChange({ ...state, bought: { ...state.bought, [ability]: bought - 1 } })}
                    >
                      −
                    </button>
                    <output>{bought + bonus}</output>
                    <button
                      type="button"
                      className="round"
                      aria-label={t('{name} artır', { name })}
                      disabled={bought >= high || cost(bought + 1) - cost(bought) > left}
                      onClick={() => onChange({ ...state, bought: { ...state.bought, [ability]: bought + 1 } })}
                    >
                      +
                    </button>
                  </span>
                ) : (
                  <select
                    aria-label={t('{name} puanı', { name })}
                    value={pick ?? ''}
                    disabled={state.pool.length === 0}
                    onChange={(event) => onChange(swapPick(state, ability, Number(event.target.value)))}
                  >
                    {pick === null && <option value="">—</option>}
                    {state.pool.map((score, position) => (
                      <option key={position} value={position}>
                        {bonus > 0 ? `${score + bonus} (${score} + ${bonus})` : score}
                      </option>
                    ))}
                  </select>
                )}
                {([2, 1] as const).map((amount) => {
                  const next = raisable ? toggleIncrease(increases, ability, amount) : null;
                  return (
                    <button
                      key={amount}
                      type="button"
                      role="checkbox"
                      className="ability-box"
                      aria-checked={bonus === amount}
                      aria-label={`${name} +${amount}`}
                      disabled={!next}
                      onClick={() => next && patch({ backgroundIncreases: next })}
                    />
                  );
                })}
                <span className="ability-modifier">{sheet && draft.baseAbilities ? signed(sheet.abilityModifiers[ability]) : ''}</span>
              </li>
            );
          })}
        </ul>
        <div className="ability-actions">
          <button
            type="button"
            className="ghost"
            onClick={() => {
              onChange(startAbilities(data, state.method, state.method === 'rolled' ? state.pool : undefined));
              patch({ backgroundIncreases: {} });
            }}
          >
            {t('Temizle')}
          </button>
          <button
            type="button"
            disabled={!recommended || (state.method === 'rolled' && state.pool.length === 0)}
            onClick={() => {
              onChange(applyRecommended(state, recommended));
              if (background && recommended) patch({ backgroundIncreases: recommendedIncreases(background.abilities, recommended) });
            }}
          >
            {t('Önerileni kullan')}
          </button>
        </div>
        <p className="cc-hint">
          {background
            ? t('Bonusu {background} verir: {join}. Birine +2, birine +1; ya da üçüne de +1. Başka bir kutu için önce işaretli olanı kaldır.', { background: background.name, join: background.abilities.map(abilityFullName).join(', ') })
            : t('Bonus kutuları geçmiş seçince açılır.')}
          {main && t(' Yıldız, sınıfının en çok kullandığı kabiliyet.')}
        </p>
      </section>
    </>
  );
}

function PickClassFirst() {
  return <p className="cc-hint">{t('Önce bir sınıf seç.')}</p>;
}

/** The skills and tools a class lets a new character pick. */
function SkillsStep({ ctx }: { ctx: Ctx }) {
  const { data, draft, patch } = ctx;
  const cls = draft.classId ? data.classes[draft.classId] : undefined;
  if (!cls) return <PickClassFirst />;
  const background = draft.backgroundId ? data.backgrounds[draft.backgroundId] : undefined;
  const taken = skillSources(ctx, 'classSkills');
  return (
    <>
      {cls.skillChoices.choose > 0 && <Field
        title={t('Sınıf becerileri')}
        count={[draft.classSkills?.length ?? 0, cls.skillChoices.choose]}
        hint={background ? t('{background} zaten şunları veriyor: {join}.', { background: background.name, join: background.skills.map(termName).join(', ') }) : undefined}
        issues={ctx.issues('classSkills')}
      >
        <Chips
          options={cls.skillChoices.from.map((skill) => skillOption(skill, taken.has(skill), taken.get(skill)))}
          value={draft.classSkills ?? []}
          max={cls.skillChoices.choose}
          onChange={(classSkills) => patch({ classSkills: classSkills as Skill[] })}
        />
      </Field>}
      {cls.toolChoices && (
        <Field
          title={t('{cls} aletleri', { cls: cls.name })}
          count={[draft.classTools?.length ?? 0, cls.toolChoices.choose]}
          hint={ctx.before ? t('Seçtiğin aletlerde Yeterlilik kazanırsın.') : t('Seçtiğin aletlerde Yeterlilik kazanırsın. Başlangıç eşyanda ilk seçtiğin alet bulunur.')}
          issues={ctx.issues('classTools')}
        >
          <Chips
            options={cls.toolChoices.from.map((tool) => toolOption(data, tool, tool === (background?.tool ?? draft.backgroundTool)))}
            value={draft.classTools ?? []}
            max={cls.toolChoices.choose}
            onChange={(classTools) => patch({ classTools })}
          />
        </Field>
      )}
    </>
  );
}

/** The card of a new character that leaves the subclass for later. */
const LATER = 'later';

/** A new character may name its subclass ahead of time; at the level that brings one it has to. */
function SubclassStep({ ctx }: { ctx: Ctx }) {
  const { data, draft, patch, before } = ctx;
  const cls = draft.classId ? data.classes[draft.classId] : undefined;
  if (!cls) return <PickClassFirst />;
  const early = !before && (draft.level ?? 1) < SUBCLASS_LEVEL;
  return (
    <Field
      title={t('{cls} alt sınıfı', { cls: cls.name })}
      hint={early ? t('Alt sınıf {SUBCLASS_LEVEL}. seviyede devreye girer. Şimdiden birini hedefleyebilirsin; o seviyede yine değiştirebilirsin.', { SUBCLASS_LEVEL }) : undefined}
      issues={ctx.issues('subclassId')}
    >
      <Cards
        options={[
          ...(early ? [{ id: LATER, name: t('{SUBCLASS_LEVEL}. seviyede seç', { SUBCLASS_LEVEL }), icon: 'hourglass' as const, description: t('Önce sınıfını oynayarak tanı, sonra karar ver.') }] : []),
          ...(cls.subclasses ?? []).map((subclass) => ({
            id: subclass.id,
            name: subclass.name,
            icon: subclassIcon(subclass.id),
            description: describe.subclass(subclass.id),
          })),
        ]}
        value={draft.subclassId ?? (early ? LATER : undefined)}
        // Another subclass asks for other things; what the last one asked for goes.
        onChange={(picked) =>
          patch({
            ...Object.fromEntries(subclassFields(data, cls).map((field) => [field, before?.build[field]])),
            subclassId: picked === LATER ? undefined : picked,
          })
        }
      />
    </Field>
  );
}

/** The weapons of the chosen starting equipment that the class can master, as many as it masters. */
function startingMasteries(data: CreationData, cls: ClassOption, draft: Draft): string[] {
  const kit = cls.kits.find(({ id }) => id === (draft.kit ?? 'a'));
  const mastered = new Set(masteryOptions(data, cls).map(({ id }) => id));
  return [...new Set(kit?.items.map(({ index }) => index))].filter((index) => mastered.has(index)).slice(0, masteriesOf(cls, draft));
}

function MasteryStep({ ctx }: { ctx: Ctx }) {
  const cls = ctx.draft.classId ? ctx.data.classes[ctx.draft.classId] : undefined;
  return cls ? <Masteries ctx={ctx} cls={cls} /> : <PickClassFirst />;
}

function Masteries({ ctx, cls }: { ctx: Ctx; cls: ClassOption }) {
  const { data, draft, patch, before } = ctx;
  const masteryCount = masteriesOf(cls, draft);
  const untouched = !before && draft.weaponMasteries === undefined;
  // The weapons it starts with are the ones it will fight with, so they are picked already.
  useEffect(() => {
    if (untouched) patch({ weaponMasteries: startingMasteries(data, cls, draft) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [untouched]);
  return (
    <Field
      title={t('Silah Ustalığı')}
      count={[draft.weaponMasteries?.length ?? 0, masteryCount]}
      hint={t('Seçtiğin silahların ustalık özelliğini kullanabilirsin. Özelliğin ne yaptığını görmek için silahın üstünde bekle.')}
      issues={ctx.issues('weaponMasteries')}
    >
      <Chips
        options={masteryOptions(data, cls)}
        value={draft.weaponMasteries ?? []}
        {...(masteryCount ? { max: masteryCount } : {})}
        onChange={(weaponMasteries) => patch({ weaponMasteries })}
      />
    </Field>
  );
}

function ChoicesStep({ ctx }: { ctx: Ctx }) {
  const { data, draft, patch, sheet, before } = ctx;
  const cls = draft.classId ? data.classes[draft.classId] : undefined;
  if (!cls) return <PickClassFirst />;
  const level = draft.level ?? 1;
  const features = featuresAt(cls, level, subclassOf(cls, draft));
  const proficient = sheet?.skillProficiencies ?? [];
  // A new level opens only the choices listed for it; a new character shows what its features call for.
  const shows = (feature: string, field: BuildField, value: unknown) =>
    before
      ? before.fields.has(field)
      : features.includes(feature) || ctx.issues(field).length > 0 || (Array.isArray(value) ? value.length > 0 : value !== undefined);
  const asks = (field: BuildField, otherwise: boolean) => (before ? before.fields.has(field) : otherwise);
  const expertiseCount = (cls.expertise ?? []).filter(([at]) => at <= level).at(-1)?.[1];
  const row = cls.levels[level - 1];
  const maneuverCount = data.combatSuperiority[level]?.maneuvers ?? 0;
  const slots = featSlots(cls, level);
  const feats = slots.map((_, index) => draft.feats?.[index] ?? BLANK_FEAT);
  return (
    <>
      {shows('expertise', 'expertise', draft.expertise) && (
        <Field
          title={`Expertise (${draft.expertise?.length ?? 0}${expertiseCount ? `/${expertiseCount}` : ''})`}
          hint={featureText(data, cls, 'expertise')}
          issues={ctx.issues('expertise')}
        >
          <Chips
            options={proficient.map((skill) => skillOption(skill, ctx.beside.expertise.includes(skill)))}
            value={draft.expertise ?? []}
            locked={before?.build.expertise ?? []}
            {...(expertiseCount ? { max: expertiseCount } : {})}
            onChange={(expertise) => patch({ expertise: expertise as Skill[] })}
          />
        </Field>
      )}
      {shows('scholar', 'scholarSkill', draft.scholarSkill) && (
        <Field title="Scholar" hint={featureText(data, cls, 'scholar')} issues={ctx.issues('scholarSkill')}>
          <Chips
            options={proficient.filter((skill) => data.scholarSkills?.includes(skill) ?? true).map((skill) => skillOption(skill))}
            value={draft.scholarSkill ? [draft.scholarSkill] : []}
            max={1}
            onChange={([skill]) => patch({ scholarSkill: skill as Skill | undefined })}
          />
        </Field>
      )}
      {shows('fighting-style', 'fightingStyle', draft.fightingStyle) && (
        <Field title="Fighting Style" issues={ctx.issues('fightingStyle')}>
          <Cards
            options={FIGHTING_STYLES.filter((style) => !ctx.beside.styles.includes(style)).map((style) => ({ id: style, name: termName(style), icon: featureIcon(style), description: describe.feat(style) }))}
            value={draft.fightingStyle}
            onChange={(style) => patch({ fightingStyle: style as CharacterBuild['fightingStyle'] })}
          />
        </Field>
      )}
      {shows('additional-fighting-style', 'additionalFightingStyle', draft.additionalFightingStyle) && (
        <Field
          title="Additional Fighting Style"
          hint={featureText(data, cls, 'additional-fighting-style')}
          issues={ctx.issues('additionalFightingStyle')}
        >
          <Cards
            options={FIGHTING_STYLES.filter((style) => style !== draft.fightingStyle && !ctx.beside.styles.includes(style)).map((style) => ({
              id: style,
              name: termName(style),
              icon: featureIcon(style),
              description: describe.feat(style),
            }))}
            value={draft.additionalFightingStyle}
            onChange={(style) => patch({ additionalFightingStyle: style as CharacterBuild['additionalFightingStyle'] })}
          />
        </Field>
      )}
      {PICKS.filter((pick) => shows(pick.feature, pick.field, draft[pick.field])).map((pick) => (
        <Field
          key={pick.field}
          title={pick.title ?? termName(pick.feature)}
          hint={featureText(data, cls, pick.feature)}
          issues={ctx.issues(pick.field)}
        >
          <Chips
            options={pickOptions(data, pick).map((option) => ({ id: option, name: optionName(pick.field, option), description: describe.option(option) }))}
            value={draft[pick.field] ? [String(draft[pick.field])] : []}
            max={1}
            onChange={([option]) => patch({ [pick.field]: option })}
          />
        </Field>
      ))}
      {shows('primal-companion', 'companion', draft.companion) && (
        <Field
          title="Primal Companion"
          hint={t('Savaşta senin turunda davranan hayvan yoldaşın. Her Uzun Dinlenme sonunda başka birini çağırabilirsin.')}
          issues={ctx.issues('companion')}
        >
          <Cards
            options={Object.entries(data.companions).map(([id, companion]) => ({
              id,
              name: companion.name,
              icon: COMPANION_ICONS[id] ?? 'paw-print',
              facts: [`Beast’s Strike ${companion.dice} + ${companion.bonus} + WIS`, companion.types.map(termName).join(', ')],
              description: COMPANION_TEXT[id] ?? null,
            }))}
            value={draft.companion}
            onChange={(companion) => patch({ companion: companion as CharacterBuild['companion'] })}
          />
        </Field>
      )}
      {shows('primal-knowledge', 'primalSkill', draft.primalSkill) && (
        <Field title="Primal Knowledge" hint={featureText(data, cls, 'primal-knowledge')} issues={ctx.issues('primalSkill')}>
          <Chips
            options={cls.skillChoices.from.map((skill) => skillOption(skill, proficient.includes(skill as Skill) && skill !== draft.primalSkill))}
            value={draft.primalSkill ? [draft.primalSkill] : []}
            max={1}
            onChange={([skill]) => patch({ primalSkill: skill as Skill | undefined })}
          />
        </Field>
      )}
      {Object.entries(data.skillFeatures).map(
        ([feature, { choose, from }]) =>
          features.includes(feature) &&
          shows(feature, 'bonusSkills', draft.bonusSkills) && (
            <Field
              key={feature}
              title={t('{feature}: beceri', { feature: termName(feature) })}
              count={[draft.bonusSkills?.length ?? 0, choose]}
              hint={featureText(data, cls, feature)}
              issues={ctx.issues('bonusSkills')}
            >
              <Chips
                options={from.map((skill) => skillOption(skill, proficient.includes(skill as Skill) && !draft.bonusSkills?.includes(skill as Skill)))}
                value={draft.bonusSkills ?? []}
                max={choose}
                onChange={(bonusSkills) => patch({ bonusSkills: bonusSkills as Skill[] })}
              />
            </Field>
          ),
      )}
      {Object.entries(data.toolFeatures).map(
        ([feature, { choose, from }]) =>
          features.includes(feature) &&
          shows(feature, 'bonusTools', draft.bonusTools) && (
            <Field
              key={feature}
              title={t('{feature}: alet', { feature: termName(feature) })}
              count={[draft.bonusTools?.length ?? 0, choose]}
              issues={ctx.issues('bonusTools')}
            >
              <Chips
                options={from.map((tool) => toolOption(data, tool, (sheet?.tools.includes(tool) ?? false) && !draft.bonusTools?.includes(tool)))}
                value={draft.bonusTools ?? []}
                max={choose}
                onChange={(bonusTools) => patch({ bonusTools })}
              />
            </Field>
          ),
      )}
      {shows('combat-superiority', 'maneuvers', draft.maneuvers) && (
        <Field
          title={t('Manevralar')}
          count={[draft.maneuvers?.length ?? 0, maneuverCount]}
          hint={t('Her kullanım bir Superiority Die harcar. Yeni manevra öğrendiğin seviyede eskilerden birini de değiştirebilirsin.')}
          issues={ctx.issues('maneuvers')}
        >
          <IconPicks
            groups={[
              {
                options: Object.entries(data.maneuvers).map(([id, use]) => ({
                  id,
                  name: termName(id),
                  icon: featureIcon(id),
                  about: { price: MANEUVER_USES[use] },
                  description: describe.option(id),
                })),
              },
            ]}
            value={draft.maneuvers ?? []}
            max={maneuverCount}
            onChange={(maneuvers) => patch({ maneuvers: maneuvers as CharacterBuild['maneuvers'] })}
          />
        </Field>
      )}
      {asks('wildShapeForms', row?.wildShapeForms !== undefined) && (
        <Field
          title={t('Wild Shape biçimleri')}
          count={[draft.wildShapeForms?.length ?? 0, row?.wildShapeForms ?? 0]}
          hint={t('Wild Shape ile girebileceğin hayvan biçimleri. Biçimdeyken onun saldırılarını kullanırsın; Sağlık Puanın sende kalır.{before}', { before: before ? t(' Bildiğin bir biçimi bırakıp yerine yenisini seçebilirsin.') : '' })}
          issues={ctx.issues('wildShapeForms')}
        >
          <PickRows
            options={(features.includes('circle-forms') ? data.moonForms : data.wildShapeForms)
              .filter((form) => form.minLevel <= level)
              .map((form) => ({
                id: form.index,
                name: form.name,
                note: `CR ${form.challenge} · ${sizeName(form.size)}`,
                description: describe.monster(form.index),
              }))}
            value={draft.wildShapeForms ?? []}
            {...(row?.wildShapeForms ? { max: row.wildShapeForms } : {})}
            onChange={(wildShapeForms) => patch({ wildShapeForms })}
          />
        </Field>
      )}
      {asks('metamagic', row?.metamagic !== undefined) && (
        <Field
          title="Metamagic"
          count={[draft.metamagic?.length ?? 0, row?.metamagic ?? 0]}
          hint={t('Büyü yaparken bir seçeneğin bedelini Sorcery Point ile ödeyip büyüyü değiştirirsin.')}
          issues={ctx.issues('metamagic')}
        >
          <IconPicks
            groups={[
              {
                options: Object.entries(data.metamagic).map(([id, cost]) => ({
                  id,
                  name: termName(id),
                  icon: featureIcon(id),
                  about: { price: `${cost} Sorcery Point` },
                  // The cost stands beside the name already.
                  description: describe.option(id)?.replace(/^\d+ Sorcery Points?\. /, '') ?? null,
                })),
              },
            ]}
            value={draft.metamagic ?? []}
            {...(row?.metamagic ? { max: row.metamagic } : {})}
            onChange={(metamagic) => patch({ metamagic: metamagic as CharacterBuild['metamagic'] })}
          />
        </Field>
      )}
      {asks('invocations', row?.invocations !== undefined) && (
        <Field
          title="Eldritch Invocations"
          count={[draft.invocations?.length ?? 0, row?.invocations ?? 0]}
          hint={before ? t('Yeni hakkın varsa ekle. İstersen eskilerden yalnızca birini değiştirebilirsin.') : t('Kalıcı bir güç. Seviye atladıkça yenileri açılır.')}
          issues={ctx.issues('invocations')}
        >
          <InvocationPicker
            data={data}
            level={level}
            max={row?.invocations ?? 1}
            value={draft.invocations ?? []}
            cantrips={(sheet?.spells ?? [])
              .filter((spell) => spell.rolls && draft.cantrips?.includes(spell.index))
              .map((spell) => ({ id: spell.index, name: spell.name, attack: spell.rolls?.includes('attack') ?? false }))}
            held={heldBeside(ctx, undefined, proficient)}
            onChange={(invocations) => patch({ invocations })}
          />
        </Field>
      )}
      {asks('feats', slots.length > 0 || ctx.issues('feats').length > 0) && (
        <Field
          title={before ? 'Feat' : t('Marifetler')}
          hint={
            before
              ? t('Bu seviyede bir marifet alırsın. Emin değilsen Ability Score Improvement ile puanlarını yükselt.')
              : t('Bu seviyelerin her birinde bir marifet alırsın. Emin değilsen Ability Score Improvement ile puanlarını yükselt.')
          }
          issues={ctx.issues('feats')}
        >
          {slots.map((at, index) =>
            // Feats of earlier levels are settled; a level-up shows only the new one.
            before && index < slots.length - 1 ? null : (
            <div key={at} className="cc-feat-slot">
              <h4>{t('{level}. seviye', { level: at })}</h4>
              <LevelFeatPicker
                data={data}
                value={feats[index] ?? BLANK_FEAT}
                at={at}
                onChange={(next) => patch({ feats: feats.map((feat, position) => (position === index ? next : feat)) })}
                abilities={ABILITY_IDS}
                held={heldBeside(ctx, draft.feats?.[index], proficient)}
                sheet={sheet}
              />
            </div>
            ),
          )}
        </Field>
      )}
    </>
  );
}

function SpellsStep({ ctx }: { ctx: Ctx }) {
  const { data, draft, patch } = ctx;
  const cls = draft.classId ? data.classes[draft.classId] : undefined;
  if (!cls) return <PickClassFirst />;
  const before = ctx.before;
  const level = draft.level ?? 1;
  const casting = castingOf(cls, draft);
  const row = casting?.row;
  // Pact Magic has slots of one level only, so the highest level with a slot counts, not how many levels have one.
  const topLevel = (row?.spellSlots ?? []).findLastIndex((slots) => slots > 0) + 1;
  const cantripCount = cantripsOf(row, draft);
  const listId = casting?.list ?? cls.id;
  const list = data.spells[listId] ?? [];
  const secrets = cls.secrets && level >= cls.secrets.level ? cls.secrets.lists : [];
  const always = alwaysPrepared(data, draft);
  const leveled = spellsOf(data, [listId, ...secrets]).filter((spell) => spell.level >= 1 && spell.level <= topLevel && !always.includes(spell.index));
  const spellbook = draft.spellbook ?? [];
  const hasSpellbook = ctx.issues('spellbook').length > 0 || spellbook.length > 0;
  const savant = featuresAt(cls, level, subclassOf(cls, draft)).find((feature) => data.savants?.[feature]);
  const { school = '', spells: savantSpells = [] } = (savant && data.savants?.[savant]) || {};
  const ofSchool = savantSpells[level] ?? 0;
  const fromLevels = cls.levels[level - 1]?.spellbook;
  const bookSize = fromLevels ? fromLevels + ofSchool : 0;
  // The last free places go to the Savant's school while it still lacks spells.
  const schoolLacks = ofSchool - spellbook.filter((index) => list.find((spell) => spell.index === index)?.school === school).length;
  const onlySchool = schoolLacks > 0 && bookSize - spellbook.length <= schoolLacks ? school : undefined;
  // What was copied off scrolls is in the book too, whatever its level.
  const inBook = [...spellbook, ...(draft.copiedSpells ?? [])];
  const preparable = hasSpellbook ? leveled.filter((spell) => inBook.includes(spell.index)) : leveled;
  const asks = (field: BuildField, otherwise: boolean) => (before ? before.fields.has(field) : otherwise);
  const nameOf = (index: string) => list.find((spell) => spell.index === index)?.name ?? termName(index);
  /** Picks of one spell a level: the server reads them in the order of their levels. */
  const inOrder = (picks: string[]): string[] => {
    const levelOf = (id: string) => list.find((spell) => spell.index === id)?.level ?? 0;
    return [...picks].sort((a, b) => levelOf(a) - levelOf(b));
  };
  const taken = grantedSpells(data, draft);
  const known = [...(draft.cantrips ?? []), ...(draft.preparedSpells ?? []), ...always, ...taken];
  return (
    <>
      {asks('cantrips', cantripCount > 0 || ctx.issues('cantrips').length > 0 || (draft.cantrips?.length ?? 0) > 0) && (
        <Field
          title={t('Bazbüyüler')}
          count={[draft.cantrips?.length ?? 0, cantripCount]}
          hint={t('{listId}Bazbüyüler Büyü Hanesi harcamaz; istediğin kadar yaparsın.', { listId: listId === cls.id ? '' : t('Büyülerin {classes} listesinden gelir. ', { classes: data.classes[listId]?.name ?? listId }) })}
          issues={ctx.issues('cantrips')}
        >
          <SpellList
            spells={list.filter((spell) => spell.level === 0)}
            value={draft.cantrips ?? []}
            taken={[...taken, ...always, ...ctx.beside.spells]}
            locked={before?.build.cantrips ?? []}
            {...(cantripCount ? { max: cantripCount } : {})}
            onChange={(cantrips) => patch({ cantrips })}
          />
        </Field>
      )}
      {asks('spellbook', hasSpellbook) && (
        <Field
          title={t('Büyü kitabı')}
          count={[spellbook.length, bookSize]}
          hint={t('Bildiğin bütün büyüler burada durur; her gün içinden bir kısmını hazırlarsın.{ofSchool}', { ofSchool: ofSchool ? t(' {savant}: en az {ofSchool} büyü {school} okulundan olmalı.', { savant: termName(savant ?? ''), ofSchool, school: termName(school) }) : '' })}
          issues={ctx.issues('spellbook')}
        >
          <SpellList
            spells={leveled}
            value={spellbook}
            taken={[...taken, ...(draft.copiedSpells ?? [])]}
            locked={before?.build.spellbook ?? []}
            {...(bookSize ? { max: bookSize } : {})}
            school={onlySchool}
            onChange={(next) =>
              patch({ spellbook: next, preparedSpells: (draft.preparedSpells ?? []).filter((index) => next.includes(index) || draft.copiedSpells?.includes(index)) })
            }
          />
        </Field>
      )}
      {asks('preparedSpells', true) && (
        <Field
          title={t('Hazır büyüler')}
          count={[draft.preparedSpells?.length ?? 0, row?.preparedSpells ?? 0]}
          hint={
            <>
              {hasSpellbook ? t('Büyü kitabından bugün hazır tutacakların.') : t('Büyü Hanesi harcayarak yapabileceğin büyüler.')}
              {always.length > 0 && t(' Şunlar zaten her zaman hazır, ayrıca seçmen gerekmez: {join}.', { join: always.map(nameOf).join(', ') })}
            </>
          }
          issues={ctx.issues('preparedSpells')}
        >
          {preparable.length > 0 ? (
            <SpellList
              spells={preparable}
              value={draft.preparedSpells ?? []}
              taken={taken}
              {...(row?.preparedSpells ? { max: row.preparedSpells } : {})}
              onChange={(preparedSpells) => patch({ preparedSpells })}
            />
          ) : (
            <p className="cc-hint">{t('Önce büyü kitabına büyü yaz.')}</p>
          )}
        </Field>
      )}
      {asks('magicalDiscoveries', ctx.issues('magicalDiscoveries').length > 0 || draft.magicalDiscoveries !== undefined) && (
        <Field
          title="Magical Discoveries"
          count={[draft.magicalDiscoveries?.length ?? 0, DISCOVERIES]}
          hint={featureText(data, cls, 'magical-discoveries')}
          issues={ctx.issues('magicalDiscoveries')}
        >
          <SpellList
            spells={spellsOf(data, cls.secrets?.lists ?? []).filter((spell) => spell.level <= topLevel)}
            value={draft.magicalDiscoveries ?? []}
            taken={known}
            max={DISCOVERIES}
            onChange={(magicalDiscoveries) => patch({ magicalDiscoveries })}
          />
        </Field>
      )}
      {asks('mysticArcanum', ctx.issues('mysticArcanum').length > 0 || draft.mysticArcanum !== undefined) && (
        <Field title="Mystic Arcanum" hint={featureText(data, cls, 'mystic-arcanum')} issues={ctx.issues('mysticArcanum')}>
          <SpellList
            spells={list.filter((spell) => spell.level === ARCANUM_LEVEL)}
            value={draft.mysticArcanum ? [draft.mysticArcanum] : []}
            max={1}
            onChange={([mysticArcanum]) => patch({ mysticArcanum })}
          />
        </Field>
      )}
      {asks('mysticArcana', ctx.issues('mysticArcana').length > 0 || draft.mysticArcana !== undefined) &&
        HIGHER_ARCANA.filter(({ from }) => level >= from).map(({ spell: arcanum }, index, all) => {
          const fitting = list.filter((spell) => spell.level === arcanum);
          const own = (draft.mysticArcana ?? []).filter((id) => fitting.some((spell) => spell.index === id));
          return (
            <Field key={arcanum} title={`Mystic Arcanum (Level ${arcanum})`} issues={index === all.length - 1 ? ctx.issues('mysticArcana') : []}>
              <SpellList
                spells={fitting}
                value={own}
                max={1}
                onChange={([picked]) => patch({ mysticArcana: inOrder([...(draft.mysticArcana ?? []).filter((id) => !own.includes(id)), ...(picked ? [picked] : [])]) })}
              />
            </Field>
          );
        })}
      {asks('spellMastery', ctx.issues('spellMastery').length > 0 || draft.spellMastery !== undefined) &&
        MASTERED_LEVELS.map((mastered, index, all) => {
          const fitting = masterable(list, spellbook, mastered);
          const own = (draft.spellMastery ?? []).filter((id) => fitting.some((spell) => spell.index === id));
          return (
            <Field
              key={mastered}
              title={`Spell Mastery (Level ${mastered})`}
              hint={index === 0 ? t('Büyü kitabından bir büyü: hep hazır durur, kendi seviyesinde Büyü Hanesi harcamadan istediğin kadar yaparsın.') : undefined}
              issues={index === all.length - 1 ? ctx.issues('spellMastery') : []}
            >
              <SpellList
                spells={fitting}
                value={own}
                max={1}
                onChange={([picked]) => patch({ spellMastery: inOrder([...(draft.spellMastery ?? []).filter((id) => !own.includes(id)), ...(picked ? [picked] : [])]) })}
              />
            </Field>
          );
        })}
      {asks('signatureSpells', ctx.issues('signatureSpells').length > 0 || draft.signatureSpells !== undefined) && (
        <Field
          title="Signature Spells"
          count={[draft.signatureSpells?.length ?? 0, 2]}
          hint={t('Büyü kitabından iki 3. seviye büyü: hep hazır dururlar, her birini Kısa Dinlenmeye kadar bir kez Büyü Hanesi harcamadan yaparsın.')}
          issues={ctx.issues('signatureSpells')}
        >
          <SpellList
            spells={list.filter((spell) => spell.level === SIGNATURE_LEVEL && spellbook.includes(spell.index))}
            value={draft.signatureSpells ?? []}
            max={2}
            onChange={(signatureSpells) => patch({ signatureSpells })}
          />
        </Field>
      )}
    </>
  );
}

function IdentityStep({ ctx }: { ctx: Ctx }) {
  const { data, draft, patch } = ctx;
  const species = draft.speciesId ? data.species[draft.speciesId] : undefined;
  // Until the player picks, the character speaks what the server gives its species.
  const languages = draft.languages ?? species?.languages ?? [];
  const cls = draft.classId ? data.classes[draft.classId] : undefined;
  const background = draft.backgroundId ? data.backgrounds[draft.backgroundId] : undefined;
  return (
    <>
      <Field title={t('Ad')} issues={ctx.issues('name')}>
        <input
          className="cc-input"
          value={draft.name ?? ''}
          maxLength={MAX_NAME}
          placeholder={t('Karakterinin adı')}
          onChange={(event) => patch({ name: event.target.value })}
        />
      </Field>
      {cls && (
        <Field title={t('{cls} başlangıç eşyası', { cls: cls.name })} issues={ctx.issues('kit')}>
          <Cards
            options={cls.kits.map((kit) => ({
              id: kit.id,
              details: <KitContents data={data} kit={kit} tool={draft.classTools?.[0]} />,
              description: kit.items.length > 0 ? null : t('Eşya almadan, yalnız bu parayla başlarsın.'),
            }))}
            value={draft.kit ?? 'a'}
            onChange={(picked) => {
              const kit = picked as CharacterBuild['kit'];
              const old = startingMasteries(data, cls, draft);
              // Masteries that came with the other equipment go with it; those the player picked stay.
              const came = draft.weaponMasteries !== undefined && draft.weaponMasteries.length === old.length && draft.weaponMasteries.every((weapon) => old.includes(weapon));
              patch({ kit, ...(came && old.length > 0 ? { weaponMasteries: startingMasteries(data, cls, { ...draft, kit }) } : {}) });
            }}
          />
        </Field>
      )}
      {background && (
        <Field title={t('{background} eşyası', { background: background.name })} issues={ctx.issues('backgroundKit')}>
          <Cards
            options={[
              { id: 'kit', details: <KitContents data={data} kit={{ ...background.kit, chosenTool: background.toolChoice !== undefined }} tool={draft.backgroundTool} /> },
              {
                id: 'gold',
                details: <KitContents data={data} kit={{ items: [], gp: background.gold }} />,
                description: t('Eşya almadan, yalnız bu parayla başlarsın.'),
              },
            ]}
            value={draft.backgroundKit ?? 'kit'}
            onChange={(backgroundKit) => patch({ backgroundKit: backgroundKit as CharacterBuild['backgroundKit'] })}
          />
        </Field>
      )}
      {ctx.components && startsWithoutFocus(data, draft) && (
        <p className="notice" role="status">
          {t('Bu masada büyüler malzeme ister. Seçtiğin eşyalarda büyü odağı ya da Component Pouch yok: birini bulana ya da satın alana kadar malzeme isteyen büyülerini yapamazsın. İstersen böyle de devam edebilirsin.')}
        </p>
      )}
      {data.languages && species && (
        <Field
          title={t('Diller')}
          count={[languages.length, species.languages?.length ?? 2]}
          hint={t('Common’ı her karakter bilir. Yanında iki dil daha konuşursun; değiştirmek istersen önce birini bırak.')}
          issues={ctx.issues('languages')}
        >
          <Chips
            options={data.languages.map((id) => ({ id, name: termName(id) }))}
            value={languages}
            max={species.languages?.length ?? 2}
            onChange={(next) => patch({ languages: next })}
          />
        </Field>
      )}
      <Field title={t('Geçmiş öyküsü')} hint={t('İsteğe bağlı. GM karakterini bu birkaç cümleden tanır.')} issues={ctx.issues('backstory')}>
        <textarea
          className="cc-input"
          rows={4}
          value={draft.backstory ?? ''}
          maxLength={MAX_BACKSTORY}
          placeholder={t('Nereden geliyor, ne istiyor, neden yola çıktı?')}
          onChange={(event) => patch({ backstory: event.target.value })}
        />
      </Field>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* The sheet so far                                                     */
/* ------------------------------------------------------------------ */

/** What the picks so far say on their own, until the server has enough of them for a sheet. */
function outline({ data, draft }: Ctx) {
  const cls = draft.classId ? data.classes[draft.classId] : undefined;
  const species = draft.speciesId ? data.species[draft.speciesId] : undefined;
  const background = draft.backgroundId ? data.backgrounds[draft.backgroundId] : undefined;
  return {
    skillProficiencies: [
      ...new Set([...(background?.skills ?? []), ...(draft.speciesSkill ? [draft.speciesSkill] : []), ...(draft.classSkills ?? [])]),
    ],
    features: cls ? featuresAt(cls, draft.level ?? 1, subclassOf(cls, draft)) : [],
    feats: background ? [background.feat] : [],
    traits: species?.traits ?? [],
  };
}

/** "High Elf" says it all; "Black" needs its species beside it. */
const speciesName = (species: SpeciesOption, lineage: { name: string } | undefined): string =>
  !lineage ? species.name : lineage.name.includes(species.name) ? lineage.name : `${species.name} (${lineage.name})`;

/** The spells of the build so far, and how many places still wait for a pick. */
function spellShelves({ data, draft, sheet }: Ctx, tileOf: (spell: SpellOption) => TileOption) {
  const cls = draft.classId ? data.classes[draft.classId] : undefined;
  const row = cls && castingOf(cls, draft)?.row;
  const { cantrips = [], preparedSpells = [] } = draft;
  const rituals = (sheet?.spells ?? []).filter((spell) => spell.ritualOnly).map((spell) => spell.index);
  const known = new Set([...cantrips, ...preparedSpells, ...(sheet?.spells ?? []).map((spell) => spell.index)]);
  const tiles = spellsOf(data, Object.keys(data.spells)).filter((spell) => known.has(spell.index));
  const shelf = (name: string, fits: (level: number) => boolean, places: number, picked: readonly string[]) => ({
    name,
    known: tiles
      .filter((spell) => fits(spell.level))
      .sort((a, b) => a.level - b.level)
      .map((spell) => (rituals.includes(spell.index) ? { ...tileOf(spell), about: { price: t('Yalnız Ritüel olarak yapılır') } } : tileOf(spell))),
    open: Math.max(0, places - picked.length),
  });
  return [
    shelf(t('Bazbüyüler'), (level) => level === 0, cantripsOf(row, draft), cantrips),
    shelf(t('Büyüler'), (level) => level > 0, row?.preparedSpells ?? 0, preparedSpells),
  ].filter(({ known: spells, open }) => spells.length + open > 0);
}

function Summary({ ctx, pending }: { ctx: Ctx; pending: boolean }) {
  const { data, draft, sheet } = ctx;
  const tileOf = useSpellTile();
  const cls = draft.classId ? data.classes[draft.classId] : undefined;
  const species = draft.speciesId ? data.species[draft.speciesId] : undefined;
  const lineage = species?.lineages?.find((option) => option.id === draft.lineage);
  const background = draft.backgroundId ? data.backgrounds[draft.backgroundId] : undefined;
  if (!cls && !species && !background) {
    return (
      <aside className="cc-summary panel" tabIndex={0}>
        <h2>{t('Karakter özeti')}</h2>
        <p className="cc-hint">{t('Seçim yaptıkça karakterin burada oluşur.')}</p>
      </aside>
    );
  }
  const { skillProficiencies, features: listed, feats, traits } = sheet ?? outline(ctx);
  // Until a subclass is picked the server's sheet has the first one's features; those are not the player's yet.
  const undecided = cls && subclassUndecided(ctx);
  const assumed = undecided && sheet?.classes ? subclassFeatures(cls) : [];
  const own = undecided ? (sheet?.classes ? listed.filter((feature) => !assumed.includes(feature)) : featuresAt(cls, draft.level ?? 1)) : listed;
  const features = listed.filter((feature) => own.includes(feature));
  const scores = draft.baseAbilities !== undefined ? sheet : null;
  const main = mainAbility(recommendedScores(data, draft.classId));
  const powers = [...features, ...feats, ...traits];
  const classes = sheet?.classes ? sheet.classes.flatMap((part) => data.classes[part.classId] ?? []) : cls ? [cls] : [];
  const textOf = (id: string) => (own.includes(id) ? (classes.map((one) => featureText(data, one, id)).find((text) => text !== null) ?? null) : feats.includes(id) ? describe.feat(id) : describe.trait(id));
  const spells = spellShelves(ctx, tileOf);
  const missing = [cls ? null : t('sınıf'), species ? null : t('ırk'), background ? null : t('geçmiş')].filter((name) => name !== null);
  return (
    <aside className={`cc-summary panel${pending ? ' cc-pending' : ''}`} aria-busy={pending} tabIndex={0}>
      <div className="sheet-head">
        <Icon name={classIcon(cls?.name ?? '')} className="sheet-class" />
        <div>
          <h2 className="cc-name">{draft.name?.trim() || t('Adsız')}</h2>
          <p className="cc-sub">
            {[species && speciesName(species, lineage), sheet?.classes ? classLine(sheet) : cls?.name].filter(Boolean).join(' ')}
            {cls && ` · ${t('{level}. seviye', { level: sheet?.classes ? sheet.level : (draft.level ?? 1) })}`}
          </p>
          {background && (
            <p className="cc-sub" lang="en">
              {background.name}
            </p>
          )}
        </div>
      </div>
      {scores ? (
        <>
          <p className="cc-scores">
            {ABILITY_IDS.map((ability) => (
              <span key={ability} className={ability === main ? 'cc-score-main' : undefined}>
                {abilityName(ability)}
                <strong>{scores.abilities[ability]}</strong>
                <small>{signed(scores.abilityModifiers[ability])}</small>
              </span>
            ))}
          </p>
          <p className="cc-vitals">
            <span>
              <strong>{scores.hpMax}</strong> {t('Sağlık Puanı')}
            </span>
            <span>
              <strong>{scores.speed}</strong> ft
            </span>
            <span>
              {t('Öncelik')} <strong>{signed(scores.initiativeBonus)}</strong>
            </span>
            <span>
              {t('Pasif Tespit')} <strong>{scores.passivePerception}</strong>
            </span>
          </p>
        </>
      ) : (
        <>
          <p className="cc-vitals">
            {cls && (
              <span>
                {t('Sağlık Zarı')} <strong>d{cls.hitDie}</strong>
              </span>
            )}
            {species && (
              <span>
                <strong>{species.speed}</strong> ft
              </span>
            )}
          </p>
          <p className="cc-hint">
            {missing.length > 0
              ? t('Sağlık Puanı ve kabiliyet değerleri için {join} seçimi eksik.', { join: missing.join(', ') })
              : t('Sağlık Puanı ve diğer sayılar kabiliyet puanları dağıtılınca görünür.')}
          </p>
        </>
      )}
      {skillProficiencies.length > 0 && (
        <p className="cc-line">
          <span className="entry-who">{t('Beceriler')}</span>
          {skillProficiencies.map((skill) => `${termName(skill)}${scores ? ` ${signed(scores.skills[skill as Skill])}` : ''}`).join(', ')}
        </p>
      )}
      {powers.length > 0 && (
        <div className="cc-line">
          <span className="entry-who">{t('Sınıf özellikleri')}</span>
          <IconStrip options={powers.map((id) => ({ id, name: termName(id), icon: featureIcon(id), description: textOf(id) }))} />
        </div>
      )}
      {spells.map(({ name, known, open }) => (
        <div key={name} className="cc-line">
          <span className="entry-who">{name}</span>
          <IconStrip options={known} open={open} />
        </div>
      ))}
    </aside>
  );
}

/* ------------------------------------------------------------------ */
/* Start: a ready character or a blank one                              */
/* ------------------------------------------------------------------ */

const SAVED_AT = new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

function Start(props: {
  data: CreationData;
  busy: boolean;
  /** Whether a ready character can be played as it is; its ability scores may come from a method this table closed. */
  allows: (build: Draft) => boolean;
  onPlay: (pregen: Pregen) => void;
  onEdit: (pregen: Pregen) => void;
  onBlank: () => void;
  /** Characters begun here earlier and not finished. */
  drafts: readonly SavedDraft[];
  onResume: (saved: SavedDraft) => void;
  onDrop: (id: string) => void;
}) {
  const { data, drafts } = props;
  /** The draft about to be deleted: a second press does it. */
  const [dropping, setDropping] = useState<string | null>(null);
  return (
    <div className="cc-start">
      {drafts.length > 0 && (
        <section>
          <h2>{t('Yarım kalan karakterler')}</h2>
          <ul className="cc-drafts">
            {drafts.map((saved) => {
              const { draft, id } = saved;
              const cls = draft.classId ? data.classes[draft.classId] : undefined;
              const made = [draft.speciesId && data.species[draft.speciesId]?.name, cls?.name].filter(Boolean).join(' ');
              return (
                <li key={id} className="panel">
                  <Icon name={classIcon(cls?.name ?? '')} className="sheet-class" />
                  <div className="cc-draft-text">
                    <strong>{draft.name?.trim() || t('Adsız')}</strong>
                    <small>{[made, SAVED_AT.format(saved.savedAt)].filter(Boolean).join(' · ')}</small>
                  </div>
                  <button type="button" onClick={() => props.onResume(saved)}>
                    {t('Devam et')}
                  </button>
                  <button type="button" className="ghost" onBlur={() => setDropping(null)} onClick={() => (dropping === id ? props.onDrop(id) : setDropping(id))}>
                    {dropping === id ? t('Silinsin mi?') : t('Sil')}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <section className="cc-blank">
        <h2>{t('Kendi karakterin')}</h2>
        <p className="cc-hint">{t('Sınıf, ırk, geçmiş ve yetenekleri adım adım kendin seçersin.')}</p>
        <button type="button" onClick={props.onBlank}>
          {t('Sıfırdan oluştur')}
        </button>
      </section>
      <section>
        <h2>{t('Hazır karakterler')}</h2>
        <p className="cc-hint">
          {data.pregens.some(({ build }) => props.allows(build))
            ? t('Hemen oynamak için birini seç ya da kendine göre düzenle.')
            : t('Birini seç; kabiliyet puanlarını bu masanın yöntemiyle sen verirsin.')}
        </p>
        <div className="cc-pregens">
          {data.pregens.map((pregen) => {
            const cls = data.classes[pregen.build.classId];
            const species = data.species[pregen.build.speciesId];
            return (
              <article key={pregen.id} className="cc-pregen panel">
                <div className="sheet-head">
                  <Icon name={classIcon(cls?.name ?? '')} className="sheet-class" />
                  <div>
                    <h3 className="cc-name">{pregen.build.name}</h3>
                    <p className="cc-sub">
                      {species?.name} {cls?.name} · {t('{level}. seviye', { level: pregen.build.level })}
                    </p>
                  </div>
                </div>
                <p className="cc-tagline">{pregen.tagline}</p>
                <p className="cc-desc">{pregen.playstyle}</p>
                <div className="cc-pregen-actions">
                  {props.allows(pregen.build) && (
                    <button type="button" disabled={props.busy} onClick={() => props.onPlay(pregen)}>
                      {t('Bu karakterle oyna')}
                    </button>
                  )}
                  <button type="button" className="ghost" disabled={props.busy} onClick={() => props.onEdit(pregen)}>
                    {t('Düzenle')}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* The screen                                                           */
/* ------------------------------------------------------------------ */

/** Which class the level is in: one the character has, or a new one. */
function NextClass({ data, several: { sheet, options, pick }, value }: { data: CreationData; several: NonNullable<Ctx['several']>; value: ClassId }) {
  const known = options.filter((option) => option.level > 1);
  const fresh = options.filter((option) => option.level === 1);
  const taken = fresh.some((option) => option.classId === value);
  const nameOf = (classId: string) => data.classes[classId]?.name ?? classId;
  /** The classes that need more of an ability, each with what it asks. */
  const why = ({ lacks }: LevelUpClass): string | undefined =>
    lacks &&
    t('Birden çok sınıf için ana kabiliyet en az 13 olmalı. Eksik: {lacks}.', {
      lacks: lacks.map((classId) => `${nameOf(classId)} (${(data.multiclassing?.[classId]?.primary ?? []).map((ability) => `${abilityName(ability)} ${sheet.abilities[ability as keyof typeof sheet.abilities]}`).join(', ')})`).join(', '),
    });
  const tile = (option: LevelUpClass): TileOption => {
    const cls = data.classes[option.classId];
    return {
      id: option.classId,
      name: option.level > 1 ? `${nameOf(option.classId)} ${option.level}` : nameOf(option.classId),
      icon: classIcon(nameOf(option.classId)),
      facts: cls ? [`${t('Sağlık Zarı')} d${cls.hitDie}`] : [],
      description: describe.cls(option.classId),
      why: why(option),
    };
  };
  const choose = (id: string) => pick(id as ClassId);
  return (
    <Field title={t('Bu seviye hangi sınıfta?')}>
      <IconChoice named options={known.map(tile)} value={taken ? undefined : value} onChange={choose} />
      {fresh.length > 0 && (
        <details className="cc-more" open={taken}>
          <summary>{t('Yeni bir sınıf al')}</summary>
          <p className="cc-hint">
            {t('Karakterin yeni sınıfın 1. seviyesinden başlar. Yeterlilik Bonusu toplam seviyeden gelir; sınıf özellikleri ve hazırladığın büyüler her sınıfta ayrı ilerler. Bu seçim geri alınmaz.')}
          </p>
          <IconChoice named options={fresh.map(tile)} value={taken ? value : undefined} onChange={choose} />
        </details>
      )}
    </Field>
  );
}

/** What the new level brings, before any choice is made. */
function LevelStep({ ctx, choices }: { ctx: Ctx; choices: boolean }) {
  const { data, draft, sheet, before } = ctx;
  const cls = draft.classId ? data.classes[draft.classId] : undefined;
  if (!cls || !before) return null;
  const level = draft.level ?? 1;
  const subclass = subclassOf(cls, draft);
  const had = featuresAt(cls, before.build.level, subclassOf(cls, before.build));
  const gained = featuresAt(cls, level, subclass).filter((feature) => !had.includes(feature));
  const opens = [
    before.fields.has('subclassId') && t('Bu seviyede alt sınıfını seçersin.'),
    before.fields.has('feats') && t('Bu seviyede bir marifet alırsın.'),
  ].filter((line) => line !== false);
  return (
    <>
      {ctx.several && <NextClass data={data} several={ctx.several} value={cls.id} />}
      <Field title={t('{cls} {level}. seviyede ne kazanır?', { cls: cls.name, level })}>
        {gained.length > 0 ? (
          <FeatureList features={gained} text={(feature) => featureText(data, cls, feature)} />
        ) : (
          opens.length === 0 && <p className="cc-hint">{t('Bu seviye yeni bir özellik getirmiyor; sayıların yükseliyor.')}</p>
        )}
        {opens.map((line) => (
          <p key={line} className="cc-hint">
            {line}
          </p>
        ))}
      </Field>
      {sheet && (
        <Field title={t('Sayılar')}>
          <p className="cc-vitals">
            <span>
              {t('Sağlık Puanı')} <strong>{sheet.hpMax}</strong>
            </span>
            <span>
              {t('Yeterlilik Bonusu')} <strong>{signed(sheet.proficiencyBonus)}</strong>
            </span>
            {sheet.spellcasting && (
              <span>
                {t('Büyü Haneleri')} <strong>{sheet.spellcasting.slotsMax.flatMap((slots, index) => (slots > 0 ? [`${t('{level}. seviye', { level: index + 1 })} × ${slots}`] : [])).join(' · ')}</strong>
              </span>
            )}
          </p>
        </Field>
      )}
      {!choices && <p className="cc-hint">{t('Bu seviyede yapman gereken bir seçim yok. Hazırsan seviyeyi atla.')}</p>}
    </>
  );
}

/** Goes on once the server has looked at the last pick, or points at what is still open. */
function NextButton({ pending, blocked, onNext, onBlocked }: { pending: boolean; blocked: boolean; onNext: () => void; onBlocked: () => void }) {
  const [pressed, setPressed] = useState(false);
  useEffect(() => {
    if (!pressed || pending) return;
    setPressed(false);
    if (blocked) onBlocked();
    else onNext();
  }, [pressed, pending, blocked, onNext, onBlocked]);
  return (
    <button type="button" onClick={() => setPressed(true)}>
      {t('İleri')}
    </button>
  );
}

export default function CreateCharacter(props: {
  serverUrl: string;
  game: GameView;
  /** The character to take to its next level, instead of making a new one. */
  levelUpId?: string;
  /** The level the party is climbing to, when a scenario asks for it. */
  goal?: number;
  /** The server took the character or the level. */
  onDone: () => void;
  /** The player went back without finishing. */
  onClose: () => void;
}) {
  const { serverUrl, game, levelUpId, goal, onDone, onClose } = props;
  const [loaded, setData] = useState<CreationData | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [abilities, setAbilities] = useState<AbilityState | null>(null);
  const [stepId, setStepId] = useState<StepId>(levelUpId ? 'level' : 'class');
  /** Steps the player has already been on; only those are marked as unfinished. */
  const [visited, setVisited] = useState<ReadonlySet<StepId>>(new Set());
  /** The step whose player asked what is missing: only then a phone says it beside the fields too. */
  const [asked, setAsked] = useState<StepId | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [drafts, setDrafts] = useState(() => (levelUpId ? [] : readDrafts(serverUrl)));
  /** Where this character is kept until it is finished, and how it was when the screen opened it. */
  const kept = useRef<{ id: string; opened: Draft | null }>({ id: '', opened: null });
  const partyBefore = useRef<Set<string>>(new Set());
  /** The phone's Back does what the button at the bottom left does. */
  const backRef = useRef(onClose);
  backRef.current = onClose;
  useBack(true, () => backRef.current());
  const bodyRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const methods = game.settings?.current.abilityMethods ?? DEFAULT_TABLE_SETTINGS.abilityMethods;
  const leveling = levelUpId ? game.party.find((member) => member.id === levelUpId) : undefined;
  // The character as it was when the screen opened; the party changes under us once the level is taken.
  const [opened] = useState(() =>
    leveling?.progress?.levelUpFields
      ? { build: leveling.progress.build, sheet: leveling.progress.sheet, fields: new Set<BuildField>(leveling.progress.levelUpFields), classes: leveling.progress.levelUpClasses }
      : null,
  );
  /** The class the level is taken in: the first one, until the player picks another. */
  const [levelIn, setLevelIn] = useState<ClassId | undefined>(opened?.build.classId);
  // A class that came after the first gives less of what a class starts with.
  const data = useMemo(() => {
    const cls = levelIn && loaded?.classes[levelIn];
    return loaded && cls && opened && levelIn !== opened.build.classId ? { ...loaded, classes: { ...loaded.classes, [levelIn]: asLater(loaded, cls, opened.sheet) } } : loaded;
  }, [loaded, levelIn, opened]);
  const fieldsIn = (classId: ClassId, of: Draft | null): ReadonlySet<BuildField> => {
    const listed = classId === opened?.build.classId ? opened.fields : new Set<BuildField>(opened?.classes?.find((option) => option.classId === classId)?.fields);
    return data && of ? levelFields(data, listed, of) : listed;
  };
  const before = useMemo(
    () =>
      !opened || !levelIn ? null : {
        build: withSubclass(data?.classes[levelIn], classPart(opened.build, levelIn)),
        fields: fieldsIn(levelIn, draft),
      },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `fieldsIn` reads what is listed here
    [opened, levelIn, data, draft],
  );
  const target = opened && goal !== undefined && goal > opened.build.level + 1 ? t(' (hedef {goal}. seviye)', { goal }) : '';
  const title = levelUpId ? t('Seviye atla{before}', { before: before ? `: ${before.build.name}${target}` : '' }) : t('Yeni karakter');

  useEffect(() => {
    const controller = new AbortController();
    loadCreation(serverUrl, controller.signal).then(setData, () => {
      if (!controller.signal.aborted) setLoadFailed(true);
    });
    return () => controller.abort();
  }, [serverUrl]);

  useEffect(() => {
    if (!data || !before || draft) return;
    setDraft({ ...before.build, level: before.build.level + 1 });
    setAbilities(abilitiesOf(data, before.build));
  }, [data, before, draft]);

  // A spell the class or subclass now keeps prepared by itself leaves the picked list, where it would count twice.
  useEffect(() => {
    if (!data || !draft) return;
    const always = alwaysPrepared(data, draft);
    const prepared = draft.preparedSpells ?? [];
    if (prepared.some((index) => always.includes(index))) {
      setDraft({ ...draft, preparedSpells: prepared.filter((index) => !always.includes(index)) });
    }
  }, [data, draft]);

  // The server answers a new character with a new party, and a level-up with a higher level; that is the sign it worked.
  useEffect(() => {
    if (!submitting) return;
    if (opened ? (leveling?.level ?? 0) > opened.build.level : game.party.some((member) => !partyBefore.current.has(member.id))) {
      dropDraft(serverUrl, kept.current.id);
      onDone();
    }
  }, [submitting, game.party, leveling, opened, serverUrl, onDone]);

  // Every choice is kept at once: the phone may close the page without asking.
  const changed = !levelUpId && draft !== null && draft !== kept.current.opened;
  useEffect(() => {
    if (changed && abilities && !submitting) saveDraft(serverUrl, { id: kept.current.id, savedAt: Date.now(), draft, abilities, step: stepId, visited: [...visited] });
  }, [changed, draft, abilities, stepId, visited, submitting, serverUrl]);
  // Refused, or the connection went: whoever is back without the character may send it again.
  useEffect(() => {
    if (game.error || game.status !== 'open') setSubmitting(false);
  }, [game.error, game.status]);

  // The step bar is wider than a phone; the current step stays in sight.
  useEffect(() => {
    document.querySelector('.cc-step.current')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [stepId]);

  const { preview, pending, failed } = usePreview(serverUrl, draft ?? EMPTY, opened?.build);

  // Another species can leave a choice behind that no longer has a place on the screen; it goes.
  useEffect(() => {
    if (pending || !preview) return;
    const leftover = preview.issues.filter((issue) => issue.code.endsWith('-unused')).map((issue) => issue.field);
    if (leftover.length === 0) return;
    setDraft((previous) => previous && { ...previous, ...Object.fromEntries(leftover.map((field) => [field, undefined])) });
  }, [preview, pending]);

  const create = (build: CharacterBuild) => {
    partyBefore.current = new Set(game.party.map((member) => member.id));
    setSubmitting(game.createCharacter?.(build) ?? false);
  };

  const shell = (body: ReactNode) => (
    <main className="cc">
      <div className="cc-head">
        <h1>{title}</h1>
        <button type="button" className="ghost" onClick={onClose}>
          {t('Vazgeç')}
        </button>
      </div>
      {body}
    </main>
  );

  if (levelUpId && !before) {
    return shell(
      <p className="notice notice-warn" role="status">
        {t('Bu karakter şu an seviye atlayamıyor.')}
      </p>,
    );
  }

  if (!data) {
    return shell(
      <p className={loadFailed ? 'notice notice-warn' : 'cc-hint'} role="status">
        {loadFailed ? t('Sunucudan karakter seçenekleri alınamadı. Sunucu çalışıyor mu?') : t('Seçenekler yükleniyor…')}
      </p>,
    );
  }

  if (!draft || !abilities) {
    if (before) return shell(<p className="cc-hint">{t('Yükleniyor…')}</p>);
    const allows = (build: Draft) => methods.includes(build.abilityMethod ?? 'standard-array');
    const begin = (build: Draft, saved?: SavedDraft) => {
      const state = !allows(build) ? freshAbilities(data, methods[0]!, recommendedScores(data, build.classId)) : (saved?.abilities ?? abilitiesOf(data, build));
      const opened = { ...build, abilityMethod: state.method, baseAbilities: baseScores(state) };
      kept.current = { id: saved?.id ?? Date.now().toString(36), opened };
      setDraft(opened);
      setAbilities(state);
      setStepId((saved?.step as StepId | undefined) ?? 'class');
      setVisited(new Set((saved?.visited ?? []) as StepId[]));
    };
    return shell(
      <div className="cc-body">
        <Start
          data={data}
          busy={submitting || game.status !== 'open'}
          allows={allows}
          onPlay={(pregen) => create(pregen.build)}
          onEdit={(pregen) => begin(pregen.build)}
          onBlank={() => begin(EMPTY)}
          drafts={drafts.filter(({ draft: { classId, speciesId, backgroundId } }) => (!classId || data.classes[classId]) && (!speciesId || data.species[speciesId]) && (!backgroundId || data.backgrounds[backgroundId]))}
          onResume={(saved) => begin(saved.draft, saved)}
          onDrop={(id) => {
            dropDraft(serverUrl, id);
            setDrafts(readDrafts(serverUrl));
          }}
        />
      </div>,
    );
  }

  const cls = draft.classId ? data.classes[draft.classId] : undefined;
  const newLevel = opened ? opened.build.level + 1 : (draft.level ?? 1);
  const steps: Step[] = before
    ? [
        { id: 'level', title: t('{level}. seviye', { level: newLevel }), fields: [] },
        ...STEPS.filter((step) => ['subclass', 'skills', 'mastery', 'choices', 'spells'].includes(step.id) && step.fields.some((field) => before.fields.has(field))).map(
          ({ follows, ...step }) => ({ ...step, fields: step.fields.filter((field) => before.fields.has(field)) }),
        ),
      ]
    : creationSteps(data, draft);
  const background = draft.backgroundId ? data.backgrounds[draft.backgroundId] : undefined;
  const basics: BuildIssue[] = [
    // The server takes the first tool of the list when none is picked; the player should be the one to pick.
    ...(!before && background?.toolChoice && !draft.backgroundTool ? [{ field: 'backgroundTool' as const, code: 'background-tool', message: '' }] : []),
    ...(draft.classId ? [] : [{ field: 'classId' as const, code: 'pick-class', message: '' }]),
    ...(draft.speciesId ? [] : [{ field: 'speciesId' as const, code: 'pick-species', message: '' }]),
    ...(draft.backgroundId ? [] : [{ field: 'backgroundId' as const, code: 'pick-background', message: '' }]),
  ];
  // The server checks a build once it has its basics; until then the choices a species opens are named here.
  const species = draft.speciesId ? data.species[draft.speciesId] : undefined;
  const early: BuildIssue[] =
    preview || !species
      ? []
      : [
          ...(species.lineages && !draft.lineage ? [{ field: 'lineage' as const, code: 'lineage-missing', message: '' }] : []),
          ...(species.sizes.length > 1 && !draft.size ? [{ field: 'size' as const, code: 'size', message: '' }] : []),
          ...(species.skillChoice && !draft.speciesSkill ? [{ field: 'speciesSkill' as const, code: 'species-skill', message: '' }] : []),
          ...(species.needsSpellAbility && !draft.speciesSpellAbility
            ? [{ field: 'speciesSpellAbility' as const, code: 'species-ability', message: '' }]
            : []),
          ...(species.extraOriginFeat && !featIsFull(draft.humanFeat)
            ? [{ field: 'humanFeat' as const, code: 'feat-missing', message: '' }]
            : []),
        ];
  // The server reads a missing subclass as the first one, so until the player picks, what that one asks for stays out.
  const undecided = subclassUndecided({ before, draft });
  const premature = undecided && cls ? subclassFields(data, cls) : [];
  const allIssues: BuildIssue[] = [
    ...basics,
    ...early,
    ...(undecided ? [{ field: 'subclassId' as const, code: 'subclass-missing', message: '' }] : []),
    ...(preview?.issues ?? []).filter((issue) => !premature.includes(issue.field)),
  ];
  const ctx: Ctx = {
    data,
    serverUrl,
    draft,
    patch: (change) => setDraft((previous) => ({ ...previous, ...change })),
    sheet: preview?.sheet ?? null,
    methods,
    rolls: { sets: game.abilityRolls ?? [], limit: game.settings?.current.abilityRolls ?? null, roll: () => game.rollAbilities?.() ?? false, failed: Boolean(game.error) || game.status !== 'open' },
    components: game.settings?.current.spellComponents ?? false,
    issues: (...fields) => allIssues.filter((issue) => fields.includes(issue.field)),
    before,
    whole: opened?.build,
    several: opened?.classes
      ? {
          sheet: opened.sheet,
          options: opened.classes,
          pick: (classId) => {
            const part = withSubclass(data.classes[classId], classPart(opened.build, classId));
            setLevelIn(classId);
            setDraft({ ...part, level: part.level + 1 });
            setVisited(new Set());
          },
        }
      : null,
    beside: opened && before && (opened.build.classes?.length || before.build.level === 0) ? besideOf(opened.sheet, before.build) : NOTHING_BESIDE,
  };
  const changeAbilities = (next: AbilityState) => {
    setAbilities(next);
    ctx.patch({ abilityMethod: next.method, baseAbilities: baseScores(next) });
  };

  const position = Math.max(0, steps.findIndex((step) => step.id === stepId));
  const step = steps[position] ?? steps[0]!;
  const go = (id: StepId) => {
    setVisited((previous) => new Set(previous).add(step.id));
    setStepId(id);
    // The body scrolls on a wide screen, the area around it on a phone.
    bodyRef.current?.scrollTo({ top: 0 });
    mainRef.current?.scrollTo({ top: 0 });
    // A screen reader goes on from the new step and says its name.
    setTimeout(() => titleRef.current?.focus({ preventScroll: true }));
  };
  const stepBack = () => {
    if (position > 0) return go(steps[position - 1]!.id);
    if (before) return onClose();
    setDrafts(readDrafts(serverUrl));
    setDraft(null);
  };
  backRef.current = stepBack;
  const last = position === steps.length - 1;
  const missing = ctx.issues(...step.fields);
  // A later pick can clash with an earlier one, such as a background that brings the skill the species was given.
  const behind = missing.length > 0 ? undefined : last ? allIssues[0] : allIssues.find((issue) => steps.slice(0, position).some((earlier) => visited.has(earlier.id) && earlier.fields.includes(issue.field)));
  const next = steps[position + 1];
  const showMissing = () => {
    setAsked(step.id);
    setVisited((previous) => new Set(previous).add(step.id));
    // On a phone the lines appear with this press.
    setTimeout(() => {
      const open = [...(bodyRef.current?.querySelectorAll('.cc-issues') ?? [])];
      open[0]?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      for (const line of open) line.animate([{ opacity: 1 }, { opacity: 0.25 }, { opacity: 1 }], { duration: 350, iterations: 2 });
    });
  };
  const stepOf = (issue: BuildIssue) => steps.find((candidate) => candidate.fields.includes(issue.field)) ?? step;
  const finished = CharacterBuildSchema.safeParse({ ...draft, name: (draft.name ?? '').trim() });
  // A level-up sends only the choices the new level opened.
  const choices = before
    ? LevelUpChoicesSchema.safeParse(
        Object.fromEntries([
          ...[...before.fields].filter((field) => draft[field] !== undefined).map((field) => [field, draft[field]]),
          // Told only where there is a choice, so a table without the rule gets what it always got.
          ...(opened?.classes ? [['classId', draft.classId]] : []),
        ]),
      )
    : null;
  const ready =
    allIssues.length === 0 && preview !== null && !pending && !failed && (before ? choices?.success === true : finished.success);
  const submit = () => {
    if (before && levelUpId) {
      if (choices?.success) setSubmitting(game.levelUp?.(levelUpId, choices.data) ?? false);
    } else if (finished.success) create(finished.data);
  };

  return (
    <main className="cc">
      <div className="cc-head">
        <h1>{title}</h1>
        <button type="button" className="ghost" onClick={onClose}>
          {changed || drafts.some(({ id }) => id === kept.current.id) ? t('Sakla ve çık') : t('Vazgeç')}
        </button>
        {steps.length > 1 && (
          <nav className="cc-steps" aria-label={t('Adımlar')}>
            {steps.map((candidate, index) => {
              // The server asks for a name only once the character is to be made.
              const nameless = candidate.fields.includes('name') && !draft.name?.trim() && ctx.issues('name').length === 0;
              const open = ctx.issues(...candidate.fields).length + (nameless ? 1 : 0);
              const current = candidate.id === step.id;
              const picked = pickedIn(candidate, data, draft, before?.build);
              const state = current ? ' current' : !visited.has(candidate.id) ? '' : open > 0 ? ' unfinished' : ' done';
              return (
                <button
                  key={candidate.id}
                  type="button"
                  className={`cc-step${state}${candidate.follows ? ' cc-step-half' : ''}`}
                  aria-current={current ? 'step' : undefined}
                  title={picked ? `${candidate.title}: ${picked}` : candidate.title}
                  onClick={() => go(candidate.id)}
                >
                  <span className="cc-step-name">
                    <span className="cc-step-number">{state === ' done' ? '✓' : index + 1}</span>
                    {candidate.title}
                  </span>
                  {picked && <strong>{picked}</strong>}
                  {state === ' unfinished' && <span className="cc-step-open" title={t('{open} eksik', { open })} aria-label={t('{open} eksik', { open })} />}
                </button>
              );
            })}
          </nav>
        )}
      </div>
      <div className="cc-main" ref={mainRef}>
        <div className={`cc-body${asked === step.id ? ' cc-asked' : ''}`} ref={bodyRef}>
          {/* The bar above shows the step to the eye; the headings below it hang from this one. */}
          <h2 ref={titleRef} className="visually-hidden" tabIndex={-1}>
            {step.title}
          </h2>
          {step.id === 'level' && <LevelStep ctx={ctx} choices={steps.length > 1} />}
          {step.id === 'class' && <ClassStep ctx={ctx} />}
          {step.id === 'species' && <SpeciesStep ctx={ctx} />}
          {step.id === 'lineage' && <LineageStep ctx={ctx} />}
          {step.id === 'background' && <BackgroundStep ctx={ctx} />}
          {step.id === 'background-choices' && background && <BackgroundChoicesStep ctx={ctx} background={background} />}
          {step.id === 'abilities' && <AbilitiesStep ctx={ctx} state={abilities} onChange={changeAbilities} />}
          {step.id === 'subclass' && <SubclassStep ctx={ctx} />}
          {step.id === 'skills' && <SkillsStep ctx={ctx} />}
          {step.id === 'mastery' && <MasteryStep ctx={ctx} />}
          {step.id === 'choices' && <ChoicesStep ctx={ctx} />}
          {step.id === 'spells' && <SpellsStep ctx={ctx} />}
          {step.id === 'identity' && <IdentityStep ctx={ctx} />}
          {last && allIssues.length > 0 && (
            <section className="cc-field">
              <h3>{t('Eksik kalanlar')}</h3>
              <ul className="cc-todo">
                {allIssues.map((issue) => (
                  <li key={`${issue.field}:${issue.code}`}>
                    <button type="button" className="ghost small" onClick={() => go(stepOf(issue).id)}>
                      {stepOf(issue).title}
                    </button>
                    {issueText(issue)}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {failed && (
            <p className="notice notice-warn" role="status">
              {t('Sunucuya ulaşılamadığı için karakter denetlenemiyor.')}
            </p>
          )}
        </div>
        <Summary ctx={ctx} pending={pending} />
      </div>
      <div className="cc-nav">
        <button
          type="button"
          className="ghost"
          onClick={stepBack}
        >
          {t('Geri')}
        </button>
        {behind && (
          <button type="button" className="cc-missing" onClick={() => go(stepOf(behind).id)}>
            {stepOf(behind).title}: {issueText(behind)}
          </button>
        )}
        {missing[0] && (
          <button type="button" className={`cc-missing${last || asked === step.id ? ' cc-told' : ''}`} onClick={showMissing}>
            {tx('Eksik: {missing}{more}', { missing: issueText(missing[0]), more: missing.length > 1 && ` (+${missing.length - 1})` })}
          </button>
        )}
        {last ? (
          <button type="button" disabled={!ready || submitting || game.status !== 'open'} onClick={submit}>
            {before ? (submitting ? t('Seviye atlanıyor…') : t('{level}. seviyeye geç', { level: newLevel })) : submitting ? t('Oluşturuluyor…') : t('Karakteri oluştur')}
          </button>
        ) : (
          next && <NextButton key={step.id} pending={pending} blocked={missing.length > 0 && !failed} onNext={() => go(next.id)} onBlocked={showMissing} />
        )}
      </div>
    </main>
  );
}
