import { Icon } from '../components/Icon.tsx';
import { featureIcon } from '../featureIcons.ts';
import { t } from '../i18n.ts';
import type { IconName } from '../iconPaths.ts';
import type { GuideFeature, GuideLevel } from './api.ts';
import { useTexts } from './texts.ts';
import { levelName } from './words.ts';

/** "Hunter's Prey" to "hunters-prey": the icons go by the name, without the class the index starts with. */
export const featureKey = (name: string): string => name.toLowerCase().replace(/['\u2019]/g, '').replace(/[^a-z0-9]+/g, '-');

/** Features with their icons and texts, to read one after the other. */
export function FeatureList({ features }: { features: readonly (GuideFeature & { icon: IconName; text: string | undefined })[] }) {
  return (
    <ul className="guide-features">
      {features.map(({ index, name, icon, text }) => (
        <li key={index}>
          <span className="guide-feature-art">
            <Icon name={icon} />
          </span>
          <div>
            <h4>{name}</h4>
            <p>{text ?? t('Yükleniyor…')}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** What a level says about a choice the rules text describes for the whole class, or for levels past the game's. */
function choiceText({ index }: GuideFeature, first: boolean): string | null {
  if (index.endsWith('-ability-score-improvement')) return t('Ability Score Improvement’ı ya da koşullarını karşıladığın başka bir marifeti seçersin.');
  if (index.endsWith('-subclass')) return first ? t('Alt sınıfını seçersin, ilk özellikleri hemen gelir.') : t('Alt sınıfın yeni bir özellik verir.');
  return null;
}

/** Features under the level that brings them. `subclass` is the icon for the choice of a subclass. */
export function Features({ levels, subclass }: { levels: readonly GuideLevel[]; subclass: IconName }) {
  const texts = useTexts('features');
  const chosen = levels.find(({ features }) => features.some(({ index }) => index.endsWith('-subclass')))?.level;
  return levels.map(
    ({ level, features }) =>
      features.length > 0 && (
        <section key={level} className="guide-level">
          <h3>{levelName(level)}</h3>
          <FeatureList
            features={features.map((feature) => ({
              ...feature,
              icon: feature.index.endsWith('-subclass') ? subclass : featureIcon(featureKey(feature.name)),
              text: choiceText(feature, level === chosen) ?? texts?.[feature.index],
            }))}
          />
        </section>
      ),
  );
}
