import type { ReactNode } from 'react';
import type { IconName } from '../iconPaths.ts';
import { Icon } from './Icon.tsx';

export interface Option {
  id: string;
  name: string;
  icon?: IconName;
  /** A short fact beside the name, such as the ability a skill uses. */
  note?: string | null;
  description?: string | null;
  disabled?: boolean;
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
  const full = max !== undefined && max > 1 && value.length >= max;
  const toggle = (id: string) => {
    if (value.includes(id)) return onChange(value.filter((other) => other !== id));
    onChange(max === 1 ? [id] : [...value, id]);
  };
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

/** Cards for one choice among a few, each with room for an explanation. */
export function Cards(props: {
  options: readonly (Omit<Option, 'name'> & { name?: string; facts?: readonly string[]; details?: ReactNode })[];
  value: string | undefined;
  onChange: (id: string) => void;
  wide?: boolean;
}) {
  // Four or three to a row on a wide screen, whichever leaves the last row fuller.
  const columns = props.options.length % 4 === 0 ? 4 : 3;
  return (
    <div className={`cc-cards${props.wide ? ` cc-cards-wide cc-cards-${columns}` : ''}`}>
      {props.options.map((option) => (
        <button
          key={option.id}
          type="button"
          className={`cc-card${props.value === option.id ? ' picked' : ''}`}
          aria-pressed={props.value === option.id}
          disabled={option.disabled}
          // A change clears what hangs on the pick, so pressing the picked card again is no change.
          onClick={() => option.id !== props.value && props.onChange(option.id)}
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
          {option.description && <span className="cc-desc">{option.description}</span>}
        </button>
      ))}
    </div>
  );
}
