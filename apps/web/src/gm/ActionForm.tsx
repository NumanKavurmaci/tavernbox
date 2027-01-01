import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { t } from '../i18n.ts';
import { abilityFullName, termName } from '../labels.ts';
import type { GmDesk, GmResult, PartyMember } from '../model.ts';
import { ACTION_NAMES, FIELD_NAMES, HIDDEN_FIELDS, OLD_FIELDS, RARE_FIELDS, VALUE_NAMES } from './names.ts';
import { MapField } from './MapField.tsx';
import type { ScenarioNotes } from './scenario.ts';

/** A field of an action as the server's JSON Schema describes it. */
interface Schema {
  type?: string;
  enum?: readonly string[];
  properties?: Record<string, Schema>;
  required?: readonly string[];
  items?: Schema;
  minimum?: number;
  maximum?: number;
  maxLength?: number;
  maxItems?: number;
}

type Values = Record<string, unknown>;

/** What the choices of a field come from, where the game knows them better than a text box would. */
export interface Known {
  party: readonly PartyMember[];
  notes: ScenarioNotes | null;
  finds: ReadonlyArray<{ id: string; what: string }>;
  /** Whoever is in the fight that is going on. */
  combatants: ReadonlyArray<{ id: string; name: string }>;
  /** Every monster of the game, and what a fight may be worth for this party. */
  monsters: ReadonlyArray<{ index: string; name: string; cr: number; xp: number; type: string }>;
  budget: { low: number; moderate: number; high: number } | null;
  /** The scenario's places and those the GM recorded. */
  places: ReadonlyArray<{ id: string; name: string }>;
}

/** A Challenge Rating as the books print it. */
const crText = (cr: number): string => (cr === 0.125 ? '1/8' : cr === 0.25 ? '1/4' : cr === 0.5 ? '1/2' : String(cr));

/** What the monsters chosen so far are worth, next to what this party can take. */
function FightWorth({ rows, known }: { rows: Values[]; known: Known }) {
  const xp = rows.reduce((sum, row) => sum + (known.monsters.find((monster) => monster.index === row.monster)?.xp ?? 0) * (typeof row.count === 'number' ? row.count : 1), 0);
  const budget = known.budget;
  if (xp === 0 || !budget) return null;
  const level = xp > budget.high ? t('partinin taşıyabileceğinden fazla') : xp > budget.moderate ? t('zor') : xp > budget.low ? t('orta') : t('kolay');
  return (
    <p className={`hint${xp > budget.high ? ' gm-over' : ''}`} role="status">
      {t('Toplam {xp} XP: {level}. Bu parti için kolay {low}, orta {moderate}, zor {high} XP’ye kadar.', { xp, level, low: budget.low, moderate: budget.moderate, high: budget.high })}
    </p>
  );
}

/** A whole number without a limit of its own comes with those of JavaScript. */
const bounded = (limit: number | undefined): limit is number => limit !== undefined && Math.abs(limit) < Number.MAX_SAFE_INTEGER;
const outOfRange = ({ type, minimum, maximum }: Schema, value: unknown): boolean =>
  typeof value === 'number' && ((bounded(minimum) && value < minimum) || (bounded(maximum) && value > maximum) || (type === 'integer' && !Number.isInteger(value)));
function limitText({ minimum, maximum }: Schema): string {
  if (bounded(minimum) && bounded(maximum)) return t('{minimum} ile {maximum} arasında bir tam sayı yaz.', { minimum, maximum });
  if (bounded(maximum)) return t('En çok {maximum} olabilir.', { maximum });
  return bounded(minimum) ? t('En az {minimum} olabilir.', { minimum }) : t('Bir tam sayı yaz.');
}

const DCS = [5, 10, 15, 20, 25];

const nameOf = (key: string): string => FIELD_NAMES[key] ?? key.replaceAll('_', ' ');
/** A value without a name of its own is a term of the rules, called what the players' sheets call it. */
const valueName = (value: string, key = ''): string => VALUE_NAMES[`${key}:${value}`] ?? VALUE_NAMES[value] ?? (key === 'ability' ? abilityFullName(value) : termName(value));

/** The choices of a field that names something of the game, by the field's key. */
function choicesFor(key: string, known: Known): Array<{ id: string; name: string }> | null {
  const named = (list: ReadonlyArray<{ id: string; name: string }> | undefined) => (list && list.length > 0 ? list.map(({ id, name }) => ({ id, name })) : null);
  if (key === 'character' || key === 'from' || key === 'versus') return named(known.party);
  if (key === 'combatant') return named(known.combatants);
  if (key === 'targets') return named(known.combatants.length > 0 ? known.combatants : known.party);
  if (key === 'encounter') return named(known.notes?.encounters);
  if (key === 'location') return named(known.notes?.locations);
  // Where somebody of the GM's own is.
  if (key === 'at') return named(known.places);
  if (key === 'clock') return named(known.notes?.clocks);
  if (key === 'flag') return named(known.notes?.flags.map((flag) => ({ id: flag.id, name: flag.description })));
  if (key === 'reward') return named(known.notes?.rewards.map((reward) => ({ id: reward.id, name: reward.description })));
  if (key === 'find') return named(known.finds.map((find) => ({ id: find.id, name: find.what })));
  return null;
}

/** Leaves out what was not filled in, so that an optional field the GM did not touch is not sent at all. */
function filled(value: unknown): unknown {
  if (value === '' || value === undefined || value === null) return undefined;
  if (Array.isArray(value)) {
    const rows = value.map(filled).filter((row) => row !== undefined);
    return rows.length > 0 ? rows : undefined;
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value).flatMap(([key, inner]) => {
      const kept = filled(inner);
      return kept === undefined ? [] : [[key, kept] as const];
    });
    return entries.length > 0 ? Object.fromEntries(entries) : undefined;
  }
  return value;
}

/** The game knows its items and monsters by an index such as "potion-of-healing": a GM who typed the name as it is printed means that. */
const INDEXED = new Set(['index', 'monster']);
function named(value: unknown, key?: string): unknown {
  if (typeof value === 'string') return key !== undefined && INDEXED.has(key) ? value.trim().toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9+]+/g, '-').replace(/^-|-$/g, '') : value;
  if (Array.isArray(value)) return value.map((row) => named(row, key));
  if (value !== null && typeof value === 'object') {
    const row = Object.fromEntries(Object.entries(value).map(([inner, held]) => [inner, named(held, inner)]));
    // An item named without a number is one of it.
    return typeof row.index === 'string' && row.count === undefined ? { ...row, count: 1 } : row;
  }
  return value;
}

const CRS = [0, 0.125, 0.25, 0.5, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 30];
const capital = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

/** Hundreds of monsters: typed and found, or narrowed to a type and a range of Challenge Ratings and picked. What is sent is the index the game knows one by. */
function MonsterField({ label, value, known, onChange }: { label: string; value: unknown; known: Known; onChange: (next: unknown) => void }) {
  const [type, setType] = useState('');
  const [low, setLow] = useState('');
  const [high, setHigh] = useState('');
  const types = useMemo(() => [...new Set(known.monsters.map((monster) => monster.type))].sort(), [known.monsters]);
  const narrowed = type !== '' || low !== '' || high !== '';
  const fitting = known.monsters.filter((monster) => (type === '' || monster.type === type) && (low === '' || monster.cr >= Number(low)) && (high === '' || monster.cr <= Number(high)));
  const picked = typeof value === 'string' ? value : '';
  // One picked before the list was narrowed is still picked, and is seen to be.
  const kept = known.monsters.find((monster) => monster.index === picked && !fitting.includes(monster));
  const lineOf = (monster: Known['monsters'][number]) => `${monster.name} · CR ${crText(monster.cr)} · ${monster.xp} XP`;
  const ratings = CRS.map((cr) => (
    <option key={cr} value={cr}>
      {crText(cr)}
    </option>
  ));
  return (
    <div className="gm-monster">
      <div className="gm-sieve" role="group" aria-label={t('Canavarları süz')}>
        <label className="gm-field">
          <span>{t('Yaratık türü')}</span>
          <select value={type} onChange={(event) => setType(event.target.value)}>
            <option value="">{t('Hepsi')}</option>
            {types.map((one) => (
              <option key={one} value={one} lang="en">
                {capital(one)}
              </option>
            ))}
          </select>
        </label>
        <label className="gm-field">
          <span>{t('En az CR')}</span>
          <select value={low} onChange={(event) => setLow(event.target.value)}>
            <option value="">-</option>
            {ratings}
          </select>
        </label>
        <label className="gm-field">
          <span>{t('En çok CR')}</span>
          <select value={high} onChange={(event) => setHigh(event.target.value)}>
            <option value="">-</option>
            {ratings}
          </select>
        </label>
      </div>
      {narrowed ? (
        <label className="gm-field">
          <span>{t('{label}: {count} sonuç', { label, count: fitting.length })}</span>
          <select value={kept || fitting.some((monster) => monster.index === picked) ? picked : ''} onChange={(event) => onChange(event.target.value)}>
            <option value="">{fitting.length > 0 ? t('Seç') : t('Uyan canavar yok')}</option>
            {[...(kept ? [kept] : []), ...fitting].map((monster) => (
              <option key={monster.index} value={monster.index}>
                {lineOf(monster)}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <label className="gm-field">
          <span>{label}</span>
          <input list="gm-monsters" value={picked} placeholder={t('Adını yaz')} onChange={(event) => onChange(event.target.value)} />
          <datalist id="gm-monsters">
            {known.monsters.map((monster) => (
              <option key={monster.index} value={monster.index}>
                {lineOf(monster)}
              </option>
            ))}
          </datalist>
        </label>
      )}
    </div>
  );
}

function Field({ name, schema, value, known, needed = false, onChange }: { name: string; schema: Schema; value: unknown; known: Known; /** The action does not go through without it. */ needed?: boolean; onChange: (next: unknown) => void }) {
  const label = nameOf(name);
  const choices = schema.enum ? schema.enum.map((id) => ({ id, name: valueName(id, name) })) : schema.type === 'string' ? choicesFor(name, known) : null;
  let input: ReactNode;
  if (schema.type === 'object') {
    const inner = (value ?? {}) as Values;
    return (
      <fieldset className="gm-fieldset">
        <legend>{label}</legend>
        {Object.entries(schema.properties ?? {}).map(([key, field]) => (
          <Field key={key} name={key} schema={field} value={inner[key]} known={known} onChange={(next) => onChange({ ...inner, [key]: next })} />
        ))}
      </fieldset>
    );
  }
  if (schema.type === 'array' && schema.items?.type === 'object') {
    const rows = ((value as Values[] | undefined) ?? [{}]) as Values[];
    const most = schema.maxItems ?? 8;
    return (
      <fieldset className="gm-fieldset">
        <legend>{label}</legend>
        {rows.map((row, index) => (
          <div key={index} className="gm-row">
            {Object.entries(schema.items!.properties ?? {}).filter(([key]) => !HIDDEN_FIELDS.has(key)).map(([key, field]) => (
              <Field key={key} name={key} schema={field} value={row[key]} known={known} onChange={(next) => onChange(rows.map((other, at) => (at === index ? { ...other, [key]: next } : other)))} />
            ))}
          </div>
        ))}
        {name === 'monsters' && <FightWorth rows={rows} known={known} />}
        {rows.length < most && (
          <button type="button" className="ghost small" onClick={() => onChange([...rows, {}])}>
            {t('Satır ekle')}
          </button>
        )}
      </fieldset>
    );
  }
  if (schema.type === 'array') {
    // A few things picked out of a list, such as the conditions a save is against.
    const picked = (value as string[] | undefined) ?? [];
    input = (
      <span className="cc-chips">
        {(schema.items?.enum?.map((id) => ({ id, name: valueName(id) })) ?? choicesFor(name, known) ?? []).map(({ id, name: said }) => (
          <button key={id} type="button" className={`cc-chip${picked.includes(id) ? ' picked' : ''}`} aria-pressed={picked.includes(id)} onClick={() => onChange(picked.includes(id) ? picked.filter((other) => other !== id) : [...picked, id])}>
            {said}
          </button>
        ))}
      </span>
    );
  } else if (schema.type === 'boolean') {
    return (
      <label className="gm-check">
        <input type="checkbox" checked={value === true} onChange={(event) => onChange(event.target.checked ? true : undefined)} />
        {label}
      </label>
    );
  } else if (name === 'map') {
    return <MapField label={label} value={value} onChange={onChange} />;
  } else if (name === 'monster' && known.monsters.length > 0) {
    return <MonsterField label={label} value={value} known={known} onChange={onChange} />;
  } else if (choices) {
    input = (
      <select value={typeof value === 'string' ? value : ''} onChange={(event) => onChange(event.target.value)}>
        <option value="">{t('Seç')}</option>
        {choices.map((choice) => (
          <option key={choice.id} value={choice.id}>
            {choice.name}
          </option>
        ))}
      </select>
    );
  } else if (schema.type === 'integer' || schema.type === 'number') {
    input = (
      <>
        <input type="number" inputMode={schema.type === 'number' ? 'decimal' : 'numeric'} step={schema.type === 'number' ? 0.1 : 1} min={schema.minimum} max={schema.maximum} aria-invalid={outOfRange(schema, value)} value={typeof value === 'number' ? value : ''} onChange={(event) => onChange(event.target.value === '' ? undefined : Number(event.target.value))} />
        {outOfRange(schema, value) && <small className="gm-limit">{limitText(schema)}</small>}
        {schema.type === 'number' && <small className="gm-limit">{t('Virgülden sonrası gümüştür: 2,3 = 2 GP 3 SP.')}</small>}
        {name === 'dc' && (
          <span className="gm-presets">
            {DCS.map((dc) => (
              <button key={dc} type="button" className={`cc-chip${value === dc ? ' picked' : ''}`} onClick={() => onChange(dc)}>
                {dc}
              </button>
            ))}
          </span>
        )}
      </>
    );
  } else {
    input = <input type="text" maxLength={schema.maxLength} value={typeof value === 'string' ? value : ''} onChange={(event) => onChange(event.target.value)} />;
  }
  return (
    <label className="gm-field">
      <span className={needed ? 'gm-needed' : undefined}>{label}</span>
      {input}
    </label>
  );
}

/**
 * One of the Game Master's actions as a form, drawn from the fields the server says it takes. What the game only
 * warns about comes back with the question whether to go through with it.
 */
export function ActionForm(props: { gm: GmDesk; name: string; known: Known; /** Fields filled in by where the form was opened from. */ preset?: Values; onDone?: (result: GmResult) => void; onClose?: () => void }) {
  const { gm, name, known, preset = {}, onDone, onClose } = props;
  const schema = gm.forms.find((form) => form.name === name)?.fields as Schema | undefined;
  const [values, setValues] = useState<Values>(preset);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<GmResult | null>(null);
  // A long form ends below the edge of the screen, and so does what came of it.
  const answer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    answer.current?.scrollIntoView({ block: 'center' });
  }, [result]);
  if (!schema) return <p className="hint">{t('Bu işlem şu an yok.')}</p>;

  const run = async (force = false) => {
    const args = named((filled(values) ?? {}) as Values) as Values;
    const missing = (schema.required ?? []).filter((key) => args[key] === undefined && !HIDDEN_FIELDS.has(key));
    // Said here and in the GM's own words: the server would answer with the name of the field in its schema.
    if (missing.length > 0) return setResult({ ok: false, text: t('Şu alanlar boş kalamaz: {fields}.', { fields: missing.map(nameOf).join(', ') }) });
    // The field says it as well, but it can be out of sight. The browser would say it in its own language.
    const wrong = Object.entries(schema.properties ?? {}).find(([key, field]) => outOfRange(field, args[key]));
    if (wrong) return setResult({ ok: false, text: `${nameOf(wrong[0])}: ${limitText(wrong[1])}` });
    setBusy(true);
    // What the last try said no longer holds while this one is on its way.
    setResult(null);
    const told = await gm.act(name, args, force);
    setBusy(false);
    setResult(told);
    if (told.ok) onDone?.(told);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run();
  };

  const rare = RARE_FIELDS[name];
  const fields = Object.entries(schema.properties ?? {}).filter(([key]) => !HIDDEN_FIELDS.has(key) && !OLD_FIELDS[name]?.has(key));
  const draw = ([key, field]: [string, Schema]) => (
    <Field
      key={key}
      name={key}
      schema={field}
      value={values[key]}
      known={known}
      needed={schema.required?.includes(key) === true}
      onChange={(next) => {
        // The players see that the GM is at something, as they do while a story is typed.
        gm.typing();
        setValues((now) => ({ ...now, [key]: next }));
        // What was wrong with the last try is being put right.
        setResult((now) => (now?.ok === false ? null : now));
      }}
    />
  );

  return (
    <form className="gm-form" noValidate onSubmit={submit}>
      <h3>{ACTION_NAMES[name] ?? name}</h3>
      {fields.filter(([key]) => !rare?.has(key)).map(draw)}
      {rare && fields.some(([key]) => rare.has(key)) && (
        <details className="gm-more" open={Object.keys(preset).some((key) => rare.has(key))}>
          <summary>{t('Gelişmiş')}</summary>
          <div className="gm-form">{fields.filter(([key]) => rare.has(key)).map(draw)}</div>
        </details>
      )}
      {result && (
        <div ref={answer} className={`notice${result.ok ? '' : ' notice-warn'}`} role="status">
          {result.text.split('\n').map((line, index) => (
            <p key={index}>{line}</p>
          ))}
          {result.detail && (
            <details className="gm-detail">
              <summary>{t('Ayrıntı')}</summary>
              <p lang="en">{result.detail}</p>
            </details>
          )}
        </div>
      )}
      <div className="gm-form-foot">
        {onClose && (
          <button type="button" className="ghost" onClick={onClose}>
            {t('Kapat')}
          </button>
        )}
        {result?.warning && (
          <button type="button" className="ghost" disabled={busy} onClick={() => void run(true)}>
            {t('Yine de yap')}
          </button>
        )}
        <button type="submit" disabled={busy}>
          {busy ? t('Bekleniyor…') : t('Uygula')}
        </button>
      </div>
    </form>
  );
}
