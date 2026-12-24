import { featureIcon } from '../featureIcons.ts';
import { termName } from '../labels.ts';
import { Icon } from './Icon.tsx';
import { RuleText } from './RuleText.tsx';

/** Features, traits or feats with their pictures and what each one does. */
export function FeatureList({ features, text }: { features: readonly string[]; text: (feature: string) => string | null | undefined }) {
  return (
    <dl className="feature-list">
      {features.map((feature) => (
        <div key={feature}>
          <Icon name={featureIcon(feature)} />
          <dt>{termName(feature)}</dt>
          <dd>
            <RuleText text={text(feature) ?? ''} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** The same as a compact row of names. */
export function FeatureTags({ features }: { features: readonly string[] }) {
  return (
    <ul className="feature-tags">
      {features.map((feature) => (
        <li key={feature}>
          <Icon name={featureIcon(feature)} />
          {termName(feature)}
        </li>
      ))}
    </ul>
  );
}
