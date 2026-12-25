import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { CombatView } from '@dnd/shared';
import { CombatPanel } from '../components/Combat.tsx';
import { t } from '../i18n.ts';
import type { GameView } from '../model.ts';
import './battle.css';
import { Resizer } from '../components/Resizer.tsx';
import { BattleCard, InitiativeList } from './BattleSides.tsx';
import { BattleMap } from './BattleMap.tsx';
import { Caption } from './Caption.tsx';
import { FightEnd } from './FightEnd.tsx';
import { fightTale } from './fightTale.ts';
import { foesHelpless } from './helpless.ts';
import { burstOf, lastingAreas, useLingering } from './bursts.ts';
import { RollLines, type RollPreview } from './RollPreview.tsx';
import { LookCard, useHeldCreature } from './looks/LookCard.tsx';
import type { Battle, OnPoint } from './contract.ts';

/** What the mouse points at and where that is on the screen. */
interface Pointed {
  id: string;
  box: DOMRect;
}

/** The dice of the chosen option against the creature pointed at, beside it. */
function RollTip({ name, rolls, box }: { name: string; rolls: RollPreview; box: DOMRect }) {
  // Beside a row of the turn order, above a creature on the map, and below it where there is no room above.
  const place = box.width > 150 ? 'right' : box.top < 150 ? 'below' : 'above';
  const x = place === 'right' ? box.right + 8 : Math.min(Math.max(box.left + box.width / 2, 120), window.innerWidth - 120);
  const y = place === 'right' ? box.top + box.height / 2 : place === 'below' ? box.bottom + 8 : box.top - 8;
  return (
    <div className={`bt-tip bt-tip-${place}`} role="tooltip" style={{ left: x, top: y }}>
      <b>{name}</b>
      <RollLines rolls={rolls} />
    </div>
  );
}

/** The table during a fight: the turn order, the map with the turn's choices under it, and the story beside it. */
export default function BattleScreen(props: { game: GameView; combat: CombatView; battle: Battle; side?: ReactNode; /** Puts it to the Game Master to end the fight, where somebody is there to be asked. */ onTruce?: () => void; children: ReactNode }) {
  const { game, combat, battle, side, onTruce, children } = props;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pointed, setPointed] = useState<Pointed | null>(null);
  // Leaving one creature must not take the note off another the mouse is on already.
  const onPoint: OnPoint = (id, element) => setPointed((now) => (element ? { id, box: element.getBoundingClientRect() } : now?.id === id ? null : now));
  const screen = useRef<HTMLElement>(null);
  const held = useHeldCreature(screen);
  const lasting = useMemo(() => lastingAreas(combat.areas), [combat.areas]);
  const lingering = useLingering(game.beat);
  const [asked, setAsked] = useState(false);
  const over = !game.fightOver && foesHelpless(combat);
  useEffect(() => setAsked(false), [over]);
  // On a phone the page may lie where the story is: the player's turn brings the map back.
  const mine = combat.options !== undefined && combat.options !== null;
  useEffect(() => {
    if (mine) screen.current?.scrollTo({ top: 0 });
  }, [mine, combat.currentId]);
  return (
    <CombatPanel
      game={game}
      combat={combat}
      map={(controls, turn) => {
        // A creature that can be aimed at is a target, in the turn order as on the map; any other shows its card.
        const seen = {
          battle,
          party: game.party,
          selectedId,
          onSelect: (id: string) => {
            if (!controls.onTarget(id)) setSelectedId((chosen) => (chosen === id ? null : id));
          },
          targets: controls.targets,
          picked: controls.picked,
          onPoint,
        };
        const rolls = pointed && controls.rolls(pointed.id);
        const looked = held ?? (rolls ? null : pointed);
        const creature = looked && battle.listed.find(({ id, unseen }) => id === looked.id && !unseen);
        return (
          <main className="layout layout-battle" ref={screen}>
            <InitiativeList {...seen} />
            <section className="panel bt-main" aria-label={t('Savaş alanı')}>
              <Resizer column="order" before />
              {game.beat && <Caption beat={game.beat} />}
              <BattleMap {...seen} steps={controls.steps} goal={controls.goal} goalRisk={controls.goalRisk} onGoal={controls.onGoal} range={controls.range} distant={controls.distant} gloom={combat} beat={game.beat} lingering={lingering} areas={[...lasting, ...lingering.flatMap(burstOf), ...(controls.area ? [{ key: 'aim', area: controls.area.drawing, mood: controls.area.mood }] : [])]} caught={controls.area?.caught} endangered={controls.area?.endangered} leap={controls.leap} onAim={controls.onAim} />
              {turn}
              {game.fightOver && <FightEnd over={game.fightOver} tale={fightTale(game.events)} />}
            </section>
            <div className="bt-right">
              <Resizer column="story" />
              {over && onTruce && !asked && (
                <div className="notice bt-truce" role="status">
                  <span>{t('Bütün düşmanlar etkisiz.')}</span>
                  <button
                    type="button"
                    className="small"
                    onClick={() => {
                      setAsked(true);
                      onTruce();
                    }}
                  >
                    {t('Dövüşü bitirelim mi?')}
                  </button>
                </div>
              )}
              <BattleCard battle={battle} party={game.party} selectedId={selectedId} onClose={() => setSelectedId(null)} />
              {children}
            </div>
            {side}
            {pointed && rolls && <RollTip name={battle.listed.find(({ id }) => id === pointed.id)?.name ?? ''} rolls={rolls} box={pointed.box} />}
            {looked && creature && <LookCard key={looked.id} fighter={creature} everybody={battle.listed} party={game.party} box={looked.box} />}
          </main>
        );
      }}
    />
  );
}
