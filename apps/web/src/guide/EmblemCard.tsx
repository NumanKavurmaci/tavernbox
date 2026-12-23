import { Icon } from '../components/Icon.tsx';
import type { IconName } from '../iconPaths.ts';
import { painting } from './paintings.ts';

/** A class or subclass in a list: its painting if it has one, else its emblem. */
export function EmblemCard({ href, painted, icon, name, text }: { href: string; painted: string; icon: IconName; name: string; text: string | undefined }) {
  const picture = painting(painted);
  return (
    <a className="guide-card guide-emblem-card" href={href}>
      {picture ? (
        <img src={picture.url} alt="" loading="lazy" style={{ objectPosition: picture.focus }} />
      ) : (
        <span className="guide-emblem">
          <Icon name={icon} />
        </span>
      )}
      <span className="guide-card-text">
        <strong>{name}</strong>
        <small>{text}</small>
      </span>
    </a>
  );
}
