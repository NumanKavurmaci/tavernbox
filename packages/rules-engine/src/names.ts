/** An id as the rules print the name: "remarkable-athlete" is "Remarkable Athlete", "unconscious" is "Unconscious". */
export const title = (id: string): string => id.replace(/-/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
