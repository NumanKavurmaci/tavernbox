import { Fragment, useMemo } from 'react';
import { useMoveTip } from '../battle/MoveTip.tsx';
import { paragraphsOf, readRules, type RulePiece } from '../ruleWords.ts';
import { useGlossary } from '../useGlossary.ts';

const lookOf = ({ kind, term }: RulePiece) => (kind === 'damage' ? `rule-damage damage-${term}` : `rule-${kind}`);

/**
 * The text of a rule. Its terms have one colour everywhere; dice, Difficulty Classes and types of
 * damage have their own. A mouse on a term, or a tap, tells what it means. What a higher slot adds
 * stands on a line of its own. `plain`: colours alone, for a text inside a note or a button.
 */
export function RuleText({ text, plain = false }: { text: string; plain?: boolean }) {
  const glossary = useGlossary();
  const paragraphs = useMemo(() => paragraphsOf(text).map((line) => readRules(line, glossary?.read)), [text, glossary]);
  const { about, note } = useMoveTip({ tap: true });

  const word = (piece: RulePiece, index: number) => {
    if (!piece.kind) return <Fragment key={index}>{piece.text}</Fragment>;
    const entry = piece.term && !plain ? glossary?.terms[piece.term] : undefined;
    if (!entry) {
      return (
        <span key={index} className={lookOf(piece)}>
          {piece.text}
        </span>
      );
    }
    const kind = entry.english && entry.english !== entry.name ? <span lang="en">{entry.english}</span> : null;
    return (
      <button key={index} type="button" tabIndex={-1} className={`term ${lookOf(piece)}`} aria-description={entry.text} {...about({ name: entry.name, kind, words: entry.text })}>
        {piece.text}
      </button>
    );
  };

  return (
    <>
      {paragraphs.map((pieces, index) => (
        <span key={index} className="rule-line">
          {pieces.map(word)}
        </span>
      ))}
      {note}
    </>
  );
}
