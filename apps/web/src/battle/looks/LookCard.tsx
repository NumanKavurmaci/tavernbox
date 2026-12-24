import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { PartyMember } from '../../model.ts';
import { t } from '../../i18n.ts';
import { fighterIcon } from '../BattleMap.tsx';
import { SIZE_NAMES } from '../BattleSides.tsx';
import type { Creature } from '../contract.ts';
import { challengeOf, kindOf, measuresOf, useLook } from './looks.ts';
import { usePictures } from './usePictures.ts';
import { statesOf, useStateTexts } from './states.ts';
import './looks.css';

const EDGE = 8;
const GAP = 12;
/** How long a finger stays on a creature before its card opens. */
const HOLD = 420;
/** A finger that moves further than this scrolls. */
const SLACK = 8;
/** So many states fit on a phone; the rest are counted. */
const MOST = 6;

/** Beside the creature, or else below or above it: what is said over its head stays in sight. */
function placeOf(box: DOMRect, width: number, height: number): { left: number; top: number } {
  const [wide, high] = [window.innerWidth, window.innerHeight];
  const inside = (value: number, size: number, room: number) => Math.max(EDGE, Math.min(value, room - size - EDGE));
  const top = inside(box.top + box.height / 2 - height / 2, height, high);
  if (box.right + GAP + width + EDGE <= wide) return { left: box.right + GAP, top };
  if (box.left - GAP - width >= EDGE) return { left: box.left - GAP - width, top };
  const left = inside(box.left + box.width / 2 - width / 2, width, wide);
  // The name stands right under the disc.
  const below = box.bottom + 2 * GAP;
  return { left, top: below + height + EDGE <= high ? below : inside(box.top - GAP - height, height, high) };
}

/** What anybody can see of a creature: what lies on it, its looks and how big it seems, and its Challenge Rating. A character's card tells only the first. Its Hit Points stay with the Game Master. */
export function LookCard({ fighter, everybody, party, box }: { fighter: Creature; everybody: readonly Creature[]; party: readonly PartyMember[]; box: DOMRect }) {
  const index = kindOf(fighter);
  const general = useLook(index);
  // Somebody the story knows by name looks like themselves, not like their kind.
  const own = (fighter as Creature & { look?: string }).look;
  const look = own ?? general;
  const picture = usePictures()?.[(!own && index) || ''];
  const states = statesOf(fighter, everybody);
  const texts = useStateTexts();
  const lines = states.map(({ name, notes }) => [name, ...notes].join()).join();
  const card = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    if (card.current) setPlace(placeOf(box, card.current.offsetWidth, card.current.offsetHeight));
  }, [box, look, texts, lines, picture]);
  const challenge = index && challengeOf(index);
  const size = SIZE_NAMES[fighter.size ?? ''];
  return (
    <div ref={card} className={`look-card look-${fighter.side}`} role="tooltip" style={place ?? { left: 0, top: 0, visibility: 'hidden' }}>
      <header>
        <svg viewBox="0 0 512 512" aria-hidden="true" focusable="false">
          <path d={fighterIcon(fighter, party)} fill="currentColor" />
        </svg>
        <b>{fighter.name}</b>
        {fighter.form && <small lang="en">{fighter.form.name}</small>}
      </header>
      {picture && <img className="look-picture" src={picture} alt="" />}
      {states.length > 0 && (
        <ul className="look-states">
          {states.slice(0, MOST).map(({ id, name, notes }) => (
            <li key={name}>
              <b lang="en">{name}</b> {texts[id]}
              {notes.length > 0 && <small>{notes.join(' · ')}</small>}
            </li>
          ))}
          {states.length > MOST && <li>{t('ve {count} etki daha', { count: states.length - MOST })}</li>}
        </ul>
      )}
      {!index && states.length === 0 && <p>{t('Üstünde süren bir etki yok.')}</p>}
      {look && <p>{look}</p>}
      {index && (
        <dl>
          {challenge && (
            <div>
              <dt lang="en">Challenge Rating</dt>
              <dd>{challenge}</dd>
            </div>
          )}
          {size && (
            <div>
              <dt lang="en">Size</dt>
              <dd lang="en">{size}</dd>
            </div>
          )}
          {measuresOf(index).map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

/**
 * The creature a finger is held on, for screens without a mouse. The card stays
 * when the finger lifts, and the next touch or a moving map closes it.
 */
export function useHeldCreature(screen: RefObject<HTMLElement | null>): { id: string; box: DOMRect } | null {
  const [held, setHeld] = useState<{ id: string; box: DOMRect } | null>(null);
  useEffect(() => {
    const root = screen.current;
    if (!root) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let down = { x: 0, y: 0 };
    /** The finger that opened the card must not also choose the creature when it lifts. */
    let opened = false;
    const wait = () => clearTimeout(timer);
    const onDown = (event: PointerEvent) => {
      wait();
      setHeld(null);
      opened = false;
      // The second finger zooms.
      const element = event.pointerType !== 'mouse' && event.isPrimary && (event.target as Element).closest('[data-fighter], [data-id]');
      if (!element) return;
      const id = element.getAttribute('data-fighter') ?? element.getAttribute('data-id')!;
      down = { x: event.clientX, y: event.clientY };
      timer = setTimeout(() => {
        opened = true;
        setHeld({ id, box: element.getBoundingClientRect() });
      }, HOLD);
    };
    const onMove = (event: PointerEvent) => {
      if (!opened && Math.hypot(event.clientX - down.x, event.clientY - down.y) > SLACK) wait();
    };
    const onClick = (event: MouseEvent) => {
      if (!opened) return;
      opened = false;
      event.preventDefault();
      event.stopPropagation();
    };
    const onMenu = (event: MouseEvent) => opened && event.preventDefault();
    const onTouch = (event: TouchEvent) => event.touches.length > 1 && wait();
    // The story scrolls by itself while the GM speaks; only what moves the creature matters.
    const onScroll = (event: Event) => {
      wait();
      if ((event.target as Element).matches?.('.map-frame, .bt-order, .bt-order *') || event.target === document) setHeld(null);
    };
    document.addEventListener('pointerdown', onDown);
    root.addEventListener('pointermove', onMove);
    root.addEventListener('pointerup', wait);
    root.addEventListener('pointercancel', wait);
    root.addEventListener('touchstart', onTouch, { passive: true });
    root.addEventListener('click', onClick, true);
    root.addEventListener('contextmenu', onMenu);
    document.addEventListener('scroll', onScroll, true);
    return () => {
      wait();
      document.removeEventListener('pointerdown', onDown);
      root.removeEventListener('pointermove', onMove);
      root.removeEventListener('pointerup', wait);
      root.removeEventListener('pointercancel', wait);
      root.removeEventListener('touchstart', onTouch);
      root.removeEventListener('click', onClick, true);
      root.removeEventListener('contextmenu', onMenu);
      document.removeEventListener('scroll', onScroll, true);
    };
  }, [screen]);
  return held;
}
