# Architecture

**English** · [Türkçe](../tr/mimari.md)

Last checked against the code: 24 December 2026. The same thing in one picture:
[system diagram](system-diagram.png).

Tavernbox is a TypeScript application that runs on a single computer in the host's house. One to
four players connect with their own browsers, from the home network or over the internet. The server
holds the dice, the rules and the saves. An AI tells the story, plays the NPCs and asks the rules
engine for what it needs. A player can take that seat instead; see [A player as the GM](#a-player-as-the-gm).

**The main principle:** the AI cannot change the state of the game directly. Dice results, hit
points, items and levels change only through the rules engine. The GM says "Lira forces the door,
Athletics, DC 15"; the engine rolls, and the GM narrates the result.

## Packages

| Package | Job | Depends on |
| --- | --- | --- |
| `packages/rules-engine` | Dice, characters, combat, spells, rests | nothing |
| `packages/srd-data` | Rules data as JSON, and its Turkish and English descriptions | `rules-engine` (types) |
| `packages/scenarios` | The world, the scenarios, the ready-made characters | `srd-data` |
| `packages/shared` | Messages between browser and server, game events | `rules-engine` |
| `apps/server` | Tables, accounts, saves, the GM | all of the above |
| `apps/web` | What the players see | `shared`, `srd-data` |
| `apps/host` | Setup panel for the host, opened by `Tavernbox.exe` | nothing |

The rules engine does not read the data itself. It is handed the content through the `Content`
interface, so it can be tested without an AI, a server or a database, and it also runs in the
browser.

## Decisions and reasons

| Subject | Decision | Reason |
| --- | --- | --- |
| Language | TypeScript everywhere, Node.js 22 or later | The engine, the server and the client share the same types |
| Structure | One server process, pnpm monorepo | Opens with one command |
| Server | Fastify and WebSocket | Every screen is updated at the same moment |
| Client | React and Vite, a night and a day look | No server-side rendering is needed for a game at home |
| Storage | SQLite by default, Postgres when `DATABASE_URL` is set; plain SQL that runs on both | The save is one file, and it can be moved to a hosted database |
| Rules | D&D 2024, [SRD 5.2.1](https://www.dndbeyond.com/srd), with some content from outside the SRD | See the [rules data notice](../../packages/srd-data/NOTICE.md) for sources and licenses |
| Rules data | JSON files copied into the project from [5e-srd-api](https://github.com/5e-bits/5e-srd-api) | Works without the internet |
| Dice | On the server, from a cryptographic random source; a fixed seed in tests | Neither the players nor the AI can influence a result |
| Language of the game | Turkish or English for the whole installation (`GAME_LANGUAGE`). In Turkish the rules terms are Turkish and the names of spells, classes, monsters and items stay in English | One table plays in one language |

## How a turn works

1. A player writes what their character does. The server writes it to the party's log and starts a GM
   turn. While the GM is busy, new messages are turned down.
2. The GM is sent the rules of its job, the party, the scenario notes for the place the party is in,
   the recent log and the current state.
3. The GM calls tools such as `ability_check`, `start_combat`, `give_items` or `record_world`.
4. The rules engine checks the request, rolls, changes the state and returns the result. It rejects a
   request that breaks the rules. By default the players roll the d20s of their own characters: the
   game waits for them to press the button, but the number still comes from the server.
5. The GM narrates the result and suggests next steps. The text streams to every screen.

**In a fight** the players' commands go straight to the rules engine, without waiting for the AI. The
server plays the enemies' turns with its own tactics, unless a player is the GM. The GM narrates the beginning and the end of the
fight. Fights take place on a map of 5-foot squares, with cover, height and difficult ground.

What a character does on another creature's turn (Shield, an Opportunity Attack) is used by the engine
as soon as it helps. A player can have the game ask first, one by one: the fight then waits for the
answer the way it waits for a die. A table can also let friends whose turns follow each other take them
in any order (`sharedTurns`, off by default); a turn somebody steps into goes on where it stopped.
The Ready action is there when the table asks for it (`readyAction`, off by default, `combat/ready.ts`).

**Several classes** are a table setting too (`multiclass`, on by default). The first class of a character is in the fields of
`CharacterBuild` itself and the later ones are in `classes`; `level` is the total, so the saves of characters with one class
stay as they were. Where the engine needs the level, the subclass or the spells of a class it asks `class-parts.ts`
(`classesOf`, `levelIn`, `hasSubclass`) and not `build.classId`. What a class asks for, the shared spell slots and the
proficiencies a later class gives are in `multiclass.ts`. With the setting off no new class is taken up, and those who have
several go on in them.

**Spell components** are a table setting (`spellComponents`, off by default). Without it a spell with a priced component
takes its price from the purse, and nothing else is asked for. With it a spell with a Material component needs a
Spellcasting Focus or a Component Pouch in the pack, and a component with a price has to be there as an item: gold does not
stand in for it, and what the spell consumes is used up. In a fight a character also has two hands
(`packages/rules-engine/src/combat/hands.ts`). The engine draws and puts away by itself, with the one object interaction of
the turn; where that is not enough, the spell is held back and says why. All of it hangs on one optional field of the
combatant (`kit`), which monsters and other tables never have. An attack is never refused for what the hands hold.

**At a seller** the GM calls `show_wares` with the seller's name and kind (general store, smith,
alchemist, magic shop, temple or peddler). The server lays out the wares and the prices: plain goods
at their list price, and a few special things drawn once for that seller to fit the party's level.
Players buy and sell with buttons, which go straight to the rules engine, or in words, which the GM
passes on with `trade`. A thing sells for half its price, a gem for all of it. The GM never names a price of its own; a
successful haggle only lets it ask the server for lower prices. The counter closes when the party
moves on, rests or starts a fight.

## Story and memory

A scenario is a situation, not a script: who wants what, which clues exist, what happens if nobody
interferes. The GM's notes describe in detail only the place where the party is. Flags, clocks and
rewards are recorded by the engine as the story moves. Without a scenario, the GM makes up its own
story.

The GM does not see the whole past. It gets the most recent events, and what should last (a new place,
a named person, a promise) is written to the record with `record_world`. What the party has done is
kept by the game itself (`apps/server/src/journal.ts`): fights won and lost, flags that came true,
places reached. The GM gets this list with every turn, so it does not fall out of a long game, and the
players see it in the Log tab. It holds only what has happened. The players also see the people they
met, the clues they found (`mark_flag` takes a clue too) and the matters that are open to them; the GM's
own notes on these never leave the server, only the line written for the players (`told`). The format of the scenarios
is in [scenarios](scenarios.md).

## The GM connection

The same prompt and the same tools work with six providers: the Claude subscription on this computer
(Claude Agent SDK), the Claude API, OpenAI, Gemini, Grok, and a local model. Each has a file in
`apps/server/src/gm/backends`. The choice is one line in `.env`; see the
[Setup and settings](setup.md#the-ai-that-plays-the-gm).

- The GM is given only the game's tools. It cannot reach files, the command line or the connectors
  of the Claude account.
- The parts of the prompt that rarely change come first and the changing state comes last, so that
  most of a long prompt is read from the provider's cache.
- Local models are weaker at calling tools, so they get extra guidance and guards; see
  [local model settings](local-model-settings.md).

## A player as the GM

Whoever creates a party chooses between the AI and a player as the GM. The seat can change hands during
the game, to another player or back to the AI. A player in the seat does not count toward the four
players.

- The GM has the same actions as the AI, drawn as forms (`apps/server/src/gm/actions.ts`), and a few
  more, such as taking an item away or changing the scenario's notes. The rules engine still rolls and
  checks; where the game only warns, the GM can go ahead anyway.
- Nothing runs in turns outside a fight: what the players write waits in the GM's inbox.
- In a fight the GM plays the enemies with the same buttons the players have. A table setting leaves
  them to the server instead, and the server also takes over while the GM is disconnected.
- What only the GM may know (the scenario's notes, secret rolls, private notes to a player) is sent
  to the GM's connection and to nobody else's.

The AI's seat is `gm/ai-seat.ts` and the player's is `gm/human-seat.ts`.

## Accounts and saves

Each party is one save: members, characters, an append-only event log, the state of the scenario and
any fight in progress. The game runs in memory, and each change is written to the database in order,
in one transaction, so a slow database does not hold up the table. The database carries the number of its form, and a
newer server brings older saves up to date when it opens them (`save-format.ts`).

Passwords are stored as scrypt hashes, and sessions as the SHA-256 hash of their token. A session is a
token rather than a cookie, because the client and the server may be at different addresses. Players
do not see each other's remaining spell slots and class resources: the server does not send them.

## Connecting from outside

The server listens only on this computer (`127.0.0.1:8787`). For friends outside, the panel opens a
[Cloudflare Quick Tunnel](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/): no
account, no router setup, and nothing to install for the players. Its address changes every time.
When the host has installed Tailscale and signed in with a free account, the panel can use
[Tailscale Funnel](https://tailscale.com/kb/1223/funnel) instead: the address stays the same, and the
players still install nothing.

- The first account can be created only on the server's own computer.
- Others sign up through the invite link of a table. A site shared by several hosts also asks for the
  table's code.
- The server accepts browser connections only from its own page and the addresses in `WEB_ORIGINS`.
- The panel (`127.0.0.1:8786`) is never exposed through the tunnel.

The client can also be published on Vercel for a fixed address. The code is ready but it is not
published. The server stays at home either way, because the AI sign-in and the saves are there.

The host's computer must stay on while playing. The game has no chat between players, so players who
are apart need a separate tool to talk.

## Known limits

- A player as the GM is new and has been tried less than the AI.
- The engine simplifies some class features, spells and monster abilities.
- Each message starts its own GM turn, unless the table turns on collecting actions. A local model then still answers the
  collected lines one after another.
- The AI can still narrate something that did not happen. The state stays correct, but the text and
  the screen may disagree.
