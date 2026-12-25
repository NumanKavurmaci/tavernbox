import type { Language } from './phrases.ts';

const TEXT: Readonly<Record<Language, { title: string; text: string; home: string; guide: string }>> = {
  tr: { title: 'Böyle bir sayfa yok', text: 'Adres yanlış yazılmış ya da sayfa taşınmış olabilir.', home: 'Oyuna dön', guide: 'Rehberi aç' },
  en: { title: 'There is no such page', text: 'The address may be mistyped, or the page has moved.', home: 'Back to the game', guide: 'Open the guide' },
};

/** What a browser is shown at an address that leads nowhere: a page that says so and leads back. */
export function lostPage(language: Language): string {
  const { title, text, home, guide } = TEXT[language];
  return `<!doctype html>
<html lang="${language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · Tavernbox</title>
<style>
body { margin: 0; min-height: 100vh; display: grid; place-content: center; gap: 0.75rem; padding: 1.5rem; box-sizing: border-box; text-align: center; font: 1.05rem/1.5 Georgia, serif; background: #17120e; color: #f0e6d6; }
h1 { margin: 0; font-size: 1.7rem; }
p { margin: 0; }
a { color: #f0b95c; margin: 0 0.6rem; }
</style>
</head>
<body>
<h1>${title}</h1>
<p>${text}</p>
<p><a href="/">${home}</a> <a href="/guide">${guide}</a></p>
</body>
</html>
`;
}
