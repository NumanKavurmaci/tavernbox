# Senaryolar (`packages/scenarios`)

[English](../en/scenarios.md) · **Türkçe**

Oyunun özgün içeriği: dünya çerçevesi, senaryolar ve hazır karakterler. Asıl metin Türkçedir, D&D terimleri (Stealth, DC, Long Rest, sea hag) onda da İngilizce kalır; her metnin İngilizcesi `data/en/` içindedir. Anahtarlar, kimlikler ve SRD indeksleri İngilizcedir.

Bu belgedeki yollar `packages/scenarios` klasörüne göredir.

## İçindekiler

| Yol | Ne var |
| --- | --- |
| `data/tr/world.json` | Fenerler Kıyısı: herkesin bildikleri, GM sırları, yerler, inançlar, gruplar, âdetler, ad listeleri |
| `data/tr/scenarios/*.json` | Seviye 1'den 20'ye bağımsız senaryolar (aşağıdaki tablolar) |
| `data/maps.json` | Her savaşlı karşılaşmanın harita tarifi: zeminin türü, ışığı, su altında ya da bir lair'de olup olmadığı ve bölge sırasıyla ne olduğu; metin içermez |
| `data/en/` | Aynı metinlerin İngilizcesi: dünya, hazır karakterler, senaryo başına bir dosya |
| `src/pregens.ts` | On dört hazır 1. seviye karakter (`CharacterBuild`) |
| `src/schema.ts` | Senaryo dosyasının biçimi (zod) |

## Senaryolar

Her senaryo kendi başına oynanır; birini oynamak için ötekini bitirmiş olmak gerekmez ve bir senaryodaki kararlar ötekini etkilemez. Ortak olan yalnızca dünya ve karakterdir: karakter seviyesi, eşyaları ve altınıyla bir sonrakine geçer.

| Dosya | Ad | Seviye | Süre |
| --- | --- | --- | --- |
| `dying-light` | Sönen Fener (başlangıç) | 1-2 | 160 dk |
| `sulking-spring` | Küsen Pınar, aileye uygun, ilk kez oynayanlar için | 1-2 | 3-4 saat |
| `clatters-load` | Tıngır'ın Yükü, komedi; eşyaları her oyunda çekilir | 1-2 | 130 dk |
| `sleepwalkers` | Yedisöğüt'ün Uyurgezerleri | 1-3 | 120 dk |
| `ash-forge` | Kül Ocağı'nın Son Fitili | 2-3 | 130 dk |
| `salt-and-seal` | Tuz ve Mühür | 3-4 | 140 dk |
| `sunken-bell` | Batık Çan | 4-5 | 150 dk |
| `late-fee` | Gecikme Bedeli; eşyaları her oyunda çekilir | 4-5 | 160 dk |
| `frostbound-pass` | Ayaz Geçidi | 5-6 | 150 dk |
| `court-of-the-grove` | Koru Mahkemesi | 6-7 | 145 dk |
| `founders-vault` | Kurucuların Mahzeni | 7-8 | 145 dk |
| `lot-thirteen` | On Üçüncü Parça; eşyaları her oyunda çekilir | 7-8 | 190 dk |
| `storms-name` | Fırtınanın Adı | 8-9 | 140 dk |
| `price-of-iron` | Demirin Bedeli | 9-10 | 150 dk |
| `last-campaign` | Son Sefer; eşyaları her oyunda çekilir | 9-10 | 200 dk |
| `hushed-city` | Boğuk Şehir | 10-11 | 155 dk |
| `nameless-deep` | Adsız Derin (final) | 11-12 | 170 dk |
| `when-the-bell-rings` | Zil Çalınca, hemen dövüşmek ve savaşı denemek için; rakipler grubun seviyesine göre değişir | 1-20 | istendiği kadar |

Uzun senaryolar birkaç seviye sürer ve bölgelere ayrılır; grup bölgeleri istediği sırayla gezer:

| Dosya | Ad | Seviye | Süre | Genişlik |
| --- | --- | --- | --- | --- |
| `forty-days` | Kırk Gün | 1-5 | 18 saat | 5 bölge, 13 yer |
| `four-tributes` | Dört Vergi | 5-10 | 22 saat | 7 bölge, 16 yer |
| `smiling-island` | Gülümseyen Ada; eşyaların bir bölümü her oyunda çekilir | 6-8 | 17 saat | 3 bölge, 14 yer |
| `dead-wont-fall-silent` | Susmayan Ölüler | 10-12 | 16 saat | 5 bölge, 12 yer |
| `sea-without-a-map` | Haritasız Deniz | 1-12 | 60 saat | 5 bölge, 11 yer |
| `getting-used-to-the-sun` | Güneşe Alışmak; eşyaların bir bölümü her oyunda çekilir | 1-12 | 45 saat | 7 bölge, 22 yer |
| `only-way-is-down` | Tek Yol Aşağı, dungeon crawl; eşyaların bir bölümü her oyunda çekilir | 1-12 | 45 saat | 7 bölge, 25 yer |
| `king-who-dies-tomorrow` | Yarın Ölen Kral, gizem ve entrika; eşyaların bir bölümü her oyunda çekilir | 10-13 | 25 saat | 4 bölge, 14 yer |
| `dragons-last-will` | Ejderhanın Vasiyeti, macera ve dram; eşyaların bir bölümü her oyunda çekilir | 10-16 | 50 saat | 6 bölge, 15 yer |
| `night-grows-longer` | Gece Uzuyor, korku ve hayatta kalma; eşyaların bir bölümü her oyunda çekilir | 12-16 | 35 saat | 5 bölge, 15 yer |
| `lost-property-bureau` | Kayıp Eşya Bürosu, komedi ve keşif; eşyaların bir bölümü her oyunda çekilir | 13-17 | 35 saat | 5 bölge, 12 yer |
| `last-wall` | Son Duvar, savaş; eşyaların bir bölümü her oyunda çekilir | 17-20 | 35 saat | 4 bölge, 12 yer |
| `flag-of-our-own` | Kendi Bayrağımız, açık dünya, ülke kurma; eşyaların bir bölümü her oyunda çekilir | 12-20 | 90 saat | 4 bölge, 12 yer |

Karakterin taşınması için iki kural testle korunur:

- Bir senaryonun XP ödüllerinin toplamı, o senaryonun seviye aralığındaki en pahalı seviye atlamasını karşılar. Senaryoyu bitiren karakter en az bir seviye yükselmiş çıkar. Bölgeli bir senaryonun ödülleri karakteri aralığın başından sonuna taşır. `openWorld` senaryoları bunun dışındadır: orada XP'nin çoğunu GM verir (`milestoneXp`).
- 1'den 20'ye her seviyede oynanabilecek en az bir senaryo vardır ve 1. seviye bir karakter, hiçbir senaryoyu tekrar etmeden 20. seviyeye ulaşır.

`suggestScenarios({ level, completed })` bir karakterin o seviyede oynayabileceği senaryoları verir; karakterin seviyesinde başlayan senaryo başta gelir.

## Senaryo bir durumdur, senaryo metni değil

Bir senaryo dosyası olacakları sırayla anlatmaz. Şunları verir:

- `kinds`: oyuncunun senaryoyu seçerken gördüğü ve süzdüğü türler (`SCENARIO_KINDS`), en belirgini başta. Tanıtım yazısının söylemediği bir şeyi ele vermez. Adlarını arayüz çevirir; yeni bir tür önce orada adlandırılır.
- `premise`: gerçekte ne olup bittiği (yalnızca GM bilir).
- `standalone`: hikâye kendi dünyasını getiriyorsa true; `renderGmNotes` o zaman ortak dünyayı GM notuna koymaz.
- `factions` ve `npcs`: kim ne istiyor, neyden korkuyor, neyi saklıyor, neye razı olur.
- `locations`: yerler, içlerindeki şeyler, çıkışlar ve engeller. Her yerin bir `scene` etiketi vardır (`SCENE_TAGS`): arayüz arka plan görselini buna göre seçer, etiket hikâye hakkında bir şey söylemez.
- `clues`: ipuçları. Her ipucu en az iki yerde bulunabilir; kaçan bir zar hikâyeyi durdurmaz.
- `encounters`: karşılaşmalar. Her birinde dövüş dışı yollar (`otherWays`), önerilen kontroller (skill + DC, başarı ve başarısızlık sonucu) ve oyuncu sayısına göre yaratık sayıları (`count: [1, 2, 3, 4 oyuncu]`) vardır. `zones` ve grup başına `zone`, savaş haritasının parçalarını adlandırır ve grubun nerede başladığını söyler. Bir yaratık grubuna `levels` yazılırsa onunla yalnızca o seviyedeki grup karşılaşır; böylece aynı karşılaşma her seviyeye uyar (`when-the-bell-rings`). `again: true` yazılan karşılaşma kazanıldıktan sonra da yeniden oynanabilir; o arenanın kapıları böyledir. Gruplarına `team` numarası verilebilir: o zaman oyun her seferinde bir takımı, sırayla gönderir; aynı kapı art arda aynı düşmanları çıkarmaz. Art arda her galibiyette zorlaşır, yenilgiden sonra hafifler (`src/difficulty.ts` içindeki `growCreatures`): dosyadaki sayılar grubun iki galibiyetten sonra karşılaştığı sayılardır; `reserve` içindeki hafif yaratıklar iki basamak arasını doldurur. `told`, böyle bir dövüş başlarken, kazanılınca ve kaybedilince sunucunun aynen gösterdiği cümleleri tutar. `wins: 3` yazılan bayrağı, bunlardan üç farklısı kazanılınca oyunun kendisi kaydeder; kaybedilen dövüş sayılmaz.
- `clocks`: oyuncular oyalanırsa adım adım ne olacağı.
- `flags`: senaryo içinde gerçekleşince kaydedilecek gerçekler. Başka senaryolar bunlara bakmaz.
- `endings`: en az üç son. Hiçbiri "doğru" son değildir.
- `rewards`: XP, GP ve SRD eşyaları. `weapon-1` gibi birden çok düz parçadan yapılabilen bir magic item, hikâye belli birini kastediyorsa `base` alır (`longsword`); yazılmazsa eşya, onu alan karakterin zaten kullandığı türden olur. Türleri olan bir eşya türüyle yazılır (`ring-of-resistance` değil, `ring-of-resistance-fire`).
- `rewards[].follows`: ödülü kendiliğinden getiren şey; böylece hiçbir GM unutamaz. Bu `flags` kayıtlarından herhangi birinin düşülmesi ya da grubun bu `location`'a varmasıdır. Yalnızca bu tek başına `when` koşulunu karşılıyorsa yazılır. Koşulu daha fazlasını isteyen ödülde ("varıp ne olduğunu öğrendiğinde") `follows` bulunmaz; onu GM verir.
- `rests`: grubun dinlenebildiği yerler, `long` ya da `short`; `flag` yazılırsa o yer ancak bayrak kaydedilince güvenlidir. Boş bırakılırsa her yerde dinlenilir. `restAt` (`src/rests.ts`) kuralı okur, sunucu Short Rest ve Long Rest'ten önce ona sorar.
- `draws`: oyundan oyuna değişen magic item'lar. Sonraki bölüme bak.

## Her oyunda çekilen eşyalar

Çekiliş, aynı senaryonun her seferinde farklı oynanmasını sağlar. Bir oyuna gerekenden çok eşya listeler (`from`) ve grubun kaçını göreceğini söyler (`count`, oyuncu sayısına göre). Eşyanın `note` alanı onun bu hikâyede ne olduğudur: nerede, kimde, sahneye ne yapıyor, insanlar için değeri ne. GM'e yalnızca çekilen eşyaların notları gider.

- Senaryo başlarken `drawItems` (`src/draws.ts`) eşyaları bir kez seçer, sunucu seçimi oyunla birlikte saklar. Hiçbir eşya iki kez çekilmez; grupta zaten olan ya da kimsenin attune olamadığı eşyalar en sona kalır. `withDraws` senaryoyu, içinde yalnızca çekilen eşyalar kalmış hâliyle döndürür.
- Senaryonun geri kalanı eşyaların adını anmaz; onlardan hikâyedeki yerleriyle söz eder ("Toygar'ın elindeki emanet"), böylece listedeki her eşya oraya uyar.
- `rewards[].draws`, adı geçen çekilişlerin bütün eşyalarını o ödülle birlikte verir. Hiçbir ödülün anmadığı çekilişin eşyalarını (satılan, ödünç verilen) GM `give_items` ile verir.

## Bölgeler ve açık dünya

- `regions`: uzun senaryoda her yer tam bir bölgeye aittir. Bölgenin kendi seviye aralığı ve durumu vardır. GM notu yalnızca grubun bulunduğu bölgeyi ayrıntılı verir, ötekileri bir cümleyle; not bu yüzden kısa bir senaryonunkinden uzun olmaz.
- Dövüşler bulundukları bölgenin seviyelerine göre dengelenir. Farklıysa karşılaşmaya `levels` yazılır (`encounterLevels`).
- `rewards[].region`: ödül hangi bölgeye ait. Yazılmazsa her bölgede görünür.
- `openWorld`: GM'in yeni yer kurarken izleyeceği ilkeler, yer başına cevaplayacağı sorular (`steps`) ve seviyeye göre canavar paletleri. Yazılı yerler başlangıçtır.
- **Kayıt** (`src/chronicle.ts`): GM'in uydurduğu yerler, kişiler, gruplar ve açık konular `ChronicleEntry` olarak tutulur, yoksa sohbet geçmişi kısalınca unutulurlar. `recordEntry` ekler ya da günceller, `findPlace` yazılı ve uydurulmuş yerleri birlikte arar, `renderChronicle` GM'e verilecek metni üretir. `note` yalnız GM içindir; oyuncuların Günlük'te okuduğu tek satır `told` alanıdır.

## Yazım kuralları

Yazım rehberinin tamamı depoda değildir. Sayılabilen kuralları `src/prose.test.ts`, İngilizce metinde `src/translate.test.ts` denetler. GM'in oyun sırasındaki anlatımı için olan kısa sürüm `narrationCraft(language)` (`src/narration.ts`) içindedir ve senaryosuz oyunda da kullanılır.

Her karakterin `line` alanı, sesini gösteren tek bir örnek repliktir. Sır vermez; GM onu aynen okumaz, ritmini alır.

`appearance` yalnızca bakınca görüleni söyler: haritadaki yaratık kartı bu metni oyunculara gösterir. Cepte, zırhın içinde ya da kılığın altında duran şey, alışkanlıklar ve gerçek kimlik `secret` ya da `knows` alanına yazılır.

## Diller

Yapı (yerler, sayılar, canavarlar, XP) yalnızca Türkçe dosyada durur; İngilizce dosya düz bir `{ "yol": "metin" }` listesidir, örneğin `"npcs.zuhre.line": "..."`. Yollar şemadan çıkar: `src/translate.ts`, şemada `text` ile tanımlanmış her alanı çevrilecek sayar. Şemaya yeni bir metin alanı eklenince çeviri listesine kendiliğinden girer.

- Dil bütün kurulum için tektir ve sunucuda `GAME_LANGUAGE` ile seçilir. Buradaki işlevler dili parametre olarak alır; verilmezse Türkçedir: `loadScenario(id, 'en')`, `listScenarios('en')`, `suggestScenarios({ level, language: 'en' })`, `pregens('en')`, `renderWorldPrimer({ language: 'en' })`.
- Türkçe metni değiştirince İngilizcesini de değiştir. `src/translate.test.ts` eksik ve artık yolları, tutmayan sayıları, kalmış Türkçe harfleri ve uzun açılışları söyler; anlam değişikliğini göremez.
- İngilizcede kişi adları Türkçe harfsiz yazılır (Zühre: Zuhre), anlam taşıyan adlar çevrilir (Martıdere: Gullbrook). Kullanılan karşılıklar dosyalarda aranarak bulunur; aynı ad her senaryoda aynı karşılığı alır.

## Kullanım

```ts
import { listScenarios, suggestScenarios, loadScenario, renderGmBrief, resolveEncounter, renderWorldPrimer, PREGENS } from '@dnd/scenarios';

listScenarios();                       // oyunculara gösterilecek liste, sürprizsiz
suggestScenarios({ level: 4, completed: ['salt-and-seal'] }); // bu seviyede oynanabilecekler
const scenario = loadScenario('dying-light');

// GM istemi için metin: genel durum + grubun bulunduğu yer
renderGmBrief(scenario, { partySize: 3, level: 1, locationId: 'martidere' });
renderWorldPrimer();                   // dünya çerçevesi (oyuncular için { secrets: false })

// Kural motoruna verilecek yaratıklar
resolveEncounter(scenario, 'sisten-gelenler', { partySize: 3, level: 1 });
// { zones: [...], creatures: [{ monster: 'zombie', name: 'Boğulmuş', count: 3, zone: 1 }], rating: { xp, budget, difficulty } }

PREGENS;                               // { id, tagline, playstyle, build }[]
```

`renderGmBrief` çıktısı sırları içerir; oyunculara gösterilmez. Zorluk hesabı SRD 5.2.1'in karakter başına XP bütçesini kullanır (`difficulty.ts`). Bir dövüş grup için bütçeyi aşıyorsa GM özeti bunu söyler ve dövüş dışı yolları açık tutmasını ister.

## Oyuncu sayısı ve zorluk

Karşılaşmalar 2, 3 ve 4 oyuncuyla birbirine yakın zorlukta olsun diye ayarlanmıştır. İki şey bunu sağlar:

- **Yaratık sayıları** (`count`). XP bütçesi tek başına yetmez: tek başına duran güçlü bir yaratık turda bir kez davranır, dört karakter ise dört kez; kalabalık küçük yaratıklar da bütçenin gösterdiğinden serttir. Sayılar bu yüzden kural motorunda oynatılan dövüşlerle ayarlandı. Hedef, grubun toplam Hit Points değerinin `combat` türünde yaklaşık %35-60'ını, `hazard` türünde %25-50'sini, kaçınılması beklenen `social` dövüşlerde %45-75'ini yitirmesidir; açılış senaryosunun ilk dövüşleri daha yumuşaktır. Patronların yanına kalabalık grupta yardımcılar katılır.
- **GM notundaki kurallar** (`partyRollAdvice`; senaryosuz oyunda da kullanılır). Bir deneme tek zardır, yardım eden Advantage verir; birlikte yapılan işte herkes atar ve yarısı başarırsa olur; başarısız zarı başka bir karakter aynı yolla yineleyemez.

Tek oyunculu sayılar ayrı durur: güçlü yaratıklar tek karakter için ölümcüldür ve GM notu bunu söyler.

`partyBudget(levels)` farklı seviyeli karakterlerden oluşan bir grubun XP bütçesini verir (senaryosuz oyundaki dövüşler için).

## Yeni senaryo eklemek

1. `data/tr/scenarios/<id>.json` dosyasını yaz; `id` alanı dosya adıyla aynı olmalı.
2. `kinds` için iki ila dört tür seç. Her yere `SCENE_TAGS` içinden bir `scene` etiketi ver; yeni bir etiket gerekiyorsa önce `src/schema.ts` içine, görselini de `apps/web/src/assets/scenes` içine ekle.
3. `data/en/scenarios/<id>.json` içine İngilizcesini yaz.
4. Yaratığı olan her karşılaşma için `data/maps.json` içine bir satır yaz: `theme` haritanın genel zemini, `zones` ise `zones` ile aynı sırada her bölgenin varsa kendi zemini ve özellikleri (`high` yüksek, `slow` zorlu zemin, `water`, `chasm` uçurum, `trees`, `clutter` siper olan eşya, `hall` iki yanı duvar, `bridge` su ya da uçurum üstünde geçit, `pillars` sütunlar). Yer aydınlık değilse `light` ekle: `dim` loş yer içindir (gece, sis, tek lambalı oda; Lightly Obscured), `dark` ise hiç ışık olmayan yer içindir (kapalı mezar, ışıksız galeri). `dark` bir yerde Darkvision'ı ve ışığı olmayan kör dövüşür; bu yüzden oraya yalnızca karanlıkta gören yaratıklar konur (testte). Aydınlık yerde `light` yazılmaz. Dövüşün kendisi suyun içindeyse `underwater: true` ekle (testte: yalnızca `deep` zeminle); suyun üstündeki güverte ya da deniz dibindeki kuru kamara için yazma. Su altı kuralları dövüşü zorlaştırır, zorluğu bu kurallarla ölç. Stat block'unda lair'i olan bir canavarla (ejderhalar, Aboleth, Lich, Mummy Lord gibi) kendi evinde karşılaşılıyorsa `lair: true` ekle: orada bir fazla Legendary Resistance ve Legendary Action kullanır (testte: dövüşte böyle bir canavar olmalı). Kelimelerin listesi `src/maps.ts` içindedir.
5. `pnpm test` çalıştır. Yükleyici bilinmeyen anahtarları, olmayan yerlere giden çıkışları, SRD'de bulunmayan canavar ve eşya indekslerini, ulaşılamayan yerleri ve tek yerde bulunan ipuçlarını bildirir. Dövüş dengesi ve XP toplamı da test edilir.

Hikâyeler özgündür: yayımlanmış dünyaların yer, kişi ve olay adları kullanılmaz. Canavarların ve eşyaların tümü D&D 2024 SRD'sinden (SRD 5.2.1) gelir ve SRD indeksleriyle anılır; SRD'de olmayan bir indeks yazılırsa senaryo yüklenmez. Senaryolarda geçen her canavarın Türkçe açıklaması `@dnd/srd-data/tr/monsters.json` içindedir.
