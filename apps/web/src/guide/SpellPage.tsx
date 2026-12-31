import { RuleText } from '../components/RuleText.tsx';
import { t } from '../i18n.ts';
import { termName } from '../labels.ts';
import { useComponents } from '../spellComponents.ts';
import type { GuideSpell } from './api.ts';
import { Facts, type Fact } from './Facts.tsx';
import { guideHref } from './route.ts';
import { SpellArt } from './SpellArt.tsx';
import { powerRows } from './spells.ts';
import { useTexts } from './texts.ts';
import { areaText, castingTimeText, durationText, levelName, rangeText, rollText } from './words.ts';

export function SpellPage({ spell }: { spell: GuideSpell }) {
  const texts = useTexts('spells');
  const components = useComponents(spell.index);
  const facts: Fact[] = [
    [t('Yapma süresi'), castingTimeText(spell.castingTime)],
    [t('Menzil'), rangeText(spell.range)],
    [t('Alan'), spell.area && areaText(spell.area)],
    [t('Süre'), durationText(spell)],
    [t('Bileşenler'), components ?? spell.components.join(', ')],
    [t('Zar'), rollText(spell)],
    [t('Hasar türü'), spell.damage?.type && termName(spell.damage.type)],
    ['Ritual', spell.ritual && t('Evet, savaş dışında Büyü Hanesi harcamaz')],
  ];
  return (
    <article className="guide-entry">
      <a className="guide-back" href={guideHref(['spells'])}>
        {t('Bütün büyüler')}
      </a>
      <header>
        <SpellArt spell={spell} className="spell-art-large" />
        <div>
          <h1>{spell.name}</h1>
          <p className="guide-kind">
            <a href={guideHref(['spells'], { level: String(spell.level) })}>{levelName(spell.level)}</a> <a href={guideHref(['spells'], { school: spell.school })}>{termName(spell.school)}</a>
          </p>
          <ul className="guide-classes" aria-label={t('Bu büyüyü öğrenebilen sınıflar')}>
            {spell.classes.map((id) => (
              <li key={id}>
                <a href={guideHref(['spells'], { class: id })}>{termName(id)}</a>
              </li>
            ))}
          </ul>
        </div>
      </header>
      <Facts facts={facts} />
      <p className="guide-text">{texts ? <RuleText text={texts[spell.index] ?? ''} /> : t('Yükleniyor…')}</p>
      <Power spell={spell} />
      <p className="notice">
        {spell.supported
          ? t('Bu büyünün zarlarını ve etkisini oyunun kural motoru uygular.')
          : t('Bu büyünün sonucunu kural motoru hesaplamaz. Hikayede kullanabilirsin, etkisini GM anlatır.')}
      </p>
    </article>
  );
}

function Power({ spell }: { spell: GuideSpell }) {
  const rows = powerRows(spell);
  if (rows.length === 0) return null;
  return (
    <div className="guide-power">
      <table>
        <thead>
          <tr>
            <th scope="col">{spell.level === 0 ? t('Karakter seviyesi') : t('Büyü Hanesi seviyesi')}</th>
            <th scope="col">{spell.healing ? t('İyileştirme') : t('Hasar')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ level, dice }) => (
            <tr key={level}>
              <td>{level}</td>
              <td>{dice}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
