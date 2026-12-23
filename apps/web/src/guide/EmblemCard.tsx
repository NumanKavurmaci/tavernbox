import { Icon } from '../components/Icon.tsx';
import type { IconName } from '../iconPaths.ts';
import { EntryIcon } from './EntryIcon.tsx';
import { painting } from './paintings.ts';

/** A class, subclass or species in a list: its painting if it has one, else its emblem. An entry with a drawing of its own gives the path of that. */
export function EmblemCard({ href, painted, icon, drawing, name, text }: { href: string; painted: string; icon: IconName; drawing?: string | undefined; name: string; text: string | undefined }) {
  const picture = painting(painted);
  return (
    <a className="guide-card guide-emblem-card" href={href}>
      {picture ? (
        <img src={picture.url} alt="" loading="lazy" style={{ objectPosition: picture.focus }} />
      ) : (
        <span className="guide-emblem">
          {drawing ? <EntryIcon path={drawing} /> : <Icon name={icon} />}
        </span>
      )}
      <span className="guide-card-text">
        <strong>{name}</strong>
        <small>{text}</small>
      </span>
    </a>
  );
}
