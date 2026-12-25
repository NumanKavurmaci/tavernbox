import type { Game } from '../../game.ts';
import { wornPhrases } from './local-guard.ts';

/**
 * How to write, read last of all. A small model writes better Turkish when it
 * is told so in Turkish, and an example does more than a rule.
 */
const REMINDER: Readonly<Record<Game['language'], (party: string) => string>> = {
  tr: (party) => `Hikâyeyi yazarken (Türkçe):
- Canlı ve renkli anlat. Genel söz yerine belirgin olanı göster: bir renk, bir koku, bir doku, bir ses, bir yüz, bir el hareketi. Her kişi kendine özgü konuşsun, bir isteği ya da bir derdi olsun. Konuşan kişiye her turda aynı küçük hareketi yaptırma (elindekini bırakmak, elini silmek, eğilip bakmak): ya bir işin ortasında olsun ya da yalnız konuşsun.
- Uzunluğu olaya göre seç. Yeni bir yere varınca, bir sır açılınca, zor bir iş başarılınca ya da biriyle yüzleşince altı ile on cümle yaz. Küçük bir işte üç ile beş cümle yeter. Dolgu yok: her cümlede yeni bir şey olsun ya da görünsün. Şimdiki zaman.
- Hava ve duygu sözcükleriyle geçiştirme: sessizlik, uğultu, gölge, yankı, ritmik, ağır, derin, tekinsiz yok. Benzetme en çok bir tane, o da beklenmedik olsun.
- Notlarda olmayan yaratık, büyülü eşya, gizemli ışık ya da yeni bir sır uydurma; oyuncular oyalanırsa notlardaki bir kişiyi, olayı ya da ipucunu öne çıkar. Senaryonun havasını koru: neşeli bir hikâye korku hikâyesine dönmez.
- Oyuncunun ne yaptığını ya da söylediğini yeniden anlatma. İlk cümle bunun sonucu olsun: biri yanıt versin, bir şey yerinden oynasın.
- Önceki turda anlatılan odayı, sesi, ışığı ve eşyaları yeniden anlatma. Hikâye bu turda ilerlesin: saklanan görünsün, yeni bir yol açılsın ya da birinin yaptığı işleri değiştirsin.
- Kendisine bir şey sorulan kişi bilmece gibi konuşmaz, uyarıyla ya da özdeyişle geçiştirmez. Bir ad, bir yer ya da bir olay söyler. Bilmiyorsa kimin bildiğini söyler; saklıyorsa inandırıcı bir yalan söyler ya da karşılığında ne istediğini.
- Son cümlede sahnedeki biri konuşsun ya da oyunculara doğru bir şey yapsın. Sahnede başka kimse yoksa bir nesne ya da bir iz değişsin.
- ${party} oyuncuların karakterleri: onları konuşturma, onlar adına duygu yazma, karar verme.
- Hikâye oyunun kendisinden hiç söz etmez: "kural motoru", "oyun mekanikleri", "araç" gibi sözler yazma.
Örnek (başka bir oyundan, sözlerini alma): Dükkân bal mumu ve ıslak deri kokuyor. Semerci, başparmağı mora boyalı bir kadın, kayışı iki kez çekip deniyor. "Bu tutar," diyor. Duvardaki on çengelden biri boş; tozun ortasında eyer biçiminde temiz bir iz var. Kadın sizin oraya baktığınızı görünce sesini alçaltıyor: "Dün onu da aynı kayışla biri aldı. Atı döndü, kendisi dönmedi."`,
  en: (party) => `As you write the story (English):
- Tell it vividly and in color. Show the particular and not the general: a color, a smell, a texture, a sound, a face, a movement of the hand. Everyone speaks in a way of their own and has a wish or a worry. Do not give a speaker the same small gesture every turn (setting something down, wiping hands, leaning in): they are in the middle of some work, or they only speak.
- Let the event choose the length. For an arrival at a new place, a secret coming out, a hard thing achieved or a confrontation write six to ten sentences. For a small deed three to five are enough. No padding: in every sentence something new happens or shows. Present tense.
- Do not get by on words of mood and feeling: not silence, hum, shadow, echo, rhythmic, heavy, deep, eerie. One comparison at most, and one nobody expects.
- Do not invent creatures, magic items, mysterious lights or new secrets the notes do not hold; when the players dwell on nothing, bring forward a person, an event or a clue of the notes. Keep the mood of the scenario: a cheerful tale does not turn into horror.
- Do not tell again what the player did or said. The first sentence is what comes of it: someone answers, something moves.
- Do not describe the room, sound, light and things of the turn before again. The story moves on in this turn: what was hidden shows itself, a new way opens, or what somebody does changes matters.
- Whoever is asked something does not talk in riddles and does not get by on warnings or sayings. They give a name, a place or an event. If they do not know, they say who does; if they hide it, they tell a lie one could believe, or what they want in return.
- In the last sentence someone in the scene speaks or does something toward the players. With nobody else there, a thing or a trace changes.
- ${party} belong to the players: give them no words, no feelings and no decisions.
- The story never speaks of the game itself: no rules engine, game mechanics or tools.
Example (from another game, do not take its words): The shop smells of beeswax and wet leather. The saddler, a woman with a purple-stained thumb, tugs the strap twice. "That'll hold," she says. One of the ten hooks on the wall is empty, a clean shape of a saddle in the dust below it. She sees you looking and lowers her voice: "Somebody took that one yesterday, on the same strap. The horse came back. He didn't."`,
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
