import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { t } from '../i18n.ts';

/** The columns whose width the player can set, each kept in this browser. */
export type Column = 'side' | 'order' | 'story';

const NAMES: Readonly<Record<Column, string>> = { side: t('Yan panel'), order: t('Sıra listesi'), story: t('Hikâye') };
const STEP = 16;
const NARROW = 160;
const WIDE = 900;

const keyOf = (column: Column): string => `dnd.width.${column}`;
const cssOf = (column: Column): string => `--w-${column}`;

/** Gives a column the width it was left at, or its own again with null. The stylesheet has the last word on what still fits. */
function setWidth(column: Column, width: number | null): void {
  if (width === null) document.documentElement.style.removeProperty(cssOf(column));
  else document.documentElement.style.setProperty(cssOf(column), `${Math.round(width)}px`);
}

function keep(column: Column, width: number | null): void {
  try {
    if (width === null) window.localStorage.removeItem(keyOf(column));
    else window.localStorage.setItem(keyOf(column), String(Math.round(width)));
  } catch {
    // Private browsing: the width lasts for this visit.
  }
}

/** Every column takes the width it had on the last visit. */
export function restoreWidths(): void {
  for (const column of Object.keys(NAMES) as Column[]) {
    try {
      const width = Number(window.localStorage.getItem(keyOf(column)));
      if (width >= NARROW && width <= WIDE) setWidth(column, width);
    } catch {
      return;
    }
  }
}

/** The edge of a column, to be dragged or moved with the arrow keys; a double click gives the column its own width again. `before`: it is for the column before the panel it stands in, not for that panel. */
export function Resizer({ column, before = false }: { column: Column; before?: boolean }) {
  const from = useRef<{ x: number; width: number } | null>(null);
  const widthOf = ({ parentElement: panel }: HTMLElement): number => (before ? panel?.previousElementSibling : panel)?.getBoundingClientRect().width ?? 0;
  const fit = (width: number): number => Math.max(NARROW, Math.min(WIDE, width));
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    from.current = { x: event.clientX, width: widthOf(event.currentTarget) };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!from.current) return;
    const moved = event.clientX - from.current.x;
    setWidth(column, fit(from.current.width + (before ? moved : -moved)));
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (!from.current) return;
    from.current = null;
    // What the stylesheet made of it, so that the next drag starts at the edge.
    keep(column, widthOf(event.currentTarget));
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const way = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
    if (way === 0) return;
    event.preventDefault();
    const width = fit(widthOf(event.currentTarget) + way * (before ? STEP : -STEP));
    setWidth(column, width);
    keep(column, width);
  };
  return (
    <div
      className="resizer"
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={t('{panel}: genişliğini ayarla', { panel: NAMES[column] })}
      title={t('Genişliği ayarlamak için sürükle, eski hâli için çift tıkla')}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDown={onKeyDown}
      onDoubleClick={() => {
        setWidth(column, null);
        keep(column, null);
      }}
    />
  );
}
