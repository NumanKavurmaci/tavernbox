import { useEffect, useState } from 'react';
import { currentLanguage, t } from '../i18n.ts';
import { termName } from '../labels.ts';
import type { GuideSpell } from './api.ts';
import { guideHref } from './route.ts';
import { SpellArt } from './SpellArt.tsx';
import { powerRows } from './spells.ts';
import { areaText, castingTimeText, componentsText, durationText, levelName, rangeText, rollText } from './words.ts';

/** The rule texts are a large file, so they come with the first spell somebody opens. */
const loadTexts = async (): Promise<Readonly<Record<string, string>>> =>
  (await (currentLanguage() === 'en' ? import('@dnd/srd-data/en/spells.json') : import('@dnd/srd-data/tr/spells.json'))).default;

function useSpellText(index: string): string | null {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    void loadTexts().then((texts) => current && setText(texts[index] ?? ''));
    return () => {
      current = false;
    };
  }, [index]);
  return text;
}

export function SpellPage({ spell }: { spell: GuideSpell }) {
  const text = useSpellText(spell.index);
  const facts: [string, string | null | undefined | false][] = [
    [t('Yapma süresi'), castingTimeText(spell.castingTime)],
    [t('Menzil'), rangeText(spell.range)],
    [t('Alan'), spell.area && areaText(spell.area)],
    [t('Süre'), durationText(spell)],
    [t('Bileşenler'), componentsText(spell)],
    [t('Zar'), rollText(spell)],
    [t('Hasar türü'), spell.damage?.type && termName(spell.damage.type)],
    ['Ritual', spell.ritual && t('Evet, savaş dışında slot harcamaz')],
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
          <ul className="guide-classes" aria-label={t('Bu büyüyü öğrenebilen class’lar')}>
            {spell.classes.map((id) => (
              <li key={id}>
                <a href={guideHref(['spells'], { class: id })}>{termName(id)}</a>
              </li>
            ))}
          </ul>
        </div>
      </header>
      <dl className="guide-facts">
        {facts.map(
          ([name, value]) =>
            value && (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{value}</dd>
              </div>
            ),
        )}
      </dl>
      <p className="guide-text">{text ?? t('Yükleniyor…')}</p>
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
            <th scope="col">{spell.level === 0 ? t('Karakter seviyesi') : t('Spell slot seviyesi')}</th>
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
