import { useEffect, useState } from 'react';

type Pictures = Readonly<Record<string, string>>;
let known: Pictures | null = null;

/** The pictures of the monsters by their SRD index; null until they are here. A monster can be without one. */
export function usePictures(): Pictures | null {
  const [pictures, setPictures] = useState(known);
  useEffect(() => {
    if (known) return;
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
  }, []);
  return pictures;
}
