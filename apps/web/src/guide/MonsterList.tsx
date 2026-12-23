import { monsterIcon } from '../battle/monsterIcons.ts';
import { t } from '../i18n.ts';
import { termName } from '../labels.ts';
import type { GuideMonster } from './api.ts';
import { Entries, Entry } from './Entries.tsx';
import { Pick } from './Pick.tsx';
import { guideHref } from './route.ts';
import { nameHas } from './spells.ts';
import { useTexts } from './texts.ts';
import { sizeText } from './words.ts';

/** "swarm of tiny beasts" counts as a beast. */
const typeOf = ({ type }: GuideMonster): string => /^swarm of tiny (\w+?)s?$/.exec(type)?.[1] ?? type;

export function MonsterList({ monsters, search, filter, open }: { monsters: readonly GuideMonster[]; search: URLSearchParams; filter: (href: string) => void; open: string | undefined }) {
  const texts = useTexts('monsters');
  const typed = search.get('q') ?? '';
  const type = search.get('type') ?? '';
  const change = (next: { q?: string; type?: string }) => {
    const { q, type: picked } = { q: typed, type, ...next };
    filter(guideHref(['monsters'], { ...(q && { q }), ...(picked && { type: picked }) }));
  };
  const types = [...new Set(monsters.map(typeOf))].sort();
  const found = monsters.filter((monster) => nameHas(monster.name, typed) && (!type || typeOf(monster) === type));
  return (
    <>
      <h1>Monsters</h1>
      <p>{t('Senaryolarda karşına çıkabilecek yaratıklar. Güçlerini oynarken öğreneceksin.')}</p>
      <div className="guide-filters">
        <input type="search" value={typed} placeholder={t('Yaratık adı')} aria-label={t('Yaratık adı')} onChange={(event) => change({ q: event.target.value })} />
        <Pick label={t('Tür')} value={type} onChange={(picked) => change({ type: picked })} options={types.map((id) => [id, termName(id)])} />
      </div>
      <p className="hint guide-count" aria-live="polite">
        {t('{n} yaratık', { n: found.length })}
      </p>
      <Entries open={open}>
        {found.map((monster) => (
          <Entry
            key={monster.index}
            id={monster.index}
            open={open}
            art={
              <span className="guide-emblem">
                <svg className="icon" viewBox="0 0 512 512" aria-hidden="true" focusable="false">
                  <path d={monsterIcon(monster.index)} fill="currentColor" />
                </svg>
              </span>
            }
            name={monster.name}
            kind={`${sizeText(monster.size)} ${termName(typeOf(monster))}`}
            text={texts?.[monster.index]}
          />
        ))}
      </Entries>
    </>
  );
}
