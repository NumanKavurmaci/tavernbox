import { createContext, useContext } from 'react';
import type { WordKind } from '../keywords.ts';
import { useMoveTip } from '../battle/MoveTip.tsx';
import type { MoveText } from '../battle/moveTexts.ts';
import { useMoveText } from '../battle/useMoveText.ts';

/** The newest piece of the log: only its words are stops for the Tab key, or the way from the log to the action box would grow with the story. */
export const Newest = createContext(false);

/** A name in the fight log. Where the rule data says what it does, a mouse, a tap or the keyboard opens that. */
export function Term({ name, kind }: { name: string; kind: WordKind }) {
  const from: MoveText = { table: 'term', key: name };
  const text = useMoveText(from);
  const newest = useContext(Newest);
  const { about, note } = useMoveTip({ tap: true });
  if (!text) return <span className={`word-${kind}`}>{name}</span>;
  return (
    <>
      <button type="button" tabIndex={newest ? 0 : -1} className={`term word-${kind}`} aria-description={text} {...about({ name, text: from })}>
        {name}
      </button>
      {note}
    </>
  );
}
