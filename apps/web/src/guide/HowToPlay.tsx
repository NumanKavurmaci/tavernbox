import type { ReactNode } from 'react';
import { CostMark } from '../battle/TurnCosts.tsx';
import { Icon } from '../components/Icon.tsx';
import type { IconName } from '../iconPaths.ts';
import { t, tx } from '../i18n.ts';
import { guideHref } from './route.ts';
import { shot, type Shot } from './shots.ts';

const PILLARS: readonly { icon: IconName; title: string; text: string }[] = [
  { icon: 'adventurer', title: t('Sen anlatırsın'), text: t('Karakterinin ne yaptığını kendi cümlelerinle yazarsın.') },
  { icon: 'open-book', title: t('GM yanıtlar'), text: t('GM (Game Master) hikâyeyi anlatandır: köylüleri, canavarları ve olup biten her şeyi o canlandırır. Masanıza göre bu, yapay zekâ ya da aranızdan biridir.') },
  { icon: 'rolling-dices', title: t('Zar karar verir'), text: t('Sonucu belli olmayan işlerde zar atılır. Toplamayı ve kuralları oyun halleder.') },
];

const WORDS: readonly [string, string][] = [
  ['GM', t('Game Master: hikâyeyi anlatan ve dünyayı yöneten. Yapay zekâ ya da masadaki bir oyuncu.')],
  [t('Sağlık Puanı'), t('Canın, İngilizcesi HP. Hasar aldıkça azalır.')],
  [t('Zırh Sınıfı'), t('Sana vurmanın ne kadar zor olduğu, İngilizcesi AC. Saldıranın toplamı buna ulaşamazsa ıskalar.')],
  [t('Zorluk Derecesi'), t('Zarda ulaşman gereken sayı, İngilizcesi DC.')],
  ['d20', t('20 yüzlü zar. “2d6” ise iki tane 6 yüzlü zar demek.')],
  [t('Deneme'), t('Bir işi başarıp başaramadığını görmek için attığın zar.')],
  [t('Kurtarma Atışı'), t('Bir tehlikeden kaçmak ya da ona dayanmak için attığın zar.')],
  [t('Avantaj'), t('İki d20 atıp yükseğini alırsın. Dezavantaj tersi: düşük olan sayılır.')],
  [t('Büyü Hanesi'), t('Büyü yapma hakkın. Çoğu büyü bir Büyü Hanesi harcar, dinlenince geri gelir.')],
  [t('Bazbüyü'), t('Büyü Hanesi harcamayan küçük büyü. İstediğin kadar yaparsın.')],
];

const HELP = [
  t('Takıldın mı? GM’e sor: “Etrafta ne görüyorum?” ya da “Bunu yapabilir miyim?”'),
  t('Her sorun kılıçla çözülmez. Konuşmak, kandırmak, saklanmak ve kaçmak da işe yarar.'),
  t('Garip fikirlerini dene. Oyunun en güzel anları çoğu zaman oradan çıkar.'),
  t('Arkadaşlarınla konuşun. Plan yapan parti, tek başına koşan kahramandan uzun yaşar.'),
];

/** For someone who has never played: from the invitation to the end of the first fight, with pictures of the game. */
export function HowToPlay() {
  return (
    <article className="howto">
      <header className="howto-intro">
        <h1>{t('Nasıl oynanır')}</h1>
        <p>{t('Tavernbox’ta arkadaşlarınla bir maceranın kahramanları olursunuz. Daha önce hiç D&D oynamadıysan sorun değil: kuralları bilmen gerekmiyor, oyun sana yol gösterir.')}</p>
      </header>
      <ul className="howto-pillars">
        {PILLARS.map(({ icon, title, text }) => (
          <li key={title}>
            <Icon name={icon} />
            <strong>{title}</strong>
            <span>{text}</span>
          </li>
        ))}
      </ul>

      <Step n={1} title={t('Masaya otur')} picture={<Picture name="join" alt={t('Davet linkiyle açılan kayıt ekranı')} />}>
        <p>{tx('Arkadaşının gönderdiği davet linkini aç. Bir kullanıcı adı ve şifre seçip {button} düğmesine bas. Kurulacak bir şey yok, telefonda da bilgisayarda da tarayıcıda açılır.', { button: <b>{t('Kayıt ol')}</b> })}</p>
        <Tip>{tx('Masayı sen kuruyorsan {parties} ekranında {found} kutusunu doldur, sonra davet linkini arkadaşlarına gönder.', { parties: <b>{t('Partilerim')}</b>, found: <b>{t('Yeni parti kur')}</b> })}</Tip>
        <Tip>{t('GM’i aranızdan biri de oynayabilir: partiyi kurarken GM olarak “Bir oyuncu” seçilir. O kişi karakter oynamaz, hikâyeyi kendisi yazar ve kuralları GM ekranından yürütür.')}</Tip>
      </Step>

      <Step n={2} title={t('Karakterini seç')} picture={<Picture name="heroes" phone alt={t('Hazır karakter kartları')} />} wide>
        <p>{tx('{create} düğmesine bas. İlk oyunun için en kolayı hazır bir karakter almak: hoşuna gideni bul ve {play} de. Nasıl oynandığı kartın üstünde yazar.', { create: <b>{t('Yeni karakter')}</b>, play: <b>{t('Bu karakterle oyna')}</b> })}</p>
        <Tip>{tx('Karar veremiyorsan bir {fighter} seç. Dayanıklıdır, kuralları da en sadesidir. Kendi karakterini yapmak istersen {scratch} seni adım adım götürür; önce {classes} sayfasına göz atabilirsin.', {
          fighter: <a href={guideHref(['classes', 'fighter'])}>Fighter</a>,
          scratch: <b>{t('Sıfırdan oluştur')}</b>,
          classes: <a href={guideHref(['classes'])}>{t('Sınıflar')}</a>,
        })}</Tip>
      </Step>

      <Step n={3} title={t('Macerayı seçin')} picture={<Picture name="scenarios" phone alt={t('Senaryo kartları')} />} wide>
        <p>{tx('Herkes karakterini seçince {choose} düğmesine basın. Kartlarda maceranın konusu, süresi ve kaçıncı seviye için olduğu yazar. İlk oyununuzsa listenin üstündeki {beginner} düğmesiyle size uygun olanları süzün. Birini başlatınca GM açılış sahnesini anlatır.', { choose: <b>{t('Senaryo seç')}</b>, beginner: <b>{t('Yeni başlayanlar için')}</b> })}</p>
        <Tip>{tx('Macerayı yarıda bırakıp başka birine geçebilirsiniz: üstteki {change} yazısına basın. Yeriniz saklanır, {resume} deyince GM oradan devam eder.', { change: <b>{t('Değiştir')}</b>, resume: <b>{t('Kaldığınız yerden sürdürün')}</b> })}</Tip>
      </Step>

      <Step n={4} title={t('Ekranı tanı')} picture={<Picture name="table" phone alt={t('Oyun ekranı: parti, hikâye, öneriler, yazı kutusu ve karakter kâğıdı')} />} wide>
        <Marks
          items={[
            [t('Parti'), t('Sen ve arkadaşların. Mavi halka canı gösterir, hasar aldıkça açılır.')],
            [t('Hikâye'), t('GM’in anlattıkları ve herkesin yaptıkları burada akar.')],
            [t('Öneriler'), t('Ne yapacağını bilemezsen birine tıkla.')],
            [t('Yazı kutusu'), t('Aklına başka bir şey geldiyse buraya yaz. Önerilere bağlı değilsin.')],
            [t('Karakterin'), tx('Canın ve yeteneklerin. Eşyaların {inventory} sekmesinde durur. Telefonda {button} düğmesiyle açılır.', { inventory: <b>{t('Eşyalar')}</b>, button: <b>{t('Karakter')}</b> })],
          ]}
        />
      </Step>

      <Step n={5} title={t('Ne yaptığını yaz')} picture={<Picture name="act" phone alt={t('Öneriler ve oyuncunun yazdığı bir cümle')} />} wide>
        <p>{t('Oyunun kalbi burası. Ezberlenecek komut yok: karakterin ne yapıyor ya da ne söylüyorsa onu yaz, GM gerisini anlatsın. Örneğin:')}</p>
        <ul className="howto-says">
          <li>{t('“Masanın altına bakıyorum, orada bir şey saklı mı?”')}</li>
          <li>{t('“Muhafıza gülümseyip kapıyı açması için dil döküyorum.”')}</li>
          <li>{t('“Durna’yı kolundan tutup kayanın arkasına çekiyorum.”')}</li>
        </ul>
        <p>{tx('Büyü yapabiliyorsan {spells} sekmesinde büyünün yanındaki {add} düğmesine bas, sonra ne yaptığını yazıp gönder.', { spells: <b>{t('Büyüler')}</b>, add: <b>{t('Mesaja ekle')}</b> })}</p>
        <Tip>{t('Yazmak istemezsen mikrofon düğmesine bas ve söyle. Söylediklerin kutuya yazılır, göndermeden önce düzeltebilirsin.')}</Tip>
      </Step>

      <Step
        n={6}
        title={t('Zar at')}
        picture={
          <div className="howto-pair">
            <Picture name="roll" alt={t('Zar isteyen kart')} />
            <Picture name="result" alt={t('Zarın sonucu: 14 artı 3, toplam 17, başarılı')} />
          </div>
        }
      >
        <p>{t('Yaptığın şeyin sonucu belli değilse ekranına bir zar kartı gelir. Zarın üstüne bas, oyun karakterinin bonuslarını kendisi ekler.')}</p>
        <p>{t('Toplam, hedef sayıya (Zorluk Derecesi) ulaşırsa başarırsın. Buradaki örnekte zar 14 geldi, bonuslarla 17 oldu. Hedef 12 olduğu için iş tamam.')}</p>
        <Tip>{t('Başarısız olmak oyunu bitirmez. Hikâye başka bir yöne döner, çoğu zaman da daha eğlenceli olur.')}</Tip>
      </Step>

      <Step n={7} title={t('Savaşta sıranı oyna')} picture={<Picture name="battle" phone alt={t('Savaş ekranı: hamle sırası, harita ve hamle düğmeleri')} />} wide>
        <p>{tx('Dövüş başlayınca harita açılır ve herkes sırayla oynar. Düşmanları oyun oynatır, izlemek istemezsen {skip} düğmesine bas. Acele etme, sıra sendeyken oyun seni bekler.', { skip: <b>{t('Atla')}</b> })}</p>
        <Marks
          items={[
            [t('Hamle sırası'), t('Sıra kimdeyse o parlar. Mavi halkalılar sizden, kırmızılar düşman.')],
            [t('Harita'), tx('Mavi alan yürüyebileceğin yer. Bir kareye tıkla, sonra {walk} düğmesine bas.', { walk: <b>{t('Buraya yürü')}</b> })],
            [t('Bu turdaki hakların'), <Rights key="rights" />],
            [t('Hamleler'), t('Saldırıların, varsa büyülerin ve özelliklerin sekmelerde durur. Yanındaki şekil neyi harcadığını söyler.')],
            [t('Turu bitir'), t('Yapacağın kalmayınca bas, sıra bir sonrakine geçer.')],
          ]}
        />
      </Step>

      <Step n={8} title={t('İlk saldırını yap')} picture={<Picture name="target" alt={t('Silah seçildikten sonra vurulabilecek düşmanlar parlıyor')} />}>
        <ol className="howto-moves">
          <li>{t('Silahına tıkla. Vurabileceğin düşmanlar haritada parlar.')}</li>
          <li>{t('Düşmana tıkla. Çevresi kesik çizgiliyse önce yanına yürürsün.')}</li>
          <li>{t('Zarı at. Toplam, düşmanın Zırh Sınıfına ulaşırsa vurursun.')}</li>
          <li>{t('Hâlâ hareketin varsa yürüyebilirsin. Sonra turunu bitir.')}</li>
        </ol>
        <p>{tx('Büyü yaparken de hedefini ya da alanı seç, sonra {confirm} düğmesine bas.', { confirm: <b>{t('Büyüyü onayla')}</b> })}</p>
        <Tip>{t('Düşmanın dibinden yürüyüp uzaklaşırsan sana bedava bir vuruş yapabilir. Güvenle çekilmek için önce Geri Çekilme seç.')}</Tip>
      </Step>

      <Step n={9} title={t('Canın azalırsa')}>
        <ul className="howto-list">
          <li>{t('Çantanda iksir varsa iç ya da büyüsü olan bir arkadaşından yardım iste.')}</li>
          <li>{t('Dövüş bitince “Burada biraz dinlenelim” yaz. Kısa Dinlenme kısa bir moladır, Uzun Dinlenme bir gecelik uykudur ve canını doldurur.')}</li>
          <li>{t('Sağlık Puanın 0 olursa yere düşersin ama hemen ölmezsin. Sıran geldikçe Ölüm Kurtarma Atışı yaparsın. Bir arkadaşın seni iyileştirirse ayağa kalkarsın.')}</li>
        </ul>
      </Step>

      <Step n={10} title={t('Bırak ve sonra devam et')}>
        <p>{tx('Oyun kendini kaydeder, istediğin an kapatabilirsin. Dönünce {parties} ekranında {resume} de. Macerada XP kazanırsın. Yeterince birikince karakter kâğıdında {level} düğmesi çıkar.', { parties: <b>{t('Partilerim')}</b>, resume: <b>{t('Devam et')}</b>, level: <b>{t('Seviye atla')}</b> })}</p>
      </Step>

      <section className="howto-end">
        <h2>{t('İlk oyun için birkaç öneri')}</h2>
        <ul className="howto-list">
          {HELP.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      </section>

      <section className="howto-end">
        <h2>{t('Sık duyacağın kelimeler')}</h2>
        <dl className="guide-rules">
          {WORDS.map(([word, text]) => (
            <div key={word}>
              <dt lang="en">{word}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
        <p>{tx('Gerisi {rules} sayfasında. Hepsini okuman gerekmez, lazım oldukça bakarsın.', { rules: <a href={guideHref(['rules'])}>{t('Kurallar')}</a> })}</p>
      </section>
    </article>
  );
}

/** `wide`: the picture needs the whole width and goes under the text. */
function Step({ n, title, picture, wide = false, children }: { n: number; title: string; picture?: ReactNode; wide?: boolean; children: ReactNode }) {
  return (
    <section className={`howto-step${wide ? ' howto-wide' : ''}`}>
      <div className="howto-text">
        <h2>
          <span className="howto-number">{n}</span>
          {title}
        </h2>
        {children}
      </div>
      {picture}
    </section>
  );
}

const Tip = ({ children }: { children: ReactNode }) => <p className="howto-tip">{children}</p>;

/** What the numbers on the picture point at. */
function Marks({ items }: { items: readonly (readonly [string, ReactNode])[] }) {
  return (
    <ol className="howto-marks">
      {items.map(([name, text], index) => (
        <li key={name}>
          <span className="howto-mark" aria-hidden="true">
            {index + 1}
          </span>
          <span>
            <strong>{name}</strong> {text}
          </span>
        </li>
      ))}
    </ol>
  );
}

function Rights() {
  return tx('{action} Aksiyon: asıl hamlen, çoğunlukla saldırı ya da büyü. {bonus} Bonus Aksiyon: varsa küçük bir ek hamle. {reaction} Reaksiyon: sıra sende değilken verdiğin karşılık. {movement} Yürüyüş: her kutu bir kare.', {
    action: <CostMark cost="action" />,
    bonus: <CostMark cost="bonus" />,
    reaction: <CostMark cost="reaction" />,
    movement: <CostMark cost="movement" />,
  });
}

/** A picture of the game. With `phone`, narrow screens get the one taken on a phone. */
function Picture({ name, alt, phone = false }: { name: string; alt: string; phone?: boolean }) {
  const wide = shot(name);
  const narrow = phone ? shot(`${name}-phone`) : null;
  return (
    <>
      {wide && <Figure shot={wide} alt={alt} {...(narrow ? { on: 'wide' } : {})} />}
      {narrow && <Figure shot={narrow} alt={alt} on="phone" />}
    </>
  );
}

function Figure({ shot: { url, width, height, marks }, alt, on }: { shot: Shot; alt: string; on?: string }) {
  return (
    <figure className={`howto-shot${on ? ` howto-on-${on}` : ''}`} style={{ maxWidth: width }}>
      <img src={url} width={width} height={height} alt={alt} loading="lazy" />
      {marks.map(([x, y], index) => (
        <span key={index} className="howto-mark" style={{ left: `${x}%`, top: `${y}%` }} aria-hidden="true">
          {index + 1}
        </span>
      ))}
    </figure>
  );
}
