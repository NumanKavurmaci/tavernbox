import type { CSSProperties } from 'react';
import { t, tx } from '../i18n.ts';
import { termName } from '../labels.ts';
import type { PartyMember } from '../model.ts';
import { fighterIcon } from './BattleMap.tsx';
import { effectNames } from './effects.ts';
import { breathText, pointing, type OnPoint, type Battle, type Board, type Creature } from './contract.ts';

/** How hurt a creature looks: all the players learn about an enemy's Hit Points. */
export const HEALTH_NAMES: Readonly<Record<Creature['health'], string>> = {
  healthy: t('Sağlam'),
  wounded: t('Yaralı'),
  bloodied: 'Bloodied',
  down: t('Yerde'),
  dead: t('Öldü'),
};

function Portrait({ fighter, party }: { fighter: Creature; party: readonly PartyMember[] }) {
  const ratio = fighter.hp !== undefined && fighter.hpMax ? (Math.max(0, fighter.hp) / fighter.hpMax) * 100 : 100;
  return (
    <span className={`bt-portrait bt-${fighter.side}`} style={{ '--hp-part': `${ratio}%` } as CSSProperties}>
      <svg viewBox="0 0 512 512" aria-hidden="true" focusable="false">
        <path d={fighterIcon(fighter, party)} fill="currentColor" />
      </svg>
    </span>
  );
}

const stateOf = (fighter: Creature): string =>
  fighter.hp !== undefined && fighter.hpMax !== undefined
    ? `HP ${fighter.hp}/${fighter.hpMax}${fighter.tempHp ? ` +${fighter.tempHp}` : ''}`
    : HEALTH_NAMES[fighter.health];

/** Who swallowed a creature, in words. */
function hostOf({ inside }: Creature, everybody: readonly Creature[]): string | null {
  const host = inside && everybody.find(({ id }) => id === inside);
  return host ? t('{name} yuttu', { name: host.name }) : null;
}

/** For whom a creature fights that is dominated or possessed. */
function swayerOf({ swayedBy }: Creature, everybody: readonly Creature[]): string | null {
  const by = swayedBy && everybody.find(({ id }) => id === swayedBy);
  return by ? t('{name} için dövüşüyor', { name: by.name }) : swayedBy ? t('Ele geçirildi') : null;
}

/** From so few turns of breath on, the turn order warns of it; whoever acts always sees their own. */
const GASPING = 6;

/** The turn order, which is also how the whole party is doing. */
export function InitiativeList(props: {
  battle: Battle;
  party: readonly PartyMember[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Creatures the chosen attack, spell, feature or item can be aimed at. */
  targets: ReadonlySet<string>;
  picked: readonly string[];
  onPoint: OnPoint;
}) {
  const { battle, party, selectedId, onSelect, targets, picked, onPoint } = props;
  const turn = battle.listed.findIndex((fighter) => fighter.id === battle.currentId);
  return (
    <aside className={`panel bt-order${targets.size > 0 ? ' bt-aiming' : ''}`} aria-label={t('Hamle sırası')}>
      <h2>
        {t('Hamle sırası')}{' '}<small lang="en">Round {battle.round}</small>
      </h2>
      <ol>
        {battle.listed.map((fighter, index) => {
          const out = fighter.health === 'dead' || fighter.health === 'down';
          return (
            <li key={fighter.id} aria-current={index === turn ? 'step' : undefined}>
              <button
                type="button"
                className={`bt-row${index === turn ? ' bt-now' : index < turn ? ' bt-past' : ''}${out ? ' bt-out' : ''}${fighter.unseen ? ' bt-unseen' : ''}${fighter.id === selectedId || picked.includes(fighter.id) ? ' bt-picked' : ''}${targets.has(fighter.id) ? ' bt-target' : ''}`}
                aria-label={targets.has(fighter.id) ? `${fighter.name}${t(', hedef seç')}` : undefined}
                onClick={() => onSelect(fighter.id)}
                data-fighter={fighter.id}
                {...pointing(fighter.id, onPoint)}
              >
                {/* The roll is news in the first round; after that the order says it all. */}
                {battle.round === 1 && fighter.initiative !== undefined && <span className="bt-roll">{fighter.initiative}</span>}
                <Portrait fighter={fighter} party={party} />
                <span className="bt-who">
                  <b>{fighter.name}</b>
                  <small>{[stateOf(fighter), (fighter.breath ?? GASPING) < GASPING && breathText(fighter), fighter.riding && t('Binekte'), hostOf(fighter, battle.listed), swayerOf(fighter, battle.listed), fighter.unseen && t('Görünmüyor'), ...fighter.conditions.map(termName)].filter(Boolean).join(' · ')}</small>
                </span>
                {index !== turn && !out && battle.listed[turn]?.at && fighter.at && fighter.feet !== undefined && <span className="bt-feet">{fighter.feet} ft</span>}
              </button>
            </li>
          );
        })}
      </ol>
    </aside>
  );
}

export const SIZE_NAMES: Readonly<Record<string, string>> = { tiny: 'Tiny', small: 'Small', medium: 'Medium', large: 'Large', huge: 'Huge', gargantuan: 'Gargantuan' };

/** What the ground of this map does, in the order a player meets it. */
function groundNotes({ board, light, underwater }: Battle): Array<[name: string, text: string]> {
  const has = (letter: string) => board.ground.some((row) => row.includes(letter));
  const notes: Array<[string, string]> = [];
  if (underwater) notes.push([t('Su altı'), t('Swim Speed’i olmayan, Piercing dışındaki silahlarla Disadvantage alır. Menzilli silahlar yalnız normal menzilde ve Disadvantage ile atılır. Fire hasarı yarıya iner. Nefesi biten her turunun sonunda bir Exhaustion alır.')]);
  if (light === 'dark') notes.push([t('Karanlık'), t('Darkness: Darkvision’ı ya da ışığı olmayan, karanlıktaki yaratığı göremez. Görmediğine saldırı Disadvantage ile atılır.')]);
  if (light === 'dim') notes.push([t('Loş ışık'), t('Dim Light: herkes görünür, ama saklananı bulmak zorlaşır.')]);
  if (board.height5.some((row) => /[2-9]/.test(row))) notes.push([t('Yüksek zemin'), t('Yalnızca yokuştan çıkılır; yokuşta her kare 10 ft sayılır. Aşağıdaki, 5 ft menzille yukarıya yetişemez.')]);
  if (has('~')) notes.push([t('Zorlu zemin'), t('Difficult Terrain: her kare 10 ft sayılır.')]);
  const lava = board.regions.some((region) => (region.theme ?? board.theme) === 'lava' && board.ground.some((row) => row.slice(region.x, region.x + region.w).includes('w')));
  if (has('w')) notes.push([lava ? t('Lav') : t('Derin su'), t('Yürüyerek geçilmez.')]);
  if (has('v')) notes.push([t('Yarık'), t('Yürüyerek geçilmez.')]);
  return notes;
}

/** The creature the player looked at, from the outside; with nobody chosen, the ground. */
export function BattleCard({ battle, party, selectedId, onClose }: { battle: Battle; party: readonly PartyMember[]; selectedId: string | null; onClose: () => void }) {
  const fighter = battle.listed.find((one) => one.id === selectedId);
  const turn = battle.listed.find((one) => one.id === battle.currentId);
  if (!fighter) {
    const notes = groundNotes(battle);
    return (
      <section className="panel bt-card" aria-label="Arena">
        <h2>Arena</h2>
        {notes.length === 0 && <p className="hint">{t('Düz ve açık bir alan.')}</p>}
        <dl>
          {notes.map(([name, text]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
      </section>
    );
  }
  const master = battle.listed.find((one) => one.id === fighter.masterId);
  const concentration = fighter.concentration ? termName(fighter.concentration) : null;
  // A spell held on oneself is told once.
  const effects = effectNames(fighter.effects).filter((name) => name !== concentration);
  return (
    <section className="panel bt-card" aria-label={fighter.name}>
      <div className="bt-card-head">
        <Portrait fighter={fighter} party={party} />
        <span className="bt-who">
          <b>{fighter.name}</b>
          <small lang="en">
            {[fighter.form?.name, SIZE_NAMES[fighter.size ?? ''], stateOf(fighter)].filter(Boolean).join(' · ')}
          </small>
        </span>
        <button type="button" className="ghost small" onClick={onClose}>
          {t('Kapat')}
        </button>
      </div>
      {turn?.at && fighter.at && turn.id !== fighter.id && fighter.feet !== undefined && (
        <p>{tx('{turn} ile arası {feet}.', { turn: turn.name, feet: <b>{fighter.feet} ft</b> })}</p>
      )}
      {fighter.swayedBy && <p>{swayerOf(fighter, battle.listed)}</p>}
      {master && !fighter.swayedBy && <p>{tx('{name} çağırdı.', { name: <b>{master.name}</b> })}</p>}
      {fighter.unseen && fighter.at && <p>{t('Partiden kimse onu görmüyor; haritada gölgesi durur. Yalnız hedef alabilen saldırılarda seçilir.')}</p>}
      {fighter.unseen && !fighter.at && <p>{t('Partiden kimse yerini görmüyor, bu yüzden haritada yok. Hedef alabilen saldırılar için onu Hamle sırası’ndan seç.')}</p>}
      {(fighter.conditions.length > 0 || concentration || effects.length > 0) && (
        <p className="bt-tags" lang="en">
          {fighter.conditions.map((condition) => (
            <span key={condition}>{termName(condition)}</span>
          ))}
          {effects.map((name) => (
            <span key={name} className="bt-effect">
              {name}
            </span>
          ))}
          {concentration && <span>Concentration: {concentration}</span>}
        </p>
      )}
    </section>
  );
}
