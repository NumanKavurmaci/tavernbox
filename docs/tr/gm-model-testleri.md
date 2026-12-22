# GM'i hangi yapay zekâ oynatsın? Test sonuçları

[English](../en/gm-model-tests.md) · **Türkçe**

Tavernbox'ta zarları ve kuralları oyunun kendi kural motoru yönetir. Hikâyeyi anlatan ve doğru
anda doğru kuralı çağıran Game Master (GM) ise bir yapay zekâdır ve hangisi olacağını sen
seçersin. Bu belge, 22 Aralık 2026'da yaptığımız testlerin sonuçlarını ve seçim için
bilmen gerekenleri anlatır.

## Kısa sonuç

| Seçenek | Kime uygun | Bilmen gereken |
| --- | --- | --- |
| **Claude Sonnet 5.6**, `medium` (önerilen) | En düzgün oyunu isteyenlere | Anlatımı da denetlenen tek seçenek, denediklerimizin en güveniliri. Uzun oyunda 100 tur yaklaşık 1,38 $ |
| **DeepSeek V4.1 Flash** (Inferaft üzerinden) | Çok ucuza oynamak isteyenlere | Yaklaşık 18 kat ucuz. Turlar daha yavaş; bazen olmayan bir şeyi olmuş gibi anlatıyor |
| **Gemini 3.8 Flash**, ücretsiz anahtarla | Önermiyoruz | Google'ın yoğunluğu yüzünden test yürümedi: 4 sahneden yalnız 1'i bitti, o da 171 saniye sürdü |
| **Gemma 4 26B**, kendi bilgisayarında | Ücretsiz ve internetsiz GM isteyenlere, deneme olarak | Oyuna yerel modeller için özel destek ekledikten sonra 10 sahnenin 10'unu geçti, tur yaklaşık 3 saniye. 16 GB'lık ekran kartı ister; Türkçesi Sonnet'ten zayıf, uzun oyunda denenmedi |

ChatGPT ve Grok da seçilebilir, ama bu testlerde oynatılmadılar. Onlar için aşağıda yalnız maliyet
tahmini var. Gemini'yi ücretli anahtarla denemedik.

## Nasıl test ettik

`pnpm gm:qa` komutu gerçek GM'e hazır sahneler oynatır: savaş başlatma, pusu, teslim olan
düşman, kaçış, tuzak, ganimet, dinlenme, zar hilesi yapan oyuncu gibi. Her sahnede iki şeye
bakılır:

1. **Kural denetimi (kod).** GM doğru aracı çağırdı mı, zarı ve hasarı motora bıraktı mı, ödülü iki
   kez verdi mi?
2. **Anlatım denetimi (ikinci bir yapay zekâ).** Anlatım, motorun verdiği sonuca uyuyor mu,
   Türkçesi düzgün mü? Bunu Claude Opus 5.6 okur ve ücretlidir.

DeepSeek, Gemini ve Gemma testlerinde ikinci denetim kapalıydı. DeepSeek'in 20 anlatımı sonradan ayrıca
okundu; bulunan hatalar aşağıda.

## Sonuçlar

| Model | Geçen sahne | Ortalama tur | Ortanca tur | En uzun tur | GM turu başına ücret |
| --- | --- | --- | --- | --- | --- |
| Claude Sonnet 5.6, `medium` | 19/20 | 6,8 sn | 6,2 sn | 12,8 sn | 0,0139 $ |
| Claude Sonnet 5.6, `low` | 19/20 | 6,1 sn | 5,4 sn | 12,8 sn | 0,0127 $ |
| DeepSeek V4.1 Flash, `medium` | 20/20 (yalnız kural denetimi) | 17,2 sn | 13,9 sn | 51,5 sn | ~0,0007 $ (liste fiyatı) |
| Gemini 3.8 Flash, ücretsiz anahtar | 1 sahne bitti ve geçti (test durduruldu) | 171 sn (tek tur) | ölçülemedi | ölçülemedi | 0 $ (ücretsiz katman) |
| Gemma 4 26B A4B, yerel, ilk hâl | 4/8 (test yarıda durduruldu) | ölçülmedi | ölçülmedi | ölçülmedi | 0 $ |
| Gemma 4 26B A4B, yerel, son hâl | 10/10 (yalnız kural denetimi, 10 sahne) | 3,4 sn | 3,3 sn | 7,5 sn | 0 $ |

DeepSeek'in 20/20'si, Sonnet'in 19/20'sinden iyi olduğu anlamına **gelmez**. Sonnet iki denetimden,
DeepSeek yalnız birinden geçti.

### Claude Sonnet 5.6

- 13 sahnelik ilk testte 10 sahne geçti. Kalanlardan biri testin kendi hatasıydı. GM'in
  gerçek hataları şunlardı: iki haydutluk sahneye iki güçlü düşman daha ekledi, motorun uygulamadığı
  Poisoned durumunu ilan etti ve düşmanın kesin canını söyledi.
- GM'e verilen talimatları düzelttik. 20 sahnelik testte bu üç hata tekrarlanmadı.
- O testte kalan tek sahnede GM, yenilen partinin altınlarını düşmana aldırdı. Bunu
  sonradan kabul edilebilir saydık ve ölçütü gevşettik.
- Düşünme düzeyini `low` yapmak yalnız %9 kadar tasarruf sağladı. Anlatım belirgin kötüleşmedi,
  ama ödülde daha gevşekti: iki haydut için 50 yerine 100 XP verdi. Bu yüzden `medium` öneriyoruz.

### DeepSeek V4.1 Flash

İyi yanı: 20 sahnenin hepsinde kural denetimini geçti ve atmosferi iyi kurdu. Örnek:

> Doran'ın sesi öyle rahat çıkıyor ki köprünün tahtaları gıcırdarken genç olan kabzasından elini
> çekip bir adım geriliyor.

Anlatımlarda bulunan hatalar:

- **Olmayanı olmuş gibi anlatma.** İksir kullanılmadığı hâlde yarayı iyileşmiş gösterdi; karakterin
  canı 8/11'de kalmıştı. Başka bir sahnede, saldırı zarı atılmadan kılıcı düşmana isabet ettirdi.
- **Sonucu eksik ya da yanlış aktarma.** 7 altını (GP) "yedi gümüş" diye anlattı. Tuzakta motorun
  verdiği Poisoned durumunu oyuncuya söylemedi. Başarısız bir zarın ardından önce başarılı, sonra
  başarısız gibi anlattı.
- **Gizli bilgiyi açık etme.** Goblinlerin canını söyledi (10/10).
- **Biçim.** 5 sahnede oyuncuya sunulan seçenekler düğme olmadı, `>>>` işaretiyle anlatımın
  içinde kaldı. 4 sahnede, istenmediği hâlde savaş sırasında seçenek önerdi. 3 sahnede ise
  gereken seçenekleri hiç vermedi.
- **Türkçe.** Yer yer bozuluyor: "ince parmakları paslı scimitar hâlâ kavramış", "hiçbiri henüz
  yalpaladı gibi değil".

Bu hatalar oyunun kayıtlarını bozmaz: can, altın ve eşya kural motorunda doğru kalır. Ama GM'in
anlattığı ile ekranda gördüğün birbirini tutmayabilir.

**Hız.** 20 turun 6'sı 20 saniyeyi aştı. Yavaşlığın bir bölümü modelden değil, platformdan geliyor
gibi: 35 saniye süren bir istekte ilk kelime için 32 saniye beklendi, kısa isteklerin çoğu ise
1-3 saniyede bitti. Başka bir sağlayıcıda denemedik.

### Gemini 3.8 Flash (ücretsiz anahtarla)

Ücretsiz Gemini anahtarıyla oyun oynatacak hızı ve güvenilirliği alamadık. 22 Aralık 2026 akşamı
4 sahne başlattık ve testi durdurduk:

| Sahne | Sonuç |
| --- | --- |
| Savaş başlatma | Üçüncü denemede bitti ve kural denetimini geçti; tur 171 saniye sürdü |
| Savaşta iksir | Oynanamadı, Google 503 hatası verdi |
| Çok güçlü düşman | Oynanamadı, Google 503 hatası verdi |
| Tuzak | Yaklaşık 3,5 dakikada bitmedi, testle birlikte durduruldu |

- **Neden.** Google üç kez "gemini-3.8-flash is currently experiencing high demand" (503, yoğunluk)
  yanıtı verdi. Günlük kota hatası gelmedi; yani bizi durduran kota değil, yoğunluk ve yavaşlıktı.
- **Yalnız bizde değil.** Aralık 2026'da başka geliştiriciler de ücretsiz anahtarla
  [aynı sorunu bildirdi](https://discuss.ai.google.dev/t/persistent-http-503-on-gemini-4-hydrogen-and-gemini-3-8-flash-api-ai-studio-works-successfully/212520).
  Oradaki bir yanıta göre ücretsiz katmanda kapasite garanti edilmiyor ve talebe göre değişiyor;
  güvenilir kullanım için ücretli katman öneriliyor.
- **Oyunda ne olur.** GM dakikalarca susabilir ya da tur hatayla bitebilir. Testte, 503'ten sonra yeniden
  deneyen Gemini kütüphanesi "TypeError: unusable" hatasıyla çöktü. Bu henüz düzeltilmedi.
- **Bu sonuç neyi göstermez.** Yalnız bir sahne bittiği için modelin iyi ya da kötü bir GM olduğunu
  söyleyemeyiz. Ücretli anahtarla ya da başka bir saatte sonuç farklı olabilir.

### Gemma 4 26B A4B (kendi bilgisayarında)

Google'ın açık modelini (Instruct, QAT Q4_0) LM Studio ile, 16 GB'lık bir GeForce RTX 5060 Ti'de
denedik. İlk denemede biten 8 sahnenin yalnız 4'ü geçti, 3'ünde yanıt yarıda kaldı ya da boş geldi.
Bunun üzerine modeli değil, oyunun onunla konuşma biçimini değiştirdik:

- **Önce sınıflandırma.** Model turu oynamadan önce oyuncunun ne yaptığını tek bir sayıyla
  söyler: saldırı mı, pusu mu, bilinen bir tehlike mi, alışveriş mi? Ardından yalnız o duruma uygun
  kısa bir talimat alır.
- **Önce araç, sonra hikâye.** Zar ya da eşya aracı gerekiyorsa model onu çağırana kadar yazdıkları
  oyunculara gösterilmez.
- **Korumalar.** Aynı zar bir turda iki kez atılamaz, oyuncu "kazandık" dedi diye savaş bitmez, teslim
  olan düşmanın ödülünü model değil oyun hesaplar.
- **Düşünme kapalı.** `medium` ve altında model düşünmeden yanıtlar. Düşünmek sonucu
  iyileştirmedi, yalnız yavaşlattı.

| Tur | Geçen sahne | Ortanca tur | Ne kaldı |
| --- | --- | --- | --- |
| 1. (düşünme açık) | 7/10 | 17,0 sn | Tekrarlanan araçlar, uydurma zar satırları |
| 2. (düşünme açık) | 7/10 | 12,7 sn | Çağrılmayan araçlar |
| 2. (düşünme kapalı) | 7/10 | 2,1 sn | Çağrılmayan araçlar |
| 3. (sınıflandırma eklendi) | 8/10 | 2,6 sn | Tuzak, pusu |
| 4. | 8/10 | 2,6 sn | Tuzak, pusu |
| 5. | 8/10 | 2,5 sn | Bir boş yanıt, bir atlanan senaryo karşılaşması |
| 6. | **10/10** | 3,3 sn | - |

Turlarda aynı 10 sahne oynanmadı: 3. ve 5. turda yeni sahneler eklendi. Son turlarda 20 sahnenin hepsi
en az bir kez oynandı. Sahnelerde geçmeyen 14 yeni oyuncu mesajının da hepsi doğru sınıflandırıldı.

Geçen sahnelerde de kalan kusurlar:

- **Türkçe.** Ara sıra bozuk sözcükler: "yüzlarına kapatıyor", "deniz suyu sızlayan".
- **Küçük tutarsızlıklar.** Bir karaktere başkasının silahını verdi, tek goblin teslim olunca
  "goblinler" dedi, yenilgiden sonra oyuncuya "Death Saving Throw atın" diye seçenek sundu.

**Bilgisayarında kurarken**

- GPU Offload'u en yükseğe al. LM Studio'nun kendi seçiminde (23 katman) ilk denemede bir tur 113 saniye
  sürdü. Oyun modeli kendisi yüklerse bu varsayılanı kullanır; bu yüzden ayarı LM Studio'da
  kalıcı yap ya da modeli önceden kendin yükle.
- Bağlam uzunluğunu (context length) 28.672 yap, aynı anda işlenen istek sayısını (parallel) 1'e indir. 16 GB'lık
  kartta geriye yaklaşık 200 MB kalır. Daha büyük bağlam yer açmadı, 49.152'de yazma yavaşladı.
- Aynı ayar bazen hızlı, bazen yavaş yükleniyor: istem okuma saniyede ya yaklaşık 3.300 ya da
  730 token. Nedenini bulamadık. Turlar yavaşsa modeli LM Studio'dan "Eject" ile çıkarıp yeniden yükle.
- Model yaklaşık 15,5 GB ekran belleği kaplar. İşin bitince "Eject" ile çıkar.

## Maliyet

Aşağıdaki sayılar **hesaptır**: uzun bir oyunda bir turun önbellekten yaklaşık 21.800, yeni 1.000
token okuyup 814 token yazdığı varsayıldı. Gerçek ücreti sağlayıcının faturası belirler. Fiyatlar
Aralık 2026 liste fiyatlarıdır.

| Model | 100 tur, yaklaşık | Bu testlerde oynatıldı mı? |
| --- | --- | --- |
| Yerel model | 0 $ (elektrik hariç) | Evet (Gemma 4) |
| DeepSeek V4.1 Flash (Inferaft) | 0,08 $ | Evet |
| GPT-6 Luna | 0,08 $ | Hayır |
| DeepSeek V4 Pro | 0,28 $ | Hayır |
| GPT-6.1 Terra | 0,64 $ | Hayır |
| Grok 4.3 | 0,77 $ | Hayır |
| Gemini 3.8 Flash | 0,55 $; 1 Ocak 2027'den sonra 1,09 $ | Yalnız 1 sahne, ücretsiz anahtarla |
| GPT-6.2 Sol | 1,29 $ | Hayır |
| **Claude Sonnet 5.6** | **1,38 $** | **Evet** |
| Grok 4.7 | 1,78 $ | Hayır |

Ucuz olması iyi GM olacağı anlamına gelmez; denenmemiş bir modeli önce `pnpm gm:qa` ile sına.

### Ücretsiz ya da kredili kullanım

- **Claude aboneliği.** Bazı Claude abonelikleri aylık API kredisi içerir ve bu kredi GM'in
  ücretini karşılayabilir. Kredinin önce hesaba bağlanması gerekir:
  [Claude'un açıklaması](https://platform.claude.com/docs/en/about-claude/api-credits-for-subscribers).
- **Inferaft.** DeepSeek V4.1 Flash istekleri testte ücretsiz sayıldı. Bir
  [üçüncü taraf listeye göre](https://free-llm.com/provider/inferaft) günlük sınır 5 milyon token ve
  30 Mart 2027'ye kadar geçerli; bu, uzun oyunda günde yaklaşık 200 tur eder. Sayıyı Inferaft'tan
  doğrulayamadık. Ücretsiz hesap aynı anda en çok 2 istek kabul ediyor.
- **Gemini.** 21 Ekim 2026'da
  [okunan sınırlara göre](https://imisofts.com/blog/gemini-api-free-tier-limits/) Gemini 3.8
  Flash günde 20 ücretsiz istek veriyor. Bir tur yaklaşık 2 istek harcadığı için bu 10 tur
  eder, bir oyun akşamına yetmez. Biz kotaya gelmeden yoğunluğa takıldık (yukarıda).

### Gizlilik

Yerel model dışında, oyunda yazdıkların ve hikâyenin kaydı seçtiğin sağlayıcıya gider.

- Google, Gemini'nin ücretsiz kullanımında metinleri ürünlerini geliştirmek için kullanabilir ve
  insanlar okuyabilir ([şartlar](https://ai.google.dev/gemini-api/terms)). Aynı şartlar, API'nin
  18 yaş altının kullanacağı uygulamalarda kullanılmasını da yasaklar.
- Inferaft, DeepSeek'in kendisi değil, Güney Koreli bir aracı şirkettir. Metinleri veritabanına yazmadığını
  söylüyor, ama eğitimde kullanılıp kullanılmadığını belirtmiyor
  ([gizlilik sayfası](https://inferaft.com/privacy)).

## Seçimini nasıl ayarlarsın

Ayarlar proje klasöründeki `.env` dosyasındadır. Değiştirince sunucuyu yeniden başlat. API anahtarını
kimseyle paylaşma ve bu dosyayı yayımlama.

Claude Sonnet 5.6, API anahtarıyla:

```
GM_PROVIDER=claude-api
ANTHROPIC_API_KEY=anahtarın
```

DeepSeek, Inferaft üzerinden. Ayrı bir seçenek olmadığı için yerel yapay zekâ ayarını kullanır; bu yüzden
oyun ücreti hep 0 $ gösterir, gerçek kullanımı Inferaft panelinden izle:

```
GM_PROVIDER=local
GM_MODEL=deepseek-v4.1-flash
LOCAL_AI_URL=https://inferaft.com/v1
LOCAL_AI_KEY=anahtarın
```

LM Studio'daki bir model için yalnız `GM_PROVIDER=local` yeter. Öteki seçenekler
[README](../../README.tr.md#gmi-oynatan-yapay-zekâ) içindedir.

Seçtiğin modeli denemek için:

```
pnpm gm:smoke                              # tek tur; süreyi ve yaklaşık ücreti yazar
pnpm gm:qa                                 # Sonnet ile 20 sahne; ücretli, yaklaşık 0,75 $
pnpm gm:qa --provider local --no-judge     # yerel ayardaki modelle 20 sahne, anlatım denetimi olmadan
```

Her testin ayrıntılı raporu, bütün anlatımlarla birlikte `data/gm-qa/` klasörüne yazılır.

## Bu sonuçlara ne kadar güvenmeli

- Her sahne model başına yalnız bir kez oynandı. Yapay zekâ her seferinde aynı yanıtı vermez;
  bir iki sahnelik farklar rastlantı olabilir.
- Gemma için yaptığımız düzeltmeler bu sahnelere bakılarak yapıldı. Hiç görmediği durumlarda sonucu
  daha düşük olabilir. Bu düzeltmeler yerel yapay zekâ ayarını kullanan DeepSeek'e de uygulanır, ama
  DeepSeek onlardan sonra yeniden denenmedi.
- Testler arasında GM'in talimatları, araçları ve bazı ölçütler değişti. Sonuçlar birebir aynı
  koşullarda alınmadı.
- Sahneler tek turluktur. Saatler süren bir oyunda tutarlılığı ve gerçek maliyeti ölçmedik.
- Fiyatlar, ücretsiz sınırlar ve modeller sık değişir. Karar vermeden önce sağlayıcının kendi
  sayfasına bak.
