import { translate } from './translate.mjs';

const TOKEN = document.querySelector('meta[name="panel-token"]').content;
const POLL_MS = 1500;
const LID_KEY = 'dnd.lid';

const $ = (id) => document.getElementById(id);
const LANGUAGES = { tr: { name: 'Türkçe', locale: 'tr-TR' }, en: { name: 'English', locale: 'en-GB' } };
const KINDS = { automatic: 'Kendiliğinden alındı', manual: 'Sen aldın', 'before-change': 'Bir değişiklikten hemen önce', 'before-update': 'Yeni sürüme geçmeden önce', uploaded: 'Dosyadan getirildi' };
const KEY_PAGES = {
  'claude-api': 'platform.claude.com',
  openai: 'platform.openai.com',
  gemini: 'aistudio.google.com',
  grok: 'console.x.ai',
};
const GM_NOTES = { claude: 'Claude aboneliğinle. Anahtar gerekmez.' };
/** Shown for a stored key. Always as many, so that not even its length can be seen. */
const STARS = '*'.repeat(24);
const OTHER_MODEL = 'other';
const LOCAL_PROBLEMS = { tools: 'araç kullanamıyor', context: 'bağlamı kısa' };

let state = null;
let language = 'tr';
/** The translations into the language shown; none for Turkish, in which the texts are written. */
let words = {};
/** The panel's own guess, until the next look, that something was started. */
let sending = false;
/** A problem the host closed; the same one is not shown again. */
let dismissed = null;
let gone = false;

/* ------------------------------ language ------------------------------ */

const t = (text, values) => translate(words, text, values);
const when = (at) => new Intl.DateTimeFormat(LANGUAGES[language].locale, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(at));

/** The texts that stand in the page itself, with what they say in Turkish. */
const standing = [];
const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
while (walker.nextNode()) if (walker.currentNode.data.trim()) standing.push({ node: walker.currentNode, text: walker.currentNode.data });
const labelled = [...document.querySelectorAll('[aria-label]')].map((node) => ({ node, text: node.ariaLabel }));

/** Shows everything in this language from now on. */
async function speak(wanted) {
  if (wanted === language) return;
  words = wanted === 'tr' ? {} : await call(`/${wanted}.json`);
  language = wanted;
  document.documentElement.lang = wanted;
  for (const { node, text } of standing) node.data = text.replace(/\S.*\S|\S/s, (told) => t(told));
  for (const { node, text } of labelled) node.ariaLabel = t(text);
  drawn.clear();
}

/** A problem's title and help. The name in it can be a text of the panel's own, such as "Claude (API anahtarı)". */
function told({ title, help, values = {} }) {
  const shown = Object.fromEntries(Object.entries(values).map(([name, value]) => [name, t(value)]));
  return { title: t(title, shown), help: t(help, shown) };
}

/* ------------------------------ talking to the panel's server ------------------------------ */

async function call(path, options = {}) {
  let answer;
  try {
    answer = await fetch(path, { ...options, headers: { 'x-panel-token': TOKEN, ...options.headers } });
  } catch {
    throw Object.assign(new Error('gone'), { gone: true });
  }
  const body = await answer.json().catch(() => ({}));
  if (!answer.ok) throw Object.assign(new Error(body.title), body);
  return body;
}

const act = (name, input = {}) => call(`/api/do/${name}`, { method: 'POST', body: JSON.stringify(input), headers: { 'content-type': 'application/json' } });

async function refresh() {
  if (gone) return;
  try {
    state = await call('/api/state');
    await speak(state.language.chosen ?? 'tr');
    draw();
  } catch (error) {
    if (error.gone) showGone();
    else if (error.title === 'Panel yenilendi') location.reload();
  }
}

/** Runs one action and shows it at once. Problems of the whole box come back with the state; a dialog shows its own. */
async function run(name, input, dialog) {
  sending = true;
  dismissed = null;
  if (dialog) dialogProblem(dialog, null);
  draw();
  const soon = setTimeout(refresh, 150);
  try {
    return await act(name, input);
  } catch (error) {
    if (error.gone) showGone();
    else if (dialog) {
      dismissed = JSON.stringify([error.title, error.detail]);
      dialogProblem(dialog, error);
    }
    return null;
  } finally {
    clearTimeout(soon);
    sending = false;
    await refresh();
  }
}

function showGone() {
  if (gone) return;
  gone = true;
  const note = document.createElement('div');
  note.className = 'closed-box';
  const title = document.createElement('h2');
  title.textContent = t('Kutu kapandı');
  const help = document.createElement('p');
  help.textContent = t('Oyunun kaydedildi. Bu pencereyi kapatabilirsin; yeniden oynamak için Tavernbox’a çift tıkla.');
  note.append(title, help);
  document.body.replaceChildren(note);
}

/* ------------------------------ drawing ------------------------------ */

const show = (id, visible) => ($(id).hidden = !visible);
const text = (id, value) => {
  if ($(id).textContent !== value) $(id).textContent = value;
};

function element(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

/** Rebuilds a list only when what it shows changed, so a button does not vanish under the pointer. */
const drawn = new Map();
function list(id, items, make) {
  const key = JSON.stringify(items);
  if (drawn.get(id) === key) return;
  drawn.set(id, key);
  $(id).replaceChildren(...items.map(make));
}

const isBusy = () => sending || state?.task != null;

/** The way from a new box to a table with friends; the first step not done is the one the big button does. */
function steps() {
  return [
    { id: 'open', label: 'Masayı kur', done: state.installed && (state.open || (state.players?.length ?? 0) > 0) },
    { id: 'gm', label: 'Game Master’ı çağır', done: state.gm.ready },
    { id: 'account', label: 'Hesabını aç', done: (state.players?.length ?? 0) > 0 },
    { id: 'friends', label: 'Arkadaşlarını davet et', done: state.invite.open || (state.players?.length ?? 0) > 1 },
  ];
}

const SCENES = {
  install: ['Masayı kuralım', 'Tek tıkla oyunun bütün parçaları hazırlanır. İlk kurulum internet hızına göre birkaç dakika sürebilir.', 'Masayı kur', () => run('open')],
  closed: ['Masa seni bekliyor', 'Açtığında oyun kaldığı yerden sürer.', 'Masayı aç', () => run('open')],
  signIn: ['Game Master’ı çağır', 'Hikâyeyi Claude anlatır. Hesabını bağlamak için açılan sayfada giriş yap.', 'Claude hesabını bağla', () => run('gmSignIn')],
  key: ['Game Master’ı çağır', 'Bir yapay zekâ anlatacaksa seç ve anahtarını gir. Aranızdan biri Game Master olacaksa buna gerek yok, oyuna girebilirsin.', 'Game Master’ı seç', () => openDialog('gm-dialog')],
  account: ['Hesabını aç', 'Oyun tarayıcında açılacak. Arkadaşlarından önce sen kaydol.', 'Oyuna gir', () => run('play')],
  open: ['Masa kuruldu', 'Oyuna girebilir, arkadaşlarını çağırabilirsin. Oyun sürerken bilgisayarını açık tut.', 'Oyuna gir', () => run('play')],
};

function scene() {
  if (!state.installed) return SCENES.install;
  if (!state.open) return SCENES.closed;
  if (!state.gm.ready) return state.gm.id === 'claude' ? SCENES.signIn : SCENES.key;
  if (!state.players?.length) {
    const [title, help, ...rest] = SCENES.account;
    return [title, state.hasOldGame ? 'Oyun tarayıcında açılacak. Arkadaşlarından önce sen kaydol; eski oyunun ilk kaydolana geçer.' : help, ...rest];
  }
  return SCENES.open;
}

function draw() {
  if (!state || gone) return;
  const busy = isBusy();
  const [title, help, action] = scene();
  text('board-title', t(title));
  text('board-help', t(help));
  text('main-action', t(action));
  text('lamp', t(state.open ? 'Masa açık' : 'Masa kapalı'));
  $('lamp').className = state.open ? 'lamp on' : 'lamp';
  show('main-action', !busy);
  show('play-without-gm', !busy && state.open && !state.gm.ready && state.gm.id !== 'claude');
  show('close-table', state.open && !busy);
  show('working', busy);
  text('working-label', `${t(state.task?.label ?? 'Bir saniye')}…`);

  const way = steps();
  const next = way.findIndex((step) => !step.done);
  show('steps', next !== -1);
  list('steps', way.map((step, index) => ({ label: t(step.label), kind: step.done ? 'done' : index === next ? 'now' : '', mark: step.done ? '✓' : String(index + 1) })), ({ label, kind, mark }) =>
    element('li', { className: kind }, element('span', { textContent: mark, ariaHidden: 'true' }), label),
  );

  drawInvite();
  drawGm();
  drawSaves();
  show('language', state.language.offered.length > 1);

  show('update', state.update !== null);
  text('update-text', state.update === null ? '' : t('Yeni sürüm çıktı: {version}. Kayıtların ve ayarların yerinde kalır.', { version: state.update }));

  const { problem } = state;
  const shown = problem && !sending && dismissed !== JSON.stringify([problem.title, problem.detail]);
  show('problem', Boolean(shown));
  if (shown) {
    const { title: what, help: advice } = told(problem);
    text('problem-title', what);
    text('problem-help', advice);
    text('problem-detail', problem.detail);
    show('problem-more', problem.detail !== '');
  }
  for (const button of document.querySelectorAll('button:not([data-close]):not(#problem-close), #upload')) button.disabled = busy || button.dataset.off === 'yes';
}

/** Copies what this element says. Where the browser refuses, the text stays marked, ready for Ctrl+C. */
async function copyFrom(node) {
  try {
    await navigator.clipboard.writeText(node.textContent);
    return true;
  } catch {
    getSelection().selectAllChildren(node);
    return document.execCommand('copy');
  }
}

function drawInvite() {
  const { invite } = state;
  show('uninvite', invite.open);
  show('invite', !invite.open);
  show('tailscale', !invite.tailscale && !invite.site);
  show('cloudflare', invite.tailscale);
  text(
    'invite-help',
    t(
      !invite.open
        ? 'Arkadaşların evlerinden katılsın. Her masanın kendi linki olur.'
        : invite.reachable === null && invite.slow
          ? invite.tailscale
            ? 'Tailscale adresini hazırlıyor. İlk seferde on dakika sürebilir. Hazır olunca kopyalama düğmesi açılır.'
            : 'Cloudflare bu linki hâlâ yayımlamadı. Bazen yarım saati bulabiliyor. Daveti kapatma: yenisi beklemeyi baştan başlatır. Hazır olunca kopyalama düğmesi açılır. Beklemek istemezsen sabit linke geç.'
          : invite.reachable === null
            ? 'Link hazırlanıyor. Çalıştığını görünce kopyalama düğmesi açılır; bir iki dakika sürebilir.'
            : invite.reachable === false
              ? 'Linkin dışarıdan çalıştığını göremedim. Birazdan yeniden dene ya da daveti kapatıp aç.'
              : invite.fixed
                ? 'Linki gönder, tıklayan masana gelir. Bu link hep aynı kalır.'
                : 'Linki gönder, tıklayan masana gelir. Daveti kapatıp açarsan link değişir.',
    ),
  );
  list('tickets', invite.open ? invite.tables.map((table) => ({ ...table, early: invite.reachable === null })) : [], (table) => {
    const label = table.early ? 'Link hazırlanıyor' : 'Linki kopyala';
    const link = element('span', { textContent: table.link });
    const copy = element('button', { type: 'button', textContent: t(label) });
    // Opened too early, a friend's computer would remember for a while that the address does not exist.
    if (table.early) copy.dataset.off = 'yes';
    copy.addEventListener('click', async () => {
      copy.textContent = t((await copyFrom(link)) ? 'Kopyalandı' : 'Ctrl+C’ye bas');
      setTimeout(() => (copy.textContent = t(label)), 4000);
    });
    return element('li', {}, element('div', {}, element('strong', { textContent: table.name }), link), copy);
  });
}

function drawGm() {
  const { gm } = state;
  const own = gm.id === 'claude';
  text(
    'gm-help',
    t(
      gm.ready
        ? gm.id === 'local' && !gm.model
          ? 'Hikâyeyi bu bilgisayarda yüklü olan model anlatıyor.'
          : gm.id === 'local'
            ? 'Hikâyeyi bu bilgisayardaki model anlatıyor: {model}.'
            : 'Hikâyeyi {name} anlatıyor. Model: {model}.'
        : !state.installed
          ? 'Hikâyeyi bir yapay zekâ anlatır. Masa kurulunca hesabını bağlarsın.'
          : own
            ? gm.signedIn === undefined
              ? 'Claude hesabına bakılıyor.'
              : 'Hikâyeyi Claude anlatacak. Önce hesabını bağla.'
            : '{name} için anahtar gerekiyor.',
      { name: t(gm.name), model: gm.options.flatMap((option) => option.models).find(({ id }) => id === gm.model)?.name ?? gm.model },
    ),
  );
  show('gm-sign-in', state.installed && own && gm.signedIn === false);
  $('gm-test').dataset.off = gm.ready && state.installed ? 'no' : 'yes';
}

function drawSaves() {
  const { saves } = state;
  const last = saves.backups[0];
  const where = t(saves.cloud ? 'Oyunların bulutta duruyor.' : 'Oyunların bu bilgisayarda duruyor.');
  text('saves-help', `${where} ${last ? t('Son yedek: {when}.', { when: when(last.at) }) : t('Masa her açılıp kapandığında yedeği alınır.')}`);
  list('backups', saves.backups, ({ name, at, kind }) => {
    const restore = element('button', { type: 'button', className: 'second', textContent: t('Buna dön') });
    confirmTwice(restore, t('Eminim, dön'), async () => {
      if (await run('restore', { name }, $('saves-dialog'))) $('saves-dialog').close();
    });
    return element('li', {}, element('div', {}, when(at), element('small', { textContent: t(KINDS[kind]) })), restore);
  });
  if (saves.backups.length === 0) $('backups').replaceChildren(element('li', { textContent: t('Henüz yedek yok.') }));
  show('cloud-local', !saves.cloud);
  show('cloud-away', Boolean(saves.cloud));
  text('cloud-name', saves.cloud ?? '');
  text('password-help', t(state.players?.length ? 'Yeni şifre hemen geçerli olur ve oyuncu her yerde çıkış yapmış olur.' : 'Henüz kaydolmuş oyuncu yok.'));
  list('players', state.players ?? [], (username) => {
    const give = element('button', { type: 'button', className: 'second', textContent: t('Yeni şifre ver') });
    confirmTwice(give, t('Eminim, ver'), async () => {
      const answer = await run('password', { username }, $('password-dialog'));
      if (!answer) return;
      $('password-new').replaceChildren(`${t('{name} için yeni şifre:', { name: username })} `, element('code', { textContent: answer.password }));
      show('password-new', true);
    });
    return element('li', {}, username, give);
  });
}

/** Asks once more on the button itself. */
function confirmTwice(button, sure, work) {
  const label = button.textContent;
  let asked = false;
  button.addEventListener('click', () => {
    if (asked) return void work();
    asked = true;
    button.textContent = sure;
    setTimeout(() => {
      asked = false;
      button.textContent = label;
    }, 4000);
  });
}

/* ------------------------------ dialogs ------------------------------ */

function dialogProblem(dialog, problem) {
  const said = problem && told(problem);
  for (const line of dialog.querySelectorAll('.dialog-problem')) {
    line.hidden = !problem;
    line.textContent = said ? [said.title, said.help].filter(Boolean).join('. ') : '';
  }
}

const PREPARE = {
  'gm-dialog': () => {
    const { gm } = state;
    const online = gm.options.filter((option) => option.id !== 'local');
    const options = online.map((option) => {
      const radio = element('input', { type: 'radio', name: 'gm', value: option.id, checked: option.id === (gm.id === 'local' ? online[0].id : gm.id) });
      const note = GM_NOTES[option.id] ?? (option.hasKey ? 'Anahtarı kayıtlı.' : 'Kendi anahtarınla; kullandıkça ücretlenir.');
      return element('label', { className: 'choice' }, radio, element('span', {}, t(option.name), element('small', { textContent: t(note) })));
    });
    $('gm-choices').replaceChildren(...options);
    document.querySelector(`input[name="gm-place"][value="${gm.id === 'local' ? 'local' : 'online'}"]`).checked = true;
    $('gm-url').value = gm.localUrl;
    localModels = null;
    drawGmFields();
  },
  'cloud-dialog': () => {
    $('cloud-url').value = '';
    for (const id of ['cloud-found', 'cloud-move', 'cloud-use']) show(id, false);
    show('cloud-check', true);
  },
  'password-dialog': () => show('password-new', false),
  'report-dialog': () => show('report-note', false),
  'language-dialog': () => {
    const options = state.language.offered.map((id) => element('label', { className: 'choice' }, element('input', { type: 'radio', name: 'language', value: id, checked: id === language }), element('span', { lang: id, textContent: LANGUAGES[id].name })));
    $('language-choices').replaceChildren(...options);
  },
  'site-dialog': () => {
    $('site-url').value = state.invite.site;
    $('site-own').checked = state.invite.own;
  },
};

function openDialog(id) {
  dialogProblem($(id), null);
  PREPARE[id]?.();
  $(id).showModal();
}

/** What the local server answered when it was asked for its models; null until then. */
let localModels = null;

const isLocal = () => document.querySelector('input[name="gm-place"]:checked')?.value === 'local';
const chosenGm = () => state.gm.options.find((option) => option.id === (isLocal() ? 'local' : document.querySelector('input[name="gm"]:checked')?.value));

function drawGmFields() {
  const option = chosenGm();
  const local = option.id === 'local';
  show('gm-choices', !local);
  show('gm-url-field', local);
  show('gm-find', local);
  show('gm-key-field', local || option.needsKey);
  text('gm-key-label', t(local ? 'Anahtar (yalnızca sunucu isterse)' : 'Anahtar'));
  text('gm-key-help', local ? '' : t('Anahtarını {page} adresinden alırsın. Yalnızca bu bilgisayarda saklanır.', { page: KEY_PAGES[option.id] }));
  hideKey(option.hasKey);
  drawModels();
}

/** A stored key shows as stars and cannot be read back, only replaced. */
function hideKey(stored) {
  const field = $('gm-key');
  field.readOnly = stored;
  field.type = stored ? 'text' : 'password';
  field.value = stored ? STARS : '';
  show('gm-key-change', stored);
}

function drawModels() {
  const option = chosenGm();
  const local = option.id === 'local';
  const models = local
    ? [{ id: '', name: t('LM Studio’da yüklü olan') }, ...(localModels ?? []).map(({ id, loaded, problem }) => ({ id, name: id, note: problem ? LOCAL_PROBLEMS[problem] : loaded ? 'yüklü' : '', off: problem !== null }))]
    : option.models;
  const current = option.id === state.gm.id ? (state.gm.model ?? '') : models[0].id;
  // One that is written in .env, or that the local server was not asked about yet.
  if (!models.some(({ id }) => id === current)) models.push({ id: current, name: current });
  const items = models.map(({ id, name, note, off = false }) => element('option', { value: id, textContent: note ? `${name} (${t(note)})` : name, disabled: off }));
  if (!local) items.push(element('option', { value: OTHER_MODEL, textContent: t('Başka bir model…') }));
  $('gm-model').replaceChildren(...items);
  $('gm-model').value = current;
  $('gm-model-name').value = '';
  drawModelName();
  text('gm-model-help', !local ? '' : localModels === null ? t('Listeden seçmek için modelleri getir.') : t(localModels.length ? '{count} model bulundu.' : 'Sunucuda indirilmiş bir model yok.', { count: localModels.length }));
}

const drawModelName = () => show('gm-model-name', $('gm-model').value === OTHER_MODEL);

/** The key, when the host typed one: the stars of a stored one are not a key. */
const typedKey = () => ($('gm-key').readOnly || !$('gm-key').value ? {} : { key: $('gm-key').value });

$('gm-place').addEventListener('change', drawGmFields);
$('gm-choices').addEventListener('change', drawGmFields);
$('gm-model').addEventListener('change', drawModelName);
$('gm-key-change').addEventListener('click', () => {
  hideKey(false);
  $('gm-key').focus();
});
$('gm-url').addEventListener('input', () => {
  if (localModels === null) return;
  localModels = null;
  drawModels();
});
$('gm-find').addEventListener('click', async () => {
  const found = await run('gmLocalModels', { url: $('gm-url').value, ...typedKey() }, $('gm-dialog'));
  if (!found) return;
  localModels = found.models;
  drawModels();
});
$('gm-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const { id } = chosenGm();
  const model = $('gm-model').value === OTHER_MODEL ? $('gm-model-name').value : $('gm-model').value;
  if (await run('gmChoose', { id, model, ...typedKey(), ...(id === 'local' ? { url: $('gm-url').value } : {}) }, $('gm-dialog'))) $('gm-dialog').close();
});
$('language-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const id = document.querySelector('input[name="language"]:checked').value;
  if (await run('language', { id }, $('language-dialog'))) $('language-dialog').close();
});
$('site-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (await run('site', { url: $('site-url').value, own: $('site-own').checked }, $('site-dialog'))) $('site-dialog').close();
});

$('cloud-check').addEventListener('click', async () => {
  const found = await run('cloudCheck', { url: $('cloud-url').value }, $('cloud-dialog'));
  if (!found) return;
  const hasGames = found.tables.length > 0;
  text('cloud-found', t(hasGames ? 'Bağlandı. Bulutta zaten oyun var: {names}. Taşırsan bunların yerine bu bilgisayardakiler geçer.' : 'Bağlandı. Kayıtların taşınmaya hazır.', { names: found.tables.join(', ') }));
  show('cloud-found', true);
  show('cloud-check', false);
  show('cloud-move', true);
  show('cloud-use', hasGames);
});
$('cloud-url').addEventListener('input', () => {
  for (const id of ['cloud-found', 'cloud-move', 'cloud-use']) show(id, false);
  show('cloud-check', true);
});
const useCloud = (copy) => async () => {
  if (await run('cloudUse', { url: $('cloud-url').value, copy }, $('cloud-dialog'))) $('cloud-dialog').close();
};
$('cloud-move').addEventListener('click', useCloud(true));
$('cloud-use').addEventListener('click', useCloud(false));
$('cloud-leave').addEventListener('click', async () => {
  if (await run('cloudLeave', {}, $('cloud-dialog'))) $('cloud-dialog').close();
});

$('upload').addEventListener('change', async () => {
  const [file] = $('upload').files;
  $('upload').value = '';
  if (!file) return;
  dialogProblem($('saves-dialog'), null);
  try {
    await call('/api/upload', { method: 'POST', body: file });
  } catch (error) {
    dismissed = JSON.stringify([error.title, error.detail]);
    dialogProblem($('saves-dialog'), error);
  }
  await refresh();
});

/* ------------------------------ buttons ------------------------------ */

$('main-action').addEventListener('click', () => scene()[3]());
$('gm-test').addEventListener('click', async () => {
  text('gm-note', '');
  const result = await run('gmTest');
  if (result) text('gm-note', t(result.seconds ? 'Game Master hazır. İlk sahnesini {seconds} saniyede anlattı.' : 'Game Master hazır.', { seconds: Number(result.seconds).toLocaleString(LANGUAGES[language].locale) }));
});
$('shortcut').addEventListener('click', async () => {
  if (await run('shortcut')) text('more-note', t('Kısayol masaüstünde: Tavernbox.'));
});
$('report').addEventListener('click', async () => {
  const written = await run('report', {}, $('report-dialog'));
  if (!written) return;
  text('report-note', t('Dosya hazır: {name}. Klasörü açıldı.', { name: written.name }));
  show('report-note', true);
});
const quit = () => void call('/api/quit', { method: 'POST' }).then(showGone, () => {});
$('quit').addEventListener('click', () => (state?.open ? openDialog('quit-dialog') : quit()));
$('quit-sure').addEventListener('click', () => {
  $('quit-dialog').close();
  quit();
});
// Closing the window: with the table open, Tavernbox then asks whether the server may end.
window.addEventListener('pagehide', () => {
  if (!gone) void fetch('/api/left', { method: 'POST', keepalive: true, headers: { 'x-panel-token': TOKEN } }).catch(() => {});
});
$('problem-close').addEventListener('click', () => {
  if (state.problem) dismissed = JSON.stringify([state.problem.title, state.problem.detail]);
  draw();
});
document.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.open) openDialog(button.dataset.open);
  if ('close' in button.dataset) button.closest('dialog').close();
  if (button.dataset.do) void run(button.dataset.do, {}, button.closest('dialog') ?? undefined);
});

/* ------------------------------ the lid ------------------------------ */

/** The closed box, which a new host opens. It also asks for the language, in all of them, until one is chosen. */
function drawLid() {
  const { offered, chosen } = state.language;
  const asks = chosen === null && offered.length > 1;
  if (!asks && localStorage.getItem(LID_KEY)) return;
  const note = element('p', { className: 'dialog-problem', role: 'alert', hidden: true });
  const lid = element('div', { className: 'lid' }, element('img', { src: '/tavernbox.svg', alt: '' }), element('h2', { textContent: 'Tavernbox' }));
  const open = () => {
    localStorage.setItem(LID_KEY, 'open');
    lid.classList.add('off');
    $('box').inert = false;
    setTimeout(() => lid.remove(), 900);
  };
  if (asks) {
    const buttons = offered.map((id) => {
      const button = element('button', { type: 'button', lang: id, textContent: LANGUAGES[id].name });
      button.addEventListener('click', async () => {
        if (await run('language', { id }, lid)) open();
      });
      return button;
    });
    lid.append(element('p', { textContent: 'Hangi dilde oynayalım?' }), element('p', { lang: 'en', textContent: 'Which language shall we play in?' }), element('div', { className: 'row' }, ...buttons), note);
  } else {
    const button = element('button', { type: 'button', textContent: t('Kutuyu aç') });
    button.addEventListener('click', open);
    lid.append(element('p', { textContent: t('1-4 oyuncu · Game Master kutunun içinde') }), button);
  }
  $('box').inert = true;
  document.body.append(lid);
  lid.querySelector('button').focus();
}

await refresh();
if (state && !gone) drawLid();
$('box')?.removeAttribute('hidden');
setInterval(refresh, POLL_MS);
// Signing in to Claude happens in another window; coming back is the moment to look again.
window.addEventListener('focus', () => {
  if (state?.installed && state.gm.id === 'claude' && !state.gm.signedIn && !isBusy()) void run('gmCheck');
});
