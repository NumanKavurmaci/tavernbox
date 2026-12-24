import { useEffect, useState } from 'react';
import { useLook } from '../../appearance.ts';

type Pictures = Readonly<Record<string, string>>;
let known: Pictures | null = null;

/** The pictures of the monsters by their SRD index; null until they are here, and for a player who wants none. A monster can be without one. */
export function usePictures(): Pictures | null {
  const wanting = useLook().creatures === 'on';
  const [pictures, setPictures] = useState(known);
  useEffect(() => {
    if (!wanting) return;
    if (known) return setPictures(known);
    let wanted = true;
    // Without them every creature still has its icon.
    import('./pictures.ts').then(
      ({ PICTURES }) => {
        known = PICTURES;
        if (wanted) setPictures(PICTURES);
      },
      () => {},
    );
    return () => {
      wanted = false;
    };
  }, [wanting]);
  return wanting ? pictures : null;
}
