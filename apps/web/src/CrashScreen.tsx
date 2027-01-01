import { Component, useState, type ErrorInfo, type ReactNode } from 'react';
import { copyText } from './copyText.ts';
import { crashText, issueHref, readCrash, tellServer, type Crash } from './crash.ts';
import { t } from './i18n.ts';
import './crashScreen.css';

/** In place of a screen that broke: an empty page would tell nobody what to do next. */
export function CrashScreen({ crash }: { crash: Crash }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  return (
    <main className="crash">
      <h1>{t('Ekran bir hatayla karşılaştı')}</h1>
      <p>{t('Oyunun sunucuda kayıtlı, bir şey kaybolmadı. Sayfayı yenileyince kaldığın yerden sürer.')}</p>
      <div className="crash-ways">
        <button type="button" onClick={() => window.location.reload()}>
          {t('Sayfayı yenile')}
        </button>
        <a href={`/${serverOnly()}`}>{t('Ana ekrana dön')}</a>
      </div>
      <p>{t('Yenilemek yetmezse hatayı kopyalayıp ev sahibine gönder ya da GitHub’da bildir.')}</p>
      <div className="crash-ways">
        <button type="button" className="ghost" onClick={() => void copyText(crashText(crash)).then(setCopied)}>
          {copied ? t('Kopyalandı') : t('Hatayı kopyala')}
        </button>
        <a href={issueHref(crash)} target="_blank" rel="noreferrer">
          {t('GitHub’da bildir')}
        </a>
      </div>
      <details open={copied === false}>
        <summary>{t('Teknik ayrıntı')}</summary>
        <pre>{crashText(crash)}</pre>
      </details>
    </main>
  );
}

/** The way home keeps the server's address, and leaves out the rest, which may be what broke the screen. */
function serverOnly(): string {
  const server = new URLSearchParams(window.location.search).get('server');
  return server ? `?${new URLSearchParams({ server }).toString()}` : '';
}

/** Catches what goes wrong while the screens are drawn. Only a class can do that in React. */
export class CrashCatcher extends Component<{ children: ReactNode }, { crash: Crash | null }> {
  override state: { crash: Crash | null } = { crash: null };

  static getDerivedStateFromError(error: unknown) {
    return { crash: readCrash(error) };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo) {
    const crash = readCrash(error, info.componentStack ?? '');
    this.setState({ crash });
    void tellServer(crash);
  }

  override render() {
    return this.state.crash ? <CrashScreen crash={this.state.crash} /> : this.props.children;
  }
}
