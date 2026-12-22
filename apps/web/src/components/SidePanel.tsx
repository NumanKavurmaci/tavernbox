import type { GameEvent } from '@dnd/shared';
import { Fragment, useEffect, useState, type FormEvent } from 'react';
import { t } from '../i18n.ts';
import { abilityName, checkMath, checkTitle, clock, conditionEnds, resourceName, rollMath, rollOutcome, signed, termName } from '../labels.ts';
import type { IconName } from '../iconPaths.ts';
import type { AutomaticId, EquipChange, GameView, PartyMember, RestChoices as Choices } from '../model.ts';
import { featureIcon } from '../featureIcons.ts';
import { SUBCLASS_LEVEL, subclassIcon } from '../subclassIcons.ts';
import { Automatics } from './Automatics.tsx';
import { Equipment, type ItemUse } from './Equipment.tsx';
import { FeatureTags } from './Features.tsx';
import { abilityIcon, classIcon, conditionIcon, DieShape, Icon } from './Icon.tsx';
import { FastCrafting, RestChoices } from './RestChoices.tsx';

const QUICK_DICE = [4, 6, 8, 10, 12, 20, 100] as const;

type TabId = 'character' | 'log' | 'dice';

const TAB_LABELS: Record<TabId, string> = {
  character: t('Karakter'),
  log: t('Günlük'),
  dice: t('Zarlar'),
};

const TAB_ICONS: Record<TabId, IconName> = {
  character: 'character',
  log: 'log',
  dice: 'dice',
};

export function SidePanel(props: {
  game: GameView;
  me: PartyMember | null;
  open: boolean;
  onClose: () => void;
  onLevelUp?: (characterId: string) => void;
  onPrepare?: (characterId: string) => void;
}) {
  const { game, me, open, onClose, onLevelUp, onPrepare } = props;
  const tabs: TabId[] = me ? ['character', 'log', 'dice'] : ['log', 'dice'];
  const [selected, setSelected] = useState<TabId>('character');
  const active: TabId = tabs.includes(selected) ? selected : 'log';
  const { command } = game;

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <>
      {open && <div className="side-backdrop" onClick={onClose} />}
      <aside id="side-panel" className={`panel side${open ? ' side-open' : ''}`} aria-label={t('Karakter ve zarlar')}>
        <div className="tabs" role="tablist">
          {tabs.map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              id={`tab-${tab}`}
              aria-selected={active === tab}
              aria-controls={`tabpanel-${tab}`}
              className="tab"
              onClick={() => setSelected(tab)}
            >
              <Icon name={TAB_ICONS[tab]} />
              {TAB_LABELS[tab]}
            </button>
          ))}
          <button type="button" className="ghost small side-close" onClick={onClose}>
            {t('Kapat')}
          </button>
        </div>
        <div className="tabpanel" role="tabpanel" id={`tabpanel-${active}`} aria-labelledby={`tab-${active}`}>
          {active === 'character' && me && (
            <CharacterSheet
              member={me}
              inCombat={game.combat !== null}
              {...(game.equip && me.mine ? { onEquip: (change: EquipChange) => game.equip?.(me.id, change) } : {})}
              // In a fight the turn's own buttons use items.
              {...(command && me.mine && game.combat === null && me.hp.current > 0
                ? {
                    itemUse: {
                      drinkers: game.party.filter((member) => !member.dead),
                      onUse: (item: string, targetId?: string) => command({ type: 'item', actorId: me.id, item, ...(targetId ? { targetId } : {}) }),
                    },
                  }
                : {})}
              {...(game.setAutomatic && me.mine ? { onSwitch: (id: AutomaticId, on: boolean) => game.setAutomatic?.(me.id, id, on) } : {})}
              {...(game.claim ? { onRelease: () => game.claim?.(null) } : {})}
              {...(onLevelUp ? { onLevelUp: () => onLevelUp(me.id) } : {})}
              {...(onPrepare ? { onPrepare: () => onPrepare(me.id) } : {})}
              {...(game.chooseAfterRest ? { onRestChoice: (choices: Choices) => game.chooseAfterRest?.(me.id, choices) } : {})}
              {...(game.craft ? { onCraft: (item: string) => game.craft?.(me.id, item) } : {})}
            />
          )}
          {active === 'log' && <RollLog events={game.events} />}
          {active === 'dice' && <DicePanel game={game} />}
        </div>
      </aside>
    </>
  );
}

function CharacterSheet(props: {
  member: PartyMember;
  inCombat: boolean;
  onEquip?: (change: EquipChange) => void;
  itemUse?: ItemUse;
  onSwitch?: (id: AutomaticId, on: boolean) => void;
  onRelease?: () => void;
  onLevelUp?: () => void;
  onPrepare?: () => void;
  onRestChoice?: (choices: Choices) => void;
  onCraft?: (item: string) => void;
}) {
  const { member, inCombat, onEquip, itemUse, onSwitch, onRelease, onLevelUp, onPrepare, onRestChoice, onCraft } = props;
  const canLevelUp = member.progress?.levelUpFields != null;
  const foretold = foretoldRolls(member);
  const inspirations = member.heroicInspiration ?? 0;
  const proficient = member.skills.filter((skill) => skill.proficient);
  const others = member.skills.filter((skill) => !skill.proficient);
  // One picked ahead of time counts from the level that brings it.
  const subclass = member.level >= SUBCLASS_LEVEL ? member.progress?.build.subclassId : undefined;
  return (
    <div className="sheet">
      <div className="sheet-head">
        <Icon name={classIcon(member.className)} className="sheet-class" />
        <div className="sheet-title">
          <h2>{member.name}</h2>
          <p className="hint">
            {member.species} {member.className} · Level{'\u00a0'}{member.level}
          </p>
          {subclass && (
            <p className="sheet-subclass" lang="en">
              <Icon name={subclassIcon(subclass)} />
              {termName(subclass)}
            </p>
          )}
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
      {onRestChoice && <RestChoices member={member} onChoose={onRestChoice} />}
      {onCraft && <FastCrafting items={member.progress?.crafting ?? []} onCraft={onCraft} />}
      <dl className="sheet-vitals">
        <div>
          <dt>
            <Icon name="hp" className="icon-hp" />
            HP
          </dt>
          <dd>
            {member.hp.current}
            <small>
              /{member.hp.max}
              {member.hp.temp > 0 ? ` +${member.hp.temp}` : ''}
            </small>
          </dd>
        </div>
        <div>
          <dt>
            <Icon name="ac" />
            AC
          </dt>
          <dd>{member.armorClass}</dd>
        </div>
        {member.speed !== null && (
          <div>
            <dt>
              <Icon name="speed" />
              Speed
            </dt>
            <dd>
              {member.speed}
              <small> ft</small>
            </dd>
          </div>
        )}
      </dl>
      {member.lasting && member.lasting.length > 0 && (
        <>
          <h3 lang="en">Conditions</h3>
          <ul className="skills">
            {member.lasting.map((condition) => (
              <li key={condition.id}>
                <Icon name={conditionIcon([termName(condition.id)])} className="icon-condition" />
                <span className="skill-name">
                  {termName(condition.id)}
                  <small className="item-note">{[condition.source, conditionEnds(condition.ends)].filter(Boolean).join(' · ')}</small>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      <dl className="abilities">
        {member.abilities.map((ability) => (
          <div key={ability.key}>
            <AbilityIcon ability={ability.key} className="ability-icon" />
            <dt>{abilityName(ability.key)}</dt>
            <dd>{signed(ability.modifier)}</dd>
            <small>{ability.score}</small>
          </div>
        ))}
      </dl>
      {member.attacks.length > 0 && (
        <>
          <h3 lang="en">Attacks</h3>
          <ul className="skills">
            {member.attacks.map((attack) => (
              <li key={attack.name}>
                <Icon name="attack" />
                <span className="skill-name">{attack.name}</span>
                <span className="skill-ability">
                  {attack.damage} {attack.damageType}
                </span>
                <span className="skill-mod">{signed(attack.attackBonus)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <Equipment member={member} inCombat={inCombat} {...(onEquip ? { onEquip } : {})} {...(itemUse ? { itemUse } : {})} />
      {(member.resources.length > 0 || foretold || inspirations > 0) && (
        <>
          <h3 lang="en">Features</h3>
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
                  {resource.left}/{resource.max}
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
      {onSwitch && <Automatics member={member} onSwitch={onSwitch} />}
      {knownOptions(member).map(({ title, options }) => (
        <Fragment key={title}>
          <h3 lang="en">{title}</h3>
          <FeatureTags features={options} />
        </Fragment>
      ))}
      {member.spellcasting && (
        <>
          <h3 lang="en">Spells</h3>
          {member.progress?.spellChange && onPrepare && (
            <p className="sheet-xp">
              <span>{member.progress.spellChange === 'one' ? t('Bir hazır büyünü değiştirebilirsin.') : t('Hazır büyülerini değiştirebilirsin.')}</span>
              <button type="button" className="small" onClick={onPrepare}>
                {t('Büyüleri hazırla')}
              </button>
            </p>
          )}
          <p className="hint spell-line">
            {abilityName(member.spellcasting.ability)} · Save DC {member.spellcasting.saveDc} · Attack{' '}
            {signed(member.spellcasting.attackBonus)}
          </p>
          {member.spellSlots.length > 0 && (
            <p className="slots">
              {member.spellSlots.map((slot) => (
                <span key={slot.level} className="slot" title={`Level ${slot.level} spell slot`}>
                  <small>Lv {slot.level}</small> {slot.left}/{slot.max}
                </span>
              ))}
            </p>
          )}
          <ul className="skills">
            {member.spells.map((spell) => (
              <li key={spell.key}>
                <Icon name="spell" />
                <span className="skill-name">{spell.name}</span>
                <span className="skill-ability">
                  {spell.level === 0 ? 'Cantrip' : `Lv ${spell.level}`}
                  {spell.concentration ? ' · C' : ''}
                  {spell.ritual ? ' · R' : ''}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      <h3 lang="en">Skills</h3>
      {proficient.length === 0 && others.length === 0 && <p className="empty">{t('Skill yok.')}</p>}
      <SkillList skills={proficient} />
      {others.length > 0 && (
        <details className="more-skills">
          <summary>{t('Diğer skill’ler')}</summary>
          <SkillList skills={others} />
        </details>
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
  const { maneuvers = [], metamagic = [], invocations = [] } = progress?.build ?? {};
  return [
    { title: 'Maneuvers', options: maneuvers },
    { title: 'Metamagic', options: metamagic },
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
            <span className="log-total">{event.total}</span>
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
