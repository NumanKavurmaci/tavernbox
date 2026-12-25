# Tavernbox

[English](README.md) · **Türkçe**

Arkadaşlarla oynamak için web tabanlı bir DnD oyunu. Oyun yöneticisi (GM) bir yapay
zekâdır (varsayılanı Claude) ya da oyunculardan biridir; zarları ve kuralları ise sunucudaki
kural motoru işletir. Yapay zekâ oyun durumunu doğrudan değiştiremez, yalnızca kural
araçlarını çağırır ve sonucu anlatır.

Parçalar nasıl bir araya geliyor: [mimari](docs/tr/mimari.md) ve
[sistem diyagramı](docs/tr/sistem-diyagrami.png). Bütün belgeler: [docs](docs/README.md).

## Durum: 1.0.0 Alpha

İlan edilen ilk sürüm, 25 Aralık 2026. Bu sürüm için planlananların hepsi içinde, ama bazı bölümleri az
oynandı: [sürüm notları](docs/tr/surum-notlari.md).

Çalışanlar: zarlar ve kontroller, karakter yaratma ve seviye atlama (12 sınıf, 1-20. seviye),
kareli haritada savaş, dinlenme, 31 özgün senaryo, kayıtlar ve GM turları. Oyuncular
kullanıcı adı ve şifreyle girer, parti kurar ya da kodla bir partiye katılır. Oyun Türkçe ya da
İngilizce oynanabilir. Yapay zekânın yerine bir oyuncu GM koltuğuna geçebilir: hikâyeyi o anlatır,
aynı kural araçlarını kullanır ve düşmanları oynatır. Bu yenidir ve yapay zekâdan daha az
denendi. Mekânların ve canavarların çoğunun görseli var; karakterler ve eşyalar ikonla görünür.

## Oynamak için

Oyunu yalnız ev sahibi kurar. Arkadaşları davet linkini tarayıcıda açar, bir şey kurmaz. Ev
sahibinin bilgisayarında gerekenler:

| Program | Ne için | Nasıl kurulur |
| --- | --- | --- |
| [Node.js](https://nodejs.org/en/download) 22 ya da üstü | Oyunu ve paneli çalıştırır | Yoksa `Tavernbox.exe` ilk açılışta onayınla kurar |
| [Tailscale](https://tailscale.com/download) | Ev dışındaki arkadaşların için hep aynı kalan davet linki | Kendin kurar, ücretsiz bir hesapla giriş yaparsın |

Tailscale'i kurduktan sonra panelde "Sabit linke geç (Tailscale)" düğmesine bas ve açılan sayfada
Funnel'a bir kez izin ver. Yalnız bu bilgisayarda oynayacaksan Tailscale gerekmez. Tailscale
olmadan da davet edebilirsin, ama o zaman link her açılışta değişir ve açılması dakikalar
sürebilir. Ayrıntı: [Ev dışından oynamak](#ev-dışından-oynamak).

`Tavernbox.exe` dosyasına çift tıkla. Açılan panel (`apps/host`) oyunun parçalarını kurar,
masayı açar, Game Master'ı bağlar, arkadaşların için davet linki hazırlar, kayıtları
yedekler ve istenirse Neon'a taşır. Panel yalnızca bu bilgisayardan açılır
(http://127.0.0.1:8786); masa kapalıyken beş dakika kullanılmazsa kendini kapatır.
Panelin metinleri Türkçe yazılır, İngilizceleri `apps/host/page/en.json` içindedir; oyunun
dili `.env` içindeki `GAME_LANGUAGE` satırıdır.
Programın kaynağı `apps/host/launcher` klasöründedir; `node apps/host/src/main.mjs` aynı işi
komut satırından yapar. Aşağıdaki bölümler geliştirmek içindir.

## Geliştirmek için kurulum

Gerekenler:

- Node.js 22 ya da üstü ve pnpm 10 (`corepack enable` ya da `npm install -g pnpm`).
- GM için bu bilgisayarda kurulu ve giriş yapılmış Claude Code. Windows'ta
  PowerShell'de `irm https://claude.ai/install.ps1 | iex` ile kur, yeni bir PowerShell
  penceresinde `claude` yazıp girişi tarayıcıda tamamla. `claude` bulunamazsa
  `%USERPROFILE%\.local\bin` klasörü kullanıcı PATH'inde değildir; ekle ya da
  `& "$env:USERPROFILE\.local\bin\claude.exe"` ile çalıştır.

```
pnpm install
pnpm test        # kural motoru, SRD verisi ve sunucu testleri
pnpm gm:smoke    # seçili yapay zekâ ile tek bir GM turu dener; süreyi ve kullanımı yazar
pnpm dev         # sunucu (8787) ve arayüz (5173) birlikte
```

Sonra tarayıcıda http://localhost:5173 adresini aç.

Diğer komutlar:

| Komut | Ne yapar |
| --- | --- |
| `pnpm dev:server`, `pnpm dev:web` | Yalnızca sunucuyu ya da arayüzü başlatır |
| `pnpm build` | Arayüzü `apps/web/dist` içine derler |
| `pnpm start` | Sunucuyu başlatır; `apps/web/dist` varsa arayüzü de 8787'den sunar |
| `pnpm user:password <ad>` | Şifresini unutan oyuncuya yeni şifre verir |
| `pnpm typecheck` | Bütün paketlerde tip denetimi |

Ayarlar için `.env.example` dosyasını `.env` adıyla kopyala. Varsayılanlarla da çalışır.

### Dallar ve sürümler

- `main` yalnız yayımlanmış sürümleri tutar. Ona doğrudan push yapılmaz.
- Geliştirme doğrudan `development` dalına gider.
- Yeni sürüm için bütün `package.json` dosyalarında `version` yükseltilir, sürüm iki dilde
  [sürüm notlarına](docs/tr/surum-notlari.md) eklenir, bilgisayarda `pnpm typecheck`, `pnpm build` ve `pnpm test`
  çalıştırılır ve `development` bir pull request ile `main`'e birleştirilir. Sonra o commit etiketlenir, örneğin
  `v1.0.0-alpha`.
- CI yoktur: testler dakikalar sürer, bu yüzden pull request'ten önce elle çalıştırılır.

## Klasör yapısı

| Klasör | İçerik |
| --- | --- |
| `packages/rules-engine` | Zar, kontroller, karakterler, savaş, büyüler, dinlenme. Saf TypeScript, dışa bağımlılığı yok |
| `packages/srd-data` | SRD 5.2.1 verisi (JSON) ve okuma işlevleri. Kaynak ve lisans: [NOTICE.tr.md](packages/srd-data/NOTICE.tr.md) |
| `packages/shared` | Tarayıcı ile sunucu arasındaki mesajların ve oyun olaylarının şemaları |
| `packages/scenarios` | Özgün senaryolar ve hazır karakterler. Ayrıntı: [senaryolar](docs/tr/senaryolar.md) |
| `apps/server` | Fastify sunucusu, WebSocket, kullanıcılar ve kayıtlar (SQLite ya da Postgres), GM bağlantısı |
| `apps/web` | React arayüzü. Ayrıntı: [arayüz](docs/tr/arayuz.md) |
| `apps/host` | Kurulum paneli. Bağımlılığı yoktur, çünkü `pnpm install` çalışmadan önce açılır |

## Kullanıcılar ve kayıtlar

Her parti ayrı bir kayıttır: üyeleri, karakterleri, hikâyesi, senaryosu ve varsa süren
savaşı saklanır. Parti masaya döndüğünde oyun kaldığı yerden sürer.

- Karakter onu yaratan oyuncunundur ve aynı anda bir partide olabilir. Partiden çıkarılan
  karakter oyuncunun listesinde kalır, başka bir partiye eklenebilir.
- Sahibi bağlı değilken bir karakteri başka bir oyuncu oynayabilir; seviye atlatamaz ve
  partiden çıkaramaz.
- Her partinin masası kendi adresindedir: `/games/<masa-adı>`. Partiyi kuran, adresi ve
  masanın kayıt kodunu "Partilerim" ekranında değiştirebilir.
- Ev sahibinin kendi adresinde (panelin açtığı geçici adres ya da yalnızca onun olan site)
  linki olan herkes kayıt kodu olmadan kaydolur: `/games/numans-game` doğrudan o masaya
  oturtur, sitenin ana sayfasından giren boş yeri olan masalardan birini seçer.
- Birden çok ev sahibinin paylaştığı ortak sitede davet linki masanın kodunu taşır:
  `/games/numans-game?signup-code=1234`. Kod yalnızca kendi masasında geçer.
- Masada en çok 4 oyuncu olur; GM bir oyuncuysa bir kişi daha oturur. İlk hesap hep sunucunun çalıştığı bilgisayardan açılır.
- Şifresini unutan oyuncuya yeni şifre: `pnpm user:password <kullanıcı adı>`.

Kayıtlar `data/dnd.db` dosyasındadır (SQLite). Yedek almak için sunucuyu kapatıp dosyayı
kopyala. Kullanıcılardan önceki `data/game.db` ilk açılışta "Eski masa" adlı partiye
kopyalanır ve ilk kaydolan kullanıcıya verilir; o dosyaya hiç yazılmaz.

Veritabanı ileride Neon gibi barındırılan bir Postgres'e taşınabilir: `.env` içinde
`DATABASE_URL` ayarlanınca sunucu aynı tabloları orada kurar ve orayı kullanır. Eldeki
kayıtlar yalnızca bu ayarla taşınmaz.

## GM'i oynatan yapay zekâ

GM'i altı yoldan biri oynatır. Seçim `.env` içindeki `GM_PROVIDER` ile yapılır; anahtar
da aynı dosyaya yazılır. Ayarı değiştirince sunucuyu yeniden başlat.

| `GM_PROVIDER` | Ne kullanır | Anahtar | Varsayılan model |
| --- | --- | --- | --- |
| `claude` (varsayılan) | Claude Agent SDK, bu bilgisayardaki Claude Code girişi | gerekmez | `claude-sonnet-5-6` |
| `claude-api` | Claude API | `ANTHROPIC_API_KEY` | `claude-sonnet-5-6` |
| `openai` | OpenAI Responses API | `OPENAI_API_KEY` | `gpt-6.2-sol` |
| `gemini` | Google Interactions API | `GEMINI_API_KEY` | `gemini-3.8-flash` |
| `grok` | xAI Responses API | `XAI_API_KEY` | `grok-4.7` |
| `local` | Bu bilgisayardaki model, LM Studio ile | gerekmez | LM Studio'da yüklü olan |

`GM_PROVIDER` boşken `ANTHROPIC_API_KEY` doluysa `claude-api` seçilir. Model `GM_MODEL`,
düşünme düzeyi `GM_EFFORT` ile değişir. Hepsi aynı istemi ve aynı oyun araçlarını alır;
zarlar ve kurallar her seçimde kural motorundadır. Seçimi `pnpm gm:smoke` ile dene:
tek bir tur oynatır, süreyi, token'ı ve yaklaşık ücreti yazar. Modellerin karşılaştırması:
[GM model testleri](docs/tr/gm-model-testleri.md).

`claude` seçeneğinde GM oturumu yalnızca oyunun kendi araçlarını (`mcp__game__*`) görür.
Agent SDK, kilitlenmezse claude.ai hesabına bağlı bağlayıcıları (Gmail, Drive vb.) da
yükler; `apps/server/src/gm/backends/claude-sdk.ts` içindeki kilitler bunu engeller ve
`pnpm gm:smoke` her çalıştığında araç listesini denetler.

### Yerel yapay zekâ (LM Studio)

GM'i kendi bilgisayarındaki bir modele oynatabilirsin. Ücretsizdir ve internet istemez;
anlatımın kalitesi ve hızı modele ve ekran kartına bağlıdır.

1. LM Studio'da araç kullanabilen (tool use) bir model indir.
2. Modeli bağlam uzunluğu (context length) 28.672 olacak şekilde yükle, GPU Offload'u en yükseğe al. Küçük bağlam
   oyuna yetmez: 16.384'ün altında tur başlamaz ve hata ne yapılacağını söyler.
3. Developer sekmesinden sunucuyu başlat. Adres `http://127.0.0.1:1234` olmalı.
4. `.env` içine `GM_PROVIDER=local` yaz (ya da panelden "Yerel yapay zekâ"yı seç) ve
   `GM_MODEL` satırı varsa sil. `pnpm gm:smoke` ile dene.

`GM_MODEL` boşken yüklü olan model oynatır. Adını yazarsan ve model yüklü değilse oyun onu
LM Studio'ya kendisi yükletir. Sunucu başka bir adresteyse `LOCAL_AI_URL`, anahtar istiyorsa
`LOCAL_AI_KEY` ekle. Aynı API'yi konuşan başka sunucular (Ollama, llama.cpp) da bağlanabilir;
onlarda bağlam uzunluğunu oyun denetleyemez, kendin ayarla. Önerdiğimiz model ve ayarlar,
hızlı kurulum ve yavaşlayınca ne yapılacağı: [yerel model ayarları](docs/tr/yerel-model-ayarlari.md).

### Gerçek GM ile QA testi

`pnpm gm:qa`, gerçek GM'e hazır sahneler oynatır ve dövüşleri, zarları ve ödülleri kural
motoruna bırakıp bırakmadığını denetler. Claude API anahtarını (`ANTHROPIC_API_KEY`)
kullanır ve **her çalıştırması ücretlidir**; bu yüzden `pnpm test` içinde değildir. GM
modeli değişince ya da GM'in istemi veya araçları büyük ölçüde değişince çalıştır.

```
pnpm gm:qa --list                               # sahneler; ücretsiz
pnpm gm:qa                                      # hepsi; başlamadan önce sorar
pnpm gm:qa --case kacis --case tuzak --repeat 3 # seçilen sahneler, üçer kez
pnpm gm:qa --effort low --effort medium         # aynı model, iki düşünme düzeyi yan yana
pnpm gm:qa --model claude-sonnet-5-6 --model claude-opus-5-6 --budget 4   # iki model yan yana
```

`--provider` ile başka bir GM oynatılır: `openai`, `gemini`, `grok` ya da `local`. Anlatımı
yine Claude API okur ve o ücretlidir; yerel modelle tamamen ücretsiz çalıştırmak için:

```
pnpm gm:qa --provider local --no-judge
```

Sonunda her model için bir maliyet tablosu çıkar: geçen sahne sayısı, GM turu başına ve
geçen sahne başına ücret, tur başına model çağrısı, çıktı token'ı ve süre. Ücretler sistem
istemi önbellekteymiş gibi hesaplanır; böylece farklı günlerin sonuçları karşılaştırılabilir.

Harcama `--budget` sınırına (varsayılan 2 dolar) gelince yeni çağrı yapılmaz. Kural
denetimleri kodla yapılır; anlatımın motorun sonuçlarına uyup uymadığını ikinci bir model
(`claude-opus-5-6`) okur, `--no-judge` bunu kapatır. Rapor `data/gm-qa/` klasörüne yazılır
ve önceki çalıştırmaya göre değişen sahneleri de gösterir. Yapay zekâ her seferinde aynı
yanıtı vermez: kalan bir sahneyi `--repeat 3` ile yeniden dene. Sahneler
`apps/server/src/qa/cases.ts` içindedir; onları sınayan ücretsiz testler `pnpm test` ile koşar.

## Ev dışından oynamak

Paneldeki "Davet et" düğmesi bir Cloudflare Quick Tunnel açar ve her masanın davet linkini
gösterir. Hesap ya da modem ayarı gerekmez; program ilk seferde GitHub'dan indirilir ve
SHA-256 özeti denetlenir. Oyunun arayüzünü de sunucu verdiği için başka bir şey gerekmez.
Tünelin adresi her açılışta değişir. Cloudflare yeni adresi bazen dakikalarca, seyrek olarak yarım
saate kadar yayımlamaz; panel linki ancak dışarıdan çalıştığını görünce verir. Olanların kaydı
`data/gunluk/tunel.log` dosyasındadır.

Beklemeden ve hep aynı adresle oynamak için paneldeki "Sabit linke geç (Tailscale)" düğmesi
[Tailscale Funnel](https://tailscale.com/kb/1223/funnel) kullanır. Yalnız ev sahibi Tailscale'i kurup
ücretsiz bir hesapla giriş yapar ve açılan sayfada Funnel'a bir kez izin verir; arkadaşları bir şey
kurmaz. Funnel yalnız davet açıkken çalışır.

Adresin hep aynı kalması için arayüz ayrıca Vercel'de durabilir (henüz yayımlanmadı):

1. Vercel'de Root Directory `apps/web`, Framework Preset Vite, ortam değişkeni `VITE_DIRECTORY=1`.
2. Projeye Upstash Redis ekle (`KV_REST_API_URL`, `KV_REST_API_TOKEN`). `apps/web/api/where`
   rehberi burada yalnızca masa adını ve sunucunun o anki adresini tutar.
3. Panelde "Sabit davet adresi"ne sitenin adresini yaz. Panel her açılışta rehbere yeni
   adresi bildirir; `site/games/numans-game` hep o an açık olan masaya gider. Bir masa adı
   onu ilk kullanan bilgisayarındır (`data/masa-anahtari.txt`). Site yalnızca seninse aynı
   yerde "Site yalnızca benim"i işaretle; davetler kod istemez.

**Uyarı:** Davet linkini bilen herkes o masaya oturup GM'i oynatabilir ve Claude kullanımını
harcayabilir. Linki yalnızca oynayacağın kişilere ver.

## Lisanslar ve içerik

- **Kod ve senaryolar** [MIT lisansıyla](LICENSE) açıktır. Bu lisans, aşağıda sayılan başkalarına ait
  içeriği kapsamaz.
- **Kural verisi.** Oyun, Wizards of the Coast LLC'nin System Reference Document 5.2.1 ("SRD 5.2.1")
  belgesinden içerik kullanır (https://www.dndbeyond.com/srd). SRD 5.2.1,
  [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/legalcode.tr) ile
  lisanslıdır. Bazı subclass, büyü, feat ve background'lar SRD'nin parçası değildir ve bu lisansın
  kapsamına girmez; listesi [kural verisinin kaynağı](packages/srd-data/NOTICE.tr.md) belgesindedir.
- **Görseller, ikonlar ve sesler** çizerlerinin ve yapımcılarının lisansıyla kalır. Listeleri
  [arayüzdeki içeriğin kaynağı](apps/web/NOTICE.tr.md) belgesinde, canavarlarınki
  [CREDITS.md](apps/web/src/assets/creatures/CREDITS.md) dosyasındadır.

Tavernbox resmî bir ürün değildir; Wizards of the Coast tarafından yapılmadı ve onaylanmadı.
Dungeons & Dragons ve D&D, Wizards of the Coast LLC'nin markalarıdır.
