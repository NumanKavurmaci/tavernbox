import { TEXT_SECTIONS, ruleText, ruleTexts, type TextSection, type Texts } from './language.ts';

/** The Turkish side of language.ts under its older names. New code should call ruleText with a language. */
export type TrSection = TextSection;
export const TR_SECTIONS = TEXT_SECTIONS;
export const trDescriptions = (section: TextSection): Texts => ruleTexts(section, 'tr');
export const trDescription = (section: TextSection, index: string): string | undefined => ruleText(section, index, 'tr');
