import { coinsText } from '@dnd/shared';
import { useEffect, useEffectEvent } from 'react';
import { shareOf } from '../coins.ts';
import { t, tx } from '../i18n.ts';
import { itemIcon, magicIcon } from '../itemIcons.ts';
import type { GameView } from '../model.ts';
import { playSound } from '../sound.ts';
import { useLoot, type Loot } from '../useLoot.ts';
import { Icon } from './Icon.tsx';

/** Time to read a name, and a little more for each thing. */
const lasts = ({ items }: Loot): number => Math.min(10000, 4500 + items.length * 800);
/** A longer list goes on in the bag. */
const ROWS = 5;

/** Says for a moment what someone got. How a fight ended is read first. */
export function LootCards({ game }: { game: GameView }) {
  const { loot, dismiss, clear } = useLoot(game);
  // What came before the fight is old news once it breaks out.
  const fighting = game.combat !== null;
  useEffect(() => {
    if (fighting) clear();
  }, [fighting, clear]);
  const me = game.party.find((member) => member.isMe);
  const others = game.party.filter((member) => !member.dead && member.id !== me?.id).length;
  const share = me && game.giveGold && !fighting && others > 0 ? (gp: number) => game.giveGold?.(me.id, null, gp) : undefined;
  const waits = Boolean(game.fightOver || game.fightOpening || game.liveCheck);
  return (
    <div className="loot" role="status">
      {!waits && loot.map((one) => <LootCard key={one.key} loot={one} onDone={dismiss} silver={game.settings?.current.silver ?? false} {...(one.mine && !one.passed && share ? { others, onShare: share } : {})} />)}
    </div>
  );
}

function LootCard({ loot, onDone, silver, others = 0, onShare }: { loot: Loot; /** The table counts Silver Pieces. */ silver: boolean; onDone: (key: string) => void; /** The friends a share goes to. */ others?: number; onShare?: (gp: number) => void }) {
  const { key, who, mine, passed, gp, items } = loot;
  const sum = silver ? gp : Math.floor(gp);
  const each = shareOf(sum, others + 1, silver);
  const shares = onShare !== undefined && each > 0;
  const appear = useEffectEvent(() => {
    // What a friend hands over has a sound of its own.
    if (!passed) playSound('loot');
    // A choice takes longer to make than a line to read.
    return setTimeout(() => onDone(key), shares ? 12000 : lasts(loot));
  });
  useEffect(() => {
    const timer = appear();
    return () => clearTimeout(timer);
  }, [key]);
  const hidden = items.length - ROWS;
  const card = (
    <button type="button" className={`loot-card${mine ? ' loot-mine' : ''}`} onClick={() => onDone(key)} title={t('Kapat')}>
      <span className="loot-who">{tx('{who} aldı', { who: <strong>{who}</strong> })}</span>
      {gp > 0 && (
        <span className="loot-row">
          <Icon name="two-coins" />
          {coinsText(gp)}
        </span>
      )}
      {items.slice(0, ROWS).map((item) => (
        <span key={item.key} className={`loot-row${item.magic ? ' loot-magic' : ''}`}>
          <Icon name={item.magic ? magicIcon(item.index, item.magic) : itemIcon(item.index)} />
          {item.count > 1 && `${item.count} × `}
          {item.name}
        </span>
      ))}
      {hidden > 0 && <span className="loot-row">{t('ve {count} eşya daha', { count: hidden })}</span>}
    </button>
  );
  if (!shares) return card;
  return (
    <div className="loot-shared">
      {card}
      <button
        type="button"
        className="small"
        onClick={() => {
          onShare(sum);
          onDone(key);
        }}
      >
        {t('Eşit paylaş: herkese {each}', { each: coinsText(each) })}
      </button>
    </div>
  );
}
