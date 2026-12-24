import type { TimeView } from '@dnd/shared';
import { t } from '../i18n.ts';
import type { IconName } from '../iconPaths.ts';
import { hourText, waitText } from '../labels.ts';
import { Icon } from './Icon.tsx';

const PARTS: Readonly<Record<TimeView['part'], { name: string; icon: IconName }>> = {
  morning: { name: t('sabah'), icon: 'sunrise' },
  afternoon: { name: t('öğleden sonra'), icon: 'sun' },
  evening: { name: t('akşam'), icon: 'sunset' },
  night: { name: t('gece'), icon: 'moon' },
};

/** What a count of food or fuel looks like when it has run out. */
const left = (count: number): string => (count === 0 ? 'story-supply story-supply-out' : 'story-supply');

/** The time of day in the story, what food and fuel is left where the scenario counts them, and how long the party has to wait for its next Long Rest. */
export function StoryTime({ time, supplies }: { time: TimeView; supplies?: { food: number; fuel: number } | undefined }) {
  const { name, icon } = PARTS[time.part];
  return (
    <p className="story-time">
      <Icon name={icon} />
      <span className="story-time-now">
        {t('{day}. gün, {part}', { day: time.day, part: name })} · {hourText(time)}
      </span>
      {supplies && (
        <span className="story-supplies">
          <span className={left(supplies.food)} title={t('Kalan yiyecek. Her Uzun Dinlenmede bir tane harcanır.')}>
            <Icon name="camp-cooking-pot" />
            {t('Yiyecek')} {supplies.food}
          </span>
          <span className={left(supplies.fuel)} title={t('Kalan yakacak. Her Uzun Dinlenmede bir tane harcanır.')}>
            <Icon name="burning-embers" />
            {t('Yakacak')} {supplies.fuel}
          </span>
        </span>
      )}
      {time.longRestIn !== undefined && <span className="story-time-rest">{t('Uzun Dinlenmeye {wait}', { wait: waitText(time.longRestIn) })}</span>}
    </p>
  );
}
