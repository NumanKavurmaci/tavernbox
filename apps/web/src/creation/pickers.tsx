import { useId, useState, type ReactNode } from 'react';
import type { BuildIssue, CharacterBuild, CharacterSheet } from '@dnd/shared';
import { FeatChoiceSchema } from '@dnd/shared';
import { Chips, Pickable, picking, type Option } from '../components/choices.tsx';
import { Icon } from '../components/Icon.tsx';
import { IconChoice, IconPicks, type TileOption } from '../components/IconPicks.tsx';
import { RuleText } from '../components/RuleText.tsx';
import { featureIcon } from '../featureIcons.ts';
import { t } from '../i18n.ts';
import { itemIcon } from '../itemIcons.ts';
import { dealtType } from '../ruleWords.ts';
import { useGlossary } from '../useGlossary.ts';
import { SKILL_ABILITY, abilityName, spellLevelName, termName } from '../labels.ts';
import type { ClassOption, CreationData, GeneralFeatOption, SpellOption, WeaponOption } from './api.ts';
import { describe, issueText } from './tr.ts';

export type Skill = CharacterBuild['classSkills'][number];
export type FeatChoice = NonNullable<CharacterBuild['backgroundFeat']>;
/** A feat taken at a class level: an Origin feat, a General feat or the Ability Score Improvement. */
export type LevelFeat = NonNullable<CharacterBuild['feats']>[number];
type MagicInitiate = Extract<FeatChoice, { id: 'magic-initiate' }>;
/** A General feat while its choices are still being made. */
type GeneralFeatDraft = { id: string; ability?: string; spell?: string; damageType?: string; skill?: string; expertise?: string; damageTypes?: string[] };

export const ALL_SKILLS = Object.keys(SKILL_ABILITY) as Skill[];
const FEAT_IDS = FeatChoiceSchema.options.map((option) => option.shape.id.value);
const MENTAL_ABILITIES = ['int', 'wis', 'cha'] as const;
const INITIATE_LISTS = FeatChoiceSchema.options.flatMap((option) => ('list' in option.shape ? option.shape.list.options : []));
const INCREASES: readonly Option[] = [
  { id: '0', name: '0' },
  { id: '1', name: '+1' },
  { id: '2', name: '+2' },
];

/** Origin feats that ask for something; the rest are complete by their name. */
export const asksChoices = (id: string): boolean => ['skilled', 'musician', 'crafter', 'magic-initiate'].includes(id);

/** An Origin feat with its choices still to make. */
export function blankFeat(id: string, list?: string): FeatChoice {
  if (id === 'skilled') return { id, skills: [], tools: [] };
  if (id === 'musician') return { id, instruments: [] };
  if (id === 'crafter') return { id, tools: [] };
  if (id === 'magic-initiate') {
    const from = (list ?? INITIATE_LISTS[0]) as MagicInitiate['list'];
    return { id, list: from, ability: from === 'wizard' ? 'int' : 'wis', cantrips: [], spell: '' };
  }
  return { id } as FeatChoice;
}

/** The picked feat in place of the list it came from. */
function PickedFeat({ id, onReopen }: { id: string; onReopen: () => void }) {
  return (
    <div className="cc-feat-picked">
      <Icon name={featureIcon(id)} />
      <strong>{termName(id)}</strong>
      <button type="button" className="ghost small" onClick={onReopen}>
        {t('Başka marifet seç')}
      </button>
    </div>
  );
}

/** Whether every choice of an Origin feat is made: two cantrips, or three skills or tools. The server says whether they fit. */
export const featIsFull = (feat: FeatChoice | undefined): boolean =>
  FeatChoiceSchema.safeParse(feat).success &&
  (feat?.id === 'skilled'
    ? feat.skills.length + (feat.tools?.length ?? 0) === 3
    : Object.entries(feat ?? {}).every(([key, picks]) => !Array.isArray(picks) || picks.length === (key === 'cantrips' ? 2 : 3)));

/** What the rest of a build already has, so that a feat does not give it a second time. */
export interface Held {
  skills: readonly string[];
  spells: readonly string[];
  /** Feats taken elsewhere, with what was chosen for them. */
  feats: readonly (LevelFeat | undefined)[];
}

/** A feat cannot be taken twice, except the few that give something else each time. */
const REPEATABLE_FEATS = ['skilled', 'magic-initiate', 'ability-score-improvement'];
const isTaken = (data: CreationData, id: string, held: Held) =>
  !REPEATABLE_FEATS.includes(id) && !data.generalFeatDefs[id]?.repeatable && held.feats.some((feat) => feat?.id === id);
const listsOf = (held: Held) => held.feats.flatMap((feat) => (feat?.id === 'magic-initiate' ? [feat.list as string] : []));
const freeList = (held: Held) => INITIATE_LISTS.find((list) => !listsOf(held).includes(list));

/** What an Ability Score Improvement hands out: 2 to one ability or 1 to two. */
const IMPROVEMENT = 2;

/** Buttons for raising one ability by nothing, one or two; more than is left cannot be picked. */
export function Increases(props: {
  abilities: readonly string[];
  value: Readonly<Record<string, number | undefined>>;
  onChange: (ability: string, amount: number) => void;
}) {
  const spent = props.abilities.reduce((total, ability) => total + (props.value[ability] ?? 0), 0);
  const fits = (ability: string, amount: string) => spent - (props.value[ability] ?? 0) + Number(amount) <= IMPROVEMENT;
  return (
    <div className="cc-increases">
      {props.abilities.map((ability) => (
        <div key={ability} className="cc-increase">
          <strong>{abilityName(ability)}</strong>
          <Chips
            options={INCREASES.map((option) => ({ ...option, disabled: !fits(ability, option.id) }))}
            value={[String(props.value[ability] ?? 0)]}
            max={1}
            onChange={([amount]) => amount && props.onChange(ability, Number(amount))}
          />
        </div>
      ))}
    </div>
  );
}

/** What the server still misses about the fields a block of choices fills. */
export function Issues({ issues }: { issues: readonly BuildIssue[] }) {
  if (issues.length === 0) return null;
  return (
    <ul className="cc-issues">
      {issues.map((issue) => (
        <li key={`${issue.field}:${issue.code}`}>{issueText(issue)}</li>
      ))}
    </ul>
  );
}

export function Field(props: { title: string; /** How many are picked, of how many. */ count?: readonly [number, number]; hint?: ReactNode; issues?: readonly BuildIssue[]; children: ReactNode }) {
  const titleId = useId();
  const [picked, places] = props.count ?? [];
  return (
    <section className="cc-field" aria-labelledby={titleId}>
      <h3 id={titleId}>
        {props.title}
        {places !== undefined && <span className={`cc-count${picked === places ? ' cc-count-full' : ''}`}>{`${picked} / ${places}`}</span>}
      </h3>
      {props.hint && <p className="cc-hint">{typeof props.hint === 'string' ? <RuleText text={props.hint} /> : props.hint}</p>}
      <Issues issues={props.issues ?? []} />
      {props.children}
    </section>
  );
}

/** `from`: what gives the skill already, said on one that cannot be picked. */
export function skillOption(skill: string, disabled = false, from?: string): Option {
  return {
    id: skill,
    name: termName(skill),
    note: [abilityName(SKILL_ABILITY[skill] ?? ''), disabled && (from || t('zaten var'))].filter(Boolean).join(' · '),
    description: describe.skill(skill),
    disabled,
  };
}

/** Whether a weapon falls under a training such as "martial" or "martial-finesse-or-light", which names the properties it needs. */
function trainedWith(training: string, weapon: WeaponOption): boolean {
  if (training === weapon.category) return true;
  const prefix = `${weapon.category}-`;
  return training.startsWith(prefix) && training.slice(prefix.length).split('-or-').some((property) => weapon.properties.includes(property));
}

/** The weapons a class can learn the mastery of, each with what its mastery is called and does. */
export function masteryOptions(data: CreationData, cls: ClassOption): Option[] {
  return data.weapons
    .filter((weapon) => weapon.mastery && !(cls.meleeMastery && weapon.ranged) && cls.weaponTraining.some((training) => trainedWith(training, weapon)))
    .map((weapon) => ({ id: weapon.index, name: weapon.name, note: termName(weapon.mastery ?? ''), description: describe.mastery(weapon.mastery) }));
}

/** Wizard: Spell Mastery takes a spell of each of these levels. */
export const MASTERED_LEVELS = [1, 2];

/** The spells of a level that Spell Mastery can take from a spellbook. */
export const masterable = (spells: readonly SpellOption[], spellbook: readonly string[], level: number): SpellOption[] =>
  spells.filter((spell) => spell.level === level && spell.castingTime === 'action' && spellbook.includes(spell.index));

export function toolOption(data: CreationData, tool: string, disabled = false): Option {
  return { id: tool, name: data.items?.[tool] ?? termName(tool), description: describe.item(tool), disabled };
}

/** Rows to tick, each saying what it does: for things without a picture of their own. */
export function PickRows(props: { options: readonly Option[]; value: readonly string[]; max?: number; onChange: (next: string[]) => void }) {
  const { options, value, max, onChange } = props;
  const { full, toggle } = picking(value, max, onChange);
  return (
    <ul className="cc-rows">
      {options.map(({ id, name, note, description }) => (
        <li key={id}>
          <Pickable className="cc-row" picked={value.includes(id)} disabled={full && !value.includes(id)} description={description} onPick={() => toggle(id)}>
            <span className="cc-row-head">
              <strong>{name}</strong>
              {note && <small>{note}</small>}
            </span>
          </Pickable>
        </li>
      ))}
    </ul>
  );
}

/** What the picture of a spell shows and says. */
export function useSpellTile(): (spell: SpellOption) => TileOption {
  const glossary = useGlossary();
  return (spell) => {
    const text = describe.spell(spell.index) ?? '';
    const minutes = spell.castingTime === 'minutes';
    return {
      id: spell.index,
      name: spell.name,
      spell: { index: spell.index, tone: dealtType(text, glossary?.read) },
      about: {
        kind: [spellLevelName(spell.level), termName(spell.school)].join(' · '),
        cost: minutes ? null : (spell.castingTime as 'action' | 'bonus' | 'reaction'),
        price: [minutes && t('Yapması bir dakika ya da daha uzun sürer'), spell.concentration && t('Konsantrasyon'), spell.ritual && t('Ritüel')].filter(Boolean).join(' · ') || null,
      },
      description: `${text}${spell.supported ? '' : t(' Etkisini kural motoru değil GM yorumlar.')}`,
    };
  };
}

/** Spells to pick, a picture for each. */
export function SpellList(props: {
  spells: readonly SpellOption[];
  value: readonly string[];
  max?: number;
  /** Spells the character has from somewhere else, which cannot be picked again here. */
  taken?: readonly string[];
  /** The one school the picks still open must come from. */
  school?: string | undefined;
  locked?: readonly string[];
  onChange: (next: string[]) => void;
}) {
  const { spells, taken = [], school, ...rest } = props;
  const tileOf = useSpellTile();
  // What can still be picked comes first; earlier picks that stay follow.
  const kept = (spell: SpellOption) => Number(rest.locked?.includes(spell.index) ?? false);
  const levels = [...new Set(spells.map((spell) => spell.level))].sort((a, b) => a - b);
  const whyNot = (spell: SpellOption): string | undefined => {
    if (taken.includes(spell.index)) return t('Zaten biliyorsun.');
    return school !== undefined && spell.school !== school ? t('Kalan yerler {school} okulundan olmalı.', { school: termName(school) }) : undefined;
  };
  return (
    <IconPicks
      {...rest}
      groups={levels.map((level) => ({
        ...(levels.length > 1 ? { title: spellLevelName(level) } : {}),
        options: spells
          .filter((spell) => spell.level === level)
          .sort((a, b) => kept(a) - kept(b))
          .map((spell) => ({ ...tileOf(spell), why: whyNot(spell) })),
      }))}
    />
  );
}

/** Every spell of some class lists once, in the order of the first list that has it. */
export function spellsOf(data: CreationData, lists: readonly string[]): SpellOption[] {
  return [...new Map(lists.flatMap((list) => data.spells[list] ?? []).map((spell) => [spell.index, spell])).values()].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
}

/**
 * The choices of an Origin feat. A background names its feat (and the spell list of
 * Magic Initiate); a Human picks the feat too.
 */
export function FeatPicker(props: {
  data: CreationData;
  value: FeatChoice | undefined;
  onChange: (next: FeatChoice | undefined) => void;
  fixedId?: string;
  fixedList?: string;
  held: Held;
}) {
  const { data, value, onChange, fixedId, fixedList, held } = props;
  const id = fixedId ?? value?.id;
  // As at a level-up, the list folds into the picked feat, so the choices it asks for come into sight.
  const [open, setOpen] = useState(false);
  const start = (featId: string) => {
    onChange(blankFeat(featId, fixedList ?? freeList(held)));
    setOpen(false);
  };

  const skilled = { skills: value?.id === 'skilled' ? value.skills : [], tools: (value?.id === 'skilled' && value.tools) || [] };
  const initiate = value?.id === 'magic-initiate' ? value : null;
  const initiateSpells = initiate ? (data.spells[initiate.list] ?? []) : [];

  return (
    <div className="cc-feat">
      {!fixedId && id && !open && <PickedFeat id={id} onReopen={() => setOpen(true)} />}
      {!fixedId && (open || !id) && (
        <IconChoice
          options={FEAT_IDS.map((featId) => ({ id: featId, name: termName(featId), icon: featureIcon(featId), description: describe.feat(featId), why: isTaken(data, featId, held) ? t('Bu marifeti zaten aldın.') : undefined }))}
          value={open ? undefined : id}
          onChange={start}
        />
      )}
      {id && !open && <p className="cc-desc"><RuleText text={describe.feat(id) ?? ''} /></p>}

      {id === 'skilled' && (
        <>
          <Field title={t('Skilled: üç beceri ya da alet')} count={[skilled.skills.length + skilled.tools.length, 3]}>
            <Chips
              options={ALL_SKILLS.map((skill) => skillOption(skill, held.skills.includes(skill)))}
              value={skilled.skills}
              max={3 - skilled.tools.length}
              onChange={(skills) => onChange({ id: 'skilled', skills: skills as Skill[], tools: skilled.tools })}
            />
          </Field>
          <details className="cc-more" open={skilled.tools.length > 0 || undefined}>
            <summary>{t('Beceri yerine alet seç')}</summary>
            <Chips
              options={data.tools.map((tool) => toolOption(data, tool))}
              value={skilled.tools}
              max={3 - skilled.skills.length}
              onChange={(tools) => onChange({ id: 'skilled', skills: skilled.skills, tools })}
            />
          </details>
        </>
      )}

      {id === 'musician' && (
        <Field title={t('Musician: üç enstrüman')}>
          <Chips
            options={data.musicalInstruments.map((instrument) => toolOption(data, instrument))}
            value={value?.id === 'musician' ? value.instruments : []}
            max={3}
            onChange={(instruments) => onChange({ id: 'musician', instruments })}
          />
        </Field>
      )}

      {id === 'crafter' && (
        <Field title={t('Crafter: üç Artisan’s Tools')} count={[value?.id === 'crafter' ? value.tools.length : 0, 3]} hint={t('Her Uzun Dinlenme sonunda bu aletlerden biriyle küçük bir eşya yaparsın.')}>
          <IconPicks
            groups={[
              {
                options: Object.entries(data.fastCrafting).map(([tool, items]) => ({
                  ...toolOption(data, tool),
                  icon: itemIcon(tool),
                  description: t('Yapabildikleri: {join}', { join: items.map((item) => data.items?.[item] ?? termName(item)).join(', ') }),
                })),
              },
            ]}
            value={value?.id === 'crafter' ? value.tools : []}
            max={3}
            onChange={(tools) => onChange({ id: 'crafter', tools })}
          />
        </Field>
      )}

      {id === 'magic-initiate' && !initiate && (
        <button type="button" className="ghost" onClick={() => start('magic-initiate')}>
          {t('Büyüleri seç')}
        </button>
      )}
      {initiate && (
        <>
          {!fixedList && (
            <Field title={t('Büyü listesi')}>
              <Chips
                options={INITIATE_LISTS.map((list) => ({ id: list, name: termName(list), disabled: listsOf(held).includes(list) }))}
                value={[initiate.list]}
                max={1}
                onChange={([list]) =>
                  list && onChange(blankFeat('magic-initiate', list))
                }
              />
            </Field>
          )}
          <Field title={t('Büyü kabiliyeti')} hint={t('Bu marifetin büyüleri hangi kabiliyet ile yapılacak?')}>
            <Chips
              options={MENTAL_ABILITIES.map((ability) => ({
                id: ability,
                name: abilityName(ability),
                description: describe.ability(ability),
              }))}
              value={[initiate.ability]}
              max={1}
              onChange={([ability]) => ability && onChange({ ...initiate, ability: ability as MagicInitiate['ability'] })}
            />
          </Field>
          <Field title={t('İki {list} Bazbüyüsü', { list: termName(initiate.list) })} count={[initiate.cantrips.length, 2]}>
            <SpellList
              spells={initiateSpells.filter((spell) => spell.level === 0)}
              value={initiate.cantrips}
              taken={held.spells}
              max={2}
              onChange={(cantrips) => onChange({ ...initiate, cantrips })}
            />
          </Field>
          <Field title={t('Bir 1. seviye büyü')}>
            <SpellList
              spells={initiateSpells.filter((spell) => spell.level === 1)}
              value={initiate.spell ? [initiate.spell] : []}
              taken={held.spells}
              max={1}
              onChange={([spell]) => onChange({ ...initiate, spell: spell ?? '' })}
            />
          </Field>
        </>
      )}
    </div>
  );
}

/** How high a feat can raise an ability; an Epic Boon goes further. */
const maxScore = (def: GeneralFeatOption): number => (def.epic ? 30 : 20);
/** How many damage types Boon of Energy Resistance takes. */
const RESISTED = 2;
const FEAT_MINIMUM = 13;
/** From this class level on a feat can be an Epic Boon. */
const EPIC_LEVEL = 19;
const orList = (abilities: readonly string[]) => abilities.map(abilityName).join(t(' ya da '));
const PREREQUISITES = {
  shield: { name: 'Shield training', met: (sheet: CharacterSheet) => sheet.armorTraining.includes('shield') },
  'heavy-armor': { name: 'Heavy armor training', met: (sheet: CharacterSheet) => sheet.armorTraining.includes('heavy') },
  spellcasting: { name: 'Spellcasting', met: (sheet: CharacterSheet) => sheet.spellcasting !== undefined },
} as const;

/** What must be true of a character before the feat can be taken, in words. */
function prerequisiteOf(def: GeneralFeatOption | undefined): string | null {
  if (def?.minimum) return `${orList(def.minimum)} ${FEAT_MINIMUM}+`;
  return def?.requires ? PREREQUISITES[def.requires].name : null;
}

/** The choices of a General feat: the ability it raises and what else it asks. */
function GeneralFeatFields(props: {
  data: CreationData;
  value: GeneralFeatDraft;
  onChange: (next: GeneralFeatDraft) => void;
  held: Held;
  /** The character's scores without this feat. */
  scores: Readonly<Record<string, number>>;
  sheet: CharacterSheet | null;
}) {
  const { data, value, onChange, held, scores, sheet } = props;
  const def = data.generalFeatDefs[value.id];
  if (!def) return null;
  const spells = data.featSpells[value.id];
  const saves: readonly string[] = value.id === 'resilient' ? (sheet?.savingThrowProficiencies ?? []) : [];
  const types = held.feats.flatMap((feat) => (feat?.id === 'elemental-adept' ? [feat.damageType as string] : []));
  const experts: readonly string[] = sheet?.skillExpertise ?? [];
  const proficient = [...new Set([...held.skills.filter((skill) => skill !== value.skill), ...(value.skill ? [value.skill] : [])])];
  return (
    <>
      <Field title={value.id === 'resilient' ? t('Hangi kabiliyet ve Kurtarma Atışı?') : t('Hangi kabiliyet 1 artsın?')}>
        <Chips
          options={def.abilities.map((ability) => ({
            id: ability,
            name: abilityName(ability),
            note: saves.includes(ability) && ability !== value.ability ? t('zaten Yeterlisin') : `${scores[ability] ?? ''}`,
            description: describe.ability(ability),
            disabled: (scores[ability] ?? 0) >= maxScore(def) || saves.includes(ability),
          }))}
          value={value.ability ? [value.ability] : []}
          max={1}
          onChange={([ability]) => ability && onChange({ ...value, ability })}
        />
      </Field>
      {def.magic && spells && (
        <Field title={t('{spell} yanında bir 1. seviye büyü', { spell: termName(def.magic.spell) })}>
          <SpellList
            spells={spells}
            value={value.spell ? [value.spell] : []}
            taken={held.spells}
            max={1}
            onChange={([spell]) => onChange({ ...value, spell })}
          />
        </Field>
      )}
      {value.id === 'elemental-adept' && (
        <Field title={t('Hangi hasar türü?')}>
          <Chips
            options={data.elementalAdeptTypes.map((type) => ({ id: type, name: termName(type), disabled: types.includes(type) }))}
            value={value.damageType ? [value.damageType] : []}
            max={1}
            onChange={([damageType]) => onChange({ ...value, damageType })}
          />
        </Field>
      )}
      {value.id === 'boon-of-energy-resistance' && (
        <Field title={t('Hangi iki hasar türü?')} count={[value.damageTypes?.length ?? 0, RESISTED]}>
          <Chips
            options={(data.energyResistanceTypes ?? []).map((type) => ({ id: type, name: termName(type) }))}
            value={value.damageTypes ?? []}
            max={RESISTED}
            onChange={(damageTypes) => onChange({ ...value, damageTypes })}
          />
        </Field>
      )}
      {value.id === 'boon-of-skill' && (
        <Field title={t('Uzmanlık alacağın beceri')} hint={t('Bu boon bütün becerilerde Yeterlilik verir; birinde Uzmanlığın da olur.')}>
          <Chips
            options={ALL_SKILLS.map((skill) => skillOption(skill, experts.includes(skill) && skill !== value.expertise))}
            value={value.expertise ? [value.expertise] : []}
            max={1}
            onChange={([expertise]) => onChange({ ...value, expertise })}
          />
        </Field>
      )}
      {value.id === 'skill-expert' && (
        <>
          <Field title={t('Yeni bir beceri')}>
            <Chips
              options={ALL_SKILLS.map((skill) => skillOption(skill, held.skills.includes(skill)))}
              value={value.skill ? [value.skill] : []}
              max={1}
              onChange={([skill]) => onChange({ ...value, skill, ...(value.expertise === value.skill ? { expertise: undefined } : {}) })}
            />
          </Field>
          <Field title={t('Uzmanlık alacağın beceri')} hint={t('Yeterliliğin olan bir beceri; yeni seçtiğin de olur.')}>
            <Chips
              options={proficient.map((skill) => skillOption(skill, experts.includes(skill)))}
              value={value.expertise ? [value.expertise] : []}
              max={1}
              onChange={([expertise]) => onChange({ ...value, expertise })}
            />
          </Field>
        </>
      )}
    </>
  );
}

/** What a feat adds to an ability score. */
function raisedBy(feat: LevelFeat, ability: string): number {
  if (feat.id === 'ability-score-improvement') return (feat.increases as Record<string, number | undefined>)[ability] ?? 0;
  return 'ability' in feat && feat.id !== 'magic-initiate' && feat.ability === ability ? 1 : 0;
}

/** The feat of one class level, with whatever that feat asks to be chosen. */
export function LevelFeatPicker(props: {
  data: CreationData;
  value: LevelFeat;
  /** The class level that gives the feat. */
  at: number;
  onChange: (next: LevelFeat) => void;
  abilities: readonly string[];
  held: Held;
  sheet: CharacterSheet | null;
}) {
  const { data, value, at, held, sheet, abilities, onChange } = props;
  const boons = at >= EPIC_LEVEL ? (data.epicBoons ?? []) : [];
  // The list is long, so it folds into the picked feat and its choices.
  const [open, setOpen] = useState(false);
  const scores = Object.fromEntries(
    Object.entries(sheet?.abilities ?? {}).map(([ability, score]) => [ability, score - raisedBy(value, ability)]),
  );
  const start = (id: string) => {
    if (id === 'ability-score-improvement') return onChange({ id, increases: {} });
    const def = data.generalFeatDefs[id];
    if (!def) return onChange(blankFeat(id, freeList(held)));
    const only = def.abilities.length === 1 ? def.abilities[0] : undefined;
    onChange({ id, ...(only ? { ability: only } : {}), ...(id === 'boon-of-energy-resistance' ? { damageTypes: [] } : {}) } as LevelFeat);
  };
  const isMet = (def: GeneralFeatOption | undefined) =>
    !def ||
    !sheet ||
    ((!def.minimum || def.minimum.some((ability) => (scores[ability] ?? 0) >= FEAT_MINIMUM)) &&
      (!def.requires || PREREQUISITES[def.requires].met(sheet)) &&
      def.abilities.some((ability) => (scores[ability] ?? 0) < maxScore(def)));
  const optionOf = (id: string): TileOption => {
    const def = data.generalFeatDefs[id];
    const needs = prerequisiteOf(def);
    const unmet = needs ? t('Gereken: {needs}.', { needs }) : t('Artıracağı kabiliyet zaten en yüksek değerinde.');
    return {
      id,
      name: termName(id),
      icon: featureIcon(id),
      about: { price: needs },
      description: describe.feat(id),
      why: isTaken(data, id, held) ? t('Bu marifeti zaten aldın.') : isMet(def) ? undefined : unmet,
    };
  };
  if (open) {
    return (
      <div className="cc-feat">
        <IconPicks
          groups={[
            ...(boons.length > 0 ? [{ title: 'Epic Boon', options: boons.map(optionOf) }] : []),
            { title: t('General marifetler'), options: data.generalFeats.map(optionOf) },
            { title: t('Origin marifetleri'), options: data.originFeats.map(optionOf) },
          ]}
          value={[value.id]}
          max={1}
          onChange={([id]) => {
            if (id) start(id);
            setOpen(false);
          }}
        />
      </div>
    );
  }
  const origin = asksChoices(value.id) ? (value as FeatChoice) : null;
  return (
    <div className="cc-feat">
      <PickedFeat id={value.id} onReopen={() => setOpen(true)} />
      {!origin && <p className="cc-desc"><RuleText text={describe.feat(value.id) ?? ''} /></p>}
      {value.id === 'ability-score-improvement' && (
        <Increases
          abilities={abilities}
          value={value.increases}
          onChange={(ability, amount) => onChange({ ...value, increases: { ...value.increases, [ability]: amount } })}
        />
      )}
      {data.generalFeatDefs[value.id] && (
        <GeneralFeatFields
          data={data}
          value={value as GeneralFeatDraft}
          onChange={(next) => onChange(next as LevelFeat)}
          held={held}
          scores={scores}
          sheet={sheet}
        />
      )}
      {origin && <FeatPicker data={data} value={origin} onChange={(next) => next && onChange(next)} fixedId={origin.id} held={held} />}
    </div>
  );
}
