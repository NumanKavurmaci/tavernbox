import { useRef, type FocusEvent, type KeyboardEvent, type ReactNode } from 'react';
import { Icon } from '../components/Icon.tsx';
import { guideHref } from '../guide/route.ts';
import { SECTIONS } from '../guide/sections.ts';
import { t } from '../i18n.ts';
import { practiceHref } from '../serverUrl.ts';
import './siteHeader.css';

const HOW_TO = 'how-to-play';

/** The top of the home page: the way to the guides and to a practice fight. `children`: what belongs to whoever is signed in. */
export function SiteHeader({ children }: { children?: ReactNode }) {
  const menu = useRef<HTMLDetailsElement>(null);
  const close = () => menu.current?.removeAttribute('open');
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !menu.current?.open) return;
    close();
    menu.current.querySelector('summary')?.focus();
  };
  return (
    <header className="site-head">
      <h1>Tavernbox</h1>
      <nav aria-label={t('Ana menü')}>
        <a href={guideHref([HOW_TO])}>
          <Icon name="light-bulb" />
          {t('Nasıl oynanır')}
        </a>
        <details ref={menu} onKeyDown={onKeyDown} onBlur={(event: FocusEvent) => !event.currentTarget.contains(event.relatedTarget) && close()}>
          <summary>
            <Icon name="open-book" />
            {t('Rehber')}
          </summary>
          {/* It can take the focus, so that a press between two links does not close it. */}
          <div className="site-menu" tabIndex={-1}>
            <a href={guideHref()}>{t('Rehberin ana sayfası')}</a>
            {SECTIONS.filter(({ id }) => id !== HOW_TO).map(({ id, title }) => (
              <a key={id} href={guideHref([id])}>
                {title}
              </a>
            ))}
          </div>
        </details>
        <a href={practiceHref()}>
          <Icon name="sword-clash" />
          {t('Deneme dövüşü')}
        </a>
      </nav>
      {children}
    </header>
  );
}
