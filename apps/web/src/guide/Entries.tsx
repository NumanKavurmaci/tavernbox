import { useEffect, type ReactNode } from 'react';

/** Short entries read in the list itself. The address can name one ("/guide/feats/lucky"): it is scrolled to and marked. */
export function Entries({ open, children }: { open: string | undefined; children: ReactNode }) {
  useEffect(() => {
    // Coming back to the page keeps the place it was left at.
    if (open && !(window.history.state as { scroll?: number } | null)?.scroll) document.getElementById(open)?.scrollIntoView({ block: 'center' });
  }, [open]);
  return <div className="guide-cards guide-cards-wide">{children}</div>;
}

export function Entry({ id, open, art, name, kind, text, children }: { id: string; open: string | undefined; art: ReactNode; name: string; kind?: string | undefined; text: string | undefined; children?: ReactNode }) {
  return (
    <article id={id} className="guide-card guide-read" aria-current={id === open || undefined}>
      {art}
      <div className="guide-card-text">
        <h3>{name}</h3>
        {kind && <small>{kind}</small>}
        <p>{text}</p>
        {children}
      </div>
    </article>
  );
}
