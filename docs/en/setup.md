# Setup and settings

**English** · [Türkçe](../tr/kurulum.md)

The details behind the [README](../../README.md): choosing the AI, invite links, saves and development.

## The AI that plays the GM

This section is for tables where an AI is the GM; when a player is the GM, none of it is needed.

One of six options plays the GM, and none of them is required. You choose in the panel, or
with `GM_PROVIDER` in `.env`; the key goes in the same file. Restart the server after changing the setting.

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
For how the models compare, see [Which model to choose](#which-model-to-choose).

With the `claude` option, the GM session sees only the game's own tools (`mcp__game__*`). Unless it
is locked down, the Agent SDK also loads the connectors of the claude.ai account (Gmail, Drive and
so on); the locks in `apps/server/src/gm/backends/claude-sdk.ts` prevent this, and `pnpm gm:smoke`
checks the list of tools every time it runs.

### Which model to choose

What we saw when we had them play in December 2026 (100 turns of a long game; the cost is an estimate):

| Model | 100 turns | What to know |
| --- | --- | --- |
| **Claude Sonnet 5.6**, `medium` (recommended) | $1.38 | The most reliable, with the best narration |
| **DeepSeek V4.1 Flash** through Inferaft | $0.08 | Slower turns; it sometimes narrates things that did not happen |
| **Gemma 4 26B** on your own computer | $0 | Needs a 16 GB graphics card; plainer prose: [local model settings](local-model-settings.md) |
| **Gemini 3.8 Flash** with a free key | $0 | Not advised: too slow, and its free limit does not last an evening |

ChatGPT and Grok were not tried. Test another model with `pnpm gm:qa` first (below).

DeepSeek has no option of its own; it uses the local one, so the game shows its cost as $0:

```
GM_PROVIDER=local
GM_MODEL=deepseek-v4.1-flash
LOCAL_AI_URL=https://inferaft.com/v1
LOCAL_AI_KEY=your-key
```

**Privacy.** Except with a local model, what you write and the record of the story go to the provider.
With a free Gemini key, Google can use the texts to improve its products and people can read them, and its
[terms](https://ai.google.dev/gemini-api/terms) forbid applications for people under 18. Inferaft is an
intermediary company; it does not say whether texts are used for training
([privacy page](https://inferaft.com/privacy)).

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
a quick start and what to do when it is slow are in [local model settings](local-model-settings.md).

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
from outside. What happened is logged in `data/logs/tunnel.log`.

Tailscale is not required. If the Cloudflare link does not open or takes too long, or you want to play
always at the same address, "Use a lasting link (Tailscale)" in the panel uses
[Tailscale Funnel](https://tailscale.com/kb/1223/funnel). Only the host installs Tailscale, signs in with
a free account and allows Funnel once on the page that opens; friends install nothing. Funnel runs only
while the invitation is open.

To keep the same address, the web client can also be hosted on Vercel (not published yet):

1. On Vercel: Root Directory `apps/web`, Framework Preset Vite, environment variable
   `VITE_DIRECTORY=1`.
2. Add Upstash Redis to the project (`KV_REST_API_URL`, `KV_REST_API_TOKEN`). The directory in
   `apps/web/api/where` keeps only the name of the table and the current address of its server
   there.
3. In the panel, enter the address of the site as the "Permanent invitation address". Each time the panel
   opens the table it reports the new address to the directory, so `site/games/numans-game` always
   leads to the table that is open at that moment. A table name belongs to the computer that used it
   first (`data/table-key.txt`). If the site is yours alone, tick "The site is mine alone" in
   the same place; invites then ask for no code.

**Warning:** anyone who has the invite link can sit at that table, and when an AI is the
GM, use up your subscription or API credit. Give the link only to the people you will play with.

## Users and saves

Each party is a separate save: its members, characters, story, scenario and any fight in progress
are kept. When the party returns to the table, the game continues where it left off.

- A character belongs to the player who created it and can be in one party at a time. A character
  removed from a party stays in the player's list and can be added to another party.
- While the owner is not connected, another player can play the character, but cannot level it up
  or remove it from the party.
- A player can leave a party on the "My parties" screen, and whoever created it can take players out there. The
  character goes with its player; in a fight it stays until the fight is over, and another player can play it
  meanwhile. The table setting "Character of a player who leaves" can keep it at the table instead, for the others to
  play, or ask each time. Someone who was taken out cannot come back with the invite link until they are let in again. Whoever
  created the party cannot leave it, only delete it.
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

The first time a new version opens the saves, it copies them into `data/backups`
(`table-<time>-before-update.db`); the panel lists the copy under **Backups**. Saves written by a *newer* version are not
opened and not changed: update the game first.

## When something goes wrong

- When the AI does not answer, the table reads why in one sentence, and the panel tells the host what to do about it
  and what the provider said: a key that was refused, an empty account, a usage limit, no connection.
- When a screen breaks, the player gets a page that can be reloaded and the error to copy. The error also reaches the
  table's log on the host's computer.
- The logs are in `data/logs`: `table.log` (the game server), `panel.log` and `tunnel.log`. Each time one is begun, the
  last one is put aside under the time it ended, and ten earlier ones of each are kept.
- **Report a problem** in the panel writes one file into `data/reports`: the version, the system, the settings and the end of the
  logs. The values of keys, passwords, addresses and codes are taken out. Look through it, then drag it into the
  [bug report form](https://github.com/NumanKavurmaci/tavernbox/issues/new?template=bug_report.yml), which is public.
- Twice a day, and when it starts, the panel asks GitHub for the list of versions and says when there is a newer one. It downloads
  nothing by itself. `UPDATE_CHECK=off` in `.env` turns this off.

## The package for players

`apps/host/package/build.mjs` makes the copy that players download, for 64-bit Windows 10 or later: an
installer (`Tavernbox-Setup-<version>.exe`) and a ZIP. Both hold Node.js, the libraries and the built web client,
so the first start downloads nothing. The installer needs no administrator, puts the game in
`%LOCALAPPDATA%\Programs\Tavernbox`, and leaves saves (`data`) and settings (`.env`) alone when it updates or removes the game.

```
pnpm install
pnpm build
node apps/host/package/build.mjs     # writes to data/package; needs NSIS (nsis.sourceforge.io)
```

When `apps/host/launcher/Tavernbox.cs` has changed, build `Tavernbox.exe` first; the command is at the top of that file.
The files are not signed, so Windows warns about a downloaded copy.

The package offers every GM except `claude`, the sign-in with a Claude subscription: Anthropic
[does not allow it](https://code.claude.com/docs/en/legal-and-compliance) in programs made for others. Claude with
an API key works.

## Setting up for development

You need:

- Node.js 22 or later and pnpm 10 (`corepack enable` or `npm install -g pnpm`).
- Only if an AI will be the GM: one of the [six options](#the-ai-that-plays-the-gm). An API key or a local
  model is enough; Claude Code is needed only for the `claude` option. To use that one on Windows, install
  Claude Code in PowerShell with `irm https://claude.ai/install.ps1 | iex`, then type `claude` in a new
  PowerShell window and finish signing in in the browser. If `claude` is not found, the folder
  `%USERPROFILE%\.local\bin` is not in the user PATH; add it, or run
  `& "$env:USERPROFILE\.local\bin\claude.exe"`.

```
pnpm install
pnpm test        # tests of the rules engine, the SRD data and the server
pnpm verify      # everything a version has to pass: lint, types, build, tests, tests in a browser (about 15 minutes)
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
| `pnpm save:sample` | Writes a sample of the saves this version makes, for the tests (see below) |
| `pnpm typecheck` | Type checks every package |
| `pnpm lint` | Checks the rules of React hooks in `apps/web/src` with ESLint |
| `pnpm test:browser` | The tests in a real browser, after `pnpm build`. They need Playwright: `npm install -g playwright`, then `npx playwright install chromium`. With the environment variable `QA_BROWSER` set to `firefox` or `webkit` (the engine of Safari and of every iPhone) they run there |

The source of `Tavernbox.exe` is in `apps/host/launcher`; `node apps/host/src/main.mjs` does the same thing
from the command line. The panel (http://127.0.0.1:8786) opens only from this computer and closes itself
after five minutes without use while the table is closed. It also backs up the saves and can move them to
Neon. Its texts are written in Turkish, and their English is in `apps/host/page/en.json`.

For settings, copy `.env.example` to `.env`. The defaults work too.

### Branches and versions

- `main` holds only released versions. Nothing is pushed to it directly.
- Development goes straight to the `development` branch.
- For a new version, raise `version` in every `package.json`, add the version to the
  [release notes](release-notes.md) in both languages, and merge `development` into `main` with a pull
  request once all its checks are green. Then tag that commit, for example `v1.0.0-alpha`.
- GitHub checks the code by itself (`.github/workflows`). A push to `development` gets lint, types and the
  build, which take about a minute. A pull request to `main` also gets every test, and the browser tests in
  Chromium, Firefox and WebKit, side by side. The same can be started by hand on the Actions page, or run on
  your computer with `pnpm verify`.

### Changing what is saved

The saves carry the number of their form. An optional field that older saves lack needs nothing. When a saved field
changes its name, its place or its meaning, or a table changes, add a step to `SAVE_STEPS` in
`apps/server/src/save-format.ts`: the server takes older saves through the missing steps when it opens them, each step
whole or not at all. Then run `pnpm save:sample` and commit the file it writes to `apps/server/src/testing/saves`. Run it
for a release too when the game saves something new. `old-saves.test.ts` opens every sample, back to 1.0.0 Alpha, and
plays on from it; the samples of older versions are never edited.

## Folder structure

| Folder | Contents |
| --- | --- |
| `packages/rules-engine` | Dice, checks, characters, combat, spells, rests. Pure TypeScript with no outside dependencies |
| `packages/srd-data` | SRD 5.2.1 data (JSON) and the functions that read it. Source and license: [NOTICE.md](../../packages/srd-data/NOTICE.md) |
| `packages/shared` | Schemas of the messages between the browser and the server, and of the game events |
| `packages/scenarios` | Original scenarios and ready-made characters. Details: [scenarios](scenarios.md) |
| `apps/server` | Fastify server, WebSocket, users and saves (SQLite or Postgres), the connection to the GM |
| `apps/web` | React client. Details: [web client](web-client.md) |
| `apps/host` | Setup panel. It has no dependencies, because it opens before `pnpm install` has run |
