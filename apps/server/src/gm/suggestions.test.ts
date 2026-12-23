import { loadScenario } from '@dnd/scenarios';
import { describe, expect, it } from 'vitest';
import { withoutUntold } from './suggestions.ts';

const { npcs, locations } = loadScenario('kusen-pinar', 'tr');
const names = { people: npcs.map(({ name }) => name), places: locations.map(({ name }) => name) };
const OPENING =
  'Elmalıdere meydanı taş döşeli, geniş bir boşluk. Çınar ağacının altında üç gözlü eski bir pınar duruyor. Müzeyyen Teyze kepçesini kazana vuruyor. "Dağa çıkıp suyumuza ne olduğuna bakar mısınız?"';
const left = (options: string[], told = OPENING) => withoutUntold(options, told, names, 'tr');

describe('options for the players', () => {
  it('leave out the people the story has not shown yet', () => {
    const offered = ['Müzeyyen Teyze ile konuşmak', 'Pınarın taşlarını incelemek', "Rıfkı Amca'nın yanına gitmek", "Pelin'in yanına yaklaşmak"];
    expect(left(offered)).toEqual(offered.slice(0, 2));
    expect(left(offered, `${OPENING} Yanında Rıfkı Amca oturuyor, Pelin ona su uzatıyor.`)).toEqual(offered);
  });

  it('know a person by one part of the name once another was told', () => {
    expect(left(["Amca'ya fıçıyı sormak"], 'Rıfkı fıçının başında.')).toHaveLength(1);
    // Another uncle does not make this one known.
    expect(left(["Rıfkı Amca'ya fıçıyı sormak"], 'Bir amca fıçının başında.')).toEqual([]);
  });

  it('leave out the places only the notes name, and keep ordinary words', () => {
    expect(left(["Su Evi'ne gitmek", 'Patikaya çıkmak', 'Eski kazana bakmak'])).toEqual(['Patikaya çıkmak', 'Eski kazana bakmak']);
    expect(left(["Su Evi'ne gitmek"], 'Patika Su Evi\'nin kapısında bitiyor.')).toHaveLength(1);
  });
});
