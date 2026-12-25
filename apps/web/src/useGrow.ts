import { useLayoutEffect, type RefObject } from 'react';

/** A text box grows with what is written in it, as far as its `max-height` lets it, and is its own size again once it is empty. */
export function useGrow(ref: RefObject<HTMLTextAreaElement | null>, text: string): void {
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    box.style.height = '';
    if (text === '') return;
    const frame = box.offsetHeight - box.clientHeight;
    if (box.scrollHeight > box.clientHeight) box.style.height = `${box.scrollHeight + frame}px`;
  }, [ref, text]);
}
