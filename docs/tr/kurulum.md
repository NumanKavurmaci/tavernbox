# Kurulum ve ayarlar

[English](../en/setup.md) · **Türkçe**

[README](README.md) belgesinin ayrıntıları: yapay zekâ seçimi, davet linkleri, kayıtlar ve geliştirme.

## GM'i oynatan yapay zekâ

Bu bölüm GM'i yapay zekâ olan masalar içindir; GM bir oyuncuysa buradakilerin hiçbiri gerekmez.

GM'i altı yoldan biri oynatır ve hiçbiri zorunlu değildir. Seçim panelden ya da
`.env` içindeki `GM_PROVIDER` ile yapılır; anahtar da aynı dosyaya yazılır. Ayarı değiştirince sunucuyu yeniden başlat.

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
[Hangi modeli seçmeli](#hangi-modeli-seçmeli).

`claude` seçeneğinde GM oturumu yalnızca oyunun kendi araçlarını (`mcp__game__*`) görür.
Agent SDK, kilitlenmezse claude.ai hesabına bağlı bağlayıcıları (Gmail, Drive vb.) da
yükler; `apps/server/src/gm/backends/claude-sdk.ts` içindeki kilitler bunu engeller ve
`pnpm gm:smoke` her çalıştığında araç listesini denetler.

### Hangi modeli seçmeli

Aralık 2026'da oynattığımızda gördüklerimiz (uzun bir oyunun 100 turu; ücret tahmindir):

| Model | 100 tur | Bilmen gereken |
| --- | --- | --- |
| **Claude Sonnet 5.6**, `medium` (önerilen) | 1,38 $ | En güveniliri, anlatımı en iyisi |
| **DeepSeek V4.1 Flash**, Inferaft üzerinden | 0,08 $ | Turlar daha yavaş; bazen olmayan bir şeyi olmuş gibi anlatıyor |
| **Gemma 4 26B**, kendi bilgisayarında | 0 $ | 16 GB'lık ekran kartı ister, anlatımı daha sade: [yerel model ayarları](yerel-model-ayarlari.md) |
| **Gemini 3.8 Flash**, ücretsiz anahtarla | 0 $ | Önermiyoruz: çok yavaş ve ücretsiz sınırı bir akşama yetmiyor |

ChatGPT ve Grok denenmedi. Başka bir modeli önce `pnpm gm:qa` ile sına (aşağıda).

DeepSeek'in kendi seçeneği yoktur; yerel seçeneği kullanır, bu yüzden oyun ücretini 0 $ gösterir:

```
GM_PROVIDER=local
GM_MODEL=deepseek-v4.1-flash
LOCAL_AI_URL=https://inferaft.com/v1
LOCAL_AI_KEY=anahtarın
```

**Gizlilik.** Yerel model dışında, yazdıkların ve hikâyenin kaydı sağlayıcıya gider. Ücretsiz Gemini
anahtarında Google metinleri ürünlerini geliştirmek için kullanabilir ve insanlar okuyabilir;
[şartları](https://ai.google.dev/gemini-api/terms) 18 yaş altına yönelik uygulamaları da yasaklar. Inferaft
aracı bir şirkettir; metinlerin eğitimde kullanılıp kullanılmadığını belirtmiyor
([gizlilik sayfası](https://inferaft.com/privacy)).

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
hızlı kurulum ve yavaşlayınca ne yapılacağı: [yerel model ayarları](yerel-model-ayarlari.md).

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
`data/logs/tunnel.log` dosyasındadır.

Tailscale zorunlu değildir. Cloudflare linki açılmazsa ya da çok bekletirse veya hep aynı adresle oynamak
istersen paneldeki "Sabit linke geç (Tailscale)" düğmesi
[Tailscale Funnel](https://tailscale.com/kb/1223/funnel) kullanır. Yalnız ev sahibi Tailscale'i kurup
ücretsiz bir hesapla giriş yapar ve açılan sayfada Funnel'a bir kez izin verir; arkadaşları bir şey
kurmaz. Funnel yalnız davet açıkken çalışır.

Adresin hep aynı kalması için arayüz ayrıca Vercel'de durabilir (henüz yayımlanmadı):

1. Vercel'de Root Directory `apps/web`, Framework Preset Vite, ortam değişkeni `VITE_DIRECTORY=1`.
2. Projeye Upstash Redis ekle (`KV_REST_API_URL`, `KV_REST_API_TOKEN`). `apps/web/api/where`
   rehberi burada yalnızca masa adını ve sunucunun o anki adresini tutar.
3. Panelde "Sabit davet adresi"ne sitenin adresini yaz. Panel her açılışta rehbere yeni
   adresi bildirir; `site/games/numans-game` hep o an açık olan masaya gider. Bir masa adı
   onu ilk kullanan bilgisayarındır (`data/table-key.txt`). Site yalnızca seninse aynı
   yerde "Site yalnızca benim"i işaretle; davetler kod istemez.

**Uyarı:** Davet linkini bilen herkes o masaya oturabilir ve GM yapay zekâysa aboneliğini ya da
API kredini harcayabilir. Linki yalnızca oynayacağın kişilere ver.

## Kullanıcılar ve kayıtlar

Her parti ayrı bir kayıttır: üyeleri, karakterleri, hikâyesi, senaryosu ve varsa süren
savaşı saklanır. Parti masaya döndüğünde oyun kaldığı yerden sürer.

- Karakter onu yaratan oyuncunundur ve aynı anda bir partide olabilir. Partiden çıkarılan
  karakter oyuncunun listesinde kalır, başka bir partiye eklenebilir.
- Sahibi bağlı değilken bir karakteri başka bir oyuncu oynayabilir; seviye atlatamaz ve
  partiden çıkaramaz.
- Oyuncu "Partilerim" ekranında partiden ayrılabilir; partiyi kuran da oradan oyuncu çıkarabilir. Karakter oyuncusuyla
  gider; savaş varsa savaş bitene kadar kalır ve o sırada başka bir oyuncu oynayabilir. "Ayrılan oyuncunun karakteri"
  masa ayarıyla karakter masada kalıp öbürlerine bırakılabilir ya da her seferinde sorulur. Çıkarılan oyuncu, yeniden
  izin verilene kadar davet linkiyle geri dönemez. Partiyi kuran ayrılamaz, yalnızca masayı silebilir.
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

Yeni bir sürüm kayıtları ilk açışında onları `data/backups` içine kopyalar
(`table-<zaman>-before-update.db`); panel bu kopyayı **Yedekler** altında gösterir. *Daha yeni* bir sürümün yazdığı
kayıtlar açılmaz ve değiştirilmez: önce oyun güncellenir.

## Bir şey ters giderse

- Yapay zekâ yanıt vermezse masa nedenini bir cümleyle okur; panel de ev sahibine ne yapacağını ve sağlayıcının ne dediğini
  söyler: kabul edilmeyen anahtar, biten bakiye, dolan kullanım sınırı, kopan bağlantı.
- Bir ekran bozulursa oyuncu yenilenebilen bir sayfa ve kopyalanacak hatayı görür. Hata ev sahibinin bilgisayarındaki masa
  günlüğüne de yazılır.
- Günlükler `data/logs` klasöründedir: `table.log` (oyun sunucusu), `panel.log` ve `tunnel.log`. Yenisi başlarken sonuncusu
  bittiği zamanın adıyla kenara konur; her birinden önceki on tanesi saklanır.
- Paneldeki **Sorun bildir** `data/reports` içine tek bir dosya yazar: sürüm, sistem, ayarlar ve günlüklerin sonu. Anahtarların,
  şifrelerin, adreslerin ve kodların değeri çıkarılır. Dosyaya göz at, sonra onu
  [hata bildirim formuna](https://github.com/NumanKavurmaci/tavernbox/issues/new?template=bug_report.yml) sürükle; form
  herkese açıktır.
- Panel açılırken ve günde iki kez GitHub'dan sürüm listesini sorar, yenisi varsa söyler. Kendiliğinden bir şey indirmez.
  `.env` içinde `UPDATE_CHECK=off` bunu kapatır.

## Oyuncular için paket

`apps/host/package/build.mjs`, oyuncuların indireceği kopyayı 64 bit Windows 10 ve sonrası için hazırlar: bir kurulum
programı (`Tavernbox-Setup-<sürüm>.exe`) ve bir ZIP. İkisinde de Node.js, kütüphaneler ve derlenmiş arayüz vardır; ilk
açılışta bir şey indirilmez. Kurulum programı yönetici izni istemez, oyunu
`%LOCALAPPDATA%\Programs\Tavernbox` klasörüne koyar; güncellerken ve kaldırırken kayıtlara (`data`) ve ayarlara (`.env`) dokunmaz.

```
pnpm install
pnpm build
node apps/host/package/build.mjs     # data/package klasörüne yazar; NSIS gerekir (nsis.sourceforge.io)
```

`apps/host/launcher/Tavernbox.cs` değiştiyse önce `Tavernbox.exe` derlenir; komut o dosyanın başındadır. Dosyalar
imzasızdır, bu yüzden Windows indirilen kopyada uyarır.

Pakette `claude`, yani Claude aboneliğiyle giriş dışında bütün GM seçenekleri vardır: Anthropic, başkaları için yapılan
programlarda buna [izin vermiyor](https://code.claude.com/docs/en/legal-and-compliance). API anahtarıyla Claude çalışır.

## Geliştirmek için kurulum

Gerekenler:

- Node.js 22 ya da üstü ve pnpm 10 (`corepack enable` ya da `npm install -g pnpm`).
- Yalnız GM yapay zekâ olacaksa: [altı seçenekten](#gmi-oynatan-yapay-zekâ) biri. Bir API anahtarı ya da
  yerel bir model yeter; Claude Code yalnız `claude` seçeneği için gerekir. Onu kullanacaksan Windows'ta
  Claude Code'u PowerShell'de `irm https://claude.ai/install.ps1 | iex` ile kur, yeni bir PowerShell
  penceresinde `claude` yazıp girişi tarayıcıda tamamla. `claude` bulunamazsa
  `%USERPROFILE%\.local\bin` klasörü kullanıcı PATH'inde değildir; ekle ya da
  `& "$env:USERPROFILE\.local\bin\claude.exe"` ile çalıştır.

```
pnpm install
pnpm test        # kural motoru, SRD verisi ve sunucu testleri
pnpm verify      # bir sürümün geçmesi gereken her şey: lint, tipler, derleme, testler, tarayıcı testleri (yaklaşık 15 dakika)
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
| `pnpm save:sample` | Bu sürümün yazdığı kayıtların bir örneğini testler için üretir (aşağıda) |
| `pnpm typecheck` | Bütün paketlerde tip denetimi |
| `pnpm lint` | `apps/web/src` içinde React hook kurallarını ESLint ile denetler |
| `pnpm test:browser` | Gerçek bir tarayıcıdaki testler, `pnpm build` sonrası. Playwright ister: `npm install -g playwright`, sonra `npx playwright install chromium`. `QA_BROWSER` ortam değişkeni `firefox` ya da `webkit` (Safari'nin ve her iPhone'un motoru) olursa testler orada koşar |

`Tavernbox.exe` programının kaynağı `apps/host/launcher` klasöründedir; `node apps/host/src/main.mjs` aynı işi
komut satırından yapar. Panel (http://127.0.0.1:8786) yalnızca bu bilgisayardan açılır ve masa kapalıyken beş
dakika kullanılmazsa kendini kapatır. Kayıtları da yedekler, istenirse Neon'a taşır. Metinleri Türkçe yazılır,
İngilizceleri `apps/host/page/en.json` içindedir.

Ayarlar için `.env.example` dosyasını `.env` adıyla kopyala. Varsayılanlarla da çalışır.

### Dallar ve sürümler

- `main` yalnız yayımlanmış sürümleri tutar. Ona doğrudan push yapılmaz.
- Geliştirme doğrudan `development` dalına gider.
- Yeni sürüm için bütün `package.json` dosyalarında `version` yükseltilir, sürüm iki dilde
  [sürüm notlarına](surum-notlari.md) eklenir ve `development`, bütün denetimleri yeşil olunca bir pull request
  ile `main`'e birleştirilir. Sonra o commit etiketlenir, örneğin `v1.0.0-alpha`.
- Kodu GitHub kendisi denetler (`.github/workflows`). `development` dalına her push'ta lint, tipler ve derleme
  çalışır, yaklaşık bir dakika sürer. `main`'e açılan pull request'te bütün testler ve Chromium, Firefox ve
  WebKit'teki tarayıcı testleri de yan yana çalışır. Aynısı Actions sayfasından elle başlatılabilir ya da
  bilgisayarda `pnpm verify` ile çalıştırılabilir.

### Kaydedilen bir şeyi değiştirmek

Kayıtlar biçimlerinin numarasını taşır. Eski kayıtlarda bulunmayan isteğe bağlı bir alan için bir şey gerekmez. Kayıtlı
bir alanın adı, yeri ya da anlamı, ya da bir tablo değişiyorsa `apps/server/src/save-format.ts` içindeki `SAVE_STEPS`
listesine bir adım eklenir: sunucu eski kaydı açarken eksik adımlardan geçirir; her adım ya bütünüyle yazılır ya hiç.
Sonra `pnpm save:sample` çalıştırılır ve `apps/server/src/testing/saves` içine yazdığı dosya commit edilir. Oyun yeni bir
şey kaydediyorsa sürüm çıkarken de çalıştırılır. `old-saves.test.ts` 1.0.0 Alpha'dan beri bütün örnekleri açar ve oradan
oynamayı sürdürür; eski sürümlerin örnekleri değiştirilmez.

## Klasör yapısı

| Klasör | İçerik |
| --- | --- |
| `packages/rules-engine` | Zar, kontroller, karakterler, savaş, büyüler, dinlenme. Saf TypeScript, dışa bağımlılığı yok |
| `packages/srd-data` | SRD 5.2.1 verisi (JSON) ve okuma işlevleri. Kaynak ve lisans: [Kural verisinin kaynağı](kural-verisi-kaynagi.md) |
| `packages/shared` | Tarayıcı ile sunucu arasındaki mesajların ve oyun olaylarının şemaları |
| `packages/scenarios` | Özgün senaryolar ve hazır karakterler. Ayrıntı: [senaryolar](senaryolar.md) |
| `apps/server` | Fastify sunucusu, WebSocket, kullanıcılar ve kayıtlar (SQLite ya da Postgres), GM bağlantısı |
| `apps/web` | React arayüzü. Ayrıntı: [arayüz](arayuz.md) |
| `apps/host` | Kurulum paneli. Bağımlılığı yoktur, çünkü `pnpm install` çalışmadan önce açılır |
