import { featureIcon } from '../featureIcons.ts';
import { t, tx } from '../i18n.ts';
import { termName } from '../labels.ts';
import type { AutomaticId, PartyMember } from '../model.ts';
import { Icon } from './Icon.tsx';
import { RuleText } from './RuleText.tsx';

/** What each switch lets the rules engine do by itself; `feature` names it where the setting's own key does not. One that is new to the engine shows its name alone. */
const AUTOMATICS: Readonly<Record<string, { feature?: string; text: string } | undefined>> = {
  autoOpportunityAttack: { feature: 'opportunity-attack', text: t('Yanından uzaklaşan düşmana vurursun.') },
  autoInspiration: { feature: 'heroic-inspiration', text: t('Sen masada değilken, başarısız bir zarını Heroic Inspiration ile sunucu yeniden atar.') },
  autoShield: { feature: 'shield', text: t('Seni ıskalatacaksa Shield büyüsünü yaparsın.') },
  autoHellishRebuke: { feature: 'hellish-rebuke', text: t('Sana hasar verene Hellish Rebuke ile karşılık verirsin.') },
  autoTacticalMind: { feature: 'tactical-mind', text: t('Başarısız bir Kabiliyet Denemesini kurtarabilecekse 1d10 eklersin.') },
  autoIndomitable: { feature: 'indomitable', text: t('Başarısız bir Kurtarma Atışını yeniden atarsın.') },
  autoUncannyDodge: { feature: 'uncanny-dodge', text: t('Ağır bir vuruşun hasarını yarıya indirirsin.') },
  autoDeflectAttacks: { feature: 'deflect-attacks', text: t('Sana isabet eden saldırının hasarını azaltırsın.') },
  autoRetaliation: { feature: 'retaliation', text: t('Yanındaki düşman sana hasar verince ona vurursun.') },
  autoCuttingWords: { feature: 'cutting-words', text: t('Ucu ucuna isabet edecek düşman saldırısını zayıflatırsın.') },
  autoDarkOnesLuck: { feature: 'dark-ones-own-luck', text: t('Kurtarabilecekse başarısız zarına 1d10 eklersin.') },
  'warding-flare': { text: t('Aynı bölgedeki düşmanın sana ya da dostuna saldırısına Dezavantaj verirsin.') },
  'guided-strike': { text: t('Az farkla kaçan saldırıya Channel Divinity ile +10 eklersin.') },
  'fanatical-focus': { text: t('Rage sırasında başarısız bir Kurtarma Atışını bonusla yeniden atarsın.') },
  parry: { text: t('Yakın dövüşte aldığın hasarı bir Superiority Die ile azaltırsın.') },
  riposte: { text: t('Seni ıskalayan düşmana bir Superiority Die ile karşılık verirsin.') },
  'combat-inspiration': { text: t('Elindeki Bardic Inspiration zarını, saldırı kaçacaksa Zırh Sınıfına eklersin.') },
  'restore-balance': { text: t('Düşmanın Avantajını ya da dostunun Dezavantajını silersin.') },
  'beguiling-defenses': { text: t('Ağır bir vuruşun hasarını yarıya indirip saldıranı zorlarsın.') },
  'bend-luck': { text: t('Bir Sorcery Point ile düşmanın saldırısından 1d4 düşersin.') },
  'projected-ward': { text: t('Arcane Ward’ın yakındaki dostunun aldığı hasarı karşılar.') },
  'illusory-self': { text: t('Sana isabet eden saldırıyı bir illüzyonla boşa çıkarırsın.') },
  'cosmic-omen': { text: t('Dostunun zarına 1d6 ekler ya da düşmanınkinden düşersin.') },
  lucky: { text: t('Sana isabet edecek saldırıya bir Luck Point ile Dezavantaj verirsin.') },
  protection: { text: t('Yanındaki dostuna yapılan saldırıya kalkanınla Dezavantaj verirsin.') },
  interception: { text: t('Yanındaki dostunun aldığı ağır hasarı azaltırsın.') },
  'defensive-duelist': { text: t('Saldırıyı kaçıracaksa Yeterlilik Bonusunu Zırh Sınıfına eklersin.') },
  'guarded-mind': { text: t('Başarısız bir Zekâ, İrfan ya da Karizma Kurtarma Atışını başarılı sayarsın.') },
  sentinel: { text: t('Yanındaki düşman başkasına vurunca ya da Geri Çekilme yapınca ona vurursun.') },
  'reactive-strike': { text: t('Silahının menziline giren düşmana vurursun.') },
  'interpose-shield': { text: t('Başarılı bir Çeviklik Kurtarma Atışından sonra kalan hasarı da almazsın.') },
  'feather-fall': { text: t('Sen ya da yakındaki bir dostun düşerken Feather Fall büyüsünü yaparsın.') },
  'disciplined-survivor': { text: t('Başarısız bir Kurtarma Atışı 1 Focus Point ile yeniden atarsın.') },
  'shadowy-dodge': { text: t('Sana saldıran düşmana, zarı atılmadan Dezavantaj verirsin.') },
  'superior-hunters-defense': { text: t('Ağır bir hasarın türüne turun sonuna kadar Direnç kazanırsın.') },
  'peerless-skill': { text: t('İsabete çevirebilecekse kaçan saldırına Bardic Inspiration zarını eklersin.') },
  'searing-vengeance': { text: t('Sen ya da 60 ft içindeki bir dostun Ölüm Kurtarma Atışı yapacakken ayağa kalkar, yakındaki düşmanlar yanar.') },
  'stroke-of-luck': { text: t('20 yetecekse başarısız bir d20’ni 20 sayarsın. Kısa ya da Uzun Dinlenmeye kadar bir kez.') },
  'spell-thief': { text: t('Bir düşman seni etkileyen bir büyü yaparken Zekâ Kurtarma Atışı yapar; başaramazsa büyü boşa gider ve dövüş boyunca senin olur.') },
  'improve-fate': { text: t('60 ft içindeki bir dostuna az farkla isabet edecek saldırının zarından 2d4 düşersin.') },
  'energy-redirection': { text: t('Direncin olan türden hasar alınca enerjiyi yakındaki bir düşmana yollarsın; Çeviklik Kurtarma Atışı yapar.') },
  'glorious-defense': { text: t('Sana ya da 10 ft içindeki dostuna isabet edecek saldırıyı Zırh Sınıfına Karizma Bonusunu ekleyerek boşa çıkarır, saldırana vurursun.') },
  'beguiling-twist': { text: t('Yakında biri Cezbedilmiş ya da Korkmuş olmaktan kurtulunca etkiyi bir düşmana çevirirsin; İrfan Kurtarma Atışı yapar.') },
  'protective-field': { text: t('Sen ya da 30 ft içindeki bir dostun ağır hasar alırken bir Psionic Energy Die ile hasarı azaltırsın.') },
  'psi-guarded-mind': { text: t('Turuna Cezbedilmiş ya da Korkmuş başlarsan bir Psionic Energy Die ile kurtulursun.') },
  'vitality-of-the-tree': { text: t('Rage sürerken her turunun başında 10 ft içindeki bir dostuna Geçici Sağlık Puanı verirsin.') },
  'branches-of-the-tree': { text: t('Rage sürerken 30 ft içinde turuna başlayan düşman Kuvvet Kurtarma Atışı yapar; başaramazsa yanına çekilir ve Hareket Hızı 0 olur.') },
  'inspiring-movement': { text: t('Yanında turunu bitiren bir düşman olunca bir Bardic Inspiration ile sen ve bir dostun uzaklaşırsınız.') },
  'tandem-footwork': { text: t('Öncelik atılırken bir Bardic Inspiration zarı sana ve 30 ft içindeki dostlarına eklenir.') },
  counterspell: { text: t('60 ft içinde gördüğün bir düşman 2. seviye ya da üstü bir büyü yaparken Counterspell ile bozmayı denersin.') },
};

/** Switches for what happens without asking, such as Reactions, so that a fight does not stop at every blow. */
export function Automatics({ member, onSwitch }: { member: PartyMember; onSwitch: (id: AutomaticId, on: boolean) => void }) {
  const automatic = member.automatic ?? [];
  if (automatic.length === 0) return null;
  const off = automatic.filter((entry) => !entry.on).length;
  return (
    <details className="more-skills automatics">
      <summary>{tx('Otomatik hamleler{off}', { off: off > 0 ? t(' ({off} kapalı)', { off }) : '' })}</summary>
      <p className="hint">{t('İşaretli olanları sunucu yeri gelince sormadan kullanır. Hakkını kendine saklamak istediğinin işaretini kaldır.')}</p>
      {automatic.map(({ id, on }) => {
        const { feature = id, text } = AUTOMATICS[id] ?? {};
        return (
          <label key={id} className="automatic">
            <input type="checkbox" checked={on} onChange={(event) => onSwitch(id, event.target.checked)} />
            <Icon name={featureIcon(feature)} />
            <span>
              <strong lang="en">{termName(feature)}</strong>
              {text && <small><RuleText plain text={text} /></small>}
            </span>
          </label>
        );
      })}
    </details>
  );
}
