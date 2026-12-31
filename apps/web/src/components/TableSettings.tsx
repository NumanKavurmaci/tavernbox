import { DEFAULT_TABLE_SETTINGS, type TableSettings, type TableSettingsView } from '@dnd/shared';
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useMoveTip } from '../battle/MoveTip.tsx';
import { t } from '../i18n.ts';
import { METHOD_NAMES } from '../labels.ts';
import { CATEGORIES, LEGEND, METHODS, RULE_NAMES, chosen, settingsOf, type Choice, type Rule } from '../tableSettings.ts';
import { Cards } from './choices.tsx';
import { Icon } from './Icon.tsx';

const GM_OPTIONS = [
  { id: 'ai', name: t('Yapay zekâ'), description: t('Hikâyeyi yapay zekâ anlatır, herkes oyuncu olur.') },
  { id: 'player', name: t('Bir oyuncu'), description: t('Hikâyeyi sen anlatırsın. Karakter oynamazsın, masaya 4 oyuncu daha oturabilir. Koltuğu sonra başkasına ya da yapay zekâya devredebilirsin.') },
];
const gmTold = (settings: TableSettings, name: string | null | undefined) => (settings.gm === 'player' ? (name ?? t('Bir oyuncu')) : t('Yapay zekâ'));

const EVERY_METHOD = DEFAULT_TABLE_SETTINGS.abilityMethods;

/**
 * What the table decides for itself. Whoever founded the party changes it (`onSave`); the others
 * read the same. Each category has a page of its own, and each answer says which rulebooks it follows.
 */
export function TableSettingsDialog(props: {
  title: string;
  view: TableSettingsView;
  /** A fight is going on, so a change waits for its end. */
  inFight?: boolean;
  /** What the button says; the words of a change to a table there is already, unless told otherwise. */
  action?: string;
  /** Resolves with what went wrong, or with null once it is saved. */
  onSave?: (settings: TableSettings) => Promise<string | null>;
  /** A new table: who its Game Master is, is asked once, here. */
  founding?: boolean;
  /** The player who is the Game Master, where one is. */
  gmName?: string | null;
  /** Handing the Game Master's seat over, for whoever may. */
  seat?: ReactNode;
  /** Leads to this player's own settings, at a table that is being played. */
  tabs?: ReactNode;
  onClose: () => void;
}) {
  const { title, tabs, view, inFight = false, action = t('Kaydet'), founding = false, gmName, seat, onSave, onClose } = props;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => dialogRef.current?.showModal(), []);
  const saved = view.pending ?? view.current;
  const [settings, setSettings] = useState(saved);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [open, setOpen] = useState(CATEGORIES[0]!);
  const set = (change: Partial<TableSettings>) => setSettings((known) => ({ ...known, ...change }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!onSave) return;
    setSaving(true);
    setProblem(null);
    const wrong = await onSave(settings);
    setSaving(false);
    if (wrong === null) onClose();
    else setProblem(wrong);
  };

  return (
    <dialog ref={dialogRef} className="table-settings by-category panel" aria-labelledby={titleId} onCancel={onClose}>
      <form className="table-settings-form" onSubmit={(event) => void submit(event)}>
        <h2 id={titleId}>{title}</h2>
        {tabs}
        <div className="settings-pages">
          <div className="settings-categories" role="group" aria-label={t('Ayar kategorileri')}>
            {CATEGORIES.map((category) => (
              <button key={category.id} type="button" className={`ghost${open === category ? ' armed' : ''}`} aria-pressed={open === category} onClick={() => setOpen(category)}>
                <Icon name={category.icon} />
                {category.name}
              </button>
            ))}
          </div>
          {/* A page of its own for each category: it starts at its top. */}
          <div key={open.id} className="table-settings-body">
            {(view.pending || (inFight && onSave)) && <p className="notice">{t('Savaş sürüyor. Değişiklikler savaş bitince geçerli olacak.')}</p>}
            {!onSave && <p className="cc-hint">{saved.gm === 'player' ? t('Bunları yalnız GM değiştirebilir.') : t('Bunları yalnız partiyi kuran değiştirebilir.')}</p>}
            {open.id === 'story' &&
              (founding ? (
                <Setting title="Game Master">
                  <Cards options={GM_OPTIONS} value={settings.gm} onChange={(id) => set({ gm: id === 'player' ? 'player' : 'ai' })} />
                </Setting>
              ) : (
                <Setting title="Game Master">
                  <strong className="setting-told">{gmTold(saved, gmName)}</strong>
                </Setting>
              ))}
            {settingsOf(open, settings).map((one) =>
              one.key === 'abilityMethods' ? (
                <Setting key={one.key} title={one.title} text={one.text} rule={one.rule} book={one.book}>
                  {onSave ? (
                    <Picks
                      options={EVERY_METHOD.map((method) => ({ id: method, name: METHOD_NAMES[method] }))}
                      picked={settings.abilityMethods}
                      onPick={(id) => {
                        const next = EVERY_METHOD.filter((method) => (method === id) !== settings.abilityMethods.includes(method));
                        if (next.length > 0) set({ abilityMethods: next });
                      }}
                    />
                  ) : (
                    <strong className="setting-told">{saved.abilityMethods.map((method) => METHOD_NAMES[method]).join(', ')}</strong>
                  )}
                </Setting>
              ) : (
                <One key={one.key} choice={one} settings={settings} onChange={onSave ? set : undefined} />
              ),
            )}
            {open.id === 'story' && seat}
          </div>
        </div>
        <p className="rule-legend">
          {LEGEND.map(([rule, text]) => (
            <RuleBadge key={rule} rule={rule} words={text} dot />
          ))}
        </p>
        {problem && (
          <p className="notice notice-warn" role="alert">
            {problem}
          </p>
        )}
        <div className="table-settings-foot">
          <button type="button" className="ghost" onClick={onClose}>
            {onSave ? t('Vazgeç') : t('Kapat')}
          </button>
          {onSave && (
            <button type="submit" disabled={saving}>
              {action}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}

/** Where a rule comes from. A mouse on it, a tap or the keyboard tells what the rulebooks say. */
function RuleBadge({ rule, words, dot = false }: { rule: Rule; words: string; dot?: boolean }) {
  const { about, note } = useMoveTip({ tap: true });
  return (
    <>
      <button type="button" className={`rule-badge rule-from-${rule}`} aria-description={words} {...about({ name: RULE_NAMES[rule], words })}>
        {dot && <i className={`rule-dot rule-from-${rule}`} aria-hidden="true" />}
        {RULE_NAMES[rule]}
      </button>
      {note}
    </>
  );
}

interface PickOption {
  id: string;
  name: string;
  text?: string;
  /** Said on the button only where its neighbours follow other rules. */
  rule?: Rule | undefined;
}

/** The answers to a setting side by side. A mouse resting on one, or a finger held on it, tells what it does before it is picked. */
function Picks({ options, picked, onPick }: { options: readonly PickOption[]; picked: readonly string[]; onPick: (id: string) => void }) {
  const { about, note } = useMoveTip();
  return (
    <div className="cc-chips">
      {options.map(({ id, name, text, rule }) => (
        <button
          key={id}
          type="button"
          className={`cc-chip${picked.includes(id) ? ' picked' : ''}`}
          aria-pressed={picked.includes(id)}
          aria-description={rule && RULE_NAMES[rule]}
          {...(text ? about({ name, words: text, kind: rule && RULE_NAMES[rule] }) : {})}
          onClick={() => onPick(id)}
        >
          {rule && <i className={`rule-dot rule-from-${rule}`} aria-hidden="true" />}
          {name}
        </button>
      ))}
      {note}
    </div>
  );
}

/** A setting with one answer; without `onChange` it is only read. */
function One({ choice, settings, onChange }: { choice: Choice; settings: TableSettings; onChange: ((change: Partial<TableSettings>) => void) | undefined }) {
  const { key, title, book, options } = choice;
  const now = chosen(choice, settings);
  const differ = options.some(({ rule }) => rule !== now.rule);
  return (
    <Setting title={title} text={now.text} rule={now.rule} book={book}>
      {onChange ? (
        <Picks
          options={options.map(({ value, name, text, rule }) => ({ id: String(value), name, text, rule: differ ? rule : undefined }))}
          picked={[String(now.value)]}
          onPick={(id) => onChange({ [key]: options.find(({ value }) => String(value) === id)!.value })}
        />
      ) : (
        <strong className="setting-told">{now.name}</strong>
      )}
    </Setting>
  );
}

function Setting({ title, text, rule, book, children }: { title: string; text?: string; rule?: Rule | undefined; book?: string | null; children: ReactNode }) {
  return (
    <section className="cc-field">
      <div className="setting-head">
        <h3>{title}</h3>
        {rule && book && <RuleBadge rule={rule} words={book} />}
      </div>
      {children}
      {text && <p className="cc-hint">{text}</p>}
    </section>
  );
}
