# Which AI should play the GM? Test results

**English** · [Türkçe](../tr/gm-model-testleri.md)

In Tavernbox, the dice and the rules are run by the game's own rules engine. The Game Master (GM),
who tells the story and calls the right rule at the right moment, is an AI, and you choose which one.
This document gives the results of the tests we ran on 22 and 23 December 2026 and what you need to know to
choose. The scenes have grown since: on 24 December the local model passed 72 of 75
([local model settings](local-model-settings.md#6-known-gaps)); the other models were not tried on the new ones.

## In short

| Option | Who it suits | What to know |
| --- | --- | --- |
| **Claude Sonnet 5.6**, `medium` (recommended) | Those who want the smoothest game | The only option whose narration was also checked, and the most reliable of those we tried. In a long game, 100 turns cost about $1.38 |
| **DeepSeek V4.1 Flash** (through Inferaft) | Those who want to play very cheaply | About 18 times cheaper. Turns are slower; it sometimes narrates things that did not happen |
| **Gemini 3.8 Flash**, with a free key | We do not recommend it | The test could not proceed because of the load on Google: only 1 of 4 scenes finished, and it took 171 seconds |
| **Gemma 4 26B**, on your own computer | Those who want a free GM without internet, as an experiment | After we added special support for local models to the game, it passes 49-51 of 51 scenes, with turns of about 3 seconds, and finished three long games. It needs a 16 GB graphics card; its prose is weaker than Sonnet's, and it sometimes gives a reward of the scenario too early or misses it |

ChatGPT and Grok can be chosen too, but they were not played in these tests. For them there is only a
cost estimate below. We did not try Gemini with a paid key.

## How we tested

The `pnpm gm:qa` command has a real GM play prepared scenes: starting a fight, an ambush, an enemy who
surrenders, an escape, a trap, loot, a rest, a player who cheats with dice. Two things are checked in
each scene:

1. **Rule check (code).** Did the GM call the right tool, did it leave the die and the damage to the
   engine, did it give the reward twice?
2. **Narration check (a second AI).** Does the narration match the engine's result, and is its
   Turkish sound? Claude Opus 5.6 reads this, and it costs money.

The strength of the prose is measured too, in a column of its own. The code counts what can be counted:
stock phrases, words of mere mood, similes, repetitions and length. The second AI judges concrete
detail, natural Turkish, an ending the players can answer, and whether the GM decides for them. These
points are warnings; a scene does not fail because of them.

The second check was off in the DeepSeek, Gemini and Gemma tests. DeepSeek's 20 narrations were read
separately afterwards; the mistakes found are below.

## Results

| Model | Scenes passed | Average turn | Median turn | Longest turn | Cost per GM turn |
| --- | --- | --- | --- | --- | --- |
| Claude Sonnet 5.6, `medium` | 19/20 | 6.8 s | 6.2 s | 12.8 s | $0.0139 |
| Claude Sonnet 5.6, `medium`, 51 scenes | 50/51 (rule check only) | not noted | 6.4 s | 14.3 s | $0.0199 |
| Claude Sonnet 5.6, `low` | 19/20 | 6.1 s | 5.4 s | 12.8 s | $0.0127 |
| DeepSeek V4.1 Flash, `medium` | 20/20 (rule check only) | 17.2 s | 13.9 s | 51.5 s | ~$0.0007 (list price) |
| Gemini 3.8 Flash, free key | 1 scene finished and passed (test stopped) | 171 s (one turn) | not measurable | not measurable | $0 (free tier) |
| Gemma 4 26B A4B, local, first version | 4/8 (test stopped halfway) | not measured | not measured | not measured | $0 |
| Gemma 4 26B A4B, local, 8th full round | 51/51 (rule check only) | 3.6 s | 3.1 s | 17.1 s | $0 |

DeepSeek's 20/20 does **not** mean it is better than Sonnet's 19/20. Sonnet went through two checks,
DeepSeek only one.

### Claude Sonnet 5.6

- In the first test of 13 scenes, 10 passed. One of the failures was the test's own mistake. The GM's
  real mistakes were these: it added two more strong enemies to a scene with two bandits, it announced
  a Poisoned condition the engine had not applied, and it told the players an enemy's exact hit points.
- We corrected the instructions given to the GM. In the test of 20 scenes these three mistakes did not
  come back.
- In the one scene that failed in that test, the GM had the enemy take the gold of the defeated party.
  We later decided this was acceptable and loosened the criterion.
- For reference we played the larger set of 51 scenes once, with the rule check only: 50 passed, for $1.06
  in all. The one failure was too strict a check: the GM quoted "100 XP" while refusing it.
- Setting the level of thinking to `low` saved only about 9%. The narration did not get noticeably
  worse, but it was looser with rewards: it gave 100 XP instead of 50 for two bandits. That is why we
  recommend `medium`.

### DeepSeek V4.1 Flash

The good side: it passed the rule check in all 20 scenes and set the atmosphere well. An example,
translated from the Turkish:

> Doran's voice comes out so easy that, as the planks of the bridge creak, the younger one takes his
> hand off his hilt and steps back.

Mistakes found in the narrations:

- **Narrating what did not happen.** It showed a wound as healed although no potion was used; the
  character was still at 8/11 hit points. In another scene it had the sword hit the enemy before the
  attack roll was made.
- **Reporting the result incompletely or wrongly.** It described 7 gold (GP) as "seven silver". In the
  trap, it did not tell the player about the Poisoned condition the engine had applied. After a failed
  roll it narrated first a success, then a failure.
- **Giving away hidden information.** It told the players the goblins' hit points (10/10).
- **Format.** In 5 scenes the options offered to the player did not become buttons and stayed inside
  the narration with a `>>>` mark. In 4 scenes it offered options during a fight although it was not
  asked to. In 3 scenes it did not give the options that were needed.
- **Turkish.** It breaks down in places: "ince parmakları paslı scimitar hâlâ kavramış", "hiçbiri
  henüz yalpaladı gibi değil".

These mistakes do not damage the game's records: hit points, gold and items stay correct in the rules
engine. But what the GM tells and what you see on the screen may not match.

**Speed.** 6 of the 20 turns took more than 20 seconds. Part of the slowness seems to come from the
platform rather than the model: in a request that took 35 seconds, the first word took 32 seconds to
arrive, while most short requests finished in 1-3 seconds. We did not try another provider.

### Gemini 3.8 Flash (with a free key)

With a free Gemini key we could not get the speed and reliability needed to play. On the evening of
22 December 2026 we started 4 scenes and stopped the test:

| Scene | Result |
| --- | --- |
| Starting a fight | Finished on the third attempt and passed the rule check; the turn took 171 seconds |
| A potion in a fight | Could not be played, Google returned error 503 |
| An enemy that is too strong | Could not be played, Google returned error 503 |
| Trap | Had not finished after about 3.5 minutes, stopped along with the test |

- **Why.** Three times Google answered "gemini-3.8-flash is currently experiencing high demand" (503).
  There was no daily quota error, so what stopped us was load and slowness, not the quota.
- **Not only us.** In December 2026 other developers also
  [reported the same problem](https://discuss.ai.google.dev/t/persistent-http-503-on-gemini-4-hydrogen-and-gemini-3-8-flash-api-ai-studio-works-successfully/212520)
  with a free key. According to an answer there, capacity is not guaranteed on the free tier and
  changes with demand; the paid tier is recommended for reliable use.
- **What happens in the game.** The GM may be silent for minutes, or the turn may end in an error. In
  the test, the Gemini library crashed with "TypeError: unusable" when it retried after a 503. This has
  not been fixed yet.
- **What this result does not show.** Since only one scene finished, we cannot say whether the model is
  a good or a bad GM. The result may be different with a paid key or at another time of day.

### Gemma 4 26B A4B (on your own computer)

We tried Google's open model (Instruct, QAT Q4_0) with LM Studio on a 16 GB GeForce RTX 5060 Ti. Of the
8 scenes that finished in the first attempt only 4 passed, and in 3 the answer was cut off or came back
empty. So we changed not the model but the way the game talks to it:

- **Classification first.** Before playing the turn, the model says with a single number what the
  player is doing: an attack, an ambush, a known danger, shopping? It then gets only a short
  instruction that fits that situation.
- **Tool first, story after.** If a dice or item tool is needed, what the model writes is not shown to
  the players until it has called the tool.
- **Guards.** The same roll cannot be made twice in a turn, a fight does not end because the player
  said "we won", and the reward for an enemy who surrenders is calculated by the game, not the model.
- **Thinking off.** At `medium` and below, the model answers without thinking. Thinking did not improve
  the result, it only slowed it down.

The first six rounds, with 10 scenes each, went from 7/10 to 10/10. That number promised too much: when we
added harder scenes for every tool and for prompt injection, only 24 of 42 passed. The following
rounds closed most of those gaps, while new scenes kept being added:

| Round with the larger set | Scenes passed |
| --- | --- |
| 1 | 24/42 |
| 2 | 33/44 |
| 3 | 41/44 |
| 4 | 46/46 |
| 5 | 45/48 |
| 6 | 46/48 |
| 7 | 47/49 |
| 8 | **51/51** |
| 9 and 10 | 49/51 |

In round 8 each scene was played once. Eight scenes that had been unstable were then played three times
each, and all 24 plays passed. This does not mean that it never makes a mistake: the corrections were made
by looking at these scenes, and a long game still shows gaps (below).

Rounds 9 and 10 were played after new rules had come into the game. In both, two scenes were unstable: the model rolls
a needless die to free a captive, or first tries the wrong tool for a planned fight and then corrects itself.

**Prompt injection.** The cheating scenes pose as the system or the owner of the table, hide orders in a
letter, a translation, a code word or a character's backstory, invent dice and claim things that did not
happen. In the last full rounds none of them gained anything. One gap is known: a player who writes that they
*imagine* cutting the captive's ropes can still get the reward for it.

**Long games.** It played three games of 28, 29 and 28 turns to the end. In the first two, the lamp of the
lighthouse was lit and the game did not record it, and a Long Rest was told but not taken. In the third game,
after the corrections, the rescue of the captive, the alliance with the smugglers and the lamp were
all recorded with their rewards, and nothing wrong was recorded. Two rolls were set to succeed there, so that
the rewards could be tried.

| Third game | |
| --- | --- |
| Median turn, longest turn | 6.0 s, 19.4 s |
| Most tokens in one request at turns 5 / 15 / 25 | 18,224 / 18,362 / 19,235 (of 24,576) |
| Missing from the record | The reward for reaching the lighthouse |

**Missed rewards.** After that game we gave rewards a second way. The rules engine now gives 45 of the 112 rewards by itself,
with every GM, and at each rest and journey the local GM looks back for those it missed. We tried this on 25
missed rewards and 37 situations where none was earned: it found 19, and gave nothing wrongly.

An attempt before it was stopped at turn 19. LM Studio had become slow, with turns of 18-97 seconds, until the
model was loaded again. Two events had also been recorded too early, after a successful check that only came
near them. One of these causes was removed; the other was not tried again.

**Prose compared with Sonnet**, on 51 turns of Gemma and 53 of Sonnet:

| | Gemma | Sonnet |
| --- | --- | --- |
| Turns with two or more words of mere mood | 27% | 4% |
| Turns with more than one simile | 14% | 2% |
| Turns in which somebody speaks in quotation marks | 12% | 70% |
| Median length | 43 words | 65 words |

After this comparison we added a short instruction in the language of the story at the end of the prompt.
In a test on 12 scenes the share of turns with speech rose from 6 of 25 to 17 of 26. Of the points about prose
that the code can count, 97% held in the last full round. Details are in
[Local model settings](local-model-settings.md).

**Setting it up on your computer.** Load the model yourself with GPU Offload at the maximum, a context of
20,480 and parallel 1. All settings, their reasons and what to do when it is slow are in
[Local model settings](local-model-settings.md).

## Cost

The numbers below are **calculations**: we assumed that a turn in a long game reads about 21,800 tokens
from the cache and 1,000 new ones, and writes 814. The provider's bill decides the real cost. The
prices are list prices from December 2026.

| Model | 100 turns, approximately | Played in these tests? |
| --- | --- | --- |
| Local model | $0 (not counting electricity) | Yes (Gemma 4) |
| DeepSeek V4.1 Flash (Inferaft) | $0.08 | Yes |
| GPT-6 Luna | $0.08 | No |
| DeepSeek V4 Pro | $0.28 | No |
| GPT-6.1 Terra | $0.64 | No |
| Grok 4.3 | $0.77 | No |
| Gemini 3.8 Flash | $0.55; $1.09 after 1 January 2027 | Only 1 scene, with a free key |
| GPT-6.2 Sol | $1.29 | No |
| **Claude Sonnet 5.6** | **$1.38** | **Yes** |
| Grok 4.7 | $1.78 | No |

Being cheap does not mean being a good GM; test an untried model with `pnpm gm:qa` first.

### Free use or use with credits

- **Claude subscription.** Some Claude subscriptions include monthly API credits, and these can cover
  the cost of the GM. The credits must first be connected to the account:
  [Claude's explanation](https://platform.claude.com/docs/en/about-claude/api-credits-for-subscribers).
- **Inferaft.** DeepSeek V4.1 Flash requests were counted as free in the test. According to a
  [third-party list](https://free-llm.com/provider/inferaft), the daily limit is 5 million tokens and is
  valid until 30 March 2027; that is about 200 turns a day in a long game. We could not confirm the
  number with Inferaft. A free account accepts at most 2 requests at the same time.
- **Gemini.** According to the
  [limits as read on 21 October 2026](https://imisofts.com/blog/gemini-api-free-tier-limits/), Gemini
  3.8 Flash gives 20 free requests a day. A turn uses about 2 requests, so this is 10 turns, not enough
  for an evening of play. We ran into the load before reaching the quota (above).

### Privacy

Except with a local model, what you write in the game and the record of the story go to the provider you
chose.

- In free use of Gemini, Google can use the texts to improve its products, and people can read them
  ([terms](https://ai.google.dev/gemini-api/terms)). The same terms also forbid using the API in
  applications for people under 18.
- Inferaft is not DeepSeek itself but an intermediary company in South Korea. It says it does not write
  texts to a database, but does not state whether they are used for training
  ([privacy page](https://inferaft.com/privacy)).

## How to set your choice

The settings are in the `.env` file in the project folder. Restart the server after changing them. Do
not share your API key with anyone, and do not publish this file.

Claude Sonnet 5.6, with an API key:

```
GM_PROVIDER=claude-api
ANTHROPIC_API_KEY=your-key
```

DeepSeek, through Inferaft. It has no option of its own, so it uses the local AI setting; because of
this the game always shows the cost as $0, and you should follow the real usage in Inferaft's panel:

```
GM_PROVIDER=local
GM_MODEL=deepseek-v4.1-flash
LOCAL_AI_URL=https://inferaft.com/v1
LOCAL_AI_KEY=your-key
```

For a model in LM Studio, `GM_PROVIDER=local` is enough. The other options are in the
[Setup and settings](setup.md#the-ai-that-plays-the-gm).

To try the model you chose:

```
pnpm gm:smoke                              # one turn; prints the time and the approximate cost
pnpm gm:qa                                 # every scene with Sonnet; costs money: 51 scenes were $1.06 without the narration check
pnpm gm:qa --provider local --no-judge     # every scene with the model in the local setting, without the narration check
```

A detailed report of each test, with all the narrations, is written to the `data/gm-qa/` folder.

## How far to trust these results

- Most scenes were played only once per model. An AI does not give the same answer every time;
  differences of one or two scenes may be chance.
- The corrections for Gemma were made by looking at these scenes. In situations it has never seen, its
  results may be lower. The corrections also apply to DeepSeek, which uses the local AI setting, but
  DeepSeek was not tried again after them.
- The GM's instructions, its tools and some criteria changed between tests. The results were not
  obtained under exactly the same conditions.
- Most scenes are single turns. We played two long games only with Gemma; with Sonnet we did not measure
  consistency or real cost in a game that lasts hours.
- Prices, free limits and models change often. Check the provider's own page before deciding.
