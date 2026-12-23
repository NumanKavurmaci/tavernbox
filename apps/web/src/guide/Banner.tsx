import type { ReactNode } from 'react';
import { Icon } from '../components/Icon.tsx';
import type { IconName } from '../iconPaths.ts';
import { painting } from './paintings.ts';

/** The top of a class or subclass: its painting, its emblem and its name. */
export function Banner({ id, name, icon, children }: { id: string; name: string; icon: IconName; children?: ReactNode }) {
  const picture = painting(id);
  return (
    <header className="guide-banner">
      {picture && (
        <figure>
          <img src={picture.url} alt="" style={{ objectPosition: picture.focus }} />
          <figcaption>
            <a href={picture.source} target="_blank" rel="noreferrer">
              {picture.artist}, {picture.title} ({picture.date})
            </a>
          </figcaption>
        </figure>
      )}
      <div className="guide-banner-text">
        <span className="guide-emblem">
          <Icon name={icon} />
        </span>
        <div>
          <h1>{name}</h1>
          {children}
        </div>
      </div>
    </header>
  );
}
