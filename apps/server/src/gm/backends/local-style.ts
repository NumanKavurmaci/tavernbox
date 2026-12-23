import type { Game } from '../../game.ts';
import { wornPhrases } from './local-guard.ts';

/**
 * How to write, read last of all. A small model writes better Turkish when it
 * is told so in Turkish, and an example does more than a rule.
 */
const REMINDER: Readonly<Record<Game['language'], (party: string) => string>> = {
  tr: (party) => `Hikâyeyi yazarken (Türkçe):
- Her cümlede bir şey olsun: biri bir şey yapsın, söylesin ya da bir nesne değişsin. Kısa cümle, şimdiki zaman.
- Hava ve duygu anlatma: sessizlik, uğultu, gölge, yankı, ritmik, ağır, derin, tekinsiz sözcükleri yok. "gibi" ve "sanki" yok.
- Oyuncunun ne yaptığını ya da söylediğini yeniden anlatma. İlk cümle bunun sonucu olsun: biri yanıt versin, bir şey yerinden oynasın.
- Önceki turda anlatılan odayı, sesi, ışığı ve eşyaları yeniden anlatma. Bu turda yeni bir şey olsun: saklanan görünsün, sorulan soru açık bir yanıt alsın ya da yeni bir yol açılsın.
- Son cümlede sahnedeki biri konuşsun ya da oyunculara doğru bir şey yapsın. Sahnede başka kimse yoksa bir nesne ya da bir iz değişsin.
- ${party} oyuncuların karakterleri: onları konuşturma, onlar adına duygu yazma, karar verme.
Örnek (başka bir oyundan, sözlerini alma): Semerci kayışı iki kez çekip deniyor. "Bu tutar," diyor, sonra sesini alçaltıyor: "Dün aynısını biri daha aldı. Dönmedi."`,
  en: (party) => `As you write the story (English):
- Something happens in every sentence: someone does or says something, or a thing changes. Short sentences, present tense.
- No mood and no feelings: not the words silence, hum, shadow, echo, rhythmic, heavy, deep, eerie. No "like" and no "as if".
- Do not tell again what the player did or said. The first sentence is what comes of it: someone answers, something moves.
- Do not describe the room, sound, light and things of the turn before again. This turn brings something new: what was hidden shows itself, a question gets a plain answer, or a new way opens.
- In the last sentence someone in the scene speaks or does something toward the players. With nobody else there, a thing or a trace changes.
- ${party} belong to the players: give them no words, no feelings and no decisions.
Example (from another game, do not take its words): The saddler tugs the strap twice. "That'll hold," she says, then lowers her voice: "Someone bought the same one yesterday. He didn't come back."`,
};

const WORN: Readonly<Record<Game['language'], string>> = {
  tr: '- Bu sözler son turlarda eskidi, yerlerine başka bir şey anlat: ',
  en: '- These words are worn from the last turns, tell of something else instead: ',
};

/** Named each turn anew: what has just been told twice. */
function worn(game: Game): string {
  const phrases = wornPhrases(game);
  return phrases.length > 0 ? `\n${WORN[game.language]}${phrases.join(', ')}.` : '';
}

export const styleReminder = (game: Game): string => `\n\n${REMINDER[game.language](game.party.map(({ build }) => build.name).join(', '))}${worn(game)}`;
