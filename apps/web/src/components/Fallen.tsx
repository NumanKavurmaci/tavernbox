import { t } from '../i18n.ts';
import type { GameView, PartyMember } from '../model.ts';
import { Icon } from './Icon.tsx';

/** Whether the table lets a player whose character died go on with a new one; when nobody is left, always. */
export const mayRejoin = ({ settings, party }: GameView): boolean =>
  settings !== undefined && (settings.current.fallen !== 'quest' || party.every((member) => member.dead));

function wayOn(game: GameView): string {
  if (game.party.every((member) => member.dead)) return t('Bütün parti öldü. Yeni karakterlerle devam edebilirsiniz.');
  switch (game.settings?.current.fallen) {
    case 'new-character':
      return t('Yeni bir karakterle devam edersin. GM onu uygun bir anda hikâyeye katar.');
    case 'quest':
      return t('Arkadaşların hikâyede seni diriltmenin bir yolunu arayabilir. Dirilince kaldığın yerden oynarsın.');
    default:
      return t('Yeni bir karakterle katılabilir ya da arkadaşlarının seni diriltmenin bir yolunu bulmasını bekleyebilirsin.');
  }
}

/** In place of the text box for a player whose character is dead: how this table lets them go on. */
export function Fallen({ game, me, onRejoin }: { game: GameView; me: PartyMember; onRejoin?: () => void }) {
  return (
    <div className="actionbar fallen" role="status">
      <Icon name="death-skull" />
      <div>
        <strong>{t('{name} öldü', { name: me.name })}</strong>
        <p>{wayOn(game)}</p>
        {mayRejoin(game) && (
          <small>
            {onRejoin
              ? t('Yeni karakterin {level}. seviye olur. {name}, “Karakterlerim” listende kalır.', { level: me.level, name: me.name })
              : t('Yeni karakter savaş bitince katılabilir.')}
          </small>
        )}
      </div>
      {onRejoin && (
        <button type="button" disabled={game.status !== 'open'} onClick={onRejoin}>
          {t('Yeni karakterle katıl')}
        </button>
      )}
    </div>
  );
}
