import type { CharacterBuild } from '@dnd/shared';
import { t, tx } from '../i18n.ts';
import { termName } from '../labels.ts';
import type { CreationData } from './api.ts';
import { featureIcon } from '../featureIcons.ts';
import { Chips, type Option } from '../components/choices.tsx';
import { IconPicks, noPlace, type TileOption } from '../components/IconPicks.tsx';
import { FeatPicker, Field, SpellList, spellsOf, type Held } from './pickers.tsx';
import { describe } from './tr.ts';

export type Invocation = NonNullable<CharacterBuild['invocations']>[number];

const TOME_CANTRIPS = 3;
const TOME_RITUALS = 2;

/** Drops invocations whose groundwork is gone, and whatever was built on those. */
function standing(data: CreationData, list: Invocation[]): Invocation[] {
  const kept = list.filter((entry) => {
    const needs = data.invocations[entry.id]?.requires;
    return !needs || list.some((other) => other.id === needs);
  });
  return kept.length === list.length ? kept : standing(data, kept);
}

/** Eldritch Invocations: which ones, and what each of them asks for in turn. */
export function InvocationPicker(props: {
  data: CreationData;
  level: number;
  max: number;
  value: readonly Invocation[];
  /** The Warlock cantrips an invocation can be bound to; `attack` marks those with an attack roll. */
  cantrips: readonly (Option & { attack: boolean })[];
  held: Held;
  onChange: (next: Invocation[]) => void;
}) {
  const { data, level, max, value, cantrips, held } = props;
  const full = value.length >= max;
  const ids = [...new Set(value.map((entry) => entry.id))];
  const change = (next: Invocation[]) => props.onChange(standing(data, next));
  const replace = (position: number, entry: Invocation) => change(value.map((other, index) => (index === position ? entry : other)));

  /** What a feat of one invocation must not repeat: the other invocations' feats count too. */
  const heldBeside = (entry: Invocation): Held => ({
    ...held,
    feats: [...held.feats, ...value.filter((other) => other !== entry).map((other) => other.feat)],
  });

  const options = Object.entries(data.invocations)
    .filter(([, invocation]) => invocation.minLevel <= level)
    .map(([id, { requires }]): TileOption => {
      const needs = requires ? t('{requires} gerekir', { requires: termName(requires) }) : null;
      const blocked = requires !== undefined && !ids.some((other) => other === requires);
      return {
        id,
        name: termName(id),
        icon: featureIcon(id),
        about: { price: needs },
        description: describe.option(id),
        // One taken twice fills two places, so this list counts them itself.
        why: blocked && needs ? `${needs}.` : full && max > 1 ? noPlace() : undefined,
      };
    });

  return (
    <>
      <IconPicks
        groups={[{ options }]}
        value={ids}
        {...(max === 1 ? { max } : {})}
        onChange={(next) =>
          change([
            ...value.filter((entry) => next.includes(entry.id)),
            ...next.filter((id) => !ids.some((other) => other === id)).map((id) => ({ id }) as Invocation),
          ])
        }
      />
      {value.map((entry, position) => {
        const invocation = data.invocations[entry.id];
        const twins = value.filter((other) => other !== entry && other.id === entry.id);
        const again = value.findIndex((other) => other.id === entry.id) < position;
        const name = termName(entry.id);
        const repeat = invocation?.repeatable && (
          <div className="cc-repeat">
            {again && (
              <button type="button" className="ghost small" onClick={() => change(value.filter((other) => other !== entry))}>
                {t('Bunu çıkar')}
              </button>
            )}
            {!again && !full && (
              <button type="button" className="ghost small" onClick={() => change([...value, { id: entry.id }])}>{tx('{name} seçimini bir kez daha al', { name })}</button>
            )}
          </div>
        );
        const key = `${entry.id}:${position}`;
        if (invocation?.cantrip) {
          const fitting = cantrips.filter((cantrip) => entry.id !== 'repelling-blast' || cantrip.attack);
          return (
            <Field key={key} title={t('{name}: hangi Bazbüyü?', { name })}>
              {fitting.length === 0 && <p className="cc-hint">{t('Bildiğin uygun bir Bazbüyü yok; başka bir Invocation seç.')}</p>}
              <Chips
                options={fitting.map((cantrip) => ({ ...cantrip, disabled: twins.some((other) => other.cantrip === cantrip.id) }))}
                value={entry.cantrip ? [entry.cantrip] : []}
                max={1}
                onChange={([cantrip]) => replace(position, { ...entry, cantrip })}
              />
              {repeat}
            </Field>
          );
        }
        if (entry.id === 'lessons-of-the-first-ones') {
          return (
            <Field key={key} title={t('{name}: hangi Origin marifeti?', { name })}>
              <FeatPicker data={data} value={entry.feat} held={heldBeside(entry)} onChange={(feat) => replace(position, { ...entry, feat })} />
              {repeat}
            </Field>
          );
        }
        if (entry.id === 'pact-of-the-blade') {
          return (
            <Field key={key} title={t('{name}: hangi silah?', { name })}>
              <Chips
                options={data.weapons
                  .filter((weapon) => !weapon.ranged)
                  .map((weapon) => ({ id: weapon.index, name: weapon.name, note: `${weapon.damageDice} ${termName(weapon.damageType)}` }))}
                value={entry.weapon ? [entry.weapon] : []}
                max={1}
                onChange={([weapon]) => replace(position, { ...entry, weapon })}
              />
            </Field>
          );
        }
        if (entry.id === 'pact-of-the-tome') {
          const tome = entry.tome ?? { cantrips: [], rituals: [] };
          const spells = spellsOf(data, Object.keys(data.spells));
          return (
            <div key={key}>
              <Field title={t('{name}: Bazbüyüler', { name })} count={[tome.cantrips.length, TOME_CANTRIPS]} hint={t('Herhangi bir sınıfın listesinden seçebilirsin.')}>
                <SpellList
                  spells={spells.filter((spell) => spell.level === 0)}
                  value={tome.cantrips}
                  taken={held.spells}
                  max={TOME_CANTRIPS}
                  onChange={(next) => replace(position, { ...entry, tome: { ...tome, cantrips: next } })}
                />
              </Field>
              <Field title={t('{name}: Ritüel büyüleri', { name })} count={[tome.rituals.length, TOME_RITUALS]}>
                <SpellList
                  spells={spells.filter((spell) => spell.level === 1 && spell.ritual)}
                  value={tome.rituals}
                  taken={held.spells}
                  max={TOME_RITUALS}
                  onChange={(next) => replace(position, { ...entry, tome: { ...tome, rituals: next } })}
                />
              </Field>
            </div>
          );
        }
        return null;
      })}
    </>
  );
}
