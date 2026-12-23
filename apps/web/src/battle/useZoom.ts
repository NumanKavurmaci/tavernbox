import { useEffect, type RefObject } from 'react';

/** Closest look, as a multiple of the size the map opens in. */
const CLOSEST = 3;

/**
 * Two fingers on the map, or the wheel with Ctrl, bring it closer. The map grows inside its frame,
 * so one finger still scrolls it and every square stays where the pointer finds it.
 */
export function useZoom(frame: RefObject<HTMLElement | null>, map: RefObject<SVGSVGElement | null>): void {
  useEffect(() => {
    const [box, svg] = [frame.current, map.current];
    if (!box || !svg) return;
    let zoom = 1;
    /** Keeps the spot of the map under `from` and brings it under `to`. */
    const zoomTo = (wanted: number, from: { x: number; y: number }, to = from) => {
      const old = svg.getBoundingClientRect();
      const spot = { x: (from.x - old.left) / old.width, y: (from.y - old.top) / old.height };
      const plain = old.width / zoom;
      // On a phone the map opens wider than its frame; it may shrink until all of it is in sight.
      const farthest = Math.min(1, box.clientWidth / plain);
      zoom = Math.min(CLOSEST, Math.max(farthest, wanted));
      svg.style.setProperty('--zoom', String(zoom));
      const now = svg.getBoundingClientRect();
      box.scrollBy({ left: now.left + spot.x * now.width - to.x, top: now.top + spot.y * now.height - to.y, behavior: 'instant' });
    };

    let pinch: { apart: number; zoom: number; x: number; y: number } | null = null;
    const fingers = (event: TouchEvent) => {
      const [a, b] = [event.touches[0]!, event.touches[1]!];
      return { apart: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 };
    };
    const onStart = (event: TouchEvent) => {
      pinch = event.touches.length === 2 ? { ...fingers(event), zoom } : null;
      if (pinch && event.cancelable) event.preventDefault();
    };
    const onMove = (event: TouchEvent) => {
      if (!pinch || event.touches.length !== 2) return;
      // Otherwise the browser would enlarge the whole page.
      if (event.cancelable) event.preventDefault();
      const now = fingers(event);
      zoomTo((pinch.zoom * now.apart) / pinch.apart, pinch, now);
      pinch = { ...pinch, x: now.x, y: now.y };
    };
    const onEnd = () => {
      pinch = null;
    };
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      zoomTo(zoom * Math.exp(-event.deltaY / 300), { x: event.clientX, y: event.clientY });
    };
    box.addEventListener('touchstart', onStart, { passive: false });
    box.addEventListener('touchmove', onMove, { passive: false });
    box.addEventListener('touchend', onEnd);
    box.addEventListener('touchcancel', onEnd);
    box.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      box.removeEventListener('touchstart', onStart);
      box.removeEventListener('touchmove', onMove);
      box.removeEventListener('touchend', onEnd);
      box.removeEventListener('touchcancel', onEnd);
      box.removeEventListener('wheel', onWheel);
    };
  }, [frame, map]);
}
