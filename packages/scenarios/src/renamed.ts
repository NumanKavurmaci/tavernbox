/**
 * Until 1.0.10 the scenarios had Turkish ids. Games saved then still name them
 * so, and the hand-made maps are drawn from them (maps.ts). A new scenario does
 * not belong here.
 */
const RENAMED: Readonly<Record<string, string>> = {
  'adsiz-derin': 'nameless-deep',
  'ayaz-gecidi': 'frostbound-pass',
  'batik-can': 'sunken-bell',
  'boguk-sehir': 'hushed-city',
  'demirin-bedeli': 'price-of-iron',
  'dort-vergi': 'four-tributes',
  'ejderhanin-vasiyeti': 'dragons-last-will',
  'firtinanin-adi': 'storms-name',
  'gece-uzuyor': 'night-grows-longer',
  'gecikme-bedeli': 'late-fee',
  'gulumseyen-ada': 'smiling-island',
  'gunese-alismak': 'getting-used-to-the-sun',
  'haritasiz-deniz': 'sea-without-a-map',
  'kayip-esya-burosu': 'lost-property-bureau',
  'kendi-bayragimiz': 'flag-of-our-own',
  'kirk-gun': 'forty-days',
  'koru-mahkemesi': 'court-of-the-grove',
  'kul-ocagi': 'ash-forge',
  'kurucularin-mahzeni': 'founders-vault',
  'kusen-pinar': 'sulking-spring',
  'on-ucuncu-parca': 'lot-thirteen',
  'son-duvar': 'last-wall',
  'son-sefer': 'last-campaign',
  'sonen-fener': 'dying-light',
  'susmayan-oluler': 'dead-wont-fall-silent',
  'tek-yol-asagi': 'only-way-is-down',
  'tingirin-yuku': 'clatters-load',
  'tuz-ve-muhur': 'salt-and-seal',
  uyurgezerler: 'sleepwalkers',
  'yarin-olen-kral': 'king-who-dies-tomorrow',
  'zil-calinca': 'when-the-bell-rings',
};

const FORMER = new Map(Object.entries(RENAMED).map(([former, id]) => [id, former]));

/** The id a scenario has now, given that one or the one it had before. */
export const currentScenarioId = (id: string): string => (Object.hasOwn(RENAMED, id) ? RENAMED[id]! : id);

/** The id a scenario had before, or its own when it never had another. */
export const formerScenarioId = (id: string): string => FORMER.get(id) ?? id;
