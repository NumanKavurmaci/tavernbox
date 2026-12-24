import './appearance.ts';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { isGuide } from './guide/route.ts';
import { findLanguage, loadLanguage } from './i18n.ts';
import { parseRoute } from './route.ts';
import { findServer, isMockMode, mockLanguage } from './serverUrl.ts';
import './styles.css';
import './calm.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

const { slug } = parseRoute(new URL(window.location.href));
await loadLanguage(isMockMode() ? mockLanguage() : await findLanguage(findServer(slug).then(({ url }) => url)));

// Only now: the screens build some of their labels while they load.
const Page = isGuide(window.location.pathname) ? (await import('./guide/Guide.tsx')).Guide : (await import('./App.tsx')).App;

createRoot(root).render(
  <StrictMode>
    <Page />
  </StrictMode>,
);
