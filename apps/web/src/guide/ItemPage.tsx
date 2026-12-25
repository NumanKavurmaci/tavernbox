import { t } from '../i18n.ts';
import { abilityFullName, rarityName, termName } from '../labels.ts';
import type { GuideItem, GuideSpell } from './api.ts';
import { Facts, type Fact } from './Facts.tsx';
import { ItemArt } from './ItemArt.tsx';
import { KINDS } from './items.ts';
import { guideHref } from './route.ts';
import { SpellCard } from './SpellCard.tsx';
import { useTexts } from './texts.ts';
import { armorClassText, attunementText, priceText, trainingText } from './words.ts';

export function ItemPage({ item, spells }: { item: GuideItem; spells: readonly GuideSpell[] }) {
  const texts = useTexts('items');
  const { weapon, armor, base, contents = [], casts = [] } = item;
  const facts: Fact[] = [
    [t('Hasar'), weapon && `${weapon.damageDice} ${termName(weapon.damageType)}${weapon.versatileDice ? ` (${t('iki elle {dice}', { dice: weapon.versatileDice })})` : ''}`],
    [t('Büyü bonusu'), weapon?.bonus !== undefined && t('+{n} saldırı ve hasar', { n: weapon.bonus })],
    [t('Silah türü'), weapon && `${trainingText(weapon.category)} ${weapon.ranged ? t('menzilli') : t('yakın dövüş')}`],
    [t('Menzil'), weapon?.range && `${weapon.range.normal}/${weapon.range.long} ft`],
    [t('Zırh Sınıfı'), armor && armorClassText(armor)],
    [t('Zırh türü'), armor && trainingText(armor.category)],
    [abilityFullName('str'), armor && armor.strMinimum > 0 && t('en az {n}', { n: armor.strMinimum })],
    [termName('stealth'), armor?.stealthDisadvantage && t('Dezavantaj')],
    [t('Nadirlik'), item.magic && (item.rarity ? rarityName(item.rarity) : t('Değişir'))],
    ['Attunement', item.attunement && attunementText(item.attunement)],
    [t('Yük'), item.charges ? String(item.charges) : null],
    [t('Fiyat'), item.costGp !== undefined && priceText(item.costGp)],
    [t('Ağırlık'), item.weight !== undefined && item.weight > 0 && `${item.weight} lb`],
  ];
  const text = texts?.[item.index];
  return (
    <article className="guide-entry">
      <a className="guide-back" href={guideHref(['items'])}>
        {t('Bütün eşyalar')}
      </a>
      <header>
        <ItemArt item={item} className="spell-art-large" />
        <div>
          <h1>{item.name}</h1>
          <p className="guide-kind">
            <a href={guideHref(['items'], { kind: item.kind })}>{KINDS.find(([kind]) => kind === item.kind)?.[1]}</a>
            {base && (
              <>
                {' '}
                <a href={guideHref(['items', base.index])}>{base.name}</a>
              </>
            )}
          </p>
        </div>
      </header>
      {facts.some(([, value]) => value) && <Facts facts={facts} />}
      {(!texts || text) && <p className="guide-text">{texts ? text : t('Yükleniyor…')}</p>}
      {weapon && <WeaponRules weapon={weapon} />}
      {contents.length > 0 && (
        <section>
          <h2>{t('İçindekiler')}</h2>
          <ul className="guide-kits">
            {contents.map(({ index, name, count }) => (
              <li key={index}>
                {count > 1 && `${count} × `}
                <a href={guideHref(['items', index])}>{name}</a>
              </li>
            ))}
          </ul>
        </section>
      )}
      {casts.length > 0 && (
        <section>
          <h2>{t('Bu eşyayla yapılan büyüler')}</h2>
          <div className="guide-cards">
            {spells
              .filter(({ index }) => casts.includes(index))
              .map((spell) => (
                <SpellCard key={spell.index} spell={spell} />
              ))}
          </div>
        </section>
      )}
      <p className="notice">
        {item.supported ? t('Bu eşyanın etkisini oyunun kural motoru uygular.') : t('Bu eşyanın etkisini kural motoru hesaplamaz. Hikayede kullanabilirsin, sonucunu GM anlatır.')}
      </p>
    </article>
  );
}

/** What the words on a weapon mean. */
function WeaponRules({ weapon: { properties, mastery } }: { weapon: NonNullable<GuideItem['weapon']> }) {
  const propertyTexts = useTexts('properties');
  const masteryTexts = useTexts('masteries');
  const rules = [...properties.map((index) => ({ index, kind: t('Silah özelliği'), text: propertyTexts?.[index] })), ...(mastery ? [{ index: mastery, kind: t('Silah Ustalığı'), text: masteryTexts?.[mastery] }] : [])];
  if (rules.length === 0) return null;
  return (
    <section>
      <h2>{t('Silahın özellikleri')}</h2>
      <dl className="guide-rules">
        {rules.map(({ index, kind, text }) => (
          <div key={index}>
            <dt>
              {termName(index)} <small>{kind}</small>
            </dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
