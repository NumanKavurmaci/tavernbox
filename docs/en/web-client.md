# Web client (`apps/web`)

**English** · [Türkçe](../tr/arayuz.md)

The browser client of the game: React, Vite, a night and a day look.

## Running it

From the root of the repository, `pnpm dev` opens the server and the client together
(http://localhost:5173).

There is a demo mode for seeing the screens without the server and without Claude:
http://localhost:5173/?mock plays a prepared scene, two fake players and the dice in the browser. In
demo mode nothing is sent to the server.

## Structure

| File | Contents |
| --- | --- |
| `src/model.ts` | The view model the screens draw (`GameView`). It is all the screens know |
| `src/useGame.ts` | WebSocket connection to the real server; turns messages into the view model |
| `src/mock/` | Demo mode: produces the same view model without a server |
| `src/route.ts` | Addresses: `/` is the parties, `/games/<table>` is a table, `/guide` is the rules guide; reads and writes the invite link |
| `src/account/` | Sign-in and signup screen; parties, invites, characters and adventures (`/api/me`); `TableGate.tsx` leads from the address to the table; `SiteHeader.tsx` is the menu at the top of the home page (guides and practice fight) |
| `src/live/adapt.ts` | Turns the server's view of a character into the shape the screens draw |
| `src/components/` | Parts of the screen: party, scene and action bar, side panel, the dice moment, combat |
| `src/battle/` | The battle map: ground, creatures, movement, aiming of areas |
| `src/gm/` | The screen of a player who is the GM: forms for the GM's actions, narration, notebook, handing the seat over |
| `src/practice/` | The practice fight (`/?mock=savas`, or the link in the lobby): played with the server's rules engine and no Game Master. The setup screen is here, its table is in `apps/server/src/practice.ts`; nothing is saved |
| `src/guide/` | The rules guide at `/guide`: how to play, classes, spells, items, monsters, picture credits (`/api/guide`) |
| `src/dice/` | The 3D dice and how they are thrown |
| `src/synth.ts`, `src/sound.ts`, `src/stepClips.ts` | Sounds: most are made in the browser, footsteps come from `src/assets/steps` |
| `src/appearance.ts` | Settings kept on the device: look, sensitivity to flashing and sudden sounds, pictures of creatures |
| `src/tableSettings.ts` | The table settings by category, with the rulebooks each answer follows and what they say |
| `src/creation/` | Character creation: ready-made characters, or step by step. The options come from `/api/creation` and the checks from `/api/characters/preview`. The same screen is used for leveling up; `PrepareSpells.tsx` changes the prepared spells |
| `src/components/Scenarios.tsx` | Choosing a scenario (`/api/scenarios`, `start_scenario`) and going back to one left unfinished (`resume`); opens from the scene name in the top bar |
| `src/scenes.ts`, `src/assets/scenes/` | Background pictures of the story panel; the file name is the scene tag (`lighthouse.jpg`) |
| `scripts/fetch-scenes.mjs` | Searches Wikimedia Commons for public domain scene pictures and downloads them |
| `src/components/Icon.tsx`, `src/iconPaths.ts` | Icons (game-icons.net, see [NOTICE.md](../../apps/web/NOTICE.md)) and the shapes of the dice |
| `src/labels.ts` | How rules terms are written. D&D terms stay in English |
| `src/i18n.ts`, `src/en.json` | The language of the interface: texts are written in Turkish in the code and `en.json` holds their English |
| `src/serverUrl.ts` | Where the address of the server is read from |

## Principles

The client does not calculate rules: every number, such as a modifier, HP or a valid move, comes
ready from the server. The server (protocol 3) sends the party, who plays which character, the
actions the GM suggests, the name of the scenario and the state of the fight. A player chooses a
character on first entry; the choice is kept in the browser.

In a fight, the map, the turn order and the moves the server offers (`TurnOptions`) are shown; the
chosen move goes to the server, and the rules engine checks it again. Collecting a round (waiting
for everyone's action) exists only in demo mode, because the server does not do it yet.

The party panel is a narrow strip of icons by default: the blue ring around each character shows
their share of HP and opens from the right as HP drops. Expanding it with the arrow shows the full
card; the preference is kept in the browser. The picture behind the scene is chosen by the `scene`
tag of the place the party is in.

The microphone button in the action box uses the browser's own speech recognition
(`src/useDictation.ts`) in the language of the game. What is said is typed into the box, and the
player corrects it and sends it. It works in Chrome and Safari; in Firefox the button is disabled.
On Android it keeps listening through pauses until nothing more is said; on an iPhone it hears one
utterance per press. It needs HTTPS or localhost, and the audio may go to the recognition service the browser uses.
