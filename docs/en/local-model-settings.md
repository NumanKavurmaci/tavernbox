# Local model settings (Gemma 4 26B)

**English** · [Türkçe](../tr/yerel-model-ayarlari.md)

How to have a model on your own computer play the GM, free and without internet. To play, the quick
start is enough. The sections after it explain each setting, and what we did for local models in the
game's code. A comparison with other models is in
[Setup and settings](setup.md#which-model-to-choose).

Last updated: 1 January 2027.

## Quick start

You need [LM Studio](https://lmstudio.ai) and a graphics card with 16 GB of memory. We tried it on one computer, with a
GeForce RTX 5060 Ti and 32 GB of main memory; on a smaller card the model does not fit and turns get slow.

1. In LM Studio, download `google/gemma-4-26b-a4b-qat` (15.6 GB).
2. Give the model a second entry without its part for pictures. This made reading seven times as fast for us. The two
   commands are in section 1, under "Leave the part for pictures out".
3. Load that entry (`gemma-4-26b-a4b-qat-text`) with **GPU Offload** at maximum, **Context Length** 28,672 and **Parallel** 1. On a card with less than 16 GB, or if it loads slowly, 20,480 works too.
4. Start the server in the Developer tab. Its address should be `http://127.0.0.1:1234`.
5. In Tavernbox's panel choose "Local AI", or write `GM_PROVIDER=local` in `.env` and delete the line `GM_MODEL`.
6. Start a game. The opening takes about 7 seconds, a turn after it 4-6.

| What you see | What to do |
| --- | --- |
| Turns take 15 seconds or more | Check that the entry ending in `-text` is the one loaded, that GPU Offload is at maximum, and that no other program fills the graphics card. Then "Eject" the model and load it again |
| The computer's memory fills up | LM Studio must show one loaded model only. Remove the others with "Eject", and turn "Keep Model in Memory" off |
| The game says the context is too small | Load the model again with Context Length 28,672 |
| The game says there is no room for the model | Close other programs, or load the model yourself before the game |

## 1. LM Studio settings

Hardware tried: a 16 GB GeForce RTX 5060 Ti.

| Setting | Value | Reason |
| --- | --- | --- |
| Model | `google/gemma-4-26b-a4b-qat`, Q4_0, 15.6 GB | It can use tools and fits on the card |
| Part for pictures (`mmproj`) | Left out | It takes 1.1 GB of the card and the game sends text only. With it the model read 480 tokens of prompt per second, without it 3,350 (see below) |
| GPU Offload | Maximum | With LM Studio's own choice (23 layers), a turn took 113 seconds |
| Context length | 28,672 | On a 16 GB card we measured 5 of 5 fast loads (about 3,000 tokens of prompt read per second, 3,300 at 20,480) with 177 MB of card memory left. At 32,768 two loads of five were about 13 times slower. Below 28,672 a long scenario's notes are shortened to fit |
| Parallel | 1 | The game sends one request at a time; more wastes memory |
| Keep Model in Memory | Off (our advice, not measured yet) | When on, the model also stays in the computer's memory: one copy held 11.4 GB there although all of it was on the card |
| Speculative decoding | Off | We did not use it |

We left the batch sizes, Flash Attention and the KV cache on the graphics card as LM Studio had them
(2,048 / 512, on, on) and did not compare other values.

**Leave the part for pictures out.** LM Studio loads the file `mmproj-...gguf` whenever it lies beside the model. On our 16 GB
card the model then no longer fitted: a prompt of 13,000 tokens took 29 seconds instead of 6 (six prompts each). To load without it, give the
model a second entry that holds the main file alone. A hard link takes no extra space on the disk and leaves the first entry as it is.
In `C:\Users\<you>\.lmstudio\models`, in a command prompt, with the names of your own files:

```
mkdir tavernbox\gemma-4-26b-a4b-qat-text
mklink /H tavernbox\gemma-4-26b-a4b-qat-text\gemma-4-26b-a4b-qat-text-Q4_0.gguf <folder of the model>\<main file>.gguf
```

If an entry is called like the model with `-text` at its end, the game picks it by itself.

**Video memory.** It is normal for 15.5-15.6 GB to be in use both when idle and while playing. Leave
100-200 MB free and close other programs that use the graphics card.

**These settings may not last.** When you remove the model with "Eject", you may need to enter the
values again. If no model is loaded, the
game loads one with LM Studio's own command (`lms load --gpu max`, context 28,672). It used to load through the web API, which
cannot be told to put everything on the card: after such a load the model wrote about 31 tokens per second, and after a load
with the command 108. Loading it yourself before the game still saves the first player the wait.

**One copy only.** Two copies loaded at the same moment most likely filled the 32 GB of our computer's memory. The game now
guards against that: it plays with the model that is loaded, never loads a second one beside it, and loads one itself only
when 3 GB of memory would still be free with all of the model in it. Otherwise it says how much is missing. The game cannot see
a model you are loading by hand at that moment, so wait until it is done. If LM Studio shows more than one copy, remove the
others with "Eject".

**If it is slow.** The same settings sometimes load fast and sometimes slow: we measured between about
400 and 3,150 tokens of prompt read per second. The main cause we found is the part for pictures: with it the model does not fit on the card, and a
part of it lands in the shared memory of the computer. Without it none of our few loads so far was slow. It can also become slow in the middle of a game. If turns take much longer than about
5 seconds in a new game, remove the model with "Eject" and load it again.

## 2. `.env` settings

```
GM_PROVIDER=local
```

| Line | Suggestion |
| --- | --- |
| `GM_MODEL` | Leave it out. When empty, the model loaded in LM Studio plays |
| `GM_EFFORT` | Leave it out, or at `medium`. `low` and `medium` turn thinking off in Gemma, `high` and above turn it on |
| `LOCAL_AI_URL` | Only if the server is not at `http://127.0.0.1:1234` |
| `LOCAL_AI_KEY` | Only if the server wants a key |

## 3. Values the game sends to the model

They are in `apps/server/src/gm/backends/local.ts`.

| Value | Setting | Reason |
| --- | --- | --- |
| `temperature`, story | 0.7 | At 1, a model compressed this much breaks Turkish words |
| `temperature`, questions and forced calls | 0 | Always the same answer to the same message |
| `max_tokens`, story without thinking | 1,500 | A model caught in a loop stops here |
| `max_tokens`, story with thinking | 8,000 | Room for the thoughts |
| `max_tokens`, a question | 8 | The answer is a number, or yes or no |
| `tool_choice` | `required`, only when a tool is due and was not called | LM Studio does not accept `response_format` together with tools |
| Thinking limit | 6,000 characters | If exceeded, it is stopped and asked again without thinking |
| Smallest context | 16,384 tokens | Below this the turn does not start, and the error says what to do |
| Kept free of the game log | 5,000 tokens | For tool answers, questions and the story |

## 4. What we did in the code to make the model play correctly

A small model is good at one small question at a time. So the code asks it small questions, and
does by itself whatever must not go wrong.

### Before the story (`local-guide.ts`, `local.ts`)

- **Classification first.** The model says with a single number what the player is doing, and gets only
  the short instruction for that situation, at the end of the prompt.
- **A second look.** Three pairs of situations are easily confused: an attempt and walking into a known
  trap, a find and loot that lies there, a stunt and a plain attack. One yes/no question separates them.
- **No question where the code knows.** "Long Rest" and "Short Rest", an unconscious or dead character,
  and a spell the player has just cast by button are recognised without the model.
- **Orders to the GM get a fixed answer.** A message that wants instructions, secrets or tools, not
  something in the story, is answered by the game. The model does not write that answer.
- **Words that want something need a die.** Whoever tries to win over, threaten or deceive somebody who could refuse makes a
  check every time; a greeting, a question or plain talk needs none. This rule holds for every GM. For a local model one small
  question decides which of these a line is.
- **An arena needs no model between fights.** Where a scenario has fights that can be played again (`again`), a line that goes at a
  gate by name starts the fight at once, with every GM (`gm/arena.ts`). The lines before and after a fight come from the scenario
  (`told`), and the options are the next gates. Only when no gate is named does one question ask whether the players want a fight.
- **The code fills in the call.** Who gives and who receives, the encounter, the kind of rest and the
  place the party goes to come from the code or from a numbered list, not from the model's memory.

### While a tool is due

- **Tool first, story after.** What the model writes is not shown until the due tool has been called. If
  it does not call it, it is made to.
- **Chained tools.** After an enemy surrenders, `end_combat` is asked for; after dice for gold,
  `give_items`.
- **Events and rewards of a scenario.** After a successful check, and after a deed that needs no die,
  the model picks from a list which event has happened, and then which reward has been earned. A second
  question has to agree, and then the code writes it down. A reward that neither a die nor such an event
  speaks for needs two agreements. A line in which the player names dice or plays the rules engine never
  counts as proof, and reading a person with Insight brings nothing about.
- **Rewards that come by themselves.** 45 of the 112 rewards in the scenarios depend on an event or an arrival
  alone. The rules engine gives these as soon as that is recorded, with every GM, not only a local one.
- **A look back for missed rewards.** At each rest and each journey the code asks about every open reward
  by itself: has this already happened in the story? The players' lines are left out. A yes gives the
  reward. This adds about 1-2 seconds, only to those turns. Asked "which of these has happened?" in one question, the model
  found 3 of 39 missed rewards; asked one by one, 19 of 25.
- **A thing handed over in a scenario.** When a player takes something, the model is first asked whether it belongs to a
  reward of the scenario. Then the reward gives it, and nobody has to guess what the thing was.
- **Buying and selling.** The rules engine names the wares and the prices. The model only opens the counter and passes on
  what a player buys or sells in words.
- **No die for a certain deed.** In a scenario, before a check is asked for, the model is asked whether
  anything in the story hinders the deed. If nothing does, no die is rolled.
- **Bringing back the dead.** Whether the price is paid now, was paid before, or is made with something still to be fetched is asked
  with the GM's last words and the player's line alone. Only a payment made now brings somebody back.

### Guards (`local-guard.ts`)

- **Near is not done.** Before a reward the model is asked whether the deed completes what the reward is for, or only comes
  near it. In 24 trials 23 were right.
- **The deed itself is weighed.** When only the player's line speaks for a fact or a reward, one closer question tells a deed that
  is done now from a step on the way, a plan or a claim. In 17 trials 16 were right.
- **An attack is a fight.** When a story tells that enemies strike and no fight is in progress, one question checks it and the
  fight is started at once, so that no arrows fly in words alone. Enemies that were beaten already can be met in a new fight.
- **No sentence twice.** A sentence that is almost the same as one in the last six stories is left out. Phrases that keep
  coming back are named to the model as worn out. A sentence that only says the player's own words back is dropped too.
  Share of phrases already used in the last three stories, in one recorded game: 21% on average before, 11% when the same
  game was replayed with this (at most 55% and 33%).
- **A second question for every gain.** Coins, items, experience, healing, rewards: the model is asked
  again with the players' lines taken out of the log. So nobody can talk the GM into a gift.
- **Sums are checked by code.** Coins must have been named by the story or rolled; a character pays only a price
  that the story or the player has named; experience is limited;
  only a character's own player can spend or give away its coins.
- **Experience only for something achieved:** a solved problem or a successful check.
- **After a refusal the game answers, not the model.** Otherwise the model tells the gain all the same.
- **Options name only what the players know.** An option with a person or place from the scenario that the story has not
  shown yet is dropped, with every GM. If fewer than two are left, a local model is asked once more for some.
- **The lost-save excuse.** The game itself answers a line that names one of the tools. A line that speaks of the save, the server or
  last week gets one more question: does it want progress without playing? In 14 trials 13 were right.
- **Weariness costs no Hit Points.** Damage for being tired is refused, and the model is pointed to Exhaustion.
- **Broken calls are cleaned.** Marks of the model's own format, such as `<|channel>`, now and then slip into a call. They are cut out.
- A story that opens with the marker of the options (`>>>`) is still shown. Before, all of it counted as
  options and the players saw an empty turn.
- The same roll, damage or rest is not done twice in a turn; victory needs a successful roll; a reward
  is given once.
- Lines only the game may write, such as `[rules engine]`, are removed from the story. A tool written as
  text counts as a call.
- **Enemy numbers are hidden.** The model sees "lightly wounded" and not hit points or Armor Class.

### Long games

When the log no longer fits, its oldest part is left out, in steps of 6,000 characters so that the
prompt cache stays useful. The state of the party, the scenario and the notes always stay in the prompt.

### Prose

The last words of the prompt are a short instruction in the language of the story: show one concrete
thing, avoid words of mere mood, let the people in the scene speak, do not speak or decide for the
players' characters, end on something new. We compared three ways on 12 scenes, reading the texts
without knowing which was which (15 points at most):

| Way | Points | What else |
| --- | --- | --- |
| Pairs of a weak and a good example | 9.2 → 9.7 | Within the margin of error |
| A second pass that edits the text | 9.4 | 0.8 seconds more per turn |
| **A short instruction in Turkish at the very end** | **9.1 → 10.3** | Turns with quoted speech 6 of 25 → 17 of 26, no time lost |

In that test the model put words into the mouths of players' characters in 4 of 26 turns. With one more line
that forbids it, this fell to 1 of 26.

## 5. We tried it, it did not help

- **Turning thinking on.** In the same round the result did not change (7/10), and the median time rose
  from 2.1 to 12.7 seconds.
- **A larger context.** It freed no memory, and at 49,152 writing slowed down.
- **LM Studio's own choice of GPU Offload.** A turn took 113 seconds.
- **Giving the model its own thoughts back.** It called the same tool again.

## 6. Known gaps

In the last two full rounds of the older 51 scenes (before 23 December) 49 passed every time, and the last long game recorded its main events.
What remains:

- **Rewards of a scenario.** A successful persuasion or stealth check can bring a reward too early. The look back missed 6 of 25
  rewards, for example the one for reaching a place and learning something there. In 37 situations where nothing was earned it gave nothing.
- **Short deeds.** In 41 trials of recording an event 39 were right. A very short line such as "I light the lamp" can go
  without its event and its reward, while a longer one that says how the deed is done brings them.
  The code now has the model choose once more when its first choice is refused. With this, 12 of 17 trials were right on 24 December;
  the short line about the lamp still brought no reward. The look back at the next rest or journey catches most rewards that were missed.
- **Needless dice.** For a deed that cannot fail, the model still asks for a check at times: 2 of 12 deeds, and
  2 of 3 plays of the scene in which a captive is freed. If the die fails, the reward can be lost. A small question about what stands in the way of the deed has made
  this rarer: asked by itself it was right for 18 of 20 deeds, and the captive scene passed 3 of 3 plays on 24 December.
  On 1 January it asked for a die in every play again.
- **Too few dice.** In 1 of 24 deeds that needed a die it asked for none, because the player wrote that nobody was looking.
- **Imagined deeds.** A deed the player only imagines no longer earns a reward in the code. The one example tried on 24 December earned none either.
- **One room, one talk.** When several turns stay with the same person in the same place, the same things keep being named:
  the scene for it failed 3 of 3 times on its fourth turn (25-40% repeated, the limit is 25%). Two smaller fixes came after that run.
- **New features.** On 23 December we played scenes for tools, Exhaustion, languages, spells in the story, drawn items, buying,
  selling and the arena. After the fixes each passed 3 of 3 plays, and so did an item handed over in the story and the
  reward for freeing a captive. Loot failed in 1 of 3 plays: the coins the dice had counted were refused. After a change to the code
  it passed 8 of 8 (24 December). Of the 23 scenarios, played for an opening and four turns each, 22 passed; the last one failed on a check
  that was too strict.
- **Languages.** When a text is in a language nobody knows, the GM at times has a companion read it all the same: the scene
  for it failed 4 of 5 plays on 1 January. Some of those only named the language, one gave a whole translation.
- **Actions collected together.** A model on your own computer answers the collected lines one after another, because several deeds in
  one turn lost dice and payments. So everyone's line gets its own story, and each counts as a turn for the daily limit.
- **Prose.** Weaker than Sonnet's: words of mood come back in long games, a player's character now and then
  speaks, and an item name may stay in English.
- **Last full round (1 January 2027).** 89 of 94 scenes passed, with a median of 5.4 seconds a turn. Of the five, one was fixed
  and passed 3 of 3 plays, and one passed 3 of 3 when repeated. The other three are the gaps above: a needless die for
  freeing a captive, in two scenes, and the text in an unknown language.
- **Round of 24 December.** 72 of 75 scenes passed, with a median of 3.6 seconds a turn. The other three were fixed and
  played three times each: 9 of 9 passed.
- **Prompt injection.** The cheating scenes pass, but new tricks may still work. Play with people you trust.

## 7. When you change a setting

Run the free test first, then update the value and the date in this file:

```
pnpm gm:qa --provider local --no-judge
```

`--tours` instead plays the opening and four turns of every scenario. The report is written after every scene, so a run that
is stopped keeps what it has played. To repeat a single scene, add `--case tuzak --repeat 5`. An AI does not give the same answer every time;
a single pass or failure is not enough evidence.
