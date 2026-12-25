import { useEffect, useState } from 'react';
import type { Board } from '../battle/contract.ts';
import { CELL, Terrain } from '../battle/Terrain.tsx';
import { t } from '../i18n.ts';
import { findServer } from '../serverUrl.ts';

const MAP_NAMES: Readonly<Record<string, string>> = {
  meadow: t('Çayır'),
  forest: t('Orman'),
  hill: t('Tepe'),
  river: t('Nehir ve köprü'),
  swamp: t('Bataklık'),
  beach: t('Kumsal'),
  snow: t('Karlı yamaç'),
  street: t('Sokak'),
  house: t('Evin içi'),
  dungeon: t('Zindan'),
  cave: t('Mağara'),
  ruins: t('Harabe'),
  deck: t('Gemi güvertesi'),
  lava: t('Lav mağarası'),
};

let asked: Promise<Array<{ id: string; board: Board }>> | undefined;
const fightMaps = (): Promise<Array<{ id: string; board: Board }>> =>
  (asked ??= findServer(null)
    .then(({ url }) => fetch(new URL('/api/fight-maps', url)))
    .then((answer) => (answer.ok ? (answer.json() as Promise<Array<{ id: string; board: Board }>>) : Promise.reject(new Error(String(answer.status)))))
    .catch((problem: unknown) => {
      asked = undefined;
      throw problem;
    }));

/** The ground of a fight, picked from small pictures of the maps. Without a choice it follows from the scene. */
export function MapField({ label, value, onChange }: { label: string; value: unknown; onChange: (next: unknown) => void }) {
  const [maps, setMaps] = useState<Array<{ id: string; board: Board }>>([]);
  useEffect(() => {
    let here = true;
    fightMaps().then(
      (all) => here && setMaps(all),
      // Without them the fight starts on the ground of the scene.
      () => {},
    );
    return () => {
      here = false;
    };
  }, []);
  if (maps.length === 0) return null;
  return (
    <fieldset className="gm-fieldset">
      <legend>{label}</legend>
      <div className="gm-maps">
        <button type="button" className={`gm-map${value === undefined ? ' picked' : ''}`} aria-pressed={value === undefined} onClick={() => onChange(undefined)}>
          <span className="gm-map-none">?</span>
          <span>{t('Sahneye göre')}</span>
        </button>
        {maps.map(({ id, board }) => (
          <button key={id} type="button" className={`gm-map${value === id ? ' picked' : ''}`} aria-pressed={value === id} onClick={() => onChange(id)}>
            <svg viewBox={`0 0 ${board.width * CELL} ${board.height * CELL}`} aria-hidden="true">
              <Terrain board={board} small />
            </svg>
            <span>{MAP_NAMES[id] ?? id}</span>
          </button>
        ))}
      </div>
    </fieldset>
  );
}
