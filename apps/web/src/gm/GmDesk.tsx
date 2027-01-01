import { GM_NOTE_LENGTH, GM_NOTES_MOST } from '@dnd/shared';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Resizer } from '../components/Resizer.tsx';
import { foesHelpless } from '../battle/helpless.ts';
import { locale, t } from '../i18n.ts';
import { abilityName, signed, spellLevelName, termName } from '../labels.ts';
import type { GameView, GmDesk as Desk, PartyMember } from '../model.ts';
import { ActionForm, type Known } from './ActionForm.tsx';
import { GM_DRAFT_EVENT } from './GmNarrate.tsx';
import { History, Notes } from './GmNotes.tsx';
import { ACTION_NAMES } from './names.ts';
import { SeatHandover } from './SeatHandover.tsx';
import { ShowPicture } from './ShownPicture.tsx';
import { notesOf, placesOf, searchNotes, type Check, type NoteHit, type ScenarioNotes } from './scenario.ts';
import { useEscape } from '../useEscape.ts';
import './gm.css';

type Tab = 'inbox' | 'scene' | 'party' | 'fight' | 'notes' | 'history' | 'actions' | 'table';

/** An action whose form is open, with the fields that are known from where it was opened. */
interface Open {
  name: string;
  preset?: Record<string, unknown>;
}

const INBOX_KINDS: Readonly<Record<string, string>> = {
  fight: t('Savaş bitti. Nasıl bittiğini anlat.'),
  spell: t('Hikâyeye bağlı bir büyü yapıldı. Ne olduğunu anlat.'),
  scenario: t('Senaryo açıldı. Açılış sahnesini anlat.'),
};

const HIT_KINDS: Readonly<Record<NoteHit['kind'], string>> = {
  location: t('Yer'),
  feature: t('Yerdeki şey'),
  npc: t('Kişi'),
  clue: t('İpucu'),
  encounter: t('Karşılaşma'),
};

/** How hard an encounter is for the party as it stands, by the server's word for it. */
const DIFFICULTIES: Readonly<Record<string, string>> = { low: t('kolay'), moderate: t('orta'), high: t('zor'), over: t('ölümcülün üstünde') };

/** What a GM reaches for most, one tap away. */
const FIGHT_ONLY = new Set(['adjust_combatant', 'add_monsters', 'monster_spell', 'undo_move', 'withdraw_roll']);
const QUICK = ['ability_check', 'saving_throw', 'group_roll', 'npc_roll', 'secret_roll', 'area_damage', 'deal_damage', 'start_combat'];

/**
 * The Game Master's side of the screen, in the place a player's character sheet has: what waits for an answer, the
 * scenario's notes for where the party is, the party with what only its players know, and every action a GM has.
 */
export function GmDesk({ game, gm, open, onClose }: { game: GameView; gm: Desk; /** Shown over the story on a narrow screen. */ open: boolean; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('inbox');
  const [form, setForm] = useState<Open | null>(null);
  const [told, setTold] = useState<string | null>(null);
  const notes = notesOf(gm.scenario);
  const known = useMemo<Known>(() => ({ party: game.party, notes, finds: gm.state?.finds ?? [], combatants: game.combat?.combatants ?? [], monsters: gm.monsters, budget: gm.state?.budget ?? null, places: placesOf(notes, gm.state?.scenario?.chronicle) }), [game.party, notes, gm.state, game.combat, gm.monsters]);
  useEscape(open, onClose);
  const offered = new Set(gm.state?.actions ?? []);
  const fighting = game.combat !== null;
  // A fight brings its own page forward, and takes it away again.
  useEffect(() => setTab((now) => (fighting ? 'fight' : now === 'fight' ? 'inbox' : now)), [fighting]);

  // What an action came to is read and goes: it does not stay over the screen until it is tapped away.
  useEffect(() => {
    if (!told) return;
    const timer = window.setTimeout(() => setTold(null), 12000);
    return () => window.clearTimeout(timer);
  }, [told]);
  const openForm = (name: string, preset?: Record<string, unknown>) => setForm({ name, ...(preset ? { preset } : {}) });
  /** An action that needs no form: its answer is shown under the tabs, with the question a warning asks. */
  const [asking, setAsking] = useState<{ name: string; args: Record<string, unknown>; text: string } | null>(null);
  const run = async (name: string, args: Record<string, unknown>, force = false) => {
    const answer = await gm.act(name, args, force);
    setAsking(answer.warning ? { name, args, text: [answer.text, answer.detail].filter(Boolean).join('\n') } : null);
    setTold(answer.warning ? null : answer.ok ? answer.text : t('Olmadı: {reason}', { reason: [answer.text, answer.detail].filter(Boolean).join(' ') }));
  };

  const tabs: Array<[Tab, string]> = [
    ['inbox', gm.inbox.length > 0 ? t('Gelen ({count})', { count: gm.inbox.length }) : t('Gelen')],
    ['scene', t('Senaryo')],
    ['party', t('Parti')],
    ...(fighting ? ([['fight', t('Savaş')]] as Array<[Tab, string]>) : []),
    ['notes', gm.notes.length > 0 ? t('Notlarım ({count})', { count: gm.notes.length }) : t('Notlarım')],
    ['history', t('Olay geçmişi')],
    ['actions', t('İşlemler')],
    ['table', t('Masa')],
  ];

  return (
    <>
      {open && <div className="side-backdrop" onClick={onClose} />}
      <aside id="side-panel" className={`panel side gm-desk${open ? ' side-open' : ''}`} aria-label={t('GM ekranı')}>
        <Resizer column="side" />
        <div className="tabs tabs-stacked">
          <div className="tab-list" role="tablist">
            {tabs.map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                className="tab"
                onClick={() => {
                  // A form left open belongs to the tab it was opened from.
                  setTab(id);
                  setForm(null);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <button type="button" className="ghost small side-close" onClick={onClose}>
            {t('Kapat')}
          </button>
        </div>
        {/* An open form has the room to itself. */}
        <div className="gm-quick" role="group" aria-label={t('Sık kullanılanlar')} hidden={form !== null}>
          {QUICK.filter((name) => offered.has(name) && !(fighting && name === 'start_combat')).map((name) => (
            <button key={name} type="button" className="ghost small" onClick={() => openForm(name)}>
              {ACTION_NAMES[name]}
            </button>
          ))}
        </div>
        <div className="tabpanel" role="tabpanel">
          {asking && (
            <div className="notice notice-warn" role="alert">
              <p>{asking.text}</p>
              <div className="gm-form-foot">
                <button type="button" className="ghost small" onClick={() => setAsking(null)}>
                  {t('Vazgeç')}
                </button>
                <button type="button" className="small" onClick={() => void run(asking.name, asking.args, true)}>
                  {t('Yine de yap')}
                </button>
              </div>
            </div>
          )}
          {game.rollRequest && !fighting && (game.rollRequest.kind === 'check' || game.rollRequest.kind === 'save') && (
            <div className="notice gm-waits">
              <span>{t('{name} zarını atmadı; oyun onu bekliyor.', { name: game.rollRequest.characterName })}</span>
              <button type="button" className="ghost small" onClick={() => void run('withdraw_roll', {})}>
                {t('Zarı geri çek')}
              </button>
            </div>
          )}
          {told && (
            <p className="notice gm-told" role="status" onClick={() => setTold(null)}>
              {told}
            </p>
          )}
          {form ? (
            <ActionForm key={form.name + JSON.stringify(form.preset ?? {})} gm={gm} name={form.name} known={known} {...(form.preset ? { preset: form.preset } : {})} onClose={() => setForm(null)} />
          ) : tab === 'inbox' ? (
            <Inbox game={game} gm={gm} onAsk={(characterId) => openForm('ability_check', characterId ? { character: characterId } : {})} />
          ) : tab === 'scene' ? (
            <Scene gm={gm} notes={notes} onForm={openForm} onRun={(name, args) => void run(name, args)} />
          ) : tab === 'party' ? (
            <Party party={game.party} gm={gm} offered={offered} onForm={openForm} />
          ) : tab === 'fight' && fighting ? (
            <Fight game={game} gm={gm} onForm={openForm} onRun={(name, args) => void run(name, args)} />
          ) : tab === 'notes' ? (
            <Notes gm={gm} />
          ) : tab === 'history' ? (
            <History
              gm={gm}
              onNote={(text) => {
                gm.keepNotes([{ id: Math.max(0, ...gm.notes.map((note) => note.id)) + 1, kind: 'note' as const, title: '', text: text.slice(0, GM_NOTE_LENGTH) }, ...gm.notes].slice(0, GM_NOTES_MOST));
                setTab('notes');
              }}
            />
          ) : tab === 'actions' ? (
            <ul className="gm-actions">
              {gm.forms
                // What is done to a fight has its own tab, with the creatures and their spells to choose from; a counter is rearranged on the counter.
                .filter((entry) => offered.has(entry.name) && !FIGHT_ONLY.has(entry.name) && entry.name !== 'stock_shop' && (entry.name !== 'end_rest' || game.restAsked))
                .map((entry) => (
                  <li key={entry.name}>
                    <button type="button" className="ghost" onClick={() => openForm(entry.name)}>
                      {ACTION_NAMES[entry.name] ?? entry.name}
                    </button>
                  </li>
                ))}
            </ul>
          ) : (
            <>
              <ShowPicture game={game} />
              <SeatHandover game={game} />
            </>
          )}
        </div>
      </aside>
    </>
  );
}

function Inbox({ game, gm, onAsk }: { game: GameView; gm: Desk; onAsk: (characterId?: string) => void }) {
  const nameOf = (id: string | undefined) => game.party.find((member) => member.id === id)?.name;
  const state = gm.state;
  return (
    <>
      {gm.inbox.length === 0 && <p className="empty">{t('Bekleyen bir şey yok. Oyuncuların yazdıkları ve biten savaşlar buraya düşer.')}</p>}
      <ul className="gm-inbox">
        {gm.inbox.map((item) => (
          <li key={item.id}>
            {item.kind === 'action' ? (
              <p>
                <strong>{nameOf(item.characterId) ?? item.actor}</strong> {item.text}
              </p>
            ) : (
              <p>{INBOX_KINDS[item.kind]}</p>
            )}
            <span className="gm-inbox-buttons">
              {item.kind === 'action' && (
                <button type="button" className="ghost small" onClick={() => onAsk(item.characterId)}>
                  {t('Zar iste')}
                </button>
              )}
              <button type="button" className="ghost small" onClick={() => gm.done([item.id])}>
                {t('Tamam')}
              </button>
            </span>
          </li>
        ))}
      </ul>
      {gm.inbox.length > 1 && (
        <button type="button" className="ghost small" onClick={() => gm.done()}>
          {t('Hepsini kapat')}
        </button>
      )}
      {gm.answered.length > 0 && (
        <details className="gm-detail">
          <summary>{t('Yanıtlananlar ({count})', { count: gm.answered.length })}</summary>
          {gm.answered.map((item) => (
            <p key={item.id}>
              <strong>{nameOf(item.characterId) ?? item.actor}</strong> {item.text}
            </p>
          ))}
        </details>
      )}
      {state && state.finds.length > 0 && (
        <Block title={t('Bekleyen buluntular')}>
          <ul className="gm-list">
            {state.finds.map((find) => (
              <li key={find.id}>
                {find.what} ({find.place})
              </li>
            ))}
          </ul>
          <p className="hint">{t('Vermek için “Eşya ya da para ver” işleminde bekleyen buluntuyu seç.')}</p>
        </Block>
      )}
      {state && state.poisons.length > 0 && (
        <Block title={t('Henüz belli olmayan zehirler')} secret>
          <ul className="gm-list">
            {state.poisons.map((poison) => (
              <li key={`${poison.characterName}:${poison.source}`}>
                {poison.characterName}: {poison.source}
              </li>
            ))}
          </ul>
        </Block>
      )}
    </>
  );
}

/** A heading with what belongs under it. `secret`: for the GM's eyes, in another colour so that it is not read out by mistake. */
function Block({ title, secret = false, children }: { title: string; secret?: boolean; children: ReactNode }) {
  return (
    <section className={`gm-block${secret ? ' gm-secret' : ''}`}>
      <h4>{title}</h4>
      {children}
    </section>
  );
}

const Secret = ({ label, text }: { label: string; text: string | undefined }) =>
  text ? (
    <p className="gm-secret">
      <strong>{label}:</strong> {text}
    </p>
  ) : null;

function CheckLine({ check, onForm }: { check: Check; onForm: (name: string, preset?: Record<string, unknown>) => void }) {
  return (
    <div className="gm-check-line">
      <p>
        {check.purpose} <strong>{[check.skill, ...(check.alternatives ?? [])].join(' / ')}, {t('Zorluk Derecesi {dc}', { dc: check.dc })}</strong>
      </p>
      <p className="hint">
        {t('Başarı')}: {check.onSuccess} {t('Başarısızlık')}: {check.onFailure}
      </p>
      <button type="button" className="ghost small" onClick={() => onForm('ability_check', { skill: check.skill, dc: check.dc, reason: check.purpose.slice(0, 80) })}>
        {t('Bu zarı iste')}
      </button>
    </div>
  );
}

/** The scenario's notes for where the party is now: read, and run with a tap. */
function Scene(props: { gm: Desk; notes: ScenarioNotes | null; onForm: (name: string, preset?: Record<string, unknown>) => void; onRun: (name: string, args: Record<string, unknown>) => void }) {
  const { gm, notes, onForm, onRun } = props;
  const [sought, setSought] = useState('');
  const state = gm.state?.scenario;
  if (!notes || !state) return <p className="empty">{t('Senaryo oynanmıyor. Üstteki sahne düğmesinden bir senaryo seçebilir ya da serbest oynatabilirsin.')}</p>;
  const here = notes.locations.find((location) => location.id === state.locationId);
  const placeName = (id: string) => notes.locations.find((location) => location.id === id)?.name ?? id;
  const people = notes.npcs.filter((npc) => npc.location === state.locationId);
  const fights = notes.encounters.filter((encounter) => encounter.location === state.locationId);
  const found = new Set(state.clues);
  const clues = notes.clues.filter((clue) => clue.foundAt.includes(state.locationId) || people.some((npc) => clue.foundAt.includes(npc.id)));
  const hits = searchNotes(notes, sought, (words) => words.toLocaleLowerCase(locale()));
  return (
    <>
      <label className="gm-field">
        <span>{t('Bütün senaryoda ara')}</span>
        <input type="search" value={sought} maxLength={80} placeholder={t('Bir yer, bir kişi, bir ipucu')} onChange={(event) => setSought(event.target.value)} />
      </label>
      {sought.trim() !== '' && (
        <Block title={t('Bulunanlar ({count})', { count: hits.length })} secret>
          {hits.length === 0 && <p className="hint">{t('Bir şey bulunamadı.')}</p>}
          {hits.slice(0, 40).map((hit) => (
            <div key={`${hit.kind}:${hit.id}`} className="gm-item">
              <p>
                <span className="gm-note-kind">{HIT_KINDS[hit.kind]}</span> <strong>{hit.name}</strong>
                {hit.locationId && hit.kind !== 'location' ? ` · ${placeName(hit.locationId)}` : ''}
              </p>
              <p>{hit.text}</p>
            </div>
          ))}
        </Block>
      )}
      {here && (
        <Block title={here.name}>
          <p>{here.description}</p>
          <button type="button" className="ghost small" onClick={() => window.dispatchEvent(new CustomEvent(GM_DRAFT_EVENT, { detail: here.description }))}>
            {t('Anlatım kutusuna koy')}
          </button>
          <Secret label={t('GM notu')} text={here.gmNotes} />
          {here.features.map((feature) => (
            <div key={feature.id} className="gm-item">
              <p>
                <strong>{feature.name}:</strong> {feature.description}
              </p>
              <Secret label={t('Gizli')} text={feature.hidden} />
              {feature.check && <CheckLine check={feature.check} onForm={onForm} />}
            </div>
          ))}
        </Block>
      )}
      {here && here.exits.length > 0 && (
        <Block title={t('Çıkışlar')}>
          {here.exits.map((exit) => (
            <div key={exit.to} className="gm-item">
              <p>
                <strong>{placeName(exit.to)}:</strong> {exit.description}
                {exit.obstacle ? ` ${exit.obstacle}` : ''}
              </p>
              <button type="button" className="ghost small" onClick={() => onRun('move_party', { location: exit.to })}>
                {t('Partiyi buraya götür')}
              </button>
            </div>
          ))}
        </Block>
      )}
      {people.length > 0 && (
        <Block title={t('Buradaki kişiler')}>
          {people.map((npc) => (
            <details key={npc.id} className="gm-item">
              <summary>
                <strong>{npc.name}</strong> {npc.role}
              </summary>
              <p>{npc.appearance}</p>
              <p>
                <strong>{t('Sesi')}:</strong> {npc.voice} “{npc.line}”
              </p>
              <p>
                <strong>{t('İstediği')}:</strong> {npc.wants}
              </p>
              {npc.fears && (
                <p>
                  <strong>{t('Korktuğu')}:</strong> {npc.fears}
                </p>
              )}
              <Secret label={t('Sırrı')} text={npc.secret} />
              {npc.knows.length > 0 && (
                <ul className="gm-list">
                  {npc.knows.map((fact) => (
                    <li key={fact}>{fact}</li>
                  ))}
                </ul>
              )}
            </details>
          ))}
        </Block>
      )}
      {fights.length > 0 && (
        <Block title={t('Karşılaşmalar')}>
          {fights.map((encounter) => {
            const now = gm.scenario?.encounters[encounter.id];
            const won = state.won.includes(encounter.id);
            return (
              <details key={encounter.id} className="gm-item">
                <summary>
                  <strong>{encounter.name}</strong>
                  {won ? ` (${t('kazanıldı')})` : state.fought.includes(encounter.id) ? ` (${t('oynandı')})` : ''}
                </summary>
                <p>
                  <strong>{t('Tetikleyen')}:</strong> {encounter.trigger}
                </p>
                <p>{encounter.situation}</p>
                {now && now.creatures.length > 0 && (
                  <p>
                    <strong>{now.creatures.map((group) => `${group.count} × ${group.name}`).join(', ')}</strong>
                    {now.xp !== undefined ? ` (${now.xp} XP, ${DIFFICULTIES[now.difficulty ?? ''] ?? now.difficulty})` : ''}
                  </p>
                )}
                <Secret label={t('Taktik')} text={encounter.tactics} />
                {encounter.otherWays.length > 0 && (
                  <ul className="gm-list">
                    {encounter.otherWays.map((way) => (
                      <li key={way}>{way}</li>
                    ))}
                  </ul>
                )}
                {encounter.checks.map((check) => (
                  <CheckLine key={check.purpose} check={check} onForm={onForm} />
                ))}
                {encounter.aftermath && (
                  <p className="hint">
                    {t('Sonrası')}: {encounter.aftermath}
                  </p>
                )}
                {now && now.creatures.length > 0 && (
                  <button type="button" className="small" onClick={() => onRun('start_encounter', { encounter: encounter.id })}>
                    {t('Savaşı başlat')}
                  </button>
                )}
              </details>
            );
          })}
        </Block>
      )}
      {clues.length > 0 && (
        <Block title={t('İpuçları')}>
          {clues.map((clue) => (
            <div key={clue.id} className={`gm-item gm-toggle${found.has(clue.id) ? ' gm-on' : ''}`}>
              <p>{clue.text}</p>
              <button type="button" className="ghost small" onClick={() => (found.has(clue.id) ? onRun('amend_scenario', { clue: { id: clue.id, on: false } }) : onRun('mark_flag', { flag: clue.id }))}>
                {found.has(clue.id) ? t('Geri al') : t('Buldular')}
              </button>
              <Secret label={t('Gösterdiği')} text={clue.pointsTo} />
            </div>
          ))}
        </Block>
      )}
      {notes.clocks.length > 0 && (
        <Block title={t('Saatler')}>
          {notes.clocks.map((clock) => {
            const at = state.clocks[clock.id] ?? 0;
            return (
              <div key={clock.id} className="gm-item">
                <p>
                  <strong>
                    {clock.name}: {at}/{clock.steps.length}
                  </strong>{' '}
                  {at > 0 ? clock.steps[at - 1] : ''}
                </p>
                <p className="hint">{clock.advancesWhen}</p>
                {at < clock.steps.length && <Secret label={t('Sıradaki')} text={clock.steps[at]} />}
                <span className="gm-inbox-buttons">
                  {at > 0 && (
                    <button type="button" className="ghost small" onClick={() => onRun('amend_scenario', { clock: { id: clock.id, step: at - 1 } })}>
                      {t('Geri al')}
                    </button>
                  )}
                  {at < clock.steps.length && (
                    <button type="button" className="ghost small" onClick={() => onRun('advance_clock', { clock: clock.id })}>
                      {t('İlerlet')}
                    </button>
                  )}
                </span>
              </div>
            );
          })}
        </Block>
      )}
      {notes.flags.length > 0 && (
        <Block title={t('Olanlar')}>
          {notes.flags.map((flag) => {
            const on = state.flags.includes(flag.id);
            return (
              <div key={flag.id} className={`gm-item gm-toggle${on ? ' gm-on' : ''}`}>
                <p>{flag.description}</p>
                <button type="button" className="ghost small" onClick={() => (on ? onRun('amend_scenario', { flag: { id: flag.id, on: false } }) : onRun('mark_flag', { flag: flag.id }))}>
                  {on ? t('Geri al') : t('Oldu')}
                </button>
              </div>
            );
          })}
        </Block>
      )}
      {notes.rewards.length > 0 && (
        <Block title={t('Ödüller')}>
          {notes.rewards.map((reward) => {
            const given = state.rewards.includes(reward.id);
            const due = !given && state.due?.includes(reward.id);
            return (
              <div key={reward.id} className={`gm-item gm-toggle${given ? ' gm-on' : ''}${due ? ' gm-due' : ''}`}>
                {due && <strong className="hint">{t('Zamanı geldi: bayrağı işaretlendi ya da parti oraya vardı.')}</strong>}
                <p>
                  {reward.description}
                  {reward.xp ? ` ${reward.xp} XP` : ''}
                  {reward.gp ? ` ${reward.gp} GP` : ''}
                </p>
                <p className="hint">{reward.when}</p>
                {given ? (
                  <span className="hint">{t('Verildi')}</span>
                ) : (
                  <button type="button" className="ghost small" onClick={() => onForm('grant_reward', { reward: reward.id })}>
                    {t('Ödülü ver')}
                  </button>
                )}
              </div>
            );
          })}
        </Block>
      )}
    </>
  );
}

/** What a GM asks about a character again and again: what it notices, its speed and saves, the slots it has left, what ails it. */
function MemberFacts({ member }: { member: PartyMember }) {
  const slots = member.spellSlots.filter((slot) => slot.max > 0);
  return (
    <span className="gm-facts">
      <span>
        {t('Zırh Sınıfı')} {member.armorClass}
        {member.passivePerception !== undefined && ` · ${t('Pasif Tespit')} ${member.passivePerception}`}
        {member.speed !== null && ` · ${t('Hız')} ${member.speed} ft`}
      </span>
      {member.saves && (
        <span>
          {t('Kurtarma Atışı')}: {member.saves.map(({ key, modifier }) => `${abilityName(key)} ${signed(modifier)}`).join(', ')}
        </span>
      )}
      {slots.length > 0 && (
        <span>
          {t('Büyü Haneleri')}: {slots.map((slot) => `${spellLevelName(slot.level)} ${slot.left}/${slot.max}`).join(', ')}
        </span>
      )}
      {member.conditions.length > 0 && (
        <span>
          {t('Durum Etkileri')}: {member.conditions.join(', ')}
        </span>
      )}
    </span>
  );
}

/** Every character with what only its player is told, and the things a GM does to one of them. */
function Party({ party, gm, offered, onForm }: { party: readonly PartyMember[]; gm: Desk; offered: ReadonlySet<string>; onForm: (name: string, preset?: Record<string, unknown>) => void }) {
  if (party.length === 0) return <p className="empty">{t('Masada henüz karakter yok.')}</p>;
  const forOne = ['ability_check', 'saving_throw', 'deal_damage', 'heal', 'give_condition', 'end_condition', 'give_items', 'take_items', 'grant_inspiration', 'grant', 'revive_character'];
  const forAll = ['group_roll', 'area_damage', 'award_xp', 'rest', 'show_wares'];
  return (
    <>
      {party.map((member) => (
        <details key={member.id} className="gm-item gm-member">
          <summary>
            <strong>{member.name}</strong> {member.dead ? t('öldü') : `${member.hp.current}/${member.hp.max} HP`}
            {member.player ? ` · ${member.player}` : ''}
            {/* The same facts under the mouse, without opening the page of the character. */}
            <span className="gm-peek" aria-hidden="true">
              <MemberFacts member={member} />
            </span>
          </summary>
          <p className="hint">
            {member.classLine ?? `${member.className} ${member.level}`}
          </p>
          <MemberFacts member={member} />
          <div className="gm-buttons">
            {forOne
              .filter((name) => offered.has(name) && (name !== 'revive_character' || member.dead))
              .map((name) => (
                <button key={name} type="button" className="ghost small" onClick={() => onForm(name, { character: member.id })}>
                  {ACTION_NAMES[name]}
                </button>
              ))}
          </div>
          {member.player && <SecretNote gm={gm} to={member.player} />}
          {member.player && gm.state?.sentNotes?.some((note) => note.to === member.player) && (
            <details className="gm-detail">
              <summary>{t('Gönderdiğin gizli notlar')}</summary>
              {gm.state.sentNotes
                .filter((note) => note.to === member.player)
                .map((note, index) => (
                  <p key={index}>{note.text}</p>
                ))}
            </details>
          )}
        </details>
      ))}
      <Block title={t('Bütün parti')}>
        <div className="gm-buttons">
          {forAll.filter((name) => offered.has(name)).map((name) => (
            <button key={name} type="button" className="ghost small" onClick={() => onForm(name)}>
              {ACTION_NAMES[name]}
            </button>
          ))}
        </div>
      </Block>
    </>
  );
}

/** One square in each direction on the map, as a pad of three rows; the middle is empty. */
const STEPS: ReadonlyArray<readonly [number, number, string]> = [
  [-1, -1, '↖'], [0, -1, '↑'], [1, -1, '↗'],
  [-1, 0, '←'], [0, 0, ''], [1, 0, '→'],
  [-1, 1, '↙'], [0, 1, '↓'], [1, 1, '↘'],
];

/** The fight behind the screen: every creature with its numbers. */
function Fight({ game, gm, onForm, onRun }: { game: GameView; gm: Desk; onForm: (name: string, preset?: Record<string, unknown>) => void; onRun: (name: string, args: Record<string, unknown>) => void }) {
  const combat = game.combat;
  /** The creature the GM is moving by hand. */
  const [moving, setMoving] = useState<string | null>(null);
  if (!combat) return null;
  const current = combat.combatants.find((combatant) => combatant.id === combat.currentId);
  /** The creature that is up and the GM plays; only of such a one the options come here. */
  const foe = combat.options && current && current.kind !== 'character' ? current : undefined;
  const busy = game.status !== 'open' || Boolean(game.rollRequest);
  return (
    <>
      {foesHelpless(combat) && (
        <p className="notice" role="status">
          {t('Bütün düşmanlar etkisiz. İstersen aşağıdan savaşı bitir.')}
        </p>
      )}
      {foe ? (
        <Block title={t('Sıra sende: {name}', { name: foe.name })}>
          <p className="hint">{t('Hamleyi haritadaki savaş düğmeleriyle yap: yürü, saldır, Multiattack, büyü ve özel aksiyon hepsi orada. Zarları ve kuralları oyun işler.')}</p>
          <div className="gm-buttons">
            <button type="button" className="small" disabled={busy} onClick={gm.auto}>
              {t('Bu turu oyun oynasın')}
            </button>
          </div>
        </Block>
      ) : (
        <p className="hint">{game.settings?.current.enemies === 'server' ? t('Düşmanları oyun oynar. Savaşı istediğin an bitirebilirsin.') : t('Düşmanın sırası gelince hamlesini sen yaparsın. Savaşı istediğin an bitirebilirsin.')}</p>
      )}
      {current && (
        <div className="gm-field">
          <span>{t('{name} bir şeyi sözle yaptıysa bedelini harca:', { name: current.name })}</span>
          <div className="gm-buttons">
            <button type="button" className="ghost small" disabled={busy} onClick={() => onRun('adjust_combatant', { combatant: current.id, spend: 'action' })}>
              {t('Aksiyonunu harca')}
            </button>
            <button type="button" className="ghost small" disabled={busy} onClick={() => onRun('adjust_combatant', { combatant: current.id, spend: 'bonus' })}>
              {t('Bonus Aksiyonunu harca')}
            </button>
          </div>
        </div>
      )}
      <table className="gm-fight">
        <thead>
          <tr>
            <th>{t('Yaratık')}</th>
            <th>{t('Sağlık Puanı')}</th>
            <th>{t('Zırh Sınıfı')}</th>
            <th>{t('Durum')}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {combat.combatants.map((combatant) => (
            <tr key={combatant.id} className={`${combatant.id === combat.currentId ? 'gm-acting' : ''}${combatant.side === 'enemy' ? ' gm-foe' : combatant.side === 'neutral' ? ' gm-neutral' : ''}`}>
              <td>{combatant.name}</td>
              <td>{combatant.health === 'dead' ? t('öldü') : combatant.hp !== undefined ? `${combatant.hp}/${combatant.hpMax}` : ''}</td>
              <td>{combatant.armorClass ?? ''}</td>
              <td>{[...combatant.conditions.map(termName), combatant.concentration && `${t('Konsantrasyon')}: ${termName(combatant.concentration)}`].filter(Boolean).join(', ')}</td>
              <td>
                <button type="button" className="ghost small" onClick={() => onForm('adjust_combatant', { combatant: combatant.id })}>
                  {t('Düzelt')}
                </button>
                {combatant.at && (
                  <button type="button" className={`ghost small${moving === combatant.id ? ' armed' : ''}`} aria-pressed={moving === combatant.id} onClick={() => setMoving(moving === combatant.id ? null : combatant.id)}>
                    {t('Taşı')}
                  </button>
                )}
                {moving === combatant.id && combatant.at && (
                  <div className="gm-pad" role="group" aria-label={t('{name}: haritada bir kare taşı', { name: combatant.name })}>
                    {STEPS.map(([dx, dy, arrow]) =>
                      arrow ? (
                        <button key={arrow} type="button" className="ghost small" disabled={busy} aria-label={arrow} onClick={() => onRun('adjust_combatant', { combatant: combatant.id, x: combatant.at!.x + dx, y: combatant.at!.y + dy })}>
                          {arrow}
                        </button>
                      ) : (
                        <span key="middle" />
                      ),
                    )}
                  </div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {(gm.state?.legendary ?? []).map((monster) => (
        <label key={monster.id} className="gm-field">
          <span>{t('{name}: Legendary Action (kalan {left})', { name: monster.name, left: monster.left })}</span>
          <select value={monster.wish === undefined ? 'choose' : monster.wish === '' ? 'none' : monster.wish} disabled={busy} onChange={(event) => onRun('adjust_combatant', { combatant: monster.id, legendary: event.target.value })}>
            <option value="choose">{t('Oyun seçsin')}</option>
            <option value="none">{t('Kullanmasın')}</option>
            {monster.options.map((option) => (
              <option key={option} value={option}>
                {t('Önce: {name}', { name: option })}
              </option>
            ))}
          </select>
        </label>
      ))}
      {gm.state?.foeRolls && (
        <div className="gm-foe-rolls">
          <h4>{t('Düşmanın son zarları')}</h4>
          {gm.state.foeRolls.map((line, index) => (
            <p key={index} className="hint">
              {line}
            </p>
          ))}
        </div>
      )}
      <div className="gm-buttons">
        <button type="button" className="ghost small" disabled={busy} onClick={() => onRun('undo_move', {})}>
          {ACTION_NAMES.undo_move}
        </button>
        <button type="button" className="ghost small" onClick={() => onForm('add_monsters')}>
          {ACTION_NAMES.add_monsters}
        </button>
        <button type="button" className="ghost small" onClick={() => onForm('area_damage')}>
          {ACTION_NAMES.area_damage}
        </button>
        <button type="button" className="ghost small" onClick={() => onForm('end_combat', gm.state?.fightXp ? { xp: gm.state.fightXp } : undefined)}>
          {ACTION_NAMES.end_combat}
        </button>
      </div>
    </>
  );
}

/** A note that only one player sees: what their character alone notices. */
function SecretNote({ gm, to }: { gm: Desk; to: string }) {
  const [text, setText] = useState('');
  const [sent, setSent] = useState(false);
  return (
    <div className="gm-field gm-note">
      <span>{t('{name} için gizli not', { name: to })}</span>
      <textarea
        rows={2}
        maxLength={1000}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setSent(false);
        }}
      />
      <div className="gm-form-foot">
        {sent && <span className="hint">{t('Gönderildi.')}</span>}
        <button
          type="button"
          className="ghost small"
          disabled={!text.trim()}
          onClick={() => {
            if (!gm.note(to, text.trim())) return;
            setText('');
            setSent(true);
          }}
        >
          {t('Yalnız ona gönder')}
        </button>
      </div>
    </div>
  );
}
