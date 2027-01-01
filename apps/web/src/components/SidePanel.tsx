import { classesOf, type GameEvent, type TimeView } from '@dnd/shared';
import { Fragment, useEffect, useState, type FormEvent } from 'react';
import type { CastDraft } from '../casting.ts';
import { DiceTray } from '../dice/DiceTray.tsx';
import { currentLanguage, t } from '../i18n.ts';
import { abilityName, checkMath, checkTitle, clock, conditionNote, endText, exhaustionName, noDie, resourceName, rollMath, rollOutcome, signed, termName } from '../labels.ts';
import type { IconName } from '../iconPaths.ts';
import type { AutomaticId, AutomaticUse, GameView, ItemChange, PartyMember, RestChoices as Choices, SpellCast } from '../model.ts';
import { castChoiceName } from '../casting.ts';
import { spellIcon, weaponIcon } from '../battle/actionIcons.ts';
import { effectName } from '../battle/effects.ts';
import { monsterIcon } from '../battle/monsterIcons.ts';
import { featureIcon } from '../featureIcons.ts';
import { itemIcon } from '../itemIcons.ts';
import { useBack } from '../route.ts';
import { useEscape } from '../useEscape.ts';
import { SUBCLASS_LEVEL, subclassIcon } from '../subclassIcons.ts';
import { ArmorClass } from './ArmorClassFrom.tsx';
import { Automatics } from './Automatics.tsx';
import { Equipment } from './Equipment.tsx';
import { FeatureTags } from './Features.tsx';
import { abilityIcon, classIcon, conditionIcon, DieShape, Icon } from './Icon.tsx';
import { Resizer } from './Resizer.tsx';
import { FastCrafting, RestChoices } from './RestChoices.tsx';
import { Journal } from './Journal.tsx';
import { Spells } from './Spells.tsx';

const QUICK_DICE = [4, 6, 8, 10, 12, 20, 100] as const;

export type TabId = 'character' | 'inventory' | 'spells' | 'log' | 'dice';

/** Which creature a companion is drawn as; a familiar looks like the form it took. */
const COMPANION_LOOKS: Readonly<Record<string, (form: string) => string>> = { steed: () => 'otherworldly-steed', primal: (form) => `beast-of-the-${form}` };

type Companion = NonNullable<PartyMember['companions']>[number];
/** What a companion is: a steed by its kind of spirit; or, where it does not stay for good, what becomes of it. */
function CompanionNote({ companion: { kind, form, hp, renewed, untilRest, endsAt }, time }: { companion: Companion; time: TimeView | undefined }) {
  const fate =
    kind === 'primal' && hp === 0
      ? t('Uzun Dinlenmede döner')
      : renewed
        ? t('Yenilendi')
        : endsAt !== undefined
          ? endText(endsAt, time)
          : kind === 'familiar' && untilRest && t('Uzun Dinlenmede gider');
  if (fate) return <span lang={currentLanguage()}>{fate}</span>;
  return kind === 'steed' ? termName(form) : kind === 'undead' ? null : termName(kind);
}

const CURSE_NOTES: Readonly<Record<NonNullable<PartyMember['curses']>[number]['id'], string>> = {
  'mummy-rot': t('Can kazanamaz; her gece yarısı en yüksek Sağlık Puanı 3d6 düşer.'),
  lycanthropy: t('Ne olacağını GM anlatır.'),
  restless: t('Kısa Dinlenme ve Uzun Dinlenme bir şey kazandırmaz.'),
};

const TAB_LABELS: Record<TabId, string> = {
  character: t('Karakter'),
  inventory: t('Eşyalar'),
  spells: t('Büyüler'),
  log: t('Günlük'),
  dice: t('Zarlar'),
};

const TAB_ICONS: Record<TabId, IconName> = {
  character: 'character',
  inventory: 'light-backpack',
  spells: 'spell',
  log: 'log',
  dice: 'dice',
};

export function SidePanel(props: {
  game: GameView;
  me: PartyMember | null;
  open: boolean;
  selected: TabId;
  onSelect: (tab: TabId) => void;
  onClose: () => void;
  serverUrl?: string | undefined;
  onLevelUp?: (characterId: string) => void;
  onPrepare?: (characterId: string) => void;
  /** Puts a spell into the message being written. */
  onAddCast?: (cast: CastDraft) => void;
}) {
  const { game, me, open, selected, onSelect, onClose, serverUrl, onLevelUp, onPrepare, onAddCast } = props;
  const casts = me !== null && (me.spells.length > 0 || me.spellSlots.length > 0 || me.spellItems.length > 0);
  const tabs: TabId[] = [...(me ? (['character'] as const) : []), ...(me?.equipment ? (['inventory'] as const) : []), ...(casts ? (['spells'] as const) : []), 'log', 'dice'];
  const active: TabId = tabs.includes(selected) ? selected : 'log';
  const { command } = game;
  useBack(open, onClose);

  useEscape(open, onClose);

  return (
    <>
      {open && <div className="side-backdrop" onClick={onClose} />}
      <aside id="side-panel" className={`panel side${open ? ' side-open' : ''}`} aria-label={t('Karakter ve zarlar')}>
        <Resizer column="side" />
        <div className={`tabs${me ? ' tabs-stacked' : ''}`}>
          <div className="tab-list" role="tablist">
          {tabs.map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              id={`tab-${tab}`}
              aria-selected={active === tab}
              aria-controls={`tabpanel-${tab}`}
              className="tab"
              onClick={() => onSelect(tab)}
            >
              <Icon name={TAB_ICONS[tab]} />
              {TAB_LABELS[tab]}
            </button>
          ))}
          </div>
          <button type="button" className="ghost small side-close" onClick={onClose}>
            {t('Kapat')}
          </button>
        </div>
        <div className="tabpanel" role="tabpanel" id={`tabpanel-${active}`} aria-labelledby={`tab-${active}`}>
          {active === 'character' && me && (
            <CharacterSheet
              member={me}
              party={game.party}
              time={game.time}
              serverUrl={serverUrl}
              {...(game.setAutomatic && me.mine ? { onSwitch: (id: AutomaticId, use: AutomaticUse) => game.setAutomatic?.(me.id, id, use) } : {})}
              {...(game.setEmptyHand && me.mine ? { onEmptyHand: (on: boolean) => game.setEmptyHand?.(me.id, on) } : {})}
              {...(game.claim
                ? {
                    onRelease: () => {
                      game.claim?.(null);
                      // The others to choose from stand beside this panel; on a phone they are under it.
                      onClose();
                    },
                  }
                : {})}
              {...(onLevelUp ? { onLevelUp: () => onLevelUp(me.id) } : {})}
              {...(game.chooseAfterRest ? { onRestChoice: (choices: Choices) => game.chooseAfterRest?.(me.id, choices) } : {})}
              {...(me.mine && !me.dead && game.combat === null && !game.gm ? { onAskRest: (text: string) => game.act(text), restBusy: game.gmBusy || game.status !== 'open' || Boolean(game.restAsked) } : {})}
              {...(game.craft ? { onCraft: (item: string) => game.craft?.(me.id, item) } : {})}
            />
          )}
          {active === 'inventory' && me && <Belongings game={game} me={me} />}
          {active === 'spells' && me && (
            <Spells
              key={me.id}
              member={me}
              party={game.party}
              {...(onAddCast ? { onAdd: onAddCast } : {})}
              {...(command && !game.gmBusy && !game.rollRequest ? { onStore: (cast: SpellCast) => command({ type: 'cast', actorId: me.id, ...cast }) } : {})}
              {...(onPrepare ? { onPrepare: () => onPrepare(me.id) } : {})}
            />
          )}
          {active === 'log' && game.journal && <Journal title={game.scene ?? ''} journal={game.journal} />}
          {active === 'log' && <RollLog events={game.events} />}
          {active === 'dice' && <DicePanel game={game} />}
        </div>
      </aside>
    </>
  );
}

/** The things of this player's character, and at a press those of the others: at the table everyone sees who wears what. */
function Belongings({ game, me }: { game: GameView; me: PartyMember }) {
  const { command, shop, trade } = game;
  const [seen, setSeen] = useState(me.id);
  const others = game.party.filter((member) => member.equipment);
  const member = others.find(({ id }) => id === seen) ?? me;
  const own = member.id === me.id && me.mine;
  const active = me.hp.current > 0 && game.combat === null;
  return (
    <>
      {others.length > 1 && (
        <div className="gear-who" role="group" aria-label={t('Kimin eşyaları?')}>
          {others.map(({ id, name, className }) => (
            <button key={id} type="button" className="ghost small" aria-pressed={id === member.id} onClick={() => setSeen(id)}>
              <Icon name={classIcon(className)} />
              {name}
            </button>
          ))}
        </div>
      )}
      <Equipment
        key={member.id}
        member={member}
        inCombat={game.combat !== null}
        {...(own && game.equip
          ? {
              itemCare: {
                onEquip: (change: ItemChange) => game.equip?.(me.id, change),
                onAttune: (change: ItemChange) => game.attune?.(me.id, change),
                ...(game.copyScroll && game.combat === null ? { onCopy: (item: string) => game.copyScroll?.(me.id, item) } : {}),
                bondWaits: game.settings?.current.attunement !== 'anytime',
              },
            }
          : {})}
        {...(own && active && game.give ? { giving: { silver: game.settings?.current.silver ?? false, friends: game.party.filter((one) => one.id !== me.id && !one.dead), onGive: (item: string, to: string, count: number) => game.give?.(me.id, item, to, count), onGiveGold: (to: string | null, gp: number) => game.giveGold?.(me.id, to, gp) } } : {})}
        // In a fight the turn's own buttons use items.
        {...(own && command && active
          ? {
              itemUse: {
                drinkers: game.party.filter((one) => !one.dead),
                onUse: (use) => command({ type: 'item', actorId: me.id, ...use }),
                busy: game.gmBusy || Boolean(game.rollRequest),
              },
            }
          : {})}
        {...(own && shop && trade && active ? { trade: { offers: shop.offers[me.id] ?? {}, onSell: (item: string, count: number) => trade('sell', me.id, item, count) } } : {})}
      />
    </>
  );
}

function CharacterSheet(props: {
  member: PartyMember;
  party: readonly PartyMember[];
  time: TimeView | undefined;
  serverUrl: string | undefined;
  onSwitch?: (id: AutomaticId, use: AutomaticUse) => void;
  onEmptyHand?: (on: boolean) => void;
  onRelease?: () => void;
  onLevelUp?: () => void;
  onRestChoice?: (choices: Choices) => void;
  onCraft?: (item: string) => void;
  /** Tells the Game Master, in the player's words, that they would like to rest. */
  onAskRest?: (text: string) => void;
  restBusy?: boolean;
}) {
  const { member, party, time, serverUrl, onSwitch, onEmptyHand, onRelease, onLevelUp, onRestChoice, onCraft, onAskRest, restBusy } = props;
  const starving = member.hunger !== undefined || member.thirst === true;
  const canLevelUp = member.progress?.levelUpFields != null;
  const foretold = foretoldRolls(member);
  const inspirations = member.heroicInspiration ?? 0;
  // A server from before languages leaves them out.
  const languages = member.progress?.sheet.languages ?? [];
  const proficient = member.skills.filter((skill) => skill.proficient);
  const others = member.skills.filter((skill) => !skill.proficient);
  // One picked ahead of time counts from the level that brings it.
  const subclasses = member.progress ? classesOf(member.progress.build).flatMap((part) => (part.level >= SUBCLASS_LEVEL && part.subclassId ? [part.subclassId] : [])) : [];
  return (
    <div className="sheet">
      <div className="sheet-head">
        <Icon name={classIcon(member.className)} className="sheet-class" />
        <div className="sheet-title">
          <h2>{member.name}</h2>
          <p className="hint">
            {member.species} {member.classLine ?? member.className} · {t('{level}. seviye', { level: member.level })}
          </p>
          {subclasses.map((subclass) => (
            <p key={subclass} className="sheet-subclass" lang="en">
              <Icon name={subclassIcon(subclass)} />
              {termName(subclass)}
            </p>
          ))}
        </div>
        {onRelease && (
          <button type="button" className="ghost small" onClick={onRelease} title={t('Bu karakteri bırak, başka birini seç')}>
            {t('Değiştir')}
          </button>
        )}
      </div>
      {(member.xp || canLevelUp) && (
        <p className="sheet-xp">
          {member.xp && (
            <span>
              XP <strong>{member.xp.current}</strong>
              {member.xp.next !== null && <small> / {member.xp.next}</small>}
            </span>
          )}
          {canLevelUp && onLevelUp && (
            <button type="button" className="small" onClick={onLevelUp}>
              {t('Seviye atla')}
            </button>
          )}
        </p>
      )}
      {onRestChoice && <RestChoices member={member} serverUrl={serverUrl} onChoose={onRestChoice} />}
      {onCraft && <FastCrafting items={member.progress?.crafting ?? []} onCraft={onCraft} />}
      <dl className="sheet-vitals">
        <div>
          <dt>
            <Icon name="hp" className="icon-hp" />
            {t('Sağlık Puanı')}
          </dt>
          <dd>
            {member.hp.current}
            <small>
              /{member.hp.max}
              {member.hp.temp > 0 ? ` +${member.hp.temp}` : ''}
            </small>
          </dd>
        </div>
        <ArmorClass member={member} />
        {member.speed !== null && (
          <div>
            <dt>
              <Icon name="speed" />
              {t('Hareket Hızı')}
            </dt>
            <dd>
              {member.speed}
              <small> ft</small>
            </dd>
          </div>
        )}
        {member.hitDice && (
          <div title={t('Kısa Dinlenmede harcayıp Sağlık Puanı kazandığın zarlar. Uzun Dinlenmede hepsi geri gelir.')}>
            <dt>
              <DieShape sides={member.hitDice.sides} />
              {t('Sağlık Zarı')}
            </dt>
            <dd>
              {member.hitDice.left}
              <small>/{member.level} {member.hitDice.dice ?? `d${member.hitDice.sides}`}</small>
            </dd>
          </div>
        )}
      </dl>
      {onAskRest && (
        <div className="sheet-rest">
          <button type="button" className="ghost small" disabled={restBusy} onClick={() => onAskRest(t('Kısa Dinlenme yapmak istiyorum.'))}>
            {t('Kısa Dinlenme iste')}
          </button>
          <button type="button" className="ghost small" disabled={restBusy} onClick={() => onAskRest(t('Uzun Dinlenme yapmak istiyorum.'))}>
            {t('Uzun Dinlenme iste')}
          </button>
        </div>
      )}
      {((member.lasting?.length ?? 0) > 0 || member.exhaustion || starving || member.curses || member.vulnerabilities) && (
        <>
          <h3>{t('Durum Etkileri')}</h3>
          <ul className="skills">
            {member.exhaustion && (
              <li>
                <Icon name={conditionIcon([])} className="icon-condition" />
                <span className="skill-name">
                  {exhaustionName(member.exhaustion)}
                  <small className="item-note">{t('Her seviye d20 zarlarından 2, Hareket Hızından 5 ft düşürür; 6. seviye öldürür.')} {starving ? t('Yiyip içmeden Uzun Dinlenme bunu azaltmaz.') : t('Uzun Dinlenme bir seviye siler.')}</small>
                </span>
              </li>
            )}
            {member.hunger && (
              <li>
                <Icon name={itemIcon('rations')} className="icon-condition" />
                <span className="skill-name">
                  {t('{days} gündür aç', { days: member.hunger })}
                  <small className="item-note">{t('Gece yarısına kadar çantada bir Rations ya da Goodberry olmalı.')}</small>
                </span>
              </li>
            )}
            {member.thirst && (
              <li>
                <Icon name={itemIcon('waterskin')} className="icon-condition" />
                <span className="skill-name">
                  {t('Susuz')}
                  <small className="item-note">{t('Gece yarısına kadar çantada bir Waterskin olmalı.')}</small>
                </span>
              </li>
            )}
            {member.curses?.map((curse) => (
              <li key={`${curse.id}:${curse.source}`}>
                <Icon name="death-skull" className="icon-condition" />
                <span className="skill-name">
                  {curse.name}
                  <small className="item-note">
                    {curse.source}: {[CURSE_NOTES[curse.id], curse.lost && t('Şimdiye kadar {lost} Sağlık Puanı düştü.', { lost: curse.lost }), t('Remove Curse kaldırır.')].filter(Boolean).join(' ')}
                  </small>
                </span>
              </li>
            ))}
            {member.vulnerabilities && (
              <li>
                <Icon name={conditionIcon([])} className="icon-condition" />
                <span className="skill-name">
                  {t('Savunmasızlık')}
                  <small className="item-note">{t('{types} hasarını iki kat alır.', { types: member.vulnerabilities.map(termName).join(', ') })}</small>
                </span>
              </li>
            )}
            {member.lasting?.map((condition) => (
              <li key={condition.id}>
                <Icon name={conditionIcon([termName(condition.id)])} className="icon-condition" />
                <span className="skill-name">
                  {termName(condition.id)}
                  <small className="item-note">{conditionNote(condition)}</small>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {(member.longEffects || member.running) && (
        <>
          <h3>{t('Süren etkiler')}</h3>
          <ul className="skills">
            {member.running?.map((spell) => {
              const names = (ids: readonly string[]) => ids.flatMap((id) => party.find((one) => one.id === id)?.name ?? []).join(', ');
              const others = spell.by === member.id ? names(spell.targets.filter((id) => id !== member.id)) : '';
              return (
                <li key={`${spell.by} ${spell.spell}`}>
                  <Icon name={spellIcon(spell.spell)} />
                  <span className="skill-name">
                    <span lang="en">{spell.name}</span>
                    <small className="item-note">
                      {[spell.choice && castChoiceName(spell.choice), others && t('Hedef: {names}', { names: others }), spell.by !== member.id && t('{name} yaptı', { name: names([spell.by]) }), spell.concentration && spell.by === member.id && t('Konsantrasyon')].filter(Boolean).join(' · ')}
                    </small>
                  </span>
                  <span className="skill-ability">{endText(spell.endsAt, time)}</span>
                </li>
              );
            })}
            {member.longEffects?.map((effect) => (
              <li key={effect.id}>
                <Icon name={effect.id === 'inspired' ? 'bard' : spellIcon(effect.id)} />
                <span className="skill-name" lang="en">
                  {effectName(effect.id)}
                </span>
                <span className="skill-ability">{effect.endsAt !== undefined && endText(effect.endsAt, time)}</span>
                <span className="skill-mod" lang="en">
                  {effect.id === 'inspired' ? `d${effect.die}` : 'hpBonus' in effect && t('+{amount} Sağlık Puanı', { amount: effect.hpBonus })}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      <dl className="abilities">
        {member.abilities.map((ability) => (
          <div key={ability.key}>
            <dt>
              <AbilityIcon ability={ability.key} className="ability-icon" />
              {abilityName(ability.key)}
            </dt>
            <dd>
              {signed(ability.modifier)}
              <small>{ability.score}</small>
            </dd>
          </div>
        ))}
      </dl>
      {member.companions && (
        <>
          <h3>{t('Yoldaşlar')}</h3>
          <ul className="skills">
            {member.companions.map((companion) => {
              const { kind, form, nth, name, hp, hpMax } = companion;
              return (
                <li key={`${kind}:${form}:${nth ?? 1}`}>
                  <svg className="icon" viewBox="0 0 512 512" aria-hidden="true" focusable="false">
                    <path d={monsterIcon(COMPANION_LOOKS[kind]?.(form) ?? form)} fill="currentColor" />
                  </svg>
                  <span className="skill-name" lang="en">
                    {name}
                  </span>
                  <span className="skill-ability" lang="en">
                    <CompanionNote companion={companion} time={time} />
                  </span>
                  <span className="skill-mod">
                    {hp}/{hpMax} {t('Sağlık Puanı')}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {member.attacks.length > 0 && (
        <>
          <h3>{t('Saldırılar')}</h3>
          <ul className="skills">
            {member.attacks.map((attack) => (
              <li key={attack.name}>
                <Icon name={weaponIcon(attack.weapon?.split(':').at(-1) ?? '')} />
                <span className="skill-name">{attack.name}</span>
                <span className="skill-ability">
                  {attack.damage} {termName(attack.damageType.toLowerCase())}
                </span>
                <span className="skill-mod">{signed(attack.attackBonus)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {(member.resources.length > 0 || foretold || inspirations > 0) && (
        <>
          <h3>{t('Sınıf özellikleri')}</h3>
          <ul className="skills">
            {inspirations > 0 && (
              <li>
                <Icon name={featureIcon('heroic-inspiration')} />
                <span className="skill-name">Heroic Inspiration</span>
                <span className="skill-mod">{inspirations}</span>
              </li>
            )}
            {member.resources.map((resource) => (
              <li key={resource.key}>
                <Icon name={featureIcon(resource.key)} />
                <span className="skill-name">{resourceName(resource.key)}</span>
                <span className="skill-mod">
                  {resource.key === 'overchannel' ? (resource.left === resource.max ? t('bedelsiz') : t('yakar')) : resource.waits ? t('{count} Uzun Dinlenme sonra', { count: resource.waits }) : `${resource.left}/${resource.max}`}
                </span>
              </li>
            ))}
            {foretold && (
              <li>
                <Icon name={featureIcon(foretold.feature)} />
                <span className="skill-name">{termName(foretold.feature)}</span>
                <span className="skill-ability">{foretold.note}</span>
                <span className="skill-mod">{foretold.rolls}</span>
              </li>
            )}
          </ul>
        </>
      )}
      {onSwitch && <Automatics member={member} onSwitch={onSwitch} {...(onEmptyHand ? { onEmptyHand } : {})} />}
      {knownOptions(member).map(({ title, options }) => (
        <Fragment key={title}>
          <h3 lang="en">{title}</h3>
          <FeatureTags features={options} />
        </Fragment>
      ))}
      <h3>{t('Beceriler')}</h3>
      {proficient.length === 0 && others.length === 0 && <p className="empty">{t('Beceri yok.')}</p>}
      <SkillList skills={proficient} />
      {others.length > 0 && (
        <details className="more-skills">
          <summary>{t('Diğer beceriler')}</summary>
          <SkillList skills={others} />
        </details>
      )}
      {languages.length > 0 && (
        <>
          <h3>{t('Diller')}</h3>
          <p className="hint" lang="en">
            {languages.map(termName).join(', ')}
          </p>
        </>
      )}
    </div>
  );
}

/** The rolls of the last Long Rest that foretell something: a Diviner's d20s, or the d6 behind a Stars Druid's Cosmic Omen. */
function foretoldRolls({ progress }: PartyMember): { feature: string; note: string; rolls: string } | null {
  const [first] = progress?.portent ?? [];
  if (!progress || first === undefined) return null;
  if (progress.sheet.features.includes('portent')) return { feature: 'portent', note: t('eldeki zarlar'), rolls: progress.portent.join(', ') };
  return { feature: 'cosmic-omen', note: t('bugünkü alamet'), rolls: first % 2 === 0 ? 'Weal' : 'Woe' };
}

/** What the character picked for features that let it choose, so the player can look up what there is to use. */
function knownOptions({ progress }: PartyMember): { title: string; options: readonly string[] }[] {
  const parts = progress ? classesOf(progress.build) : [];
  const invocations = parts.flatMap((part) => part.invocations ?? []);
  return [
    { title: t('Manevralar'), options: parts.flatMap((part) => part.maneuvers ?? []) },
    { title: 'Metamagic', options: parts.flatMap((part) => part.metamagic ?? []) },
    { title: 'Eldritch Invocations', options: [...new Set(invocations.map((invocation) => invocation.id))] },
  ].filter(({ options }) => options.length > 0);
}

function SkillList({ skills }: { skills: PartyMember['skills'] }) {
  if (skills.length === 0) return null;
  return (
    <ul className="skills">
      {skills.map((skill) => (
        <li key={skill.key}>
          <AbilityIcon ability={skill.ability} />
          <span className="skill-name">{termName(skill.key)}</span>
          <span className="skill-ability">{abilityName(skill.ability)}</span>
          <span className="skill-mod">{signed(skill.modifier)}</span>
        </li>
      ))}
    </ul>
  );
}

function AbilityIcon({ ability, className }: { ability: string; className?: string }) {
  const name = abilityIcon(ability);
  return name ? <Icon name={name} {...(className ? { className } : {})} /> : null;
}

function DicePanel({ game }: { game: GameView }) {
  const [expression, setExpression] = useState('');
  const [reason, setReason] = useState('');
  const connected = game.status === 'open';

  const rollCustom = (event: FormEvent) => {
    event.preventDefault();
    const value = expression.trim();
    if (value) game.roll(value, reason.trim() || undefined);
  };

  return (
    <div className="dice">
      <DiceTray events={game.events} />
      <div className="dice-grid">
        {QUICK_DICE.map((sides) => (
          <button
            key={sides}
            type="button"
            className={`die${sides === 20 ? ' die-main' : ''}`}
            disabled={!connected}
            onClick={() => game.roll(`1d${sides}`)}
          >
            <DieShape sides={sides} />
            d{sides}
          </button>
        ))}
      </div>
      <form className="dice-form" onSubmit={rollCustom}>
        <label htmlFor="dice-expression">{t('Özel zar')}</label>
        <input
          id="dice-expression"
          value={expression}
          maxLength={60}
          placeholder="2d6+3"
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => setExpression(event.target.value)}
        />
        <label htmlFor="dice-reason">{t('Ne için? (isteğe bağlı)')}</label>
        <input
          id="dice-reason"
          value={reason}
          maxLength={80}
          placeholder={t('Longsword hasarı')}
          autoComplete="off"
          onChange={(event) => setReason(event.target.value)}
        />
        <button type="submit" disabled={!connected || !expression.trim()}>
          {t('At')}
        </button>
      </form>
      <p className="hint">
        {game.mock
          ? t('Deneme kipinde zarları tarayıcı atar. Gerçek oyunda sunucu atar ve sonuç herkese aynı görünür.')
          : t('Zarları sunucu atar; sonuç herkese aynı görünür.')}
      </p>
    </div>
  );
}

function RollLog({ events }: { events: readonly GameEvent[] }) {
  const rolls = events
    .filter((event) => event.type === 'dice_roll' || event.type === 'ability_check' || event.type === 'saving_throw')
    .slice(-30)
    .reverse();

  if (rolls.length === 0) return <p className="empty">{t('Henüz zar atılmadı.')}</p>;

  return (
    <ol className="log-list">
      {rolls.map((event) =>
        event.type === 'dice_roll' ? (
          <li key={event.seq} className="log-item">
            <span className="log-total">{event.result.total}</span>
            <span className="log-body">
              <span className="log-title">
                {event.actor}: {event.result.expression}
                {event.reason ? ` · ${event.reason}` : ''}
              </span>
              <span className="log-math">{rollMath(event)}</span>
            </span>
            <time dateTime={event.at}>{clock(event.at)}</time>
          </li>
        ) : (
          <li key={event.seq} className={`log-item ${event.success ? 'success' : 'failure'}`}>
            <span className="log-total">{noDie(event) ? '–' : event.total}</span>
            <span className="log-body">
              <span className="log-title">{checkTitle(event)}</span>
              <span className="log-math">
                {checkMath(event)} · {event.success ? t('Başarılı') : t('Başarısız')}
              </span>
              {rollOutcome(event).map((line) => (
                <small key={line} className="item-note">
                  {line}
                </small>
              ))}
            </span>
            <time dateTime={event.at}>{clock(event.at)}</time>
          </li>
        ),
      )}
    </ol>
  );
}
