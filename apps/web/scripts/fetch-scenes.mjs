// Collects backdrop pictures for the story panel from Wikimedia Commons.
//
//   node scripts/fetch-scenes.mjs search          candidates for every scene tag, with small previews
//   node scripts/fetch-scenes.mjs search tunnel vault   the same for these tags only, even if done before
//   node scripts/fetch-scenes.mjs pick picks.json download the chosen ones into src/assets/scenes/
//
// It asks Commons slowly (one search every nine seconds), so a full search takes
// about twenty minutes. If Commons refuses (HTTP 429) it stops; run it again later
// and it continues where it stopped. A tag whose searches failed is tried again too.
//
// With --guide in front (node scripts/fetch-scenes.mjs --guide search cleric) it does the
// same for the classes, subclasses and species of the guide, into src/guide/paintings/.
//
// Only public-domain and CC0 files are considered. `picks.json` maps a scene tag
// to a Commons file title: { "lighthouse": "File:Some painting.jpg" }.
// Run it from apps/web. It needs Node 22 and no packages.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const API = 'https://commons.wikimedia.org/w/api.php';
const USER_AGENT = 'SceneImageFetcher/1.0 (personal hobby use; low volume)';
const [set, ...command] = process.argv[2] === '--guide' ? process.argv.slice(2) : ['scenes', ...process.argv.slice(2)];
const GUIDE = set === '--guide';
const CANDIDATE_DIR = GUIDE ? '.scene-candidates-guide' : '.scene-candidates';
const OUTPUT_DIR = GUIDE ? path.join('src', 'guide', 'paintings') : path.join('src', 'assets', 'scenes');
const PREVIEW_WIDTH = 480;
const FINAL_WIDTH = 1280;
const PER_TAG = GUIDE ? 8 : 10;
/** Commons limits anonymous clients, so the script goes slowly and stops when it is told to. */
const SEARCH_PAUSE_MS = 9000;
const DOWNLOAD_PAUSE_MS = 3000;
const MAX_REFUSALS_IN_A_ROW = 3;
const BUSY_TRIES = 3;
const BUSY_PAUSE_MS = 30_000;

/**
 * Scene tags from the scenarios package and what to look for. An entry that starts
 * with "cat:" searches a Commons category and everything below it; the rest are
 * plain searches, where every word has to match.
 */
const SCENES = {
  'coastal-village': ['cat:Paintings of fishing villages', 'cat:Paintings of fishing ports', 'cat:Paintings of beaches', 'fishing village painting', 'Fischerdorf', 'coastal village painting'],
  lighthouse: ['cat:Paintings of lighthouses', 'lighthouse painting', 'Leuchtturm Gemälde'],
  'village-square': ['cat:Paintings of village festivals', 'cat:Paintings of kermesses', 'cat:Paintings of villages', 'cat:Paintings of markets', 'village festival painting', 'village square painting', 'Dorfplatz Gemälde'],
  'forest-glade': ['cat:Paintings of forests', 'forest interior painting', 'Shishkin forest', 'Waldlichtung'],
  'forge-hall': ['cat:Paintings of forges', "cat:Carceri d'invenzione", 'forge interior painting', 'Piranesi Carceri', 'Pandemonium John Martin'],
  'cliff-path': ['cat:Paintings of mountain passes', 'mountain path painting', 'mountain fog painting', 'Gebirgspfad'],
  'sea-cave': ['cat:Paintings of sea caves', 'cat:Paintings of caves', 'sea cave painting', 'grotto painting', 'Fingal Cave painting'],
  'forest-edge': ['Waldrand Gemälde', 'forest edge painting', 'edge of the wood painting', 'dark forest painting'],
  watermill: ['cat:Paintings of watermills', 'watermill painting', 'Wassermühle Gemälde'],
  'mountain-gate': ['cat:Paintings of campfires', 'cat:Paintings of canyons', 'campfire painting', 'mountain gorge painting', 'Felsentor Gemälde'],
  shipwreck: ['cat:Paintings of shipwrecks', 'shipwreck painting', 'Schiffbruch Gemälde'],
  tunnel: ['Piranesi Carceri', 'mine interior painting', 'cave interior painting', 'Bergwerk Gemälde'],
  vault: ['tomb interior painting', 'sepulchre painting', 'Hubert Robert vault', 'Krypta Gemälde'],
  'open-sea': ['Aivazovsky ship sea', 'cat:Paintings of ships at sea', 'ship stormy sea painting'],
  underwater: ['underwater painting', 'mermaid painting', 'Neptune sea painting', 'Meeresgrund Gemälde'],
  'sunken-ruin': ['ruins sea painting', 'Hubert Robert ruins', 'capriccio ruins painting'],
  'fey-court': ['Titania fairies painting', 'cat:Paintings of fairies', 'fairy dance painting', 'Elfen Gemälde'],
  'swamp-hut': ['swamp painting', 'marsh painting hut', 'Moor Gemälde Hütte', 'hut forest painting'],
  'mountain-pass': ['snow mountain pass painting', 'cat:Paintings of mountain passes', 'winter mountains painting'],
  'mountain-inn': ['tavern interior painting', 'cat:Paintings of inns', 'inn winter painting', 'Wirtshaus Gemälde'],
  'ice-cave': ['Eismeer Friedrich', 'icebergs painting', 'glacier painting', 'cat:Paintings of glaciers'],
  'ruined-tower': ['ruined castle painting', 'castle ruin moonlight painting', 'Burgruine Gemälde'],
  'lava-cavern': ['Vesuvius eruption painting', 'volcano eruption painting', 'cat:Paintings of volcanic eruptions'],
  'dwarf-hall': ['Gothic hall interior painting', 'cathedral interior painting', 'church interior Neefs', 'crypt columns painting'],
  'city-square': ['market square painting', 'Marktplatz Gemälde', 'cat:Paintings of town squares'],
  mansion: ['palace interior painting', 'castle interior painting', 'banquet hall painting'],
  cellar: ['cellar painting', 'wine cellar painting', 'alchemist laboratory painting', 'Keller Gemälde'],
  crypt: ['crypt painting', 'Granet crypt', 'monks cloister interior painting'],
  archive: ['library interior painting', 'scholar study painting', 'alchemist study painting', 'Bibliothek Gemälde'],
  'storm-coast': ['storm coast painting', 'cat:Paintings of storms', 'Sturm Küste Gemälde'],
  'sky-castle': ['castle clouds painting', 'castle mountain painting', 'Voyage of Life Cole', 'Burg Gemälde'],
  'drowned-city': ['deluge painting', 'flood city painting', 'Sintflut Gemälde', 'Destruction Course of Empire'],
  abyss: ['John Martin Bridge over Chaos', 'inferno Dante painting', 'chasm painting', 'Hölle Gemälde'],
};

/** The same for the guide, by class, subclass or species id. */
const GUIDE_ENTRIES = {
  barbarian: ['cat:Paintings of Vikings', 'Germanic warriors battle painting', 'Viking warrior painting', 'Barbaren Gemälde'],
  'path-of-the-berserker': ['Viking raid painting', 'Walküre Wikinger Gemälde', 'ancient battle warriors painting'],
  'path-of-the-wild-heart': ['eagle mountains painting', 'hunter wolves winter painting', 'cat:Paintings of bears'],
  'path-of-the-zealot': ['Thor giants painting', 'Valkyries painting', 'Ragnarok painting'],
  bard: ['cat:Paintings of lute players', 'minstrel painting', 'troubadour painting', 'The Bard painting'],
  'college-of-glamour': ['Titania fairies painting', 'fairy dance painting', 'elves dancing painting'],
  'college-of-lore': ['storyteller painting', 'concert musicians Baroque painting', 'poet reading painting'],
  'college-of-valor': ['trumpeter horse painting', 'Ossian painting', 'military musicians painting'],
  cleric: ['cat:Paintings of bishops', 'bishop saint painting', 'Saint Ambrose Theodosius painting', 'priest blessing painting'],
  'life-domain': ['cat:Paintings of the Good Samaritan', 'Good Samaritan painting', 'healing the sick painting', 'Elizabeth of Hungary painting'],
  'light-domain': ['Aurora Apollo painting', 'cat:Paintings of Apollo', 'Helios chariot painting', 'angel light painting'],
  'trickery-domain': ['cat:Paintings of masquerades', 'fortune teller painting', 'cardsharps painting', 'masquerade painting'],
  'war-domain': ['cat:Paintings of the Crusades', 'crusaders painting', 'knights battle painting', 'Saint George dragon painting'],
  druid: ['cat:Paintings of druids', 'druids painting', 'druid oak mistletoe painting', 'Stonehenge painting'],
  'circle-of-the-land': ['Stonehenge painting', 'old oak tree painting', 'dolmen painting'],
  'circle-of-the-moon': ['moonlight forest painting', 'stag moonlight painting', 'cat:Paintings of wolves'],
  'circle-of-the-sea': ['wave sea painting Aivazovsky', 'Neptune sea painting', 'stormy sea rocks painting'],
  'circle-of-the-stars': ['starry night sky painting', 'comet night painting', 'astronomer stars painting'],
  fighter: ['cat:Paintings of knights', 'knight armour painting', 'knights tournament painting', 'Ritter Gemälde'],
  'battle-master': ['general commanding battle painting', 'siege painting commander', 'cat:Paintings of sieges'],
  champion: ['cat:Paintings of gladiators', 'gladiators arena painting', 'jousting painting'],
  'eldritch-knight': ['knight vision painting', 'knight enchanted painting', 'Lohengrin Parsifal painting'],
  monk: ['cat:Paintings of monks', 'monk meditation painting', 'Buddhist monk painting', 'hermit monk mountain painting'],
  'warrior-of-mercy': ['monks caring sick painting', 'plague hospital painting', 'monk healing painting'],
  'warrior-of-shadow': ['night moonlight monk painting', 'ukiyo-e ninja', 'samurai night triptych'],
  'warrior-of-the-elements': ['volcano waterfall painting', 'dragon storm Japanese painting', 'waterfall mountain painting Japanese'],
  'warrior-of-the-open-hand': ['cat:Paintings of wrestling', 'wrestlers painting', 'sumo wrestlers triptych'],
  paladin: ['Joan of Arc painting', 'knight prayer vigil painting', 'Saint George dragon painting', 'Sir Galahad painting'],
  'oath-of-devotion': ['knight vow altar painting', 'accolade knighting painting', 'Holy Grail knights painting'],
  'oath-of-the-ancients': ['knight forest painting', 'Saint Hubert stag painting', 'knight fairies painting'],
  'oath-of-vengeance': ['Saint Michael devil painting', 'justice vengeance pursuing crime painting', 'horsemen apocalypse painting'],
  ranger: ['cat:Paintings of hunters', 'Robin Hood painting', 'hunter forest painting', 'archer forest painting'],
  'beast-master': ['hunter dogs forest painting', 'falconer painting', 'Diana hunting dogs painting'],
  'gloom-stalker': ['hunter night forest painting', 'poacher moonlight painting', 'dark forest night painting'],
  hunter: ['boar hunt painting', 'bear hunt painting', 'cat:Paintings of hunting'],
  rogue: ['cat:Paintings of bandits', 'bandits painting', 'robbers cave painting', 'smugglers painting'],
  'arcane-trickster': ['conjurer painting', 'conjuror trick painting', 'juggler magician painting'],
  assassin: ['assassination painting', 'dagger night murder painting', 'conspirators painting'],
  soulknife: ['duel night painting', 'duel masquerade painting', 'sleepwalker painting'],
  thief: ['pickpocket painting', 'thief stealing painting', 'treasure cave robbers painting'],
  sorcerer: ['sorceress painting', 'Circe painting', 'Medea painting', 'enchantress painting'],
  'clockwork-sorcery': ['orrery painting', 'clockmaker painting', 'alchemist clock painting'],
  'draconic-sorcery': ['cat:Paintings of dragons', 'dragon painting', 'Perseus Andromeda dragon painting'],
  'shadow-sorcery': ['ghost night painting', 'witches night painting', 'nightmare painting Fuseli'],
  'wild-magic-sorcery': ['witches sabbath painting', 'magic circle painting', 'chaos creation painting'],
  warlock: ['Faust Mephistopheles painting', 'Faust study painting', 'witches sabbath painting', 'pact with the devil painting'],
  'archfey-patron': ['Oberon Titania painting', 'cat:Paintings of fairies', 'Erlkönig Gemälde'],
  'celestial-patron': ['angel appearing painting', 'cat:Paintings of angels', 'heaven angels light painting'],
  'fiend-patron': ['Pandemonium painting', 'temptation Saint Anthony painting', 'Dante Virgil hell painting'],
  'great-old-one-patron': ['sea monster painting', 'kraken giant octopus', 'leviathan painting', 'abyss chaos painting'],
  wizard: ['cat:Paintings of alchemists', 'alchemist painting', 'Merlin painting', 'astrologer painting'],
  abjurer: ['magic circle painting', 'alchemist laboratory painting', 'scholar study candle painting'],
  diviner: ['crystal ball painting', 'astrologer painting', 'oracle painting', 'fortune teller painting'],
  evoker: ['volcano eruption night painting', 'lightning storm painting', 'Moses fire painting'],
  illusionist: ['magic lantern painting', 'phantasmagoria', 'dream vision painting'],
  dragonborn: ['dragon painting', 'Chinese dragon scroll painting', 'dragon clouds painting'],
  dwarf: ['Zwerge Gemälde', 'Nibelungen Alberich painting', 'gnomes dwarfs painting', 'mine forge workers painting'],
  elf: ['Elfen Gemälde', 'elves painting', 'elf king painting', 'fairies forest painting'],
  gnome: ['Gnomen Gemälde', 'Heinrich Schlitt', 'gnome painting forest', 'Kobold Gemälde'],
  goliath: ['giant painting', 'Polyphemus painting', 'The Colossus painting', 'Riesen Gemälde'],
  halfling: ['peasant feast painting', 'village kitchen painting', 'harvest meal painting', 'farmhouse interior family painting'],
  human: ['travellers road painting', 'medieval market town painting', 'pilgrims painting', 'caravan travellers painting'],
  orc: ['Orco Ariosto painting', 'ogre painting', 'troll painting Kittelsen', 'savage warriors battle painting'],
  tiefling: ['Mephistopheles painting', 'fallen angel painting', 'Lucifer painting', 'devil painting'],
};

const QUERIES = GUIDE ? GUIDE_ENTRIES : SCENES;

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class RateLimited extends Error {}

let refusals = 0;

/** Files are fetched only from Wikimedia's own hosts, whatever address a reply names. */
function isWikimedia(url) {
  const { protocol, hostname } = new URL(url);
  return protocol === 'https:' && (hostname === 'wikimedia.org' || hostname.endsWith('.wikimedia.org'));
}

async function request(url, attempts = 3) {
  if (!isWikimedia(url)) {
    console.log(`  skipped, not a Wikimedia address: ${new URL(url).hostname}`);
    return null;
  }
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
      if (response.ok) {
        refusals = 0;
        return response;
      }
      console.log(`  HTTP ${response.status}, try ${attempt}/${attempts}`);
      if (response.status === 429) {
        refusals += 1;
        if (refusals >= MAX_REFUSALS_IN_A_ROW) throw new RateLimited();
        const asked = Number(response.headers.get('retry-after'));
        await pause(Math.max(Number.isFinite(asked) ? asked * 1000 : 0, 60_000 * attempt));
        continue;
      }
      if (response.status === 404) return null;
    } catch (error) {
      if (error instanceof RateLimited) throw error;
      console.log(`  ${error.message}, try ${attempt}/${attempts}`);
    }
    await pause(5000 * attempt);
  }
  return null;
}

async function api(params) {
  const response = await request(`${API}?${new URLSearchParams({ action: 'query', format: 'json', ...params })}`);
  await pause(SEARCH_PAUSE_MS);
  if (!response) return null;
  try {
    return await response.json();
  } catch {
    return null;
  }
}

async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return fallback;
  }
}

const plain = (html) => String(html ?? '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

function describe(page) {
  const info = page.imageinfo?.[0];
  if (!info) return null;
  const meta = info.extmetadata ?? {};
  return {
    title: page.title,
    width: info.width,
    height: info.height,
    license: plain(meta.LicenseShortName?.value),
    artist: plain(meta.Artist?.value).slice(0, 120),
    // Commons appends its machine-readable form to some dates: "1846date QS:P571,+1846-…".
    date: plain(meta.DateTimeOriginal?.value).replace(/\s*date QS:.*$/s, '').slice(0, 60),
    page: info.descriptionurl,
    preview: info.thumburl,
  };
}

const IMAGE_INFO = { prop: 'imageinfo', iiprop: 'size|url|extmetadata', iiextmetadatafilter: 'LicenseShortName|Artist|DateTimeOriginal' };

const FREE = /^(public domain|cc0|pd)/i;

/** Why a file cannot be used, or null when it can. */
function problem(file) {
  if (!FREE.test(file.license)) return 'license';
  if (!/\.jpe?g$/i.test(file.title)) return 'format';
  if (file.width < 1200) return 'small';
  if (file.width / file.height < 1.2) return 'upright';
  return null;
}

async function save(url, target) {
  const response = await request(url, 2);
  await pause(DOWNLOAD_PAUSE_MS);
  if (!response) return false;
  await writeFile(target, Buffer.from(await response.arrayBuffer()));
  return true;
}

function searchText(query) {
  const filters = 'filetype:bitmap filew:>1199';
  return query.startsWith('cat:') ? `deepcat:"${query.slice(4)}" ${filters}` : `${query} ${filters}`;
}

async function search(only = []) {
  await mkdir(CANDIDATE_DIR, { recursive: true });
  // A run that was stopped goes on with the tags it has not finished.
  const progressFile = path.join(CANDIDATE_DIR, 'progress.json');
  const progress = await readJson(progressFile, { done: [], found: {}, report: [] });
  const { found, report } = progress;
  for (const [tag, queries] of Object.entries(QUERIES)) {
    if (only.length > 0) {
      if (!only.includes(tag)) continue;
      progress.done = progress.done.filter((other) => other !== tag);
    } else if (progress.done.includes(tag)) {
      console.log(`${tag}: already done, ${found[tag]?.length ?? 0} candidates`);
      continue;
    }
    const perQuery = [];
    let failed = 0;
    for (const query of queries) {
      // Commons often answers "Search is currently too busy"; that passes after a short wait.
      let data = null;
      for (let attempt = 1; attempt <= BUSY_TRIES; attempt += 1) {
        data = await api({
          generator: 'search',
          gsrsearch: searchText(query),
          gsrnamespace: '6',
          gsrlimit: '50',
          ...IMAGE_INFO,
          iiurlwidth: String(PREVIEW_WIDTH),
        });
        if (data !== null && !data.error) break;
        if (attempt < BUSY_TRIES) await pause(BUSY_PAUSE_MS * attempt);
      }
      if (data === null || data.error) failed += 1;
      const pages = Object.values(data?.query?.pages ?? {}).sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
      const files = pages.map(describe).filter(Boolean);
      const reasons = {};
      for (const file of files) {
        const reason = problem(file) ?? 'usable';
        reasons[reason] = (reasons[reason] ?? 0) + 1;
      }
      const note = data === null ? 'request failed' : data.error ? `error: ${data.error.info}` : JSON.stringify(reasons);
      report.push(`${tag} | ${query} | ${files.length} results | ${note}`);
      console.log(report.at(-1));
      perQuery.push(files.filter((file) => problem(file) === null));
    }
    // Take turns between the searches, so one large category does not crowd out the rest.
    const chosen = new Map();
    for (let round = 0; chosen.size < PER_TAG && perQuery.some((files) => files.length > round); round += 1) {
      for (const files of perQuery) {
        const file = files[round];
        if (file && chosen.size < PER_TAG && !chosen.has(file.title)) chosen.set(file.title, file);
      }
    }
    const list = [...chosen.values()];
    const folder = path.join(CANDIDATE_DIR, tag);
    await mkdir(folder, { recursive: true });
    for (const [index, file] of list.entries()) {
      file.previewFile = `${tag}/${String(index).padStart(2, '0')}.jpg`;
      if (!file.preview || !(await save(file.preview, path.join(CANDIDATE_DIR, file.previewFile)))) file.previewFile = null;
    }
    found[tag] = list;
    // A tag whose searches failed is tried again on the next run, unless it has plenty of candidates anyway.
    if (failed === 0 || list.length >= PER_TAG) progress.done.push(tag);
    await writeFile(progressFile, JSON.stringify(progress, null, 1));
    await writeFile(path.join(CANDIDATE_DIR, 'candidates.json'), JSON.stringify(found, null, 1));
    await writeFile(path.join(CANDIDATE_DIR, 'report.txt'), `${report.join('\n')}\n`);
    console.log(`${tag}: ${list.length} candidates${progress.done.includes(tag) ? '' : ', some searches failed; run again to retry this tag'}`);
  }
  const open = Object.keys(QUERIES).filter((tag) => (only.length === 0 || only.includes(tag)) && !progress.done.includes(tag));
  console.log(
    open.length > 0
      ? `Finished, but these tags had failed searches: ${open.join(', ')}. Run the search again for them.`
      : `Done. See ${CANDIDATE_DIR}/candidates.json and report.txt`,
  );
}

async function pick(picksFile) {
  const picks = JSON.parse(await readFile(picksFile, 'utf8'));
  await mkdir(OUTPUT_DIR, { recursive: true });
  // Earlier picks keep their credit lines; a tag picked again replaces its own.
  const creditsFile = path.join(OUTPUT_DIR, 'credits.json');
  const credits = await readJson(creditsFile, {});
  let saved = 0;
  for (const [tag, title] of Object.entries(picks)) {
    const data = await api({ titles: title, ...IMAGE_INFO, iiurlwidth: String(FINAL_WIDTH) });
    const file = Object.values(data?.query?.pages ?? {}).map(describe).find(Boolean);
    if (!file?.preview) {
      console.log(`${tag}: could not find ${title}`);
      continue;
    }
    if (!FREE.test(file.license)) {
      console.log(`${tag}: skipped, license is "${file.license}"`);
      continue;
    }
    if (!(await save(file.preview, path.join(OUTPUT_DIR, `${tag}.jpg`)))) {
      console.log(`${tag}: download failed`);
      continue;
    }
    credits[tag] = { title: file.title.replace(/^File:/, ''), artist: file.artist, date: file.date, license: file.license, source: file.page };
    saved += 1;
    console.log(`${tag}: saved`);
  }
  await writeFile(creditsFile, JSON.stringify(credits, null, 1));
  console.log(`Done. ${saved} of ${Object.keys(picks).length} saved to ${OUTPUT_DIR}`);
}

const [mode, ...rest] = command;
const argument = rest[0];
try {
  if (mode === 'search') await search(rest);
  else if (mode === 'pick' && argument) await pick(argument);
  else console.log('Usage: node scripts/fetch-scenes.mjs [--guide] search [tag ...] | pick <picks.json>');
} catch (error) {
  if (!(error instanceof RateLimited)) throw error;
  console.log('Stopped: Commons refused several requests in a row (HTTP 429). Wait at least 15 minutes and run the same command again; finished tags are kept.');
  process.exitCode = 2;
}
