import { useRef, type ReactNode } from 'react';
import type { IconName } from '../iconPaths.ts';
import { Icon } from './Icon.tsx';
import { RuleText } from './RuleText.tsx';

export interface Option {
  id: string;
  name: string;
  icon?: IconName;
  /** A spell shows its own picture, in the colour of the damage it deals. */
  spell?: { index: string; tone?: string | undefined };
  /** A short fact beside the name, such as the ability a skill uses. */
  note?: string | null;
  description?: string | null;
  disabled?: boolean;
}

/** Picking a few things out of a list. With `max` 1 a new pick replaces the old one. */
export function picking(value: readonly string[], max: number | undefined, onChange: (next: string[]) => void) {
  return {
    full: max !== undefined && max > 1 && value.length >= max,
    toggle: (id: string) => {
      if (value.includes(id)) return onChange(value.filter((other) => other !== id));
      onChange(max === 1 ? [id] : [...value, id]);
    },
  };
}

/** Small toggles for picking a few things out of a list. With `max` 1 a new pick replaces the old one. */
export function Chips(props: {
  options: readonly Option[];
  value: readonly string[];
  max?: number;
  /** Picks made earlier that stay as they are. */
  locked?: readonly string[];
  onChange: (next: string[]) => void;
}) {
  const { options, value, max, locked = [], onChange } = props;
  const { full, toggle } = picking(value, max, onChange);
  return (
    <div className="cc-chips">
      {options.map((option) => {
        const picked = value.includes(option.id);
        return (
          <button
            key={option.id}
            type="button"
            className={`cc-chip${picked ? ' picked' : ''}`}
            aria-pressed={picked}
            disabled={picked ? locked.includes(option.id) : full || option.disabled}
            title={option.description ?? undefined}
            onClick={() => toggle(option.id)}
          >
            {option.name}
            {option.note && <small>{option.note}</small>}
          </button>
        );
      })}
    </div>
  );
}

/**
 * A box to press, with the text about it. The whole box picks, and yet the text is no part of the
 * button: its rule terms can be pressed on their own.
 */
export function Pickable(props: { className: string; picked: boolean; disabled?: boolean | undefined; description?: string | null | undefined; onPick: () => void; children: ReactNode }) {
  const { className, picked, disabled = false, description, onPick, children } = props;
  /** What is pressing: Safari does not say it with the click itself. */
  const pressing = useRef('');
  return (
    <div className={`${className} cc-box${picked ? ' picked' : ''}${disabled ? ' cc-off' : ''}`}>
      <button type="button" className="cc-pick" aria-pressed={picked} disabled={disabled} onClick={onPick}>
        {children}
      </button>
      {description && (
        <p
          className="cc-desc"
          // A mouse reads a term by resting on it, so its click still picks the box; a tap on a term only reads.
          onPointerDown={(event) => (pressing.current = event.pointerType)}
          onClick={(event) => {
            const mouse = pressing.current === 'mouse';
            pressing.current = '';
            if (!disabled && mouse && (event.target as Element).closest('.term')) onPick();
          }}
        >
          <RuleText text={description} />
        </p>
      )}
    </div>
  );
}

/** Cards for one choice among a few, each with room for an explanation. */
export function Cards(props: {
  options: readonly (Omit<Option, 'name'> & { name?: string; facts?: readonly string[]; details?: ReactNode })[];
  value: string | undefined;
  onChange: (id: string) => void;
}) {
  return (
    <div className="cc-cards">
      {props.options.map((option) => (
        <Pickable
          key={option.id}
          className="cc-card"
          picked={props.value === option.id}
          disabled={option.disabled}
          description={option.description}
          // A change clears what hangs on the pick, so pressing the picked card again is no change.
          onPick={() => option.id !== props.value && props.onChange(option.id)}
        >
          {option.name && (
            <span className="cc-card-head">
              {option.icon && <Icon name={option.icon} />}
              <strong>{option.name}</strong>
              {option.note && <small>{option.note}</small>}
            </span>
          )}
          {option.details}
          {option.facts && option.facts.length > 0 && <span className="cc-facts">{option.facts.map((fact) => <span key={fact}>{fact}</span>)}</span>}
        </Pickable>
      ))}
    </div>
  );
}
