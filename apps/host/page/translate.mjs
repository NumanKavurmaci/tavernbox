/**
 * The panel's texts are written in Turkish, and the Turkish text is itself the
 * key to its translation in `en.json`. A text without one stays as it is.
 *
 * @param {Record<string, string>} words
 * @param {string} text may hold places like {name}, which `values` fills
 * @param {Record<string, string | number>} [values]
 */
export const translate = (words, text, values = {}) =>
  (Object.hasOwn(words, text) ? words[text] : text).replace(/\{(\w+)\}/g, (place, name) => String(values[name] ?? place));
