import './appearance.ts';
import { StrictMode, type ComponentType } from 'react';
import { createRoot } from 'react-dom/client';
import { CrashCatcher, CrashScreen } from './CrashScreen.tsx';
import { listenForCrashes, readCrash, tellServer } from './crash.ts';
import { isGuide } from './guide/route.ts';
import { findLanguage, loadLanguage } from './i18n.ts';
import { parseRoute } from './route.ts';
import { findServer, isMockMode, mockLanguage } from './serverUrl.ts';
import './styles.css';
import './calm.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

const { slug } = parseRoute(new URL(window.location.href));
listenForCrashes();

/** The screen this address leads to, in the table's language. */
async function findPage(): Promise<ComponentType> {
  await loadLanguage(isMockMode() ? mockLanguage() : await findLanguage(findServer(slug).then(({ url }) => url)));
  // Only now: the screens build some of their labels while they load.
  return isGuide(window.location.pathname) ? (await import('./guide/Guide.tsx')).Guide : (await import('./App.tsx')).App;
}

// A part that cannot be fetched, such as one of a version that was replaced meanwhile, would otherwise leave the page empty.
const Page = await findPage().catch((error: unknown): ComponentType => {
  const crash = readCrash(error);
  void tellServer(crash);
  return () => <CrashScreen crash={crash} />;
});

createRoot(root).render(
  <StrictMode>
    <CrashCatcher>
      <Page />
    </CrashCatcher>
  </StrictMode>,
);
