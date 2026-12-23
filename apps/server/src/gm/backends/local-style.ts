import type { Game } from '../../game.ts';

/**
 * How to write, read last of all. A small model writes better Turkish when it
 * is told so in Turkish, and an example does more than a rule.
 */
const REMINDER: Readonly<Record<Game['language'], (party: string) => string>> = {
  tr: (party) => `Hikâyeyi yazarken (Türkçe):
- Her cümlede bir şey olsun: biri bir şey yapsın, söylesin ya da bir nesne değişsin. Kısa cümle, şimdiki zaman.
- Hava ve duygu anlatma: sessizlik, uğultu, gölge, yankı, ritmik, ağır, derin, tekinsiz sözcükleri yok. "gibi" ve "sanki" yok.
- Son cümlede sahnedeki biri konuşsun ya da oyunculara doğru bir şey yapsın. Sahnede başka kimse yoksa bir nesne ya da bir iz değişsin.
- ${party} oyuncuların karakterleri: onları konuşturma, onlar adına duygu yazma, karar verme.
Örnek (başka bir oyundan, sözlerini alma): Semerci kayışı iki kez çekip deniyor. "Bu tutar," diyor, sonra sesini alçaltıyor: "Dün aynısını biri daha aldı. Dönmedi."`,
  en: (party) => `As you write the story (English):
- Something happens in every sentence: someone does or says something, or a thing changes. Short sentences, present tense.
- No mood and no feelings: not the words silence, hum, shadow, echo, rhythmic, heavy, deep, eerie. No "like" and no "as if".
- In the last sentence someone in the scene speaks or does something toward the players. With nobody else there, a thing or a trace changes.
- ${party} belong to the players: give them no words, no feelings and no decisions.
Example (from another game, do not take its words): The saddler tugs the strap twice. "That'll hold," she says, then lowers her voice: "Someone bought the same one yesterday. He didn't come back."`,
};

export const styleReminder = (game: Game): string => `\n\n${REMINDER[game.language](game.party.map(({ build }) => build.name).join(', '))}`;
