# Scenarios (`packages/scenarios`)

**English** · [Türkçe](../tr/senaryolar.md)

The original content of the game: the world, the scenarios and the ready-made characters. The source text is Turkish, and even there D&D terms (Stealth, DC, Long Rest, sea hag) stay in English; the English of every text is in `data/en/`. Keys, identifiers and SRD indexes are in English.

Paths in this document are relative to `packages/scenarios`.

## Contents

| Path | What is there |
| --- | --- |
| `data/tr/world.json` | The Lantern Coast (Fenerler Kıyısı): what everyone knows, the GM's secrets, places, beliefs, groups, customs, lists of names |
| `data/tr/scenarios/*.json` | Independent scenarios, from level 1 to 20 (tables below) |
| `data/maps.json` | The map recipe of every encounter with a fight: the kind of ground, its light, whether it is under water or in a lair and, in zone order, what is there; contains no text |
| `data/en/` | The English of the same texts: the world, the ready-made characters, one file per scenario |
| `src/pregens.ts` | Fourteen ready-made level 1 characters (`CharacterBuild`) |
| `src/schema.ts` | The format of a scenario file (zod) |

## The scenarios

Each scenario is played on its own; you do not need to finish one to play another, and decisions in one do not affect another. Only the world and the character are shared: a character moves on to the next with their level, items and gold.

| File | Name | Level | Length |
| --- | --- | --- | --- |
| `dying-light` | The Dying Light (Sönen Fener, the opening) | 1-2 | 160 min |
| `sulking-spring` | The Sulking Spring (Küsen Pınar), family friendly, for first-time players | 1-2 | 3-4 hours |
| `clatters-load` | Clatter's Load (Tıngır'ın Yükü), a comedy; items drawn for each game | 1-2 | 130 min |
| `sleepwalkers` | The Sleepwalkers of Sevenwillows (Yedisöğüt'ün Uyurgezerleri) | 1-3 | 120 min |
| `ash-forge` | The Last Wick of the Ash Forge (Kül Ocağı'nın Son Fitili) | 2-3 | 130 min |
| `salt-and-seal` | Salt and Seal (Tuz ve Mühür) | 3-4 | 140 min |
| `sunken-bell` | The Sunken Bell (Batık Çan) | 4-5 | 150 min |
| `late-fee` | The Late Fee (Gecikme Bedeli); items drawn for each game | 4-5 | 160 min |
| `frostbound-pass` | The Frostbound Pass (Ayaz Geçidi) | 5-6 | 150 min |
| `court-of-the-grove` | The Court of the Grove (Koru Mahkemesi) | 6-7 | 145 min |
| `founders-vault` | The Founders' Vault (Kurucuların Mahzeni) | 7-8 | 145 min |
| `lot-thirteen` | Lot Thirteen (On Üçüncü Parça); items drawn for each game | 7-8 | 190 min |
| `storms-name` | The Storm's Name (Fırtınanın Adı) | 8-9 | 140 min |
| `price-of-iron` | The Price of Iron (Demirin Bedeli) | 9-10 | 150 min |
| `last-campaign` | The Last Campaign (Son Sefer); items drawn for each game | 9-10 | 200 min |
| `hushed-city` | The Hushed City (Boğuk Şehir) | 10-11 | 155 min |
| `nameless-deep` | The Nameless Deep (Adsız Derin, the finale) | 11-12 | 170 min |
| `when-the-bell-rings` | When the Bell Rings (Zil Çalınca), for fighting right away and trying out combat; opponents change with the party's level | 1-20 | as long as you like |

Long scenarios last several levels and are divided into regions; the party visits the regions in any order:

| File | Name | Level | Length | Size |
| --- | --- | --- | --- | --- |
| `forty-days` | Forty Days (Kırk Gün) | 1-5 | 18 hours | 5 regions, 13 places |
| `four-tributes` | The Four Tributes (Dört Vergi) | 5-10 | 22 hours | 7 regions, 16 places |
| `smiling-island` | The Smiling Island (Gülümseyen Ada); some items are drawn for each game | 6-8 | 17 hours | 3 regions, 14 places |
| `dead-wont-fall-silent` | The Dead Won't Fall Silent (Susmayan Ölüler) | 10-12 | 16 hours | 5 regions, 12 places |
| `sea-without-a-map` | The Sea Without a Map (Haritasız Deniz) | 1-12 | 60 hours | 5 regions, 11 places |
| `getting-used-to-the-sun` | Getting Used to the Sun (Güneşe Alışmak); some items are drawn for each game | 1-12 | 45 hours | 7 regions, 22 places |
| `only-way-is-down` | The Only Way Is Down (Tek Yol Aşağı), a dungeon crawl; some items are drawn for each game | 1-12 | 45 hours | 7 regions, 25 places |
| `king-who-dies-tomorrow` | The King Who Dies Tomorrow (Yarın Ölen Kral), mystery and intrigue; some items are drawn for each game | 10-13 | 25 hours | 4 regions, 14 places |
| `dragons-last-will` | The Dragon's Last Will (Ejderhanın Vasiyeti), adventure and drama; some items are drawn for each game | 10-16 | 50 hours | 6 regions, 15 places |
| `night-grows-longer` | The Night Grows Longer (Gece Uzuyor), horror and survival; some items are drawn for each game | 12-16 | 35 hours | 5 regions, 15 places |
| `lost-property-bureau` | The Lost Property Bureau (Kayıp Eşya Bürosu), comedy and exploration; some items are drawn for each game | 13-17 | 35 hours | 5 regions, 12 places |
| `last-wall` | The Last Wall (Son Duvar), war; some items are drawn for each game | 17-20 | 35 hours | 4 regions, 12 places |
| `flag-of-our-own` | A Flag of Our Own (Kendi Bayrağımız), open world, founding a country; some items are drawn for each game | 12-20 | 90 hours | 4 regions, 12 places |

Two rules protected by tests make carrying a character over work:

- The XP rewards of a scenario add up to at least the most expensive level-up in its level range. A character who finishes the scenario leaves it at least one level higher. The rewards of a scenario with regions carry characters from the start of the range to its end. `openWorld` scenarios are the exception: there the GM gives most of the XP (`milestoneXp`).
- At every level from 1 to 20 there is at least one scenario that can be played, and a level 1 character reaches level 20 without repeating any scenario.

`suggestScenarios({ level, completed })` returns the scenarios a character can play at that level; a scenario that starts at the character's level comes first.

## A scenario is a situation, not a script

A scenario file does not tell what will happen in order. It gives:

- `kinds`: what players see and filter by when they pick a scenario (`SCENARIO_KINDS`), the most fitting first. They give away nothing the teaser doesn't. The UI translates their names; a new kind is named there first.
- `premise`: what is really going on (only the GM knows).
- `standalone`: true when the story brings its own setting; `renderGmNotes` then leaves the shared world out of the GM's notes.
- `factions` and `npcs`: who wants what, what they fear, what they hide, what they would agree to.
- `locations`: places, what is in them, exits and obstacles. Each place has a `scene` tag (`SCENE_TAGS`): the client chooses the background picture by it, and the tag says nothing about the story.
- `clues`: clues. Each clue can be found in at least two places; a missed roll does not stop the story.
- `encounters`: encounters. Each has ways other than fighting (`otherWays`), suggested checks (skill + DC, the result of success and of failure) and the number of creatures by number of players (`count: [1, 2, 3, 4 players]`). `zones`, and the `zone` of each group, name the parts of the battle map and say where the group starts. A group with `levels` is met only by a party of those levels, so one encounter can suit any party (`when-the-bell-rings`). An encounter with `again: true` can be fought again after it was won, like the gates of that arena. Its groups can carry a `team` number: the game then sends one team at a time, in turn, so the same gate does not bring the same enemies twice in a row. It also grows harder with every win in a row and easier after a defeat (`growCreatures` in `src/difficulty.ts`): the counts in the file are what a party meets after two wins, and the light creatures in `reserve` fill the gaps between two steps. `told` holds the lines the server shows word for word when such a fight starts and when it was won or lost. A flag with `wins: 3` is recorded by the game itself once three different ones of these were won; a lost fight does not count.
- `clocks`: what happens step by step if the players delay.
- `flags`: facts to record when they come true within the scenario. Other scenarios do not look at them.
- `endings`: at least three endings. None of them is the "right" one.
- `rewards`: XP, GP and SRD items. A magic item that can be made from several plain pieces, such as `weapon-1`, takes a `base` (`longsword`) when the story means a particular one; without it, the item is of the kind the character who takes it already uses. An item that comes in several kinds is named by its kind (`ring-of-resistance-fire`, not `ring-of-resistance`).
- `rewards[].follows`: what gives the reward by itself, so that no GM can forget it: any of these `flags` being recorded, or the party arriving at this `location`. Write it only when that alone makes `when` true. A reward whose `when` asks for more ("arrives and learns what happened") has no `follows`; the GM gives it.
- `rests`: the places where the party can rest, `long` or `short`; with a `flag` the place is safe only once that flag is recorded. When the list is empty the party can rest anywhere. `restAt` (`src/rests.ts`) reads the rule, and the server asks it before a Short Rest or a Long Rest.
- `draws`: magic items that differ from game to game. See the next section.

## Items drawn for each game

A draw makes the same scenario play differently each time. It lists more items than one game needs (`from`), and says how many of them a party gets (`count`, by number of players). The `note` of an item is what it is in this story: where it is, who has it, what it does to the scene and what it is worth to people. Only the notes of the drawn items reach the GM.

- When a scenario starts, `drawItems` (`src/draws.ts`) picks the items once, and the server keeps the choice with the game. No item is drawn twice; items the party already owns, or that nobody in it can attune to, come last. `withDraws` returns the scenario with only the drawn items left in it.
- The rest of the scenario must not name the items: it speaks of them by what they are to the story ("the weapon Toygar holds"), so that every item in the list fits.
- `rewards[].draws` hands over everything in the named draws together with that reward. The GM gives the items of a draw that no reward names, such as those on sale or on loan, with `give_items`.

## Regions and the open world

- `regions`: in a long scenario, every place belongs to exactly one region. A region has its own level range and situation. The GM's notes describe only the region the party is in in detail and the others in one sentence, so they are no longer than those of a short scenario.
- Fights are balanced for the levels of the region they are in. If one differs, `levels` is written on the encounter (`encounterLevels`).
- `rewards[].region`: which region the reward belongs to. If it is left out, the reward is visible in every region.
- `openWorld`: the principles the GM follows when making a new place, the questions to answer for each place (`steps`), and monster palettes by level. The written places are the beginning.
- **The record** (`src/chronicle.ts`): places, people, groups and open matters the GM makes up are kept as `ChronicleEntry`; otherwise they would be forgotten when the history gets shortened. `recordEntry` adds or updates, `findPlace` searches written and made-up places together, and `renderChronicle` produces the text given to the GM. `note` is for the GM alone; `told` is the one line the players read in their journal.

## Writing rules

The full writing guide is not in the repository. The rules that can be counted are checked by `src/prose.test.ts`, and in the English text by `src/translate.test.ts`. The short version for the GM's narration during play is `narrationCraft(language)` (`src/narration.ts`), and it is also used in a game without a scenario.

The `line` field of each character is a single sample line that shows their voice. It gives away no secrets; the GM does not read it out as it is but takes its rhythm.

`appearance` says only what is seen by looking: the creature card on the map shows this text to the players. What sits in a pocket, inside the armour or under a disguise, habits and true identities go into `secret` or `knows`.

## Languages

The structure (places, numbers, monsters, XP) is only in the Turkish file; the English file is a flat list of `{ "path": "text" }`, for example `"npcs.zuhre.line": "..."`. The paths come from the schema: `src/translate.ts` treats every field defined with `text` in the schema as one to translate. A new text field added to the schema joins the translation list by itself.

- There is one language for the whole installation, chosen on the server with `GAME_LANGUAGE`. The functions here take the language as a parameter, and it is Turkish when left out: `loadScenario(id, 'en')`, `listScenarios('en')`, `suggestScenarios({ level, language: 'en' })`, `pregens('en')`, `renderWorldPrimer({ language: 'en' })`.
- When you change a Turkish text, change its English too. `src/translate.test.ts` reports missing and leftover paths, numbers that do not match, Turkish letters left behind and openings that are too long; it cannot see a change of meaning.
- In English, the names of people are written without Turkish letters (Zühre: Zuhre), and names that carry a meaning are translated (Martıdere: Gullbrook). To find the equivalents in use, search the files; the same name gets the same equivalent in every scenario.

## Usage

```ts
import { listScenarios, suggestScenarios, loadScenario, renderGmBrief, resolveEncounter, renderWorldPrimer, PREGENS } from '@dnd/scenarios';

listScenarios();                       // the list shown to the players, without spoilers
suggestScenarios({ level: 4, completed: ['salt-and-seal'] }); // what can be played at this level
const scenario = loadScenario('dying-light');

// Text for the GM's prompt: the general situation + the place the party is in
renderGmBrief(scenario, { partySize: 3, level: 1, locationId: 'martidere' });
renderWorldPrimer();                   // the world (for players: { secrets: false })

// The creatures to hand to the rules engine
resolveEncounter(scenario, 'sisten-gelenler', { partySize: 3, level: 1 });
// { zones: [...], creatures: [{ monster: 'zombie', name: 'Boğulmuş', count: 3, zone: 1 }], rating: { xp, budget, difficulty } }

PREGENS;                               // { id, tagline, playstyle, build }[]
```

The output of `renderGmBrief` contains the secrets; it is not shown to players. Difficulty uses the XP budget per character of SRD 5.2.1 (`difficulty.ts`). If a fight is over the party's budget, the GM's notes say so and ask the GM to keep the ways other than fighting open.

## Number of players and difficulty

Encounters are tuned so that they are about equally hard with 2, 3 and 4 players. Two things do this:

- **Numbers of creatures** (`count`). The XP budget is not enough by itself: a strong creature standing alone acts once per round while four characters act four times, and a crowd of small creatures is also harder than the budget shows. So the numbers were tuned with fights played out in the rules engine. The target is for the party to lose about 35-60% of its total Hit Points in the `combat` kind, 25-50% in the `hazard` kind, and 45-75% in `social` fights, which are expected to be avoided; the first fights of the opening scenario are gentler. With a large party, helpers join the bosses.
- **The rules in the GM's notes** (`partyRollAdvice`; also used in a game without a scenario). One attempt is one roll, and a helper gives Advantage; in something done together everyone rolls and it works if half succeed; another character cannot repeat a failed roll in the same way.

The numbers for a single player stand apart: strong creatures are deadly for one character, and the GM's notes say so.

`partyBudget(levels)` gives the XP budget of a party of characters with different levels (for fights in a game without a scenario).

## Adding a new scenario

1. Write the file `data/tr/scenarios/<id>.json`; the `id` field must match the file name.
2. Choose two to four `kinds`. Give each place a `scene` tag from `SCENE_TAGS`; if a new tag is needed, first add it to `src/schema.ts` and a picture for it to `apps/web/src/assets/scenes`.
3. Write its English in `data/en/scenarios/<id>.json`.
4. For every encounter with creatures, write a line in `data/maps.json`: `theme` is the general ground of the map, and `zones` gives, in the same order as the encounter's `zones`, each zone's own ground if it has one and its features (`high`, `slow` difficult ground, `water`, `chasm`, `trees`, `clutter` things that give cover, `hall` walls on both sides, `bridge` a crossing over water or a chasm, `pillars`). If the place is not brightly lit, add `light`: `dim` for a dim place (night, fog, a room with one lamp; Lightly Obscured) and `dark` for a place with no light at all (a sealed tomb, an unlit gallery). In a `dark` place anyone without Darkvision or a light fights blind, so only creatures that see in the dark are put there (tested). In a bright place `light` is left out. Add `underwater: true` when the fighting itself is in the water (tested: only with the `deep` floor), not on a deck above it nor in a dry cabin on the sea floor; the rules for fighting under water make a fight harder, so measure it that way. Add `lair: true` when a monster whose stat block has a lair (dragons, Aboleth, Lich, Mummy Lord and so on) is met in its own home: it gets one more Legendary Resistance and Legendary Action there (tested: the fight must have such a monster). The list of words is in `src/maps.ts`.
5. Run `pnpm test`. The loader reports unknown keys, exits to places that do not exist, monster and item indexes that are not in the SRD, places that cannot be reached and clues found in only one place. The balance of the fights and the XP total are tested too.

The stories are original: names of places, people and events from published worlds are not used. All monsters and items come from the D&D 2024 SRD (SRD 5.2.1) and are named by their SRD indexes; a scenario with an index that is not in the SRD does not load. The Turkish description of every monster in the scenarios is in `@dnd/srd-data/tr/monsters.json`.
