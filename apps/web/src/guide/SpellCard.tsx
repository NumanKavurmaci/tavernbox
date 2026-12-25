import { t } from '../i18n.ts';
import { termName } from '../labels.ts';
import type { GuideSpell } from './api.ts';
import { guideHref } from './route.ts';
import { SpellArt } from './SpellArt.tsx';
import { levelName } from './words.ts';

export function SpellCard({ spell }: { spell: GuideSpell }) {
  const marks = [spell.concentration && t('Konsantrasyon'), spell.ritual && t('Ritüel'), !spell.supported && t('GM anlatır')].filter(Boolean);
  return (
    <a className="guide-card" href={guideHref(['spells', spell.index])}>
      <SpellArt spell={spell} />
      <span className="guide-card-text">
        <strong>{spell.name}</strong>
        <small>
          {levelName(spell.level)} · {termName(spell.school)}
        </small>
        {marks.length > 0 && <small className="guide-card-marks">{marks.join(' · ')}</small>}
      </span>
    </a>
  );
}
