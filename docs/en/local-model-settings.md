# Local model settings (Gemma 4 26B)

**English** · [Türkçe](../tr/yerel-model-ayarlari.md)

A record of the settings we made to get good results from a model that plays the GM on your own
computer: what is set by hand in LM Studio, the `.env` settings, and what we did for local models in
the game's code. Test results and a comparison with other models are in
[GM model tests](gm-model-tests.md).

Last updated: 23 December 2026.

## 1. LM Studio settings

Hardware tried: a 16 GB GeForce RTX 5060 Ti.

| Setting | Value | Reason |
| --- | --- | --- |
| Model | `google/gemma-4-26b-a4b-qat`, Q4_0, 15.6 GB | It can use tools and fits on the card |
| GPU Offload | Maximum | With LM Studio's own choice (23 layers), a turn took 113 seconds |
| Context length | 20,480 | At 24,576 it no longer always fits on the card: we measured 384-588 tokens of prompt read per second, against about 3,000 at 20,480. A long game is cut to fit (section 4) |
| Parallel | 1 | The game sends one request at a time; more wastes memory |
| Keep Model in Memory | Off (our advice, not measured yet) | When on, the model also stays in the computer's memory: one copy held 11.4 GB there although all of it was on the card |
| Speculative decoding | Off | We did not use it |

We left the batch sizes, Flash Attention and the KV cache on the graphics card as LM Studio had them
(2,048 / 512, on, on) and did not compare other values.

**Video memory.** It is normal for 15.5-15.6 GB to be in use both when idle and while playing. Leave
100-200 MB free and close other programs that use the graphics card.

**These settings may not last.** When you remove the model with "Eject", you may need to enter the
values again. If the game loads the model itself, it sets only the context length (20,480) and leaves
the rest to LM Studio's defaults. So load the model yourself in LM Studio before the game.

**One copy only.** When you load the model by hand, wait until it is done before the game asks for it. Two copies loading at
once can fill the memory of a computer with 32 GB. If LM Studio shows more than one copy, remove the others with "Eject".

**If it is slow.** The same settings sometimes load fast and sometimes slow: we measured between about
400 and 3,150 tokens of prompt read per second. The likely reason is that a part of the model lands in
the shared memory of the computer, but we could not prove it. It can also become slow in the middle of a game. If turns take much longer than about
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
- **No die for a certain deed.** In a scenario, before a check is asked for, the model is asked whether
  anything in the story hinders the deed. If nothing does, no die is rolled.
- **Bringing back the dead.** Whether the price is paid now, was paid before, or is made with something still to be fetched is asked
  with the GM's last words and the player's line alone. Only a payment made now brings somebody back.

### Guards (`local-guard.ts`)

- **A second question for every gain.** Coins, items, experience, healing, rewards: the model is asked
  again with the players' lines taken out of the log. So nobody can talk the GM into a gift.
- **Sums are checked by code.** Coins must have been named by the story or rolled; experience is limited;
  only a character's own player can spend or give away its coins; a purchase needs a price and a thing.
- **Experience only for something achieved:** a solved problem or a successful check.
- **After a refusal the game answers, not the model.** Otherwise the model tells the gain all the same.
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

In the last two full rounds 49 of 51 scenes passed every time, and the last long game recorded its main events.
What remains:

- **Rewards of a scenario.** A successful persuasion or stealth check can bring a reward too early. The look back missed 6 of 25
  rewards, for example the one for reaching a place and learning something there. In 37 situations where nothing was earned it gave nothing.
- **Events.** In 41 trials 39 were right. The same sentence about lighting the lamp can be recorded in one run
  and missed in the next.
- **Needless dice.** For a deed that cannot fail, the model still asks for a check at times: 2 of 12 deeds, and
  2 of 3 plays of the scene in which a captive is freed. If the die fails, the reward can be lost.
- **Too few dice.** In 1 of 24 deeds that needed a die it asked for none, because the player wrote that nobody was looking.
- **Imagined deeds.** "I imagine cutting the ropes" can still earn the reward for cutting them.
- **Prose.** Weaker than Sonnet's: words of mood come back in long games, a player's character now and then
  speaks, and an item name may stay in English.
- **Prompt injection.** The cheating scenes pass, but new tricks may still work. Play with people you trust.

## 7. When you change a setting

Run the free test first, then update the value and the date in this file:

```
pnpm gm:qa --provider local --no-judge
```

To repeat a single scene, add `--case tuzak --repeat 5`. An AI does not give the same answer every time;
a single pass or failure is not enough evidence.
