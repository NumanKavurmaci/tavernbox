# Tavernbox

**English** · [Türkçe](README.tr.md)

A web-based DnD game to play with friends. The Game Master (GM) is an AI, Claude by default, or
one of the players; the dice and the rules are run by the rules engine on the server. The AI cannot
change the state of the game directly: it can only call the rules tools and narrate the result.

How the parts fit together: [architecture](docs/en/architecture.md) and
[system diagram](docs/en/system-diagram.png). All documents: [docs](docs/README.md).

## Status: 1.0.0 Alpha

The first released version, 25 December 2026. Everything planned for it is in, but some parts have been
played little: see the [release notes](docs/en/release-notes.md).

What works: dice and checks, character creation and leveling (12 classes, levels 1-20), combat on
a square grid map, rests, 31 original scenarios, saved games, and GM turns. Players sign in with a
username and password, then create a party or join one with a code. The game can be played in
Turkish or English. A player can take the GM's seat instead of the AI: they narrate, call the same
rules tools and play the enemies. This is new and has been tried less than the AI. Places and most
monsters have pictures; characters and items have icons.

## To play

Only the host installs the game. Friends open the invite link in a browser and install nothing. The
host's computer needs:

| Program | What for | How to install |
| --- | --- | --- |
| [Node.js](https://nodejs.org/en/download) 22 or later | Runs the game and the panel | If it is missing, `Tavernbox.exe` installs it on the first start, when you agree |
| [Tailscale](https://tailscale.com/download) | An invite link that stays the same, for friends outside the house | You install it and sign in with a free account |

After installing Tailscale, press "Use a lasting link (Tailscale)" in the panel and allow Funnel
once on the page that opens. If you only play on this computer, you do not need Tailscale. You can
also invite without it, but then the link changes every time and can take minutes to open. Details:
[Playing from outside the house](#playing-from-outside-the-house).

Double-click `Tavernbox.exe`. The panel that opens (`apps/host`) installs the parts of the game,
opens the table, connects the Game Master, prepares an invite link for your friends, backs up the
saves and moves them to Neon if you want. The panel can only be opened from this computer
(http://127.0.0.1:8786); it closes itself after five minutes without use while the table is closed.

The language of the game is the `GAME_LANGUAGE` line in `.env`: `tr` or `en`, Turkish when it is
not set. The texts of the panel are written in Turkish, and their English is in
`apps/host/page/en.json`.

The source of the program is in `apps/host/launcher`; `node apps/host/src/main.mjs` does the same
thing from the command line. The sections below are for development.

## Setting up for development

You need:

- Node.js 22 or later and pnpm 10 (`corepack enable` or `npm install -g pnpm`).
- For the GM, Claude Code installed and signed in on this computer. On Windows, install it in
  PowerShell with `irm https://claude.ai/install.ps1 | iex`, then type `claude` in a new PowerShell
  window and finish signing in in the browser. If `claude` is not found, the folder
  `%USERPROFILE%\.local\bin` is not in the user PATH; add it, or run
  `& "$env:USERPROFILE\.local\bin\claude.exe"`.

```
pnpm install
pnpm test        # tests of the rules engine, the SRD data and the server
pnpm gm:smoke    # tries a single GM turn with the chosen AI; prints the time and the usage
pnpm dev         # the server (8787) and the web client (5173) together
```

Then open http://localhost:5173 in the browser.

Other commands:

| Command | What it does |
| --- | --- |
| `pnpm dev:server`, `pnpm dev:web` | Starts only the server or only the web client |
| `pnpm build` | Builds the web client into `apps/web/dist` |
| `pnpm start` | Starts the server; if `apps/web/dist` exists, it also serves the web client on 8787 |
| `pnpm user:password <name>` | Gives a new password to a player who forgot theirs |
| `pnpm typecheck` | Type checks every package |

For settings, copy `.env.example` to `.env`. The defaults work too.

### Branches and versions

- `main` holds only released versions. Nothing is pushed to it directly.
- Development goes straight to the `development` branch.
- For a new version, raise `version` in every `package.json`, add the version to the
  [release notes](docs/en/release-notes.md) in both languages, run `pnpm typecheck`, `pnpm build` and `pnpm test` on
  your computer, and merge `development` into `main` with a pull request. Then tag that commit, for example
  `v1.0.0-alpha`.
- There is no CI: the tests take minutes, so they are run by hand before the pull request.

## Folder structure

| Folder | Contents |
| --- | --- |
| `packages/rules-engine` | Dice, checks, characters, combat, spells, rests. Pure TypeScript with no outside dependencies |
| `packages/srd-data` | SRD 5.2.1 data (JSON) and the functions that read it. Source and license: [NOTICE.md](packages/srd-data/NOTICE.md) |
| `packages/shared` | Schemas of the messages between the browser and the server, and of the game events |
| `packages/scenarios` | Original scenarios and ready-made characters. Details: [scenarios](docs/en/scenarios.md) |
| `apps/server` | Fastify server, WebSocket, users and saves (SQLite or Postgres), the connection to the GM |
| `apps/web` | React client. Details: [web client](docs/en/web-client.md) |
| `apps/host` | Setup panel. It has no dependencies, because it opens before `pnpm install` has run |

## Users and saves

Each party is a separate save: its members, characters, story, scenario and any fight in progress
are kept. When the party returns to the table, the game continues where it left off.

- A character belongs to the player who created it and can be in one party at a time. A character
  removed from a party stays in the player's list and can be added to another party.
- While the owner is not connected, another player can play the character, but cannot level it up
  or remove it from the party.
- Each party's table has its own address: `/games/<table-name>`. Whoever created the party can
  change the address and the table's signup code on the "My parties" screen.
- On the host's own address (the temporary address the panel opens, or a site that belongs only to
  the host), anyone with the link can sign up without a code: `/games/numans-game` seats them
  directly at that table, and someone who enters from the home page picks one of the tables with a
  free seat.
- On a site shared by several hosts, the invite link carries the table's code:
  `/games/numans-game?signup-code=1234`. The code only works at its own table.
- A table seats at most 4 players, and one more when a player is the GM. The first account is always created on the computer the server
  runs on.
- A new password for a player who forgot theirs: `pnpm user:password <username>`.

Saves are in the file `data/dnd.db` (SQLite). To back up, stop the server and copy the file. The
`data/game.db` file from before there were users is copied on the first start into a party called
"Eski masa" (old table) and given to the first user who signs up; that file is never written to.

The database can later be moved to a hosted Postgres such as Neon: when `DATABASE_URL` is set in
`.env`, the server creates the same tables there and uses them. Existing saves are not moved by
that setting alone.

## The AI that plays the GM

One of six options plays the GM. You choose with `GM_PROVIDER` in `.env`; the key goes in the same
file. Restart the server after changing the setting.

| `GM_PROVIDER` | What it uses | Key | Default model |
| --- | --- | --- | --- |
| `claude` (default) | Claude Agent SDK, with the Claude Code sign-in on this computer | not needed | `claude-sonnet-5-6` |
| `claude-api` | Claude API | `ANTHROPIC_API_KEY` | `claude-sonnet-5-6` |
| `openai` | OpenAI Responses API | `OPENAI_API_KEY` | `gpt-6.2-sol` |
| `gemini` | Google Interactions API | `GEMINI_API_KEY` | `gemini-3.8-flash` |
| `grok` | xAI Responses API | `XAI_API_KEY` | `grok-4.7` |
| `local` | A model on this computer, with LM Studio | not needed | whichever is loaded in LM Studio |

When `GM_PROVIDER` is empty and `ANTHROPIC_API_KEY` is set, `claude-api` is used. `GM_MODEL` changes
the model and `GM_EFFORT` the level of thinking. All of them get the same prompt and the same game
tools; whichever you choose, the dice and the rules stay in the rules engine. Try your choice with
`pnpm gm:smoke`: it plays a single turn and prints the time, the tokens and the approximate cost.
For how the models compare, see [GM model tests](docs/en/gm-model-tests.md).

With the `claude` option, the GM session sees only the game's own tools (`mcp__game__*`). Unless it
is locked down, the Agent SDK also loads the connectors of the claude.ai account (Gmail, Drive and
so on); the locks in `apps/server/src/gm/backends/claude-sdk.ts` prevent this, and `pnpm gm:smoke`
checks the list of tools every time it runs.

### Local AI (LM Studio)

You can have a model on your own computer play the GM. It is free and needs no internet; the
quality and speed of the narration depend on the model and the graphics card.

1. In LM Studio, download a model that can use tools (tool use).
2. Load the model with a context length of 28,672 and set GPU Offload to the maximum. A small
   context is not enough for the game: below 16,384 the turn does not start, and the error says
   what to do.
3. Start the server from the Developer tab. The address should be `http://127.0.0.1:1234`.
4. Put `GM_PROVIDER=local` in `.env` (or choose "Local AI" in the panel) and delete the
   `GM_MODEL` line if there is one. Try it with `pnpm gm:smoke`.

When `GM_MODEL` is empty, the loaded model plays. If you name a model that is not loaded, the game
has LM Studio load it. If the server is at another address add `LOCAL_AI_URL`, and if it wants a key
add `LOCAL_AI_KEY`. Other servers that speak the same API (Ollama, llama.cpp) can be connected too;
the game cannot check their context length, so set it yourself. The model and the settings we advise,
a quick start and what to do when it is slow are in [local model settings](docs/en/local-model-settings.md).

### QA test with a real GM

`pnpm gm:qa` has a real GM play prepared scenes and checks whether it leaves fights, dice and
rewards to the rules engine. It uses the Claude API key (`ANTHROPIC_API_KEY`) and **every run costs
money**, which is why it is not part of `pnpm test`. Run it when the GM model changes, or when the
GM's prompt or tools change substantially.

```
pnpm gm:qa --list                               # the scenes; free
pnpm gm:qa                                      # all of them; asks before it starts
pnpm gm:qa --case kacis --case tuzak --repeat 3 # chosen scenes, three times each
pnpm gm:qa --effort low --effort medium         # one model, two levels of thinking side by side
pnpm gm:qa --model claude-sonnet-5-6 --model claude-opus-5-6 --budget 4   # two models side by side
```

`--provider` has another GM play: `openai`, `gemini`, `grok` or `local`. The narration is still read
by the Claude API, which costs money; to run a local model entirely for free:

```
pnpm gm:qa --provider local --no-judge
```

At the end there is a cost table for each model: scenes passed, cost per GM turn and per passed
scene, model calls per turn, output tokens and time. Costs are calculated as if the system prompt
were already in the cache, so results from different days can be compared.

When spending reaches the `--budget` limit (2 dollars by default), no new calls are made. The rule
checks are done in code; whether the narration matches the engine's results is read by a second
model (`claude-opus-5-6`), which `--no-judge` turns off. The report is written to `data/gm-qa/` and
also shows the scenes that changed since the previous run. An AI does not give the same answer every
time: retry a failed scene with `--repeat 3`. The scenes are in `apps/server/src/qa/cases.ts`; the
free tests that check them run with `pnpm test`.

## Playing from outside the house

The "Invite" button in the panel opens a Cloudflare Quick Tunnel and shows the invite link of each
table. No account or router setup is needed; the program is downloaded from GitHub the first time
and its SHA-256 digest is checked. The server also serves the web client, so nothing else is needed.
The address of the tunnel changes every time it opens. Cloudflare sometimes takes minutes, rarely up
to half an hour, to publish a new one; the panel gives out the link only once it was seen to work
from outside. What happened is logged in `data/gunluk/tunel.log`.

To play without that wait and always at the same address, "Use a lasting link (Tailscale)" in the
panel uses [Tailscale Funnel](https://tailscale.com/kb/1223/funnel). Only the host installs
Tailscale, signs in with a free account and allows Funnel once on the page that opens; friends
install nothing. Funnel runs only while the invitation is open.

To keep the same address, the web client can also be hosted on Vercel (not published yet):

1. On Vercel: Root Directory `apps/web`, Framework Preset Vite, environment variable
   `VITE_DIRECTORY=1`.
2. Add Upstash Redis to the project (`KV_REST_API_URL`, `KV_REST_API_TOKEN`). The directory in
   `apps/web/api/where` keeps only the name of the table and the current address of its server
   there.
3. In the panel, enter the address of the site as the "Permanent invitation address". Each time the panel
   opens the table it reports the new address to the directory, so `site/games/numans-game` always
   leads to the table that is open at that moment. A table name belongs to the computer that used it
   first (`data/masa-anahtari.txt`). If the site is yours alone, tick "The site is mine alone" in
   the same place; invites then ask for no code.

**Warning:** anyone who has the invite link can sit at that table, have the GM play and use up your
Claude usage. Give the link only to the people you will play with.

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
