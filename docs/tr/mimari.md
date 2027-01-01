# Mimari

[English](../en/architecture.md) · **Türkçe**

Kodla son karşılaştırma: 24 Aralık 2026. Aynı şeyin tek resimlik hâli:
[sistem diyagramı](sistem-diyagrami.png).

Tavernbox, ev sahibinin evindeki tek bir bilgisayarda çalışan bir TypeScript uygulamasıdır. Bir ile
dört arası oyuncu, ev ağından ya da internet üzerinden kendi tarayıcısıyla bağlanır. Zarlar, kurallar
ve kayıtlar sunucudadır. Hikâyeyi bir yapay zekâ anlatır, NPC'leri o oynatır ve gerekeni kural
motorundan ister. O koltuğa bir oyuncu da oturabilir; bkz. [GM bir oyuncuysa](#gm-bir-oyuncuysa).

**Ana ilke:** Yapay zekâ oyun durumunu doğrudan değiştiremez. Zar sonucu, can puanı, eşya ve seviye
yalnızca kural motorundan geçerek değişir. GM "Lira kapıyı zorluyor, Athletics, DC 15" der; zarı motor
atar, sonucu GM anlatır.

## Paketler

| Paket | İşi | Neye bağlı |
| --- | --- | --- |
| `packages/rules-engine` | Zar, karakterler, savaş, büyüler, dinlenme | hiçbir şeye |
| `packages/srd-data` | JSON olarak kural verisi, Türkçe ve İngilizce açıklamaları | `rules-engine` (tipler) |
| `packages/scenarios` | Dünya, senaryolar, hazır karakterler | `srd-data` |
| `packages/shared` | Tarayıcı ile sunucu arasındaki mesajlar, oyun olayları | `rules-engine` |
| `apps/server` | Masalar, hesaplar, kayıtlar, GM | yukarıdakilerin tümüne |
| `apps/web` | Oyuncuların gördüğü arayüz | `shared`, `srd-data` |
| `apps/host` | Ev sahibinin kurulum paneli, `Tavernbox.exe` açar | hiçbir şeye |

Kural motoru veriyi kendisi okumaz; içerik ona `Content` arayüzüyle verilir. Bu yüzden yapay zekâ,
sunucu ve veritabanı olmadan test edilebilir ve tarayıcıda da çalışır.

## Kararlar ve nedenleri

| Konu | Karar | Neden |
| --- | --- | --- |
| Dil | Her yerde TypeScript, Node.js 22 ya da üstü | Motor, sunucu ve arayüz aynı tipleri paylaşır |
| Yapı | Tek sunucu süreci, pnpm monorepo | Tek komutla açılır |
| Sunucu | Fastify ve WebSocket | Bütün ekranlar aynı anda güncellenir |
| Arayüz | React ve Vite, gece ve gündüz görünümü | Evde oynanan oyunda sunucu taraflı sayfa üretimine gerek yok |
| Kayıt | Varsayılan SQLite, `DATABASE_URL` ayarlanınca Postgres; ikisinde de çalışan düz SQL | Kayıt tek dosyadır ve barındırılan bir veritabanına taşınabilir |
| Kurallar | D&D 2024, [SRD 5.2.1](https://www.dndbeyond.com/srd), SRD dışından bir miktar içerikle | Kaynaklar ve lisanslar: [kural verisinin kaynağı](kural-verisi-kaynagi.md) |
| Kural verisi | [5e-srd-api](https://github.com/5e-bits/5e-srd-api) JSON dosyaları, projeye kopyalanarak | İnternet olmadan çalışır |
| Zar | Sunucuda, kriptografik rastgele sayı; testlerde sabit tohum | Ne oyuncu ne yapay zekâ sonucu etkileyebilir |
| Oyunun dili | Bütün kurulum için Türkçe ya da İngilizce (`GAME_LANGUAGE`). Türkçe oyunda kural terimleri Türkçedir; büyü, sınıf, canavar ve eşya adları İngilizce kalır | Bir masa tek dilde oynar |

## Bir tur nasıl işler

1. Oyuncu, karakterinin ne yaptığını yazar. Sunucu bunu partinin günlüğüne yazar ve bir GM turu
   başlatır. GM meşgulken gelen yeni mesajlar kabul edilmez.
2. GM'e görevinin kuralları, parti, partinin bulunduğu yerin senaryo notları, son olaylar ve o anki
   durum gönderilir.
3. GM araç çağırır: `ability_check`, `start_combat`, `give_items`, `record_world` gibi.
4. Kural motoru isteği denetler, zarı atar, durumu değiştirir ve sonucu döner. Kurala aykırı isteği
   reddeder. Varsayılan olarak oyuncular kendi karakterlerinin d20'lerini kendileri atar: oyun düğmeye
   basmalarını bekler, ama sayı yine sunucudan gelir.
5. GM sonucu anlatır ve sonraki adımları önerir. Metin bütün ekranlara akarak gelir.

**Savaşta** oyuncuların komutları yapay zekâyı beklemeden doğrudan kural motoruna gider. Düşmanların
turlarını, GM bir oyuncu değilse, sunucu kendi taktiğiyle oynar. GM savaşın başını ve sonunu anlatır. Dövüşler 5 feet'lik
karelerden oluşan bir haritada geçer; siper, yükseklik ve zorlu zemin hesaba katılır.

Bir karakterin başkasının turunda yaptıklarını (Shield, Opportunity Attack) motor, işe yaradığı anda
kendiliğinden kullanır. Oyuncu bunların her biri için oyunun önce sormasını isteyebilir; dövüş o zaman
zar bekler gibi yanıtı bekler. Masa, sırada yan yana duran dostların turlarını istedikleri sırayla
oynamasına da izin verebilir (`sharedTurns`, varsayılanı kapalı); araya girilen tur kaldığı yerden sürer.
Ready aksiyonu masa isterse gelir (`readyAction`, varsayılanı kapalı, `combat/ready.ts`).

**Birden çok sınıf** da bir masa ayarıdır (`multiclass`, varsayılanı açık). Karakterin ilk sınıfı `CharacterBuild`'in kendi
alanlarında, sonrakiler `classes` içinde durur; `level` toplam seviyedir, tek sınıflı kayıtlar bu yüzden değişmez. Motorda
bir sınıfın seviyesi, alt sınıfı ya da büyüleri gerektiğinde `class-parts.ts` (`classesOf`, `levelIn`, `hasSubclass`)
sorulur, `build.classId` değil. Sınıf alma koşulları, ortak Büyü Haneleri ve ikinci sınıfın verdiği Yeterlilikler
`multiclass.ts` içindedir. Ayar kapalıyken yeni sınıf alınmaz, birden çok sınıfı olanlar kendi sınıflarında ilerler.

**Büyü malzemeleri** bir masa ayarıdır (`spellComponents`, varsayılan kapalı). Kapalıyken fiyatlı malzeme isteyen büyünün
bedeli keseden düşer, başka bir şey aranmaz. Açıkken malzeme isteyen büyü için çantada büyü odağı ya da Component Pouch
gerekir; fiyatlı malzeme de eşya olarak çantada bulunmalıdır, altın onun yerini tutmaz ve büyünün tükettiği malzeme gider.
Savaşta karakterin iki eli de sayılır (`packages/rules-engine/src/combat/hands.ts`). Gerekeni motor kendisi eline alır ya da
kaldırır; bunun için turda bir kez eşya hakkı vardır. Hak yetmezse büyü bekler ve nedenini söyler. Hepsi savaşan
karakterdeki tek bir isteğe bağlı alana (`kit`) bağlıdır; canavarlarda ve öteki masalarda bu alan hiç yoktur. Eller dolu diye
saldırı reddedilmez.

**Satıcının yanında** GM, satıcının adı ve türüyle (bakkal, demirci, simyacı, büyü dükkânı, tapınak
ya da gezgin satıcı) `show_wares` çağırır. Malları ve fiyatları sunucu çıkarır: sıradan mallar liste
fiyatından, birkaç özel eşya da o satıcı için bir kez, partinin seviyesine göre çekilir. Oyuncular
düğmelerle alıp satar; bu komutlar doğrudan kural motoruna gider. Sözle alıp satarlarsa GM bunu
`trade` ile iletir. Satılan eşya fiyatının yarısını, değerli taş ise tamamını getirir. GM kendi kafasından fiyat söylemez;
başarılı bir pazarlık yalnızca sunucudan daha düşük fiyat istemesini sağlar. Parti yola çıkınca,
dinlenince ya da dövüş başlayınca tezgâh kapanır.

## Hikâye ve hafıza

Senaryo bir durumdur, olacakların metni değildir: kim ne istiyor, hangi ipuçları var, kimse karışmazsa
ne olur. GM'in notları yalnızca partinin bulunduğu yeri ayrıntılı anlatır. Hikâye ilerledikçe
bayrakları, saatleri ve ödülleri oyun kaydeder. Senaryo yoksa GM kendi hikâyesini kurar.

GM bütün geçmişi görmez. Ona son olaylar gider; kalıcı olması gerekenler (yeni bir yer, adı olan bir
kişi, verilen bir söz) `record_world` ile kayda geçer. Partinin neleri başardığını oyunun kendisi
tutar (`apps/server/src/journal.ts`): kazanılan ve kaybedilen dövüşler, gerçekleşen bayraklar, gidilen
yerler. Bu liste GM'e her turda gider, uzun oyunda düşmez; oyuncular da onu Günlük sekmesinde görür.
Yalnız olmuş olanları içerir. Oyuncular tanıştıkları kişileri, buldukları ipuçlarını (`mark_flag`
ipucu da alır) ve açık işlerini de görür; GM'in bunlar için tuttuğu notlar sunucudan çıkmaz, yalnız
oyuncular için yazılmış satır (`told`) gider. Senaryoların biçimi
[senaryolar](senaryolar.md) belgesindedir.

## GM bağlantısı

Aynı istem ve aynı araçlar altı seçenekle çalışır: bu bilgisayardaki Claude aboneliği (Claude Agent
SDK), Claude API, OpenAI, Gemini, Grok ve yerel bir model. Her birinin dosyası
`apps/server/src/gm/backends` içindedir. Seçim `.env` içindeki tek satırdır; bkz.
[Kurulum ve ayarlar](kurulum.md#gmi-oynatan-yapay-zekâ).

- GM'e yalnızca oyunun araçları verilir. Dosyalara, komut satırına ve Claude hesabının
  bağlayıcılarına erişemez.
- İstemin seyrek değişen bölümleri başta, değişen durum sonda durur; böylece uzun istemin çoğu
  sağlayıcının önbelleğinden okunur.
- Yerel modeller araç çağırmada daha zayıftır; onlara ek yönlendirme ve korumalar uygulanır, bkz.
  [yerel model ayarları](yerel-model-ayarlari.md).

## GM bir oyuncuysa

Partiyi kuran, GM'in yapay zekâ mı yoksa bir oyuncu mu olacağını seçer. Koltuk oyun sürerken başka bir
oyuncuya ya da yeniden yapay zekâya geçebilir. GM olan oyuncu dört kişilik sınıra girmez.

- GM, yapay zekânın kullandığı işlemlerin aynısını form olarak görür (`apps/server/src/gm/actions.ts`);
  bir eşyayı geri almak ya da senaryonun notlarını değiştirmek gibi birkaç işlem yalnız onundur. Zarı
  yine kural motoru atar ve denetler; oyunun yalnızca uyardığı yerde GM "yine de yap" diyebilir.
- Savaş dışında sıra yoktur: oyuncuların yazdıkları GM'in gelen kutusunda bekler.
- Savaşta düşmanları GM, oyuncuların kullandığı düğmelerle oynatır. Bir masa ayarı onları sunucuya
  bırakır; GM'in bağlantısı kopunca da düşmanları sunucu oynatır.
- Yalnız GM'in bilebileceği şeyler (senaryonun notları, gizli zarlar, bir oyuncuya özel notlar) sadece
  ilgili bağlantıya gönderilir.

Yapay zekânın koltuğu `gm/ai-seat.ts`, oyuncununki `gm/human-seat.ts` dosyasındadır.

## Hesaplar ve kayıtlar

Her parti bir kayıttır: üyeler, karakterler, yalnızca sonuna eklenen olay günlüğü, senaryonun durumu
ve varsa süren savaş. Oyun bellekte çalışır; her değişiklik veritabanına sırayla ve tek işlemde
yazılır, bu yüzden yavaş bir veritabanı masayı bekletmez. Veritabanı biçiminin numarasını taşır; yeni sunucu eski
kayıtları açarken güncel biçime getirir (`save-format.ts`).

Şifreler scrypt özetiyle, oturumlar token'larının SHA-256 özetiyle saklanır. Oturum çerez değil
token'dır, çünkü arayüz ile sunucu farklı adreslerde olabilir. Oyuncular birbirinin kalan spell
slot'larını ve sınıf puanlarını görmez: sunucu bunları göndermez.

## Ev dışından bağlantı

Sunucu yalnızca bu bilgisayarda dinler (`127.0.0.1:8787`). Dışarıdaki arkadaşlar için panel bir
[Cloudflare Quick Tunnel](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) açar:
hesap ve modem ayarı gerekmez, oyuncular hiçbir şey kurmaz. Adresi her açılışta değişir.
Ev sahibi Tailscale'i kurup ücretsiz bir hesapla giriş yaptıysa panel onun yerine
[Tailscale Funnel](https://tailscale.com/kb/1223/funnel) kullanabilir: adres hep aynı kalır, oyuncular
yine bir şey kurmaz.

- İlk hesap yalnızca sunucunun çalıştığı bilgisayardan açılır.
- Ötekiler bir masanın davet linkiyle kaydolur. Birden çok ev sahibinin paylaştığı site masanın
  kodunu da ister.
- Sunucu, tarayıcı bağlantılarını yalnızca kendi sayfasından ve `WEB_ORIGINS` içindeki adreslerden
  kabul eder.
- Panel (`127.0.0.1:8786`) tünelden hiç açılmaz.

Sabit bir adres için arayüz Vercel'de de yayımlanabilir. Kodu hazır, ama yayımlanmadı. Sunucu her
durumda evde kalır, çünkü yapay zekâ girişi ve kayıtlar oradadır.

Oynanırken ev sahibinin bilgisayarı açık kalmalıdır. Oyunda oyuncular arası sohbet yoktur; uzaktaki
oyuncular konuşmak için ayrı bir araç kullanır.

## Bilinen sınırlar

- GM'in bir oyuncu olması yenidir ve yapay zekâdan daha az denendi.
- Motor bazı sınıf özelliklerini, büyüleri ve canavar yeteneklerini sadeleştirir.
- Masa eylemleri birlikte toplama ayarını açmadıkça her mesaj kendi GM turunu başlatır. Yerel model toplanan satırları o zaman
  da sırayla yanıtlar.
- Yapay zekâ yine de olmamış bir şeyi anlatabilir. Oyunun durumu doğru kalır, ama metin ile ekran
  birbirini tutmayabilir.
