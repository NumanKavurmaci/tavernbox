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

/** The time of day in the story, and how long the party has to wait for its next Long Rest. */
export function StoryTime({ time }: { time: TimeView }) {
  const { name, icon } = PARTS[time.part];
  return (
    <p className="story-time">
      <Icon name={icon} />
      <span className="story-time-now">
        {t('{day}. gün, {part}', { day: time.day, part: name })} · {hourText(time)}
      </span>
      {time.longRestIn !== undefined && <span className="story-time-rest">{t('Uzun Dinlenmeye {wait}', { wait: waitText(time.longRestIn) })}</span>}
    </p>
  );
}
