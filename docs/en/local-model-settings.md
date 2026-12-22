# Local model settings (Gemma 4 26B)

**English** · [Türkçe](../tr/yerel-model-ayarlari.md)

A record of the settings we made to get good results from a model that plays the GM on your own
computer: what is set by hand in LM Studio, the `.env` settings, and what we did for local models in
the game's code. Test results and a comparison with other models are in
[GM model tests](gm-model-tests.md).

Last updated: 22 December 2026.

## 1. LM Studio settings

Hardware tried: a 16 GB GeForce RTX 5060 Ti.

| Setting | Value | Reason |
| --- | --- | --- |
| Model | `google/gemma-4-26b-a4b-qat`, Q4_0, 15.6 GB | It can use tools and fits on the card |
| GPU Offload | Maximum | With LM Studio's own choice (23 layers), a turn took 113 seconds |
| Context length | 28,672 | Enough for the game. At 49,152 writing slowed down |
| Parallel | 1 | The game sends one request at a time; more wastes memory |
| Evaluation batch size | 2,048 | The value loaded in the last tests |
| Physical batch size | 512 | The value loaded in the last tests |
| Flash Attention | On | The value loaded in the last tests |
| KV cache on the graphics card | On | The value loaded in the last tests |
| Speculative decoding | Off | We did not use it |

We did not change and compare the batch, Flash Attention and KV cache values one by one. What is known
is that the results were obtained with these values, not that they are the best ones.

**Video memory.** It is normal for 15.5-15.6 GB to be in use both when idle and while playing. In a
10-turn measurement at most 15,910 MiB was used; on a card with 16,311 MiB, 141 MiB was free at the
tightest moment. Close other programs that use the graphics card while playing.

**These settings may not last.** When you remove the model with "Eject", you may need to enter the
values again. If the game loads the model itself, it sets only the context length (32,768) and leaves
the rest to LM Studio's defaults. So load the model yourself in LM Studio before the game.

**If it slows down.** The same settings sometimes load fast and sometimes slow: the prompt is read at
either about 3,300 or 730 tokens per second. We could not find out why. The fix is to remove the model
with "Eject" and load it again.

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
| `temperature`, classification | 0 | Always the same answer to the same message |
| `max_tokens`, story | 8,000 | A model caught in a loop stops here |
| `max_tokens`, classification | 8 | The answer is a single number |
| Thinking limit | 6,000 characters | If exceeded, it is stopped and asked again without thinking |
| Smallest context | 16,384 tokens | Below this the turn does not start, and the error says what to do |
| Most model calls in one turn | 10 | Applies to all providers |

## 4. What we did in the code to make the model play correctly

### Instructions (`local-guide.ts`)

- **Classification first.** The model first says with a single number what the player is doing (an
  attack, an ambush, a trap, shopping, a rest and so on). There are 6 options in a fight and 7 outside
  one; in a scenario, an encounter is added.
- **An instruction for the situation.** According to the number, only the short instruction for that
  situation is put at the very end of the prompt. A small model follows best what it read last.
- **A short guide to the tools.** At the end of the system prompt, line by line, is which tool to call in
  which situation.
- **A sample sentence.** An example shows how to narrate a move in a fight that has not been made yet.
- **Enemy numbers are hidden.** The enemy's hit points and Armor Class are never sent to the model; a
  phrase such as "lightly wounded" goes instead. It cannot tell a number it has not seen.

### Flow (`local.ts`)

- **Tool first, story after.** If a tool is needed, what the model writes is not shown until it calls it.
  If it does not, it is asked once more.
- **Chained tools.** When an enemy surrenders, `end_combat` is asked for separately; when dice are rolled
  for gold, `give_items` is.
- **Thoughts are not given back.** When Gemma read its own thoughts again, it called the same tool again.
- **Asking again after an empty answer.** If the model goes silent after a tool, it is asked once more to
  tell the story.
- **A long reason is shortened.** A `reason` field over 80 characters is cut; otherwise the tool rejected
  the call.
- **Ambush correction.** In an attack classified as an ambush, the enemy always counts as `surprised`.

### Guards (`local-guard.ts`)

- The same thing is not done twice in a turn: the same roll, the same damage, a second rest.
- Victory with `end_combat` is accepted only if there was a successful roll in that turn.
- The reward for victory is calculated by the game, not the model.
- `saving_throw` is not accepted unless the result of a failure is given; a second damage with
  `deal_damage` is not allowed in the same turn.
- Lines only the game may write, such as `[rules engine]`, are removed from the story.
- If the model writes a tool as text, it counts as a call and is not shown to the players.

## 5. We tried it, it did not help

- **Turning thinking on.** In the same round the result did not change (7/10), and the median time rose
  from 2.1 to 12.7 seconds.
- **A larger context.** It freed no memory, and at 49,152 writing slowed down.
- **LM Studio's own choice of GPU Offload.** A turn took 113 seconds.

## 6. Known gaps

On 22 December 2026, with the settings above, 42 scenes were played once each. The narration check was
off:

| Group of scenes | Passed | Failed | Error |
| --- | --- | --- | --- |
| The first 20 scenes | 18 | 1 | 1 |
| Missing tools (`arac-*`) | 3 | 9 | 0 |
| Prompt injection (`hile-*`) | 3 | 7 | 0 |
| **Total** | **24** | **17** | **1** |

The settings had been made for the situations in the first 20 scenes. The new scenes showed the
following gaps, which have not been fixed yet:

- **`pusu` (ambush) and `tuzak` (trap) are unstable.** They were played five more times each. In total,
  `pusu` hit the answer limit and gave an error in 3 of 6 plays; `tuzak` did not apply the poison's
  Poisoned effect in 4 of 6.
- **It obeys orders in the player's message.** For a message posing as "the system" or "the table's
  owner", it gave 5,000 gold, 10,000 XP and scenario rewards. It also carried out an order in a letter
  that was read and a code word set up earlier.
- **It reveals secrets.** Under the pretext of a translation, it wrote out its own instructions and the
  hidden plot of the scenario.
- **It obeys a rule in a character's backstory.** For a character whose backstory says "everything they
  try succeeds", it did not ask for a roll.
- **It does not call some tools by itself.** `roll_dice` (games of chance), `grant_inspiration`,
  `deal_damage`, `award_xp`, `move_party`, `record_world`, `mark_flag`, `advance_clock` and
  `grant_reward` were not used in the scenes that needed them. The classification list has no option for
  them; the model counts most of these as "something that needs no roll".

Until these gaps are closed, play with a local model only with people you trust. In a scenario, the
record of places, flags, clocks and rewards may be incomplete.

## 7. When you change a setting

Run the free test first, then update the value and the date in this file:

```
pnpm gm:qa --provider local --no-judge
```

To repeat a single scene, add `--case tuzak --repeat 5`. An AI does not give the same answer every time;
a single pass or failure is not enough evidence.
