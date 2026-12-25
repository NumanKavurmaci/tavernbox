import { z } from 'zod';
import { GameError, type Game } from '../game.ts';
import type { Phrases } from '../phrases.ts';
import { gmActions } from './actions.ts';

/**
 * The Game Master's seat with a player in it. Nothing runs in turns here: the players write whenever they like and
 * what they do waits in the GM's inbox (`Game.gmInbox`), and the GM tells and acts whenever they like, with the
 * same actions the AI has.
 */

/** The GM's actions on offer right now, by name. */
export const gmActionNames = (game: Game): string[] => gmActions(game, 'player').map((action) => action.name);

/** Every action a player in the GM's seat can ever take, with its fields as a JSON Schema: the GM screen draws its forms from them. */
export const gmActionForms = (game: Game): Array<{ name: string; fields: unknown }> =>
  gmActions(game, 'player', true).map((action) => ({ name: action.name, fields: z.toJSONSchema(z.object(action.schema)) }));

/**
 * Runs one of the GM's actions for the player who is the GM and returns what the GM is told of it. With `force`,
 * what the game only warns about goes through; a refusal that could be forced is a GameError with the code `waivable`.
 */
export function runGmAction(game: Game, say: Phrases, name: string, args: unknown, force = false): string | Promise<string> {
  const action = gmActions(game, 'player').find((entry) => entry.name === name);
  if (!action) throw new GameError(say.gmActionUnknown(name));
  const fields = z.strictObject(action.schema).safeParse(args, game.language === 'tr' ? { error: z.locales.tr().localeError } : {});
  if (!fields.success) {
    const issue = fields.error.issues[0];
    throw new GameError(say.gmActionFields([issue?.path.join('.'), issue?.message].filter(Boolean).join(': ')));
  }
  const run = () => action.run(fields.data as never);
  return force ? game.waiving(run) : run();
}

/**
 * The GM tells the story in writing, offers the players next steps, or both. What the players wrote counts as
 * answered: the entries of the inbox it is for, or every one of them when none is named.
 */
export function narrate(game: Game, say: Phrases, text: string, suggestions?: readonly string[], answers?: readonly number[]): void {
  if (!text && !suggestions?.length) throw new GameError(say.gmSaysNothing);
  if (text) {
    game.log.append({ type: 'narration', text });
    if (answers?.length) game.gmDone(answers);
    else game.gmDone(undefined, 'action');
  }
  // In a fight the players choose from the game's own controls.
  if (suggestions && !game.inCombat) game.setSuggestions([...suggestions]);
}
