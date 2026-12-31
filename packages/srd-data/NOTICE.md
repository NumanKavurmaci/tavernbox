# Source of the SRD data

**English** · [Türkçe](../../docs/tr/kural-verisi-kaynagi.md)

The JSON files in `data/` were copied without changes from the
[5e-bits/5e-srd-api](https://github.com/5e-bits/5e-srd-api) repository
(`packages/5e-database/src/2024/en`, commit `4a936a9`, 19 December 2026). The repository is under the
[MIT license](LICENSE-5e-srd-api.md).

The content comes from the System Reference Document 5.2.1 by Wizards of the Coast:

> This work includes material from the System Reference Document 5.2.1 ("SRD 5.2.1") by Wizards of
> the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the
> Creative Commons Attribution 4.0 International License, available at
> https://creativecommons.org/licenses/by/4.0/legalcode.

## Updating

Clone the repository and copy the files in the same folder over `data/`. Then check with `pnpm test`
that the collections still load.

## Extra data (`data-extra/`)

Content that is not in the 5e-bits files is kept in this folder, in JSON files written for this
project; `data/` is left untouched.

- `class-options.json`: the Sorcerer's Metamagic options (10) and the Warlock's Eldritch Invocation
  options (28). The content is from SRD 5.2.1; the file has only names and structural fields (cost,
  minimum level, prerequisite, related spell), and the rules text is a Turkish summary in the
  `options` section of `tr/features.json`. The 2024 Sorcerer and Warlock class pages on D&D Beyond
  were used as the source (December 2026).

  The list also has the Battle Master's 20 maneuvers.
- `subclasses.json`: 37 subclasses that are not in the SRD and their features (188),
  with their always-prepared spells. 36 are from the Player's Handbook 2024, and Shadow Sorcery is
  from *Ravenloft: The Horrors Within* (2026). `third-caster.json`: the spell table shared by the
  Eldritch Knight and the Arcane Trickster.
- `spells.json`: 52 Player's Handbook 2024 spells that are not in the SRD, in the format of the files
  in `data/`. With them, every level 0-6 spell of the book is in the data. The descriptions are
  summaries written for this project, not the book's text. The numbers were compared with
  dnd2024.wikidot.com and dnd-notes-7fb.pages.dev (Toll the Dead and Word of Radiance also with
  aidedd.org).
- `feats.json`: 38 Player's Handbook 2024 feats chosen for the project that are not in the SRD (6
  Origin, 5 Fighting Style, 22 General, 5 Epic Boon). Crafter's Fast Crafting table is in the rules engine
  (`FAST_CRAFTING`).
- `backgrounds.json`: 12 Player's Handbook 2024 backgrounds that are not in the SRD. They are written
  in a short form, which `src/raw.ts` turns into the format of the SRD files. A test checks that the
  equipment and gold add up to 50 GP.
- `species.json`: the Player's Handbook 2024 Aasimar with its traits, in the format of the files in
  `data/`.
- `wild-magic-surge.json`: the Wild Magic Surge table (25 rows).
- `monster-initiative.json`: the Initiative bonus of the 118 stat blocks where it is more than the
  Dexterity modifier. The numbers are from SRD 5.2.1, taken from the
  [open5e/open5e-api](https://github.com/open5e/open5e-api) data; the Archmage was corrected to +6.
- `monsters.json`: the Octopus, which the files in `data/` leave out. The stat block is from SRD 5.2.1.
- `spell-components.json`: the names, texts and weights of the 56 Material components with a price that the spell
  components rule sells. The rulebook names them in its spells but has no list of them; the prices are those the spells
  ask for (in the rules engine, `COMPONENT_ITEMS`), and the names, texts and weights were written for this project.

The subclasses, spells, feats, backgrounds, maneuvers and the Aasimar are not part of the SRD and are not covered
by CC-BY-4.0. The English and Turkish texts were not copied from the book but written as short
descriptions of the rules; the numbers were compared in December 2026 with the pages of
dnd-notes-7fb.pages.dev and, for Shadow Sorcery, dnd2024.wikidot.com; for the Aasimar, two rules summaries on the web.

`src/raw.ts` merges these files with `data/` in the same views: `getSubclass`, `getFeature`,
`getSpell` and `getFeat` find both.

`data-extra/magic-item-variants.json` splits the 13 SRD magic items that come in several kinds (Ring of
Resistance, Belt of Giant Strength, Ioun Stone and so on) into one entry for each kind, with the index
`<item>-<kind>`. The rules come from the SRD 5.2.1 text of the item; `src/magic-item-variants.ts` builds
the entries, and the original entry then only lists its `variants`.

## Turkish descriptions

The files in `tr/` were written for this project: they are shortened Turkish descriptions of the
rules texts. Those that come from SRD 5.2.1 are under the same CC-BY-4.0 attribution. Names and rules
terms (Fireball, Advantage, saving throw) are left in English on purpose. The keys are the `index`
values in the `data/` and `data-extra/` files; `pnpm test` checks that every key has a match in the
data. The text of a cursed magic item does not mention the curse, because players read it; the GM finds
the curse in the rules text.

## English descriptions

The `en/` folder is generated and not edited by hand: `pnpm --filter @dnd/srd-data build:en`. It has
the same files and keys as `tr/`. The text comes from the rules text in `data/` and `data-extra/`; for
those that are missing there or too long to show in a list, the 505 short descriptions in
`data-extra/descriptions-en.json` are used (written for this project). `pnpm test` checks that the
generated files are up to date. The code chooses the language with `ruleTexts(section, language)` and
`ruleText(section, index, language)`.
