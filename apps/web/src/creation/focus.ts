import { COMPONENT_POUCH, SPELLBOOK, focusKinds, focusOf } from '@dnd/shared';
import type { CreationData, Draft } from './api.ts';

/** Whether the character casts and starts with nothing to cast with: no Spellcasting Focus of its class and no Component Pouch among the equipment picked. */
export function startsWithoutFocus(data: Pick<CreationData, 'classes' | 'backgrounds'>, draft: Draft): boolean {
  const { classId, subclassId, kit = 'a', classTools, backgroundId, backgroundKit = 'kit', backgroundTool } = draft;
  const kind = classId && focusOf({ classId, subclassId });
  if (!kind) return false;
  const chosen = data.classes[classId]?.kits.find(({ id }) => id === kit);
  const beside = backgroundKit === 'kit' && backgroundId ? data.backgrounds[backgroundId] : undefined;
  const items = [
    ...(chosen?.items ?? []).map(({ index }) => index),
    ...(chosen?.chosenTool && classTools?.[0] ? [classTools[0]] : []),
    ...(beside?.kit.items ?? []).map(({ index }) => index),
    ...(beside?.toolChoice && backgroundTool ? [backgroundTool] : []),
  ];
  return !items.some((index) => index === COMPONENT_POUCH || (classId === 'wizard' && index === SPELLBOOK) || focusKinds({ index }).includes(kind));
}
