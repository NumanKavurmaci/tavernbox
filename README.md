# Tavernbox

**English** · [Türkçe](docs/tr/README.md)

**A DnD game you play with friends in the browser.** The Game Master (GM) is **one of you or an AI**.
The server rolls the dice and applies the rules, so *the AI cannot change a result*.

**Version:** 1.0.14 Alpha. *Some parts have been played little:* see the
[release notes](docs/en/release-notes.md).

## What is in it

- **Characters:** 12 classes, levels 1-20
- **Combat** on a square grid map
- **31 original scenarios** and saved games
- **Turkish and English**, on a computer or a phone

## Starting

**Only the host installs the game.** Friends just open the invite link.

1. Double-click **`Tavernbox.exe`**. If [Node.js](https://nodejs.org/en/download) 22 or later is missing,
   it offers to install it.
2. In the panel that opens, **set up the table** and enter the game.
3. Create your account and a party, then press **Invite** in the panel.

*Keep your computer on while you play.* The language is the `GAME_LANGUAGE` line in `.env` (`tr` or `en`);
*it is Turkish when not set*.

## Who is the GM?

You choose when you create a party, and can change it during the game.

| GM | What you need |
| --- | --- |
| **A player** | Nothing. They tell the story and play the enemies. Up to 4 more players can sit at the table |
| **Claude** | A Claude subscription (Claude Code sign-in) or an API key |
| **ChatGPT, Gemini or Grok** | An API key |
| **A model on your computer** | LM Studio. Free |

**No AI is required, and Claude is only the default.** You pick the AI in the panel, under Game Master:
[how to set it up](docs/en/setup.md#the-ai-that-plays-the-gm).

*A player as the GM is new and has been tried less than the AI. If the panel asks you to connect Claude, skip it: while the table is open, the
game is at http://localhost:8787.*

## Inviting friends

**The Invite button is enough;** you need no account. *The link changes every time and can take minutes to
open.*

**[Tailscale](https://tailscale.com/download) is optional.** Use it when that link does not work, or when you
want a link that stays the same: [how to set it up](docs/en/setup.md#playing-from-outside-the-house).

*Anyone with the link can sit at your table and, if an AI is the GM, use up your subscription or API credit.
Give it only to the people you play with.*

## For developers

You need **Node.js 22 or later** and **pnpm 10**.

```
pnpm install
pnpm dev     # then open http://localhost:5173
pnpm test
```

- [Setup and settings](docs/en/setup.md): commands, folders, saves, branches
- [Architecture](docs/en/architecture.md) and [system diagram](docs/en/system-diagram.png)
- [All documents](docs/README.md)

## Licenses and content

- **The code and the scenarios** are under the [MIT license](LICENSE). It does not cover the material of
  others listed below.
- **Rules data.** This work includes material from the System Reference Document 5.2.1 ("SRD 5.2.1") by
  Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under
  the [Creative Commons Attribution 4.0 International License](https://creativecommons.org/licenses/by/4.0/legalcode).
  Some subclasses, spells, feats and backgrounds are not part of the SRD and are not covered by that
  license; the list is in the [rules data notice](packages/srd-data/NOTICE.md).
- **Pictures, icons and sounds** keep the licenses of their artists. They are listed in the
  [web client notice](apps/web/NOTICE.md) and, for the monsters, in
  [CREDITS.md](apps/web/src/assets/creatures/CREDITS.md).

Tavernbox is an unofficial project. It is not made, approved or endorsed by Wizards of the Coast.
Dungeons & Dragons and D&D are trademarks of Wizards of the Coast LLC.
