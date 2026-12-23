import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Board } from '../contract.ts';
import { aboutGround, type Thing } from './things.ts';
import './scenery.css';

/** How long a mouse rests on a thing, and a finger stays on it, before its name shows. */
const REST = 220;
const HOLD = 420;
/** A finger that moves further than this scrolls. */
const SLACK = 8;
/** Half the widest note and a little air, so that it stays on the screen. */
const HALF = 148;

interface Shown {
  name: string;
  text: string;
  x: number;
  y: number;
  touch: boolean;
}

/** Says what a thing on the map is and what it does, under a resting mouse or a finger held down. */
export function GroundTip({ board, things }: { board: Board; things: readonly Thing[] }) {
  const mark = useRef<SVGGElement>(null);
  const [shown, setShown] = useState<Shown | null>(null);
  /** The board comes anew with every message; a note that is about to open must not start over for it. */
  const latest = useRef({ board, things });
  useEffect(() => {
    latest.current = { board, things };
  });
  useEffect(() => {
    const map = mark.current?.ownerSVGElement;
    if (!map) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let square = '';
    let down: { x: number; y: number } | null = null;
    /** The finger that opened the note must not also walk there when it lifts. */
    let held = false;
    const close = () => {
      clearTimeout(timer);
      square = '';
      setShown(null);
    };
    const look = (event: PointerEvent, wait: number) => {
      const touch = event.pointerType !== 'mouse';
      // Whoever stands there, or an area being aimed, has more to say than the ground.
      if ((event.target as Element).closest('[data-id], .map-aim')) return close();
      const { board, things } = latest.current;
      const box = map.getBoundingClientRect();
      const x = Math.floor(((event.clientX - box.left) / box.width) * board.width);
      const y = Math.floor(((event.clientY - box.top) / box.height) * board.height);
      if (square === `${x},${y}`) return;
      close();
      square = `${x},${y}`;
      const about = aboutGround(board, things, x, y);
      if (!about) return;
      const at = { x: box.left + ((x + 0.5) / board.width) * box.width, y: box.top + (y / board.height) * box.height };
      timer = setTimeout(() => {
        held = touch;
        setShown({ ...about, ...at, touch });
      }, wait);
    };
    const onMove = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') return look(event, REST);
      if (down && !held && Math.hypot(event.clientX - down.x, event.clientY - down.y) > SLACK) close();
    };
    const onDown = (event: PointerEvent) => {
      close();
      held = false;
      down = { x: event.clientX, y: event.clientY };
      // The second finger zooms.
      if (event.pointerType !== 'mouse' && event.isPrimary) look(event, HOLD);
    };
    const onUp = () => clearTimeout(timer);
    const onLeave = (event: PointerEvent) => event.pointerType === 'mouse' && close();
    const onClick = (event: MouseEvent) => {
      if (!held) return;
      held = false;
      event.preventDefault();
      event.stopPropagation();
    };
    const onMenu = (event: MouseEvent) => held && event.preventDefault();
    // The story scrolls by itself while the GM speaks; only what moves the map matters.
    const onScroll = (event: Event) => (event.target as Node).contains(map) && close();
    const away = (event: Event) => !map.contains(event.target as Node) && close();
    map.addEventListener('pointermove', onMove);
    map.addEventListener('pointerdown', onDown);
    map.addEventListener('pointerup', onUp);
    map.addEventListener('pointercancel', close);
    map.addEventListener('pointerleave', onLeave);
    map.addEventListener('click', onClick, true);
    map.addEventListener('contextmenu', onMenu);
    document.addEventListener('pointerdown', away);
    document.addEventListener('scroll', onScroll, true);
    return () => {
      clearTimeout(timer);
      map.removeEventListener('pointermove', onMove);
      map.removeEventListener('pointerdown', onDown);
      map.removeEventListener('pointerup', onUp);
      map.removeEventListener('pointercancel', close);
      map.removeEventListener('pointerleave', onLeave);
      map.removeEventListener('click', onClick, true);
      map.removeEventListener('contextmenu', onMenu);
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('scroll', onScroll, true);
    };
  }, []);

  return (
    <g ref={mark}>
      {shown &&
        createPortal(
          <div
            className="ground-tip"
            role="tooltip"
            style={{
              left: Math.max(HALF, Math.min(shown.x, window.innerWidth - HALF)),
              // A finger hides what lies under it, so the note goes above; at the top of the screen below.
              ...(shown.y > 90 ? { bottom: window.innerHeight - shown.y + (shown.touch ? 26 : 8) } : { top: shown.y + 60 }),
            }}
          >
            <b>{shown.name}</b>
            <span>{shown.text}</span>
          </div>,
          document.body,
        )}
    </g>
  );
}
