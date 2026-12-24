import { useEffect, useState } from 'react';
import { moveText, type MoveText } from './moveTexts.ts';

/** The rule text of a move, a spell or an item; null until it is here, and when there is none. */
export function useMoveText(of: MoveText | undefined): string | null {
  const { table, key } = of ?? {};
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let wanted = true;
    setText(null);
    if (!table || key === undefined) return;
    // Whoever asks has more to show than the text, so without it they carry on.
    moveText({ table, key }).then((found) => wanted && setText(found), () => {});
    return () => {
      wanted = false;
    };
  }, [table, key]);
  return text;
}
