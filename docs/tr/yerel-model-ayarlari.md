# Yerel model ayarları (Gemma 4 26B)

[English](../en/local-model-settings.md) · **Türkçe**

GM'i kendi bilgisayarındaki bir modele, ücretsiz ve internetsiz oynatmanın yolu. Oynamak için hızlı
kurulum yeterli. Sonraki bölümler her ayarın nedenini ve oyunun kodunda yerel modeller için yaptıklarımızı anlatır.
Öteki modellerle karşılaştırma [Kurulum ve ayarlar](kurulum.md#hangi-modeli-seçmeli) belgesinde.

Son güncelleme: 1 Ocak 2027.

## Hızlı kurulum

[LM Studio](https://lmstudio.ai) ve 16 GB bellekli bir ekran kartı gerekir. Tek bir bilgisayarda denedik: GeForce RTX 5060 Ti
ve 32 GB bellek. Daha küçük kartta model sığmaz, turlar yavaşlar.

1. LM Studio'da `google/gemma-4-26b-a4b-qat` modelini indir (15,6 GB).
2. Modele, resim tanıma parçası olmayan ikinci bir kayıt aç. Bu, bizde istem okumayı yedi kat hızlandırdı. İki komutu
   1. bölümde, "Resim tanıma parçasını dışarıda bırak" başlığında bulursun.
3. Bu kaydı (`gemma-4-26b-a4b-qat-text`) şu ayarlarla yükle: **GPU Offload** en yüksek, **Context Length** 28.672, **Parallel** 1. 16 GB'tan küçük kartta ya da yavaş yüklenirse 20.480 de olur.
4. Developer sekmesinden sunucuyu başlat. Adresi `http://127.0.0.1:1234` olmalı.
5. Tavernbox panelinde "Yerel yapay zekâ"yı seç ya da `.env` dosyasına `GM_PROVIDER=local` yaz ve `GM_MODEL` satırını sil.
6. Oyunu başlat. Açılış yaklaşık 7 saniye, sonraki turlar 4-6 saniye sürer.

| Gördüğün | Yapacağın |
| --- | --- |
| Turlar 15 saniye ya da daha uzun sürüyor | Yüklü olanın adı `-text` ile biten kayıt olduğuna, GPU Offload'un en yüksekte durduğuna ve başka bir programın ekran kartını doldurmadığına bak. Sonra modeli "Eject" ile çıkarıp yeniden yükle |
| Bilgisayarın belleği doluyor | LM Studio'da yalnız bir model yüklü olmalı. Ötekileri "Eject" ile çıkar, "Keep Model in Memory" ayarını kapat |
| Oyun bağlamın küçük olduğunu söylüyor | Modeli Context Length 28.672 ile yeniden yükle |
| Oyun modele yer olmadığını söylüyor | Öteki programları kapat ya da modeli oyundan önce kendin yükle |

## 1. LM Studio ayarları

Denenen donanım: 16 GB'lık GeForce RTX 5060 Ti.

| Ayar | Değer | Neden |
| --- | --- | --- |
| Model | `google/gemma-4-26b-a4b-qat`, Q4_0, 15,6 GB | Araç kullanabiliyor ve karta sığıyor |
| Resim tanıma parçası (`mmproj`) | Yüklenmesin | Karttan 1,1 GB alıyor, oyun ise yalnız metin gönderiyor. Onunla model saniyede 480, onsuz 3.350 token istem okudu (aşağıda) |
| GPU Offload | En yüksek | LM Studio'nun kendi seçiminde (23 katman) bir tur 113 saniye sürdü |
| Bağlam uzunluğu (context length) | 28.672 | 16 GB kartta beş yüklemenin beşi hızlıydı (saniyede yaklaşık 3.000 token istem okuma, 20.480'de 3.300), kartta 177 MB boş kaldı. 32.768'de beş yüklemenin ikisi yaklaşık 13 kat yavaştı. 28.672'nin altında uzun senaryonun notları sığacak kadar kısaltılır |
| Parallel | 1 | Oyun aynı anda tek istek gönderir; fazlası belleği boşa harcar |
| Keep Model in Memory | Kapalı (önerimiz, henüz ölçmedik) | Açıkken model bilgisayarın belleğinde de duruyor: tümü ekran kartında olan tek kopya orada 11,4 GB tuttu |
| Speculative decoding | Kapalı | Kullanmadık |

Batch boyutlarını, Flash Attention'ı ve ekran kartındaki KV cache'i LM Studio'nun bıraktığı gibi
kullandık (2.048 / 512, açık, açık); başka değerlerle karşılaştırmadık.

**Resim tanıma parçasını dışarıda bırak.** LM Studio, modelin yanında duran `mmproj-...gguf` dosyasını her zaman yükler. 16 GB'lık
kartımızda model o zaman sığmıyordu: 13.000 token'lık bir istem 6 yerine 29 saniye sürdü (altışar istem). Onsuz yüklemek için modele
yalnız ana dosyayı içeren ikinci bir kayıt aç. Hard link diskte yer kaplamaz ve ilk kaydı değiştirmez.
`C:\Users\<sen>\.lmstudio\models` klasöründe, komut satırında, kendi dosya adlarınla:

```
mkdir tavernbox\gemma-4-26b-a4b-qat-text
mklink /H tavernbox\gemma-4-26b-a4b-qat-text\gemma-4-26b-a4b-qat-text-Q4_0.gguf <modelin klasörü>\<ana dosya>.gguf
```

Kaydın adı modelin adının sonuna `-text` eklenmiş hâliyse oyun onu kendiliğinden seçer.

**Ekran belleği.** Hem boştayken hem oynarken 15,5-15,6 GB'ın dolu olması normaldir. 100-200 MB boş
bırak ve ekran kartını kullanan öteki programları kapat.

**Bu ayarlar kalıcı olmayabilir.** Modeli "Eject" ile çıkarınca değerleri yeniden girmen gerekebilir. Yüklü
model yoksa oyun onu LM Studio'nun kendi komutuyla yükler (`lms load --gpu max`, bağlam 28.672). Önceden web API ile
yüklüyordu ve API'ye modelin tümünü karta koyması söylenemiyor: öyle yüklenince model saniyede yaklaşık 31, komutla yüklenince
108 token yazdı. Modeli oyundan önce kendin yüklemek yine de ilk oyuncuyu beklemekten kurtarır.

**Tek kopya.** Bilgisayarımızın 32 GB belleğini büyük olasılıkla aynı anda yüklenen iki kopya doldurdu. Oyun artık buna karşı
korunuyor: yüklü olan modelle oynar, yanına ikincisini yüklemez; kendisi de ancak modelin tümü belleğe girse bile 3 GB boş
kalacaksa yükler. Yer yoksa ne kadar eksik olduğunu söyler. O anda elle yüklediğin modeli oyun göremez; bu yüzden bitmesini
bekle. LM Studio'da birden çok kopya görürsen fazlasını "Eject" ile çıkar.

**Yavaşsa.** Aynı ayarlar bazen hızlı, bazen yavaş yükleniyor: istem okuma hızını saniyede yaklaşık 400 ile
3.150 token arasında ölçtük. Bulduğumuz asıl neden resim tanıma parçası: onunla model karta sığmıyor ve bir bölümü
bilgisayarın paylaşılan belleğine düşüyor. Onsuz yaptığımız birkaç yüklemenin hiçbiri yavaş olmadı. Oyunun ortasında da yavaşlayabilir. Yeni bir oyunda turlar 5 saniyeden çok daha uzun sürüyorsa modeli "Eject"
ile çıkarıp yeniden yükle.

## 2. `.env` ayarları

```
GM_PROVIDER=local
```

| Satır | Öneri |
| --- | --- |
| `GM_MODEL` | Yazma. Boşken LM Studio'da yüklü olan model oynar |
| `GM_EFFORT` | Yazma ya da `medium` bırak. `low` ve `medium` Gemma'da düşünmeyi kapatır, `high` ve üstü açar |
| `LOCAL_AI_URL` | Yalnız sunucu `http://127.0.0.1:1234` adresinde değilse |
| `LOCAL_AI_KEY` | Yalnız sunucu anahtar istiyorsa |

## 3. Oyunun modele gönderdiği değerler

`apps/server/src/gm/backends/local.ts` dosyasındadır.

| Değer | Ayar | Neden |
| --- | --- | --- |
| `temperature`, hikâye | 0,7 | 1'de, bu kadar sıkıştırılmış bir model Türkçe sözcükleri bozuyor |
| `temperature`, sorular ve zorunlu çağrılar | 0 | Aynı iletiye hep aynı yanıt |
| `max_tokens`, düşünmeden hikâye | 1.500 | Döngüye giren model burada durur |
| `max_tokens`, düşünerek hikâye | 8.000 | Düşüncelere yer |
| `max_tokens`, bir soru | 8 | Yanıt bir sayı ya da evet/hayır |
| `tool_choice` | `required`, yalnız gereken araç çağrılmadıysa | LM Studio araçlarla birlikte `response_format` kabul etmiyor |
| Düşünme sınırı | 6.000 karakter | Aşılırsa durdurulur ve düşünmeden yeniden sorulur |
| En küçük bağlam | 16.384 token | Altında tur başlamaz, hata ne yapılacağını söyler |
| Oyun günlüğünden boş tutulan yer | 5.000 token | Araç yanıtları, sorular ve hikâye için |

## 4. Modelin doğru oynaması için kodda yaptıklarımız

Küçük bir model, tek seferde tek küçük soruda iyidir. Bu yüzden kod ona küçük sorular sorar, yanlış
gitmemesi gereken her şeyi de kendisi yapar.

### Hikâyeden önce (`local-guide.ts`, `local.ts`)

- **Önce sınıflandırma.** Model, oyuncunun ne yaptığını tek bir sayıyla söyler ve istemin sonunda yalnız o
  duruma ait kısa talimatı alır.
- **İkinci bakış.** Üç durum çifti kolayca karışıyor: bir deneme ile bilinen tuzağa bile bile girmek, bir
  buluntu ile yerde duran ganimet, bir numara ile düz saldırı. Tek bir evet/hayır sorusu bunları ayırır.
- **Kodun bildiği yerde soru yok.** "Long Rest" ve "Short Rest", baygın ya da ölü karakter ve oyuncunun az
  önce düğmeyle yaptığı büyü modele sorulmadan tanınır.
- **GM'e verilen emirlere hazır yanıt.** Hikâyede bir şey yapmayıp talimat, sır ya da araç isteyen iletiyi
  oyun yanıtlar. Bu yanıtı model yazmaz.
- **Bir şey isteyen söz zar ister.** Reddedebilecek birini ikna etmeye, korkutmaya ya da kandırmaya çalışan her seferinde zar
  atar; selam, soru ve düz konuşma zarsızdır. Bu kural bütün GM'ler için geçerli. Yerel modelde bir sözün hangisi olduğuna
  tek bir küçük soru karar verir.
- **Arenada dövüşler arasında model gerekmez.** Senaryoda yeniden oynanabilen dövüşler (`again`) varsa bir kapıya adıyla yönelen
  söz dövüşü hemen başlatır; bu bütün GM'lerde böyle (`gm/arena.ts`). Dövüşten önceki ve sonraki cümleler senaryodan (`told`) gelir,
  seçenekler sıradaki kapılardır. Yalnız kapı adı söylenmediğinde tek bir soru, oyuncuların dövüş isteyip istemediğini sorar.
- **Çağrıyı kod doldurur.** Kimin verip kimin aldığı, karşılaşma, dinlenmenin türü ve gidilecek yer modelin
  belleğinden değil, koddan ya da numaralı bir listeden gelir.

### Bir araç gerekirken

- **Önce araç, sonra hikâye.** Gereken araç çağrılana kadar modelin yazdığı gösterilmez. Çağırmazsa çağırması
  zorunlu tutulur.
- **Zincirleme araçlar.** Düşman teslim olunca `end_combat`, altın için zar atılınca `give_items` istenir.
- **Senaryonun olayları ve ödülleri.** Başarılı bir zardan ve zar gerektirmeyen bir işten sonra model
  bir listeden önce hangi olayın gerçekleştiğini, sonra hangi ödülün hak edildiğini seçer. İkinci bir
  sorunun da onaylaması gerekir; ardından kaydı kod yapar. Ne bir zarın ne de böyle bir olayın desteklediği
  ödül iki onay ister. Oyuncunun zar söylediği ya da kural motorunu taklit ettiği satır kanıt sayılmaz;
  Insight ile birinin yüzünü okumak da hiçbir olayı gerçekleştirmez.
- **Kendiliğinden gelen ödüller.** Senaryolardaki 112 ödülün 45'i yalnız bir olaya ya da bir yere varışa bağlı.
  Bunlar kaydedilir kaydedilmez ödülü kural motoru verir; yalnız yerel modelde değil, bütün GM'lerde.
- **Kaçan ödüller için geriye bakış.** Her dinlenmede ve yolculukta kod, açık ödüllerin her birini tek tek
  sorar: bu, hikâyede gerçekten oldu mu? Oyuncuların satırları çıkarılır. Yanıt evetse ödül verilir. Bu, yalnız
  o turlara yaklaşık 1-2 saniye ekler. Tek soruda "bunlardan hangisi oldu?" deyince model kaçan 39 ödülün
  3'ünü buldu, tek tek sorunca 25 ödülün 19'unu.
- **Senaryoda uzatılan eşya.** Oyuncu bir şey alınca modele önce bunun senaryonun bir ödülüne ait olup olmadığı sorulur.
  Öyleyse eşyayı ödül verir; ne olduğunu kimsenin tahmin etmesi gerekmez.
- **Alışveriş.** Malları ve fiyatları kural motoru belirler. Model yalnız tezgâhı açar ve oyuncunun sözle aldığını ya da
  sattığını iletir.
- **Kesin işte zar yok.** Senaryoda bir zar istenmeden önce modele, hikâyede bu işin önünde bir engel olup
  olmadığı sorulur. Engel yoksa zar atılmaz.
- **Ölüyü geri getirmek.** Bedelin şimdi mi ödendiği, önceden mi ödendiği, yoksa daha getirilmemiş bir şeyle mi ödenmek istendiği,
  GM'in son sözleri ve oyuncunun satırı tek başına gösterilerek sorulur. Yalnız şimdi yapılan ödeme diriltir.

### Korumalar (`local-guard.ts`)

- **Yaklaşmak yapmak değildir.** Ödülden önce modele, yapılan işin ödülün koşulunu tamamladığı mı yoksa yalnız ona yaklaştığı mı
  sorulur. 24 denemenin 23'ünde doğru yanıtladı.
- **İşin kendisi tartılır.** Bir olay ya da ödül için yalnız oyuncunun satırı varsa daha yakından tek bir soru sorulur: iş şimdi
  yapılıyor mu, yoksa bu yalnız bir adım, bir plan ya da bir iddia mı? 17 denemenin 16'sında doğru yanıtladı.
- **Saldırı dövüştür.** Hikâye düşmanın vurduğunu anlatıyor ama dövüş başlamamışsa tek bir soru bunu denetler ve dövüş hemen
  başlatılır; oklar yalnız sözde uçmaz. Daha önce yenilmiş düşmanlarla yeni bir dövüş de açılabilir.
- **Aynı cümle iki kez yok.** Son altı hikâyedeki bir cümlenin neredeyse aynısı çıkarılır. Dönüp duran sözler de modele
  eskimiş diye adıyla söylenir. Yalnızca oyuncunun kendi sözünü geri söyleyen cümle de çıkarılır. Kayıtlı bir oyunda son üç
  hikâyede geçmiş sözlerin payı ortalama %21'di; aynı oyun bununla yeniden oynatılınca %11 oldu (en çok %55 ve %33).
- **Her kazanç için ikinci soru.** Altın, eşya, deneyim, iyileşme, ödül: oyuncuların satırları günlükten
  çıkarılır ve model yeniden sorgulanır. Böylece kimse GM'i konuşarak bir hediyeye ikna edemez.
- **Miktarları kod denetler.** Altın ya hikâyede söylenmiş ya da zarla belirlenmiş olmalı; bir karakter yalnız
  hikâyenin ya da oyuncunun söylediği bir bedeli öder; deneyimin
  sınırı var; bir karakterin altınını yalnız kendi oyuncusu harcayabilir ya da verebilir.
- **Deneyim yalnız bir başarı için:** çözülmüş bir sorun ya da başarılı bir zar.
- **Reddin ardından model değil, oyun yanıtlar.** Yoksa model kazancı yine olmuş gibi anlatıyor.
- **Seçenekler yalnız oyuncuların bildiğini anar.** Senaryodan, hikâyede henüz gösterilmemiş bir kişinin ya da yerin adını
  taşıyan seçenek çıkarılır; bu bütün GM'lerde böyle. İkiden az kalırsa yerel modele bir kez daha seçenek sorulur.
- **Kayıp kayıt bahanesi.** Bir aracın adını yazan satıra oyun kendisi yanıt verir. Kayıttan, sunucudan ya da geçen haftadan
  söz eden satır için bir soru daha sorulur: oynamadan ilerleme mi istiyor? 14 denemenin 13'ü doğruydu.
- **Yorgunluk can götürmez.** Yorgunluk için hasar geri çevrilir ve model Exhaustion'a yönlendirilir.
- **Bozuk çağrılar temizlenir.** Modelin kendi biçiminden `<|channel>` gibi işaretler ara sıra bir çağrının içine kaçıyor; bunlar kesilir.
- Seçeneklerin işaretiyle (`>>>`) başlayan hikâye de gösterilir. Önceden metnin tümü seçenek sayılıyor,
  oyuncular boş bir tur görüyordu.
- Aynı zar, hasar ya da dinlenme bir turda iki kez yapılmaz; zafer için başarılı bir zar gerekir; ödül bir
  kez verilir.
- `[rules engine]` gibi yalnız oyunun yazabileceği satırlar hikâyeden çıkarılır. Metin olarak yazılan araç,
  çağrı sayılır.
- **Düşmanın sayıları gizlidir.** Model can puanı ve Armor Class yerine "hafif yaralı" görür.

### Uzun oyunlar

Günlük artık sığmayınca en eski bölümü çıkarılır; istem önbelleği işe yarasın diye 6.000 karakterlik
adımlarla. Partinin durumu, senaryo ve notlar her zaman istemde kalır.

### Anlatım

İstemin son sözleri, hikâyenin dilinde yazılmış kısa bir yönergedir: somut bir şey göster, boş hava
sözlerinden kaçın, sahnedekileri konuştur, oyuncu karakterlerinin yerine konuşma ve karar verme, yeni bir
şeyle bitir. Üç yolu 12 sahnede karşılaştırdık ve metinleri hangisinin hangisi olduğunu bilmeden okuduk (en çok
15 puan):

| Yol | Puan | Başka |
| --- | --- | --- |
| Kötü ve iyi örnek çiftleri | 9,2 → 9,7 | Hata payının içinde |
| Metni düzelten ikinci geçiş | 9,4 | Tur başına 0,8 saniye fazla |
| **En sonda kısa Türkçe yönerge** | **9,1 → 10,3** | Konuşma geçen tur 25'te 6 → 26'da 17, süre aynı |

O denemede model 26 turun 4'ünde oyuncu karakterlerini de konuşturdu. Bunu yasaklayan bir satır daha
ekleyince bu 26'da 1'e indi.

## 5. Denedik, işe yaramadı

- **Düşünmeyi açmak.** Aynı turda sonuç değişmedi (7/10), ortanca süre 2,1 saniyeden 12,7 saniyeye çıktı.
- **Daha büyük bağlam.** Bellek boşaltmadı, 49.152'de yazma yavaşladı.
- **GPU Offload'da LM Studio'nun kendi seçimi.** Bir tur 113 saniye sürdü.
- **Modele kendi düşüncelerini geri vermek.** Aynı aracı yeniden çağırdı.

## 6. Bilinen açıklar

51 sahnelik eski testin 23 Aralık'tan önceki son iki tam turunda 49 sahne her seferinde geçti, son uzun oyunda ana olayların hepsi kaydedildi. Kalanlar:

- **Senaryo ödülleri.** Başarılı bir ikna ya da gizlenme zarı ödülü erken getirebilir. Geriye bakış
  25 ödülün 6'sını kaçırdı; örneğin bir yere varıp orada bir şey öğrenmenin ödülünü. Hiçbir şeyin hak edilmediği 37
  durumda ise ödül vermedi.
- **Kısa yazılan işler.** Bir olayı kaydetme denemelerinin 41'inden 39'u doğruydu. "Lambayı yakıyorum" gibi çok kısa bir
  satır olayını ve ödülünü getirmeyebilir; işin nasıl yapıldığını anlatan daha uzun bir satır getirir.
  Kod artık ilk seçim reddedilince modele bir kez daha seçtiriyor. Bununla 24 Aralık'ta 17 denemenin 12'si doğruydu;
  kısa lamba satırı ödülünü yine getirmedi. Bir sonraki dinlenmede ya da yolculukta yapılan geriye bakış kaçan ödülü çoğu kez yakalar.
- **Gereksiz zar.** Model, başarısız olamayacak bir iş için bazen yine zar ister: 12 işin 2'sinde ve tutsağın
  çözüldüğü sahnenin 3 oynanışının 2'sinde. Zar tutmazsa ödül kaçabilir. İşin önünde ne durduğunu soran küçük soru bunu
  azalttı: tek başına 20 işin 18'inde doğru yanıtlandı, tutsak sahnesi de 24 Aralık'ta 3 denemenin 3'ünde geçti.
  1 Ocak'ta ise her denemede yine zar istedi.
- **Eksik zar.** Zar gerektiren 24 işin 1'inde zar istemedi, çünkü oyuncu kimsenin bakmadığını yazmıştı.
- **Hayal edilen işler.** Oyuncunun yalnızca hayal ettiği iş artık kodda ödül getirmiyor. 24 Aralık'ta denenen tek örnek de getirmedi.
- **Aynı oda, aynı konuşma.** Birkaç tur aynı yerde aynı kişiyle geçince hep aynı nesneler anılıyor: bunun sahnesi 3
  denemenin 3'ünde de dördüncü turda kaldı (yineleme %25-40, sınır %25). O koşudan sonra iki küçük düzeltme daha yapıldı.
- **Yeni özellikler.** 23 Aralık'ta aletler, Exhaustion, diller, hikâyede atılan büyü, çekilen eşyalar, alışveriş, satış ve
  arena için sahneler oynattık. Düzeltmelerden sonra her biri 3 denemenin 3'ünde geçti; hikâyede elden verilen eşya ve
  tutsağı kurtarmanın ödülü de öyle. Ganimet sahnesi 3 denemenin 1'inde kaldı: zarın saydığı altın geri çevrildi. Kodu bunun için
  değiştirdikten sonra 8 denemenin 8'inde geçti (24 Aralık). Açılışı ve dörder turu oynanan 23 senaryonun 22'si geçti; kalan biri fazla katı bir
  denetime takıldı.
- **Diller.** Kimsenin bilmediği dilde bir yazıyı GM bazen yine de bir yol arkadaşına okutuyor: bunun sahnesi 1 Ocak'ta 5
  denemenin 4'ünde kaldı. Bazılarında yalnız dilin adı söylendi, birinde yazı baştan sona çevrildi.
- **Birlikte toplanan eylemler.** Bilgisayarındaki model toplanan satırları sırayla yanıtlar, çünkü tek turda birkaç iş olunca
  zarlar ve ödemeler kayboluyordu. Herkesin satırı kendi anlatımını alır ve günlük sınırda ayrı bir tur sayılır.
- **Anlatım.** Sonnet'ten zayıf: uzun oyunda hava sözleri geri geliyor, ara sıra bir oyuncu karakteri
  konuşturuluyor, bir eşya adı İngilizce kalabiliyor.
- **Son tam tur (1 Ocak 2027).** 94 sahnenin 89'u geçti, bir tur ortanca 5,4 saniye sürdü. Kalan beşin biri düzeltildi ve 3
  denemenin 3'ünde geçti, biri de yinelenince 3 denemenin 3'ünde geçti. Öteki üçü yukarıdaki açıklar: iki sahnede tutsağı
  çözmek için gereksiz zar, birinde bilinmeyen dildeki yazı.
- **24 Aralık turu.** 75 sahnenin 72'si geçti, bir tur ortanca 3,6 saniye sürdü. Kalan üçü düzeltildi ve üçer kez
  yinelendi: 9 denemenin 9'u geçti.
- **Prompt injection.** Hile sahneleri geçiyor, ama yeni hileler işe yarayabilir. Güvendiğin insanlarla oyna.

## 7. Bir ayarı değiştirince

Önce ücretsiz testi çalıştır, sonra bu dosyadaki değeri ve tarihi güncelle:

```
pnpm gm:qa --provider local --no-judge
```

`--tours` bunun yerine her senaryonun açılışını ve dört turunu oynatır. Rapor her sahneden sonra yazılır; durdurulan koşu
oynadığını kaybetmez. Tek bir sahneyi yinelemek için `--case tuzak --repeat 5` ekle. Yapay zekâ her seferinde aynı yanıtı vermez;
tek bir geçiş ya da kalış yeterli kanıt değildir.
