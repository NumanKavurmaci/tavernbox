import { MAX_ACTION_LENGTH, MAX_ACTION_LENGTH_HUMAN_GM, type CombatLogEvent, type GameEvent } from '@dnd/shared';
import { createContext, memo, useCallback, useContext, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { changeLook, useLook } from '../appearance.ts';
import { castingInText, castOf, castSummary, lacksTarget, namedInText, optionOf, paymentsOf, planOf, spellInText, type CastDraft } from '../casting.ts';
import { locale, t, tx } from '../i18n.ts';
import { namedAt, readerOf, type Reader, type WordKind } from '../keywords.ts';
import { taleOf, type Tale } from '../battle/voices.ts';
import { foughtAt, LINE_ICONS, logLines, type Someone } from '../logLines.ts';
import { checkMath, checkTitle, rollMath } from '../labels.ts';
import { classText, type CastOption, type GameView, type PartyMember, type LackingSpell, type SpellCast, type SpellStat } from '../model.ts';
import { sceneImage, TABLE_SCENE } from '../scenes.ts';
import { isTyping } from '../typing.ts';
import { useGrow } from '../useGrow.ts';
import { useSecondsLeft } from '../useSecondsLeft.ts';
import { useDictation } from '../useDictation.ts';
import { CombatPanel } from './Combat.tsx';
import { Fallen } from './Fallen.tsx';
import { classIcon, Icon } from './Icon.tsx';
import { ShopButton } from './Shop.tsx';
import { useLackingText } from '../spellComponents.ts';
import { CastChip, LackingChip } from './Spells.tsx';
import { StoryTime } from './StoryTime.tsx';
import { Newest, Term } from './Term.tsx';

/** The language players speak into the microphone. */
const DICTATION_LANGUAGE = locale();

/** Adds dictated words after what was already in the box, within the action length limit. */
function withSpoken(base: string, spoken: string, most: number): string {
  const head = base.trimEnd();
  const tail = spoken.trim();
  return (head && tail ? `${head} ${tail}` : head || tail).slice(0, most);
}

/** The longest a table can have the GM wait for the party (`gatherActions`). */
const LONGEST_ROUND_S = 300;

/** How far from the end still counts as reading along, in pixels. */
const NEAR_END = 80;

/**
 * Keeps the end of the story in sight while the player reads along: when it grows, and when the
 * room for it shrinks. Whoever scrolled up to read stays there until they act themselves.
 */
function useStoryEnd({ events, draft, gmBusy }: GameView) {
  const ref = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  // Only the story itself scrolls; on a phone the page would jump away from the battle map.
  const toEnd = () => ref.current?.scrollTo({ top: ref.current.scrollHeight });
  useEffect(() => {
    if (events.at(-1)?.type === 'player_action') following.current = true;
    if (following.current) toEnd();
  }, [events, draft, gmBusy]);
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    let height = box.clientHeight;
    const onScroll = () => {
      // A box that has just changed its size scrolls by itself; that is not the reader's doing.
      if (box.clientHeight === height) following.current = box.scrollHeight - box.scrollTop - box.clientHeight < NEAR_END;
    };
    const sizes = new ResizeObserver(() => {
      height = box.clientHeight;
      if (following.current) toEnd();
    });
    sizes.observe(box);
    box.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      sizes.disconnect();
      box.removeEventListener('scroll', onScroll);
    };
  }, []);
  return ref;
}

/** What the player has typed and not sent; a fight or a side screen takes the box away, but not the words. */
export type Typed = RefObject<string>;

/** The spell that goes with those words, kept in the same way. */
export interface Drafted {
  cast: CastDraft | null;
  setCast: (cast: CastDraft | null) => void;
}

/** What was sent last, and the newest event the table had shown by then. */
interface Sent {
  words: string;
  cast: CastDraft | null;
  after: number;
}

/** Whether the event is the table's answer to what was sent: the words, or without words the casting itself. */
const answers = (event: GameEvent, { words, cast, after }: Sent): boolean =>
  event.seq > after &&
  (words === ''
    ? event.type === 'combat' && event.events.some((one) => one.type === 'spell' && one.casterId === cast?.casterId && one.spell === cast.spell)
    : event.type === 'player_action' && event.text === words);

/**
 * The text of the box. Sent words leave it at once, with their spell, and come back if the server
 * refuses them or the connection goes before the table has seen them.
 */
function useTyped(game: GameView, typed: Typed, setCast: Drafted['setCast']) {
  const [text, setText] = useState(typed.current);
  const sent = useRef<Sent | null>(null);
  const back = useRef(false);
  /** Sent, and not on the table yet. */
  const [waiting, setWaiting] = useState(false);
  useEffect(() => {
    typed.current = text;
  }, [typed, text]);
  useEffect(() => {
    const last = sent.current;
    // Collected with the others' it is with the GM's table too, though not in the story yet.
    if (!last || (game.round?.myAction !== last.words && !game.events.slice(-5).some((event) => answers(event, last)))) return;
    sent.current = null;
    setWaiting(false);
    if (!back.current) return;
    // They had come back for want of a connection, and had arrived after all.
    setText((now) => (now === last.words ? '' : now));
    setCast(null);
  }, [game.events, game.round, setCast]);
  useEffect(() => {
    const last = sent.current;
    if (last === null || (!game.error && game.status === 'open')) return;
    if (game.error) sent.current = null;
    if (back.current) return;
    back.current = true;
    setWaiting(false);
    setText((now) => now || last.words);
    if (last.cast) setCast(last.cast);
  }, [game.error, game.status, setCast]);
  /** Empties the box for what has just been sent. */
  const leave = (words: string, cast: CastDraft | null) => {
    sent.current = { words, cast, after: game.events.at(-1)?.seq ?? -1 };
    back.current = false;
    setWaiting(true);
    setText('');
    setCast(null);
  };
  return { text, setText, leave, waiting };
}

/** An event, and whether a fight was on when it came. */
interface Told {
  event: GameEvent;
  /** Told in the middle of a fight, where a casting is a line among the others. */
  amid: boolean;
}

/** Bookkeeping between two pieces of the story. Damage, healing and conditions are part of the story itself. */
const BOOKKEEPING: ReadonlySet<string> = new Set(['short_rest', 'long_rest', 'xp', 'items', 'equip', 'spells', 'inspiration', 'level_up']);
const isBookkeeping = ({ event }: Told): boolean => event.type === 'character' && BOOKKEEPING.has(event.kind);
/** From this many in a row they are folded into one line. */
const FEW = 3;

/** The story in runs: bookkeeping that follows on bookkeeping stays together, everything else stands alone. */
function gathered(entries: readonly GameEvent[]): Told[][] {
  const runs: Told[][] = [];
  let amid = false;
  entries.forEach((event) => {
    if (event.type === 'combat') {
      for (const { type } of event.events) if (type === 'combat_start' || type === 'turn_start') amid = true;
    }
    const told = { event, amid };
    if (event.type === 'combat' && event.events.some(({ type }) => type === 'combat_end')) amid = false;
    const last = runs.at(-1);
    if (last?.[0] && isBookkeeping(last[0]) && isBookkeeping(told)) last.push(told);
    else runs.push([told]);
  });
  return runs;
}

export function Story(props: {
  game: GameView;
  typed: Typed;
  drafted: Drafted;
  name: string;
  onCreate?: () => void;
  onChooseScenario?: () => void;
  /** Opens character creation for the player whose own character is dead; absent while the new one could not join. */
  onRejoin?: () => void;
  /** Opens the seller's wares. */
  onShop?: () => void;
  /** In a fight the number keys belong to the moves. */
  fighting?: boolean;
  /** What stands under the story in place of the player's own box: the Game Master's, or that of a table with no Game Master. */
  composer?: ReactNode;
}) {
  const { game, typed, drafted, name, onCreate, onChooseScenario, onRejoin, onShop, fighting = false, composer } = props;
  const scrollRef = useStoryEnd(game);
  const reader = useReader(game);
  const fight = useFight(game);
  const entries = game.events.filter((event) => event.type !== 'dice_roll' || event.open);
  const picture = game.sceneImage ?? sceneImage(TABLE_SCENE);
  // Until someone acts or the GM speaks, the panel says what to do next instead of standing empty.
  const quiet = !game.gmBusy && !game.events.some((event) => event.type === 'narration' || event.type === 'player_action');
  const me = game.party.find((member) => member.isMe);
  const hasCharacter = me !== undefined;
  const firstCharacter = game.party.length === 0 ? onCreate : undefined;

  return (
    <section className="panel story" aria-label={t('Sahne')}>
      <div
        className="story-backdrop"
        style={picture ? { backgroundImage: `url("${picture}")` } : undefined}
        aria-hidden="true"
      />
      {game.time && (hasCharacter || game.gm !== undefined) && <StoryTime time={game.time} supplies={game.supplies} />}
      {/* Read out once the GM has finished, not word by word. */}
      <div ref={scrollRef} className="story-scroll" role="log" aria-busy={game.gmBusy} tabIndex={0} aria-label={t('Hikâye')}>
        <Fight value={fight}>
        <Words value={reader}>
          {gathered(entries).map((run) => {
            const entry = ({ event, amid }: Told) => (
              <StoryEntry key={event.seq} event={event} amid={amid} party={game.party} mine={event.type === 'player_action' && event.actor === name} />
            );
            if (run.length < FEW) return run.map(entry);
            return (
              <details key={run[0]!.event.seq} className="entry gathered">
                <summary>{t('{count} eşya ve dinlenme olayı', { count: run.length })}</summary>
                {run.map(entry)}
              </details>
            );
          })}
          {game.gmBusy && (
            <article className="entry narration draft">
              <span className="entry-who">GM</span>
              {game.draft ? <Paragraphs text={game.draft} /> : <p className="thinking">{t('GM düşünüyor…')}</p>}
              {game.stopGm && (
                <button type="button" className="ghost small" onClick={game.stopGm}>
                  {t('Durdur')}
                </button>
              )}
            </article>
          )}
          {game.gmWriting && !game.gmBusy && (
            <article className="entry narration draft">
              <span className="entry-who">GM</span>
              <p className="thinking">{t('GM yazıyor…')}</p>
            </article>
          )}
        </Words>
        </Fight>
        {quiet && firstCharacter && (
          <div className="next-step">
            <h2>{t('Masa boş')}</h2>
            <p>{t('Macera, ilk karakterle başlar. Kendin oluşturabilir ya da hazır birini seçebilirsin.')}</p>
            <button type="button" disabled={game.status !== 'open'} onClick={firstCharacter}>
              {t('Karakter oluştur')}
            </button>
          </div>
        )}
        {quiet && hasCharacter && game.scene === null && onChooseScenario && (
          <div className="next-step">
            <h2>{t('Macera nerede başlasın?')}</h2>
            <p>{t('Bir senaryo seç, GM açılış sahnesini anlatsın. Ya da aşağıya ne yaptığını yaz, serbest oynayın.')}</p>
            <button type="button" onClick={onChooseScenario}>
              {t('Senaryo seç')}
            </button>
          </div>
        )}
        {game.gm && entries.length === 0 && <p className="empty">{t('Henüz bir şey olmadı. Sahneyi anlatarak başla; oyuncuların yazdıkları gelen kutusuna düşer.')}</p>}
        {quiet && hasCharacter && (game.scene !== null || !onChooseScenario) && entries.length === 0 && composer === undefined && (
          <p className="empty">{t('Henüz bir şey olmadı. Karakterinin ne yaptığını yaz, GM oradan devam etsin.')}</p>
        )}
      </div>
      {onShop && <ShopButton game={game} onOpen={onShop} />}
      {game.combat && <CombatPanel game={game} combat={game.combat} />}
      {composer !== undefined ? (
        <div className="actionbar">{composer}</div>
      ) : !firstCharacter && me?.dead && game.settings ? (
        <Fallen game={game} me={me} {...(onRejoin ? { onRejoin } : {})} />
      ) : (
        !firstCharacter && <ActionBar game={game} typed={typed} drafted={drafted} keys={!fighting} {...(onCreate ? { onCreate } : {})} />
      )}
    </section>
  );
}

const Words = createContext<Reader>((text) => [{ text }]);
/** Who fights, what they shout and how they die. */
const Fight = createContext<{ fighters: ReadonlyMap<string, Someone>; tale: Tale; latest?: number }>({ fighters: new Map(), tale: new Map() });

/** Kinds of words the rules have a text for. */
const EXPLAINED: ReadonlySet<WordKind> = new Set(['feature', 'spell', 'condition']);

/** A text with its names, spells, damage and the like in their colours. `rules`: a line of the rules rather than someone's story. */
const Worded = memo(function Worded({ text, rules = false }: { text: string; rules?: boolean }) {
  return useContext(Words)(text, rules).map(({ text: words, kind }, index) =>
    rules && kind && EXPLAINED.has(kind) ? (
      <Term key={index} name={words} kind={kind} />
    ) : kind ? (
      <span key={index} className={`word-${kind}`}>
        {words}
      </span>
    ) : (
      words
    ),
  );
});

/** Reads with every name the table knows by now; the same reader for as long as there is no new one. */
function useReader(game: GameView): Reader {
  const { party, combat, events } = game;
  const named = useMemo(() => namedAt({ party, combat, events }), [party, combat, events]);
  const known = [...named].join('|');
  // `known` says all that is in `named`.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => readerOf(named), [known]);
}

/** Everyone the log can speak of, also when their fight is over, what the enemies let out and how they died. */
function useFight({ events, combat, settings }: GameView) {
  const voices = settings?.current.voices ?? 'speech';
  return useMemo(() => {
    const fighters = foughtAt(events, combat);
    const latest = events.findLast((event) => event.type === 'combat')?.seq;
    return { fighters, ...(latest === undefined ? {} : { latest }), tale: taleOf(events, (id) => fighters.get(id), voices) };
  }, [events, combat, voices]);
}

function Paragraphs({ text }: { text: string }) {
  return (
    <>
      {text.split(/\n{2,}/).map((paragraph, index) => (
        <p key={index}>
          <Worded text={paragraph} />
        </p>
      ))}
    </>
  );
}

/** Who an action belongs to: the character when the player has picked one, otherwise the player. */
function actionWho(event: Extract<GameEvent, { type: 'player_action' }>, party: readonly PartyMember[]): string {
  const character = event.characterId ? party.find((member) => member.id === event.characterId) : undefined;
  return character && character.name !== event.actor ? `${character.name} (${event.actor})` : event.actor;
}

function StoryEntry({ event, amid, party, mine }: Told & { party: readonly PartyMember[]; mine: boolean }) {
  switch (event.type) {
    case 'narration':
      return (
        <article className="entry narration">
          <span className="entry-who">GM</span>
          <Paragraphs text={event.text} />
        </article>
      );
    case 'player_action':
      return (
        <article className={`entry action${mine ? ' action-mine' : ''}`}>
          <span className="entry-who">{actionWho(event, party)}</span>
          <p>
            <Worded text={event.text} />
          </p>
        </article>
      );
    case 'ability_check':
    case 'saving_throw':
      return (
        <article className={`entry check ${event.success ? 'success' : 'failure'}`}>
          <span className="check-title">{checkTitle(event)}</span>
          <span className="check-math">{checkMath(event)}</span>
          <strong>{event.success ? t('Başarılı') : t('Başarısız')}</strong>
          {event.reason && (
            <span className="check-reason">
              <Worded text={event.reason} />
            </span>
          )}
        </article>
      );
    case 'combat': {
      const short = amid ? null : castSummary(event, party);
      return short === null ? <FightLines event={event} /> : (
        <article className="entry rules" lang="en">
          <p>
            <Worded text={short} rules />
          </p>
        </article>
      );
    }
    case 'character':
      return (
        <article className="entry rules" lang="en">
          <p>
            <Worded text={event.text} rules />
          </p>
        </article>
      );
    case 'dice_roll':
      return event.open ? (
        <article className="entry check">
          <span className="check-title">{event.actor}</span>
          <span className="check-math">{rollMath(event)}</span>
          <strong>{event.result.total}</strong>
          {event.reason && <span className="check-reason">{event.reason}</span>}
        </article>
      ) : null;
  }
}

/** A piece of the fight: each line with the mark of what it tells, under whose turn it is. */
function FightLines({ event }: { event: CombatLogEvent }) {
  const { fighters, tale, latest } = useContext(Fight);
  const lines = logLines(event, (id) => fighters.get(id), tale.get(event.seq));
  if (lines.length === 0) return null;
  return (
    <article className="entry rules fight-lines" lang="en">
      {lines.map((line, index) => {
        if ('turn' in line)
          return (
            <h3 key={index} className={`line-turn word-${line.turn.side === 'party' ? 'friend' : 'foe'}`}>
              {line.turn.name}
            </h3>
          );
        const icon = line.kind && LINE_ICONS[line.kind];
        return (
          <p key={index} className={`line-${line.kind ?? 'quiet'}`}>
            {icon && <Icon name={icon} />}
            <span>
              <Newest value={event.seq === latest}>
                <Worded text={line.text} rules />
              </Newest>
            </span>
          </p>
        );
      })}
    </article>
  );
}

/** Asks which character this player speaks for, while they have none. */
function CharacterPicker({ game, onCreate }: { game: GameView; onCreate?: () => void }) {
  const { claim } = game;
  if (!claim) return null;
  return (
    <div className="picker" role="group" aria-label={t('Karakter seçimi')}>
      <span className="entry-who">{t('Kimi oynuyorsun?')}</span>
      <div className="picker-list">
        {onCreate && (
          <button type="button" className="ghost picker-option" disabled={game.status !== 'open'} onClick={onCreate}>
            <Icon name="adventurer" />
            <span>
              <strong>{t('Yeni karakter')}</strong>
              <small>{t('Kendin oluştur ya da hazır birini seç')}</small>
            </span>
          </button>
        )}
        {game.party.map((member) => (
          <button
            key={member.id}
            type="button"
            className="ghost picker-option"
            disabled={member.player !== null || game.status !== 'open'}
            onClick={() => claim(member.id)}
          >
            <Icon name={classIcon(member.className)} />
            <span>
              <strong>{member.name}</strong>
              <small>
                {member.player ? t('Oynayan: {player}', { player: member.player }) : `${member.species} ${classText(member)}`}
                {!member.player && !member.mine && t(' · sahibi şu an yok, onun yerine oynarsın')}
              </small>
            </span>
          </button>
        ))}
      </div>
      {game.partyFull && game.removeCharacter && (
        <p className="hint">{t('Parti dolu. Yeni bir karakter için önce grup şeridini genişletip birini çıkar.')}</p>
      )}
    </div>
  );
}

/** The caster this browser plays, with the spells it can name in a sentence to cast them. */
function casterOf({ party, combat }: GameView): { me: PartyMember; spells: SpellStat[]; casts: CastOption[]; lacking: readonly LackingSpell[] } | null {
  const me = party.find((member) => member.isMe);
  if (!me || !(me.casts || me.lacking) || combat) return null;
  // Named all the same, cantrips too, so that the player hears why it does not work.
  const lacking = me.lacking ?? [];
  // A cantrip costs nothing, so there is nothing to tell or to ask.
  const casts = (me.casts ?? []).filter((option) => option.level > 0 && option.targets?.useful.length !== 0);
  const spells = [...me.spells, ...me.spellItems.flatMap((item) => item.spells)].filter((spell) => casts.some((option) => option.spell === spell.key) || lacking.some((short) => short.spell === spell.key));
  return { me, spells, casts, lacking };
}

function mentionsCast(game: GameView, text: string): boolean {
  const caster = casterOf(game);
  return caster !== null && spellInText(text, caster.spells) !== null;
}

/** The spell that goes with the message, picked from the list or spoken of in the text: its chip, and the casting to send along. */
function useCasting(game: GameView, text: string, { cast: draft, setCast }: Drafted): { chip: ReactNode; draft: CastDraft; cast?: SpellCast; ready: boolean; alone: boolean } | null {
  const added = draft?.added === true;
  useEffect(() => {
    if (text === '' && draft && !added) setCast(null);
  }, [text, draft, added, setCast]);
  const caster = casterOf(game);
  const lackingWhy = useLackingText(caster?.lacking);
  if (!caster) return null;
  const { me } = caster;
  const spoken = spellInText(text, caster.spells);
  let spell = spoken;
  let option = spoken ? castingInText(caster.casts, spoken.key, text) : undefined;
  if (added) {
    option = optionOf(me.casts, draft);
    const known = draft.item === null ? me.spells : (me.spellItems.find(({ key }) => key === draft.item)?.spells ?? []);
    spell = known.find(({ key }) => key === draft.spell) ?? null;
  }
  const short = !added && spoken && !option ? caster.lacking.find((one) => one.spell === spoken.key) : undefined;
  if (short && spoken) {
    const its: CastDraft = { casterId: me.id, spell: spoken.key, level: spoken.level, item: null };
    if (draft?.declined && draft.spell === its.spell) return null;
    return { chip: <LackingChip spell={spoken} why={lackingWhy(short)} onRemove={() => setCast({ ...its, declined: true })} />, draft: its, ready: true, alone: false };
  }
  if (!spell || !option) return null;
  const its: CastDraft = { casterId: me.id, spell: spell.key, level: option.from?.level ?? spell.level, item: option.from?.key ?? null, ...(added ? { added } : {}) };
  const set = draft?.spell === its.spell && draft.item === its.item ? draft : null;
  if (set?.declined) return null;
  const plan = planOf(option, set, game.party, me.id, namedInText(text, game.party));
  const trouble = paymentsOf(option).length === 0 ? t('Büyü Hanesi kalmadı') : option.targets?.useful.length === 0 ? t('şu an kimsenin işine yaramaz') : undefined;
  const now = { ...its, plan };
  return {
    chip: (
      <CastChip
        key={`${its.item ?? ''} ${its.spell} ${its.level}`}
        spell={spell}
        option={option}
        plan={plan}
        casterId={me.id}
        party={game.party}
        {...(trouble ? { trouble } : {})}
        onChange={(next) => setCast({ ...its, plan: next })}
        // A text that speaks of the spell would bring it straight back.
        onRemove={() => setCast(spoken ? { ...its, spell: spoken.key, item: castingInText(caster.casts, spoken.key, text)?.from?.key ?? null, added: false, declined: true } : null)}
      />
    ),
    draft: now,
    ...(trouble ? {} : { cast: castOf(option, plan) }),
    // One that was only spoken of does not hold the words back when it cannot be cast.
    ready: trouble ? !added : !lacksTarget(option, plan),
    // Where only the GM can say what a fighting spell does, it takes the player's words.
    alone: added && !option.fightOnly,
  };
}

function ActionBar({ game, typed, drafted, keys, onCreate }: { game: GameView; typed: Typed; drafted: Drafted; /** Numbers pick a suggestion. */ keys: boolean; onCreate?: () => void }) {
  const { text, setText, leave, waiting } = useTyped(game, typed, drafted.setCast);
  const most = game.gmName ? MAX_ACTION_LENGTH_HUMAN_GM : MAX_ACTION_LENGTH;
  /** How many letters of what was pasted did not fit. */
  const [cut, setCut] = useState(0);
  const connected = game.status === 'open';
  const myAction = game.round?.myAction ?? null;
  const waited = useSecondsLeft(game.round?.until ?? null, LONGEST_ROUND_S);
  const canAct = connected && !game.gmBusy && myAction === null;
  const { suggestions, act, command } = game;
  const folded = useLook().suggestions === 'hide';
  const casting = useCasting(game, text, drafted);
  const wordless = text.trim().length === 0;
  // A spell waits for the one it is meant for. It can go without a word about it.
  const canSend = canAct && casting?.ready !== false && (!wordless || (casting?.alone === true && command !== undefined && !game.rollRequest));
  const adding = drafted.cast?.added === true;
  // Dictation writes into the box; the player still reads, fixes and sends it.
  const spokenBaseRef = useRef('');
  const dictation = useDictation(DICTATION_LANGUAGE, (spoken) => setText(withSpoken(spokenBaseRef.current, spoken, most)));
  const { drop: dropDictation, listening } = dictation;
  // The box stops growing at some point: the newest words have to stay in sight.
  const boxRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (listening) boxRef.current?.scrollTo({ top: boxRef.current.scrollHeight });
  }, [listening, text]);
  useGrow(boxRef, text);
  /** What the player writes or picks takes over from what is being said. */
  const write = useCallback(
    (next: string) => {
      dropDictation();
      setText(next);
    },
    [dropDictation, setText],
  );
  /** A suggestion that casts a spell, or meets one already added, goes to the box first, where the player sees what it spends. */
  const follow = useCallback((suggestion: string) => (adding || mentionsCast(game, suggestion) ? write(suggestion) : act(suggestion)), [game, act, adding, write]);

  const toggleDictation = () => {
    if (dictation.listening) {
      dictation.stop();
    } else {
      spokenBaseRef.current = text;
      dictation.start();
    }
  };

  const submit = () => {
    if (!canSend) return;
    const words = text.trim();
    if (!wordless) {
      if (!act(words, casting?.cast)) return;
    } else if (casting?.cast && command) command({ type: 'cast', actorId: casting.draft.casterId, ...casting.cast });
    // Words still on their way would land in the emptied box.
    dictation.drop();
    leave(words, casting?.draft ?? null);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };

  // Keys 1-4 pick a suggested action, unless the player is typing somewhere.
  useEffect(() => {
    if (!keys || !canAct || folded || suggestions.length === 0) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat || isTyping(event.target)) return;
      const suggestion = suggestions[Number(event.key) - 1];
      if (suggestion) {
        event.preventDefault();
        follow(suggestion.text);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [keys, canAct, folded, suggestions, follow]);

  const needsCharacter =
    game.claim !== undefined && (game.party.length > 0 || onCreate !== undefined) && !game.party.some((member) => member.isMe);

  // Without a character there is nobody to act for, so the box waits until one is picked.
  if (needsCharacter) {
    return (
      <div className="actionbar">
        <CharacterPicker game={game} {...(onCreate ? { onCreate } : {})} />
      </div>
    );
  }

  return (
    <div className="actionbar">
      {game.round?.others?.map(({ name, text: words }) => (
        <p key={name} className="round-said">
          <b>{name}</b> {words}
        </p>
      ))}
      {game.round && (
        <p className="round">
          <span role="status">{tx('{submitted}/{total} oyuncu eylemini gönderdi', { submitted: game.round.submitted, total: game.round.total })}</span>
          {waited !== null && <span className="round-left">{t('GM en geç {seconds} sn sonra başlar', { seconds: waited })}</span>}
          {myAction !== null && game.proceed && (
            <button type="button" className="ghost small" onClick={game.proceed}>
              {t('Beklemeden devam et')}
            </button>
          )}
        </p>
      )}

      {myAction !== null ? (
        <div className="sent">
          <span className="entry-who">{t('Eylemin gönderildi')}</span>
          <p>{myAction}</p>
          {game.retract && (
            <button type="button" className="ghost small" onClick={() => {
                // The words come back to be changed.
                setText(myAction);
                game.retract?.();
              }}>
              {t('Değiştir')}
            </button>
          )}
        </div>
      ) : (
        <>
          {suggestions.length > 0 && (
            <div className={`suggestions${folded ? ' suggestions-folded' : ''}`} role="group" aria-label={t('GM’in önerdiği eylemler')}>
              <button
                type="button"
                className="ghost small suggestions-fold"
                aria-expanded={!folded}
                title={folded ? t('Önerileri göster') : t('Önerileri gizle')}
                aria-label={folded ? t('Önerileri göster') : t('Önerileri gizle')}
                onClick={() => changeLook({ suggestions: folded ? 'show' : 'hide' })}
              >
                {folded && t('Öneriler ({count})', { count: suggestions.length })}
                <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                  <path d="M6 15l6-6 6 6" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              {!folded && suggestions.map((suggestion, index) => (
                <button
                  key={suggestion.id}
                  type="button"
                  className={`suggestion${suggestion.own ? ' suggestion-own' : ''}`}
                  title={suggestion.own ? t('Bu öneri yalnız sana') : undefined}
                  disabled={!canAct}
                  onClick={() => follow(suggestion.text)}
                >
                  {keys && <kbd aria-hidden="true">{index + 1}</kbd>}
                  {suggestion.own && <span className="suggestion-you">{t('Sana')}</span>}
                  {suggestion.text}
                </button>
              ))}
            </div>
          )}
          {casting?.chip}
          <form
            className={`composer${game.combat ? ' composer-inline' : ''}`}
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            <label htmlFor="action" className="visually-hidden">
              {t('Karakterin ne yapıyor?')}
            </label>
            <textarea
              id="action"
              ref={boxRef}
              rows={game.combat ? 1 : 2}
              enterKeyHint="send"
              value={text}
              maxLength={most}
              placeholder={
                game.gmBusy
                  ? t('GM anlatıyor…')
                  : casting && adding
                    ? casting.alone
                      ? t('İstersen nasıl yaptığını yaz')
                      : t('Büyüyle ne yaptığını yaz')
                    : suggestions.length > 0 && !folded
                    ? t('Ya da karakterinin ne yaptığını kendin yaz')
                    : t('Karakterin ne yapıyor?')
              }
              disabled={!connected}
              onPaste={({ clipboardData, currentTarget: { selectionStart, selectionEnd } }) => {
                const room = most - text.length + (selectionEnd - selectionStart);
                setCut(Math.max(0, clipboardData.getData('text').length - room));
              }}
              onChange={(event) => {
                if ((event.nativeEvent as InputEvent).inputType !== 'insertFromPaste') setCut(0);
                write(event.target.value);
              }}
              onKeyDown={onKeyDown}
            />
            {cut > 0 && (
              <p className="dictation-error" role="alert">
                {t('Metin çok uzundu: sondaki {count} harf sığmadı. Bir mesaj en çok {most} harf olur.', { count: cut, most })}
              </p>
            )}
            {dictation.error && (
              <p className="dictation-error" role="alert">
                {dictation.error}
              </p>
            )}
            <div className="composer-row">
              <span className={`hint${dictation.listening ? ' hint-live' : ''}`}>
                {dictation.listening
                  ? t('Dinliyorum… Bitirince mikrofona tekrar bas.')
                  : waiting && text === ''
                    ? t('Gönderiliyor…')
                    : text.length > most * 0.8
                    ? `${text.length}/${most}`
                    : t('Enter gönderir, Shift+Enter satır atlar')}
              </span>
              <div className="composer-buttons">
                <button
                  type="button"
                  className={`ghost mic${dictation.listening ? ' mic-on' : ''}`}
                  disabled={!dictation.supported || (!connected && !dictation.listening)}
                  aria-pressed={dictation.listening}
                  aria-label={dictation.listening ? t('Dinlemeyi durdur') : t('Sesle yaz')}
                  title={
                    dictation.supported
                      ? dictation.listening
                        ? t('Dinlemeyi durdur')
                        : t('Sesle yaz: söylediğin kutuya yazılır')
                      : t('Bu tarayıcı konuşma tanımayı desteklemiyor (Chrome ya da Safari gerekir)')
                  }
                  onClick={toggleDictation}
                >
                  <Icon name="microphone" />
                </button>
                <button type="submit" disabled={!canSend}>
                  {wordless && casting?.alone ? t('Büyüyü yap') : t('Gönder')}
                </button>
              </div>
            </div>
          </form>
        </>
      )}
    </div>
  );
}
