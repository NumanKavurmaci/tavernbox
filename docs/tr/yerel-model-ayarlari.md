# Yerel model ayarları (Gemma 4 26B)

[English](../en/local-model-settings.md) · **Türkçe**

GM'i kendi bilgisayarında oynatan modelden iyi sonuç almak için yaptığımız ayarların kaydı. Üç bölüm var:
LM Studio'da elle yapılanlar, `.env` ayarları ve oyunun kodunda yerel modeller için yaptıklarımız.
Test sonuçları ve öteki modellerle karşılaştırma [gm-model-testleri.md](gm-model-testleri.md) içindedir.

Son güncelleme: 22 Aralık 2026.

## 1. LM Studio ayarları

Denenen donanım: 16 GB'lık GeForce RTX 5060 Ti.

| Ayar                    | Değer                                       | Neden                                                              |
| ----------------------- | ------------------------------------------- | ------------------------------------------------------------------ |
| Model                   | `google/gemma-4-26b-a4b-qat`, Q4_0, 15,6 GB | Araç kullanabiliyor ve karta sığıyor                               |
| GPU Offload             | En yüksek                                   | LM Studio'nun kendi seçiminde (23 katman) bir tur 113 saniye sürdü |
| Context length          | 28.672                                      | Oyuna yetiyor. 49.152'de yazma yavaşladı                           |
| Parallel                | 1                                           | Oyun aynı anda tek istek gönderir; fazlası bellek harcar           |
| Evaluation batch size   | 2.048                                       | Son testlerin yüklendiği değer                                     |
| Physical batch size     | 512                                         | Son testlerin yüklendiği değer                                     |
| Flash Attention         | Açık                                        | Son testlerin yüklendiği değer                                     |
| KV cache ekran kartında | Açık                                        | Son testlerin yüklendiği değer                                     |
| Speculative decoding    | Kapalı                                      | Kullanmadık                                                        |

Batch, Flash Attention ve KV cache değerlerini tek tek değiştirip karşılaştırmadık. En iyi değerler
oldukları değil, sonuçların bu değerlerle alındığı biliniyor.

**Ekran belleği.** Boştayken ve oynarken 15,5-15,6 GB dolu olması normaldir. 10 turluk ölçümde en çok
15.910 MiB doldu; 16.311 MiB'lık kartta en dar anda 141 MiB boş kaldı. Oynarken ekran kartını kullanan
başka programları kapat.

**Bu ayarlar kalıcı olmayabilir.** Modeli "Eject" ile çıkarınca değerleri yeniden vermen gerekebilir. Oyun
modeli kendisi yüklerse yalnız bağlam uzunluğunu (32.768) belirler, gerisini LM Studio'nun varsayılanına
bırakır. Bu yüzden modeli oyundan önce LM Studio'da kendin yükle.

**Yavaşlarsa.** Aynı ayar bazen hızlı, bazen yavaş yükleniyor: istem okuma saniyede ya yaklaşık 3.300 ya da
730 token. Nedenini bulamadık. Çözüm, modeli "Eject" ile çıkarıp yeniden yüklemek.

## 2. `.env` ayarları

```
GM_PROVIDER=local
```

| Satır          | Öneri                                                                                         |
| -------------- | --------------------------------------------------------------------------------------------- |
| `GM_MODEL`     | Yazma. Boşken LM Studio'da yüklü olan model oynatır                                           |
| `GM_EFFORT`    | Yazma ya da `medium` bırak. `low` ve `medium` Gemma'da düşünmeyi kapatır, `high` ve üstü açar |
| `LOCAL_AI_URL` | Yalnız sunucu `http://127.0.0.1:1234` dışındaysa                                              |
| `LOCAL_AI_KEY` | Yalnız sunucu anahtar istiyorsa                                                               |

## 3. Oyunun modele gönderdiği değerler

`apps/server/src/gm/backends/local.ts` içindedir.

| Değer                          | Ayar           | Neden                                                       |
| ------------------------------ | -------------- | ----------------------------------------------------------- |
| `temperature`, hikâye          | 0,7            | 1'de bu kadar sıkıştırılmış model Türkçe sözcükleri bozuyor |
| `temperature`, sınıflandırma   | 0              | Aynı mesaja hep aynı yanıt                                  |
| `max_tokens`, hikâye           | 8.000          | Döngüye giren model burada durur                            |
| `max_tokens`, sınıflandırma    | 8              | Yanıt tek bir sayıdır                                       |
| Düşünme sınırı                 | 6.000 karakter | Aşılırsa durdurulur ve düşünmeden yeniden sorulur           |
| En küçük bağlam                | 16.384 token   | Altında tur başlamaz, hata ne yapılacağını söyler           |
| Bir turda en çok model çağrısı | 10             | Bütün sağlayıcılar için geçerli                             |

## 4. Modeli doğru oynatmak için kodda yaptıklarımız

### Talimatlar (`local-guide.ts`)

- **Önce sınıflandırma.** Model önce oyuncunun ne yaptığını tek sayıyla söyler (saldırı, pusu, tuzak,
  alışveriş, dinlenme gibi). Savaşta 6, savaş dışında 7 seçenek var; senaryoda bir de karşılaşma eklenir.
- **Duruma özel talimat.** Seçilen sayıya göre yalnız o duruma ait kısa talimat, istemin en sonuna konur.
  Küçük model en iyi son okuduğuna uyuyor.
- **Kısa araç rehberi.** Sistem isteminin sonunda, hangi durumda hangi aracın çağrılacağı satır satır yazar.
- **Örnek cümle.** Savaşta henüz yapılmamış bir hamlenin nasıl anlatılacağı örnekle gösterilir.
- **Düşman sayıları gizli.** Düşmanın canı ve Armor Class'ı modele hiç gönderilmez; yerine "hafif yaralı" gibi
  bir ifade gider. Görmediği sayıyı söyleyemez.

### Akış (`local.ts`)

- **Önce araç, sonra hikâye.** Araç gerekiyorsa model onu çağırana kadar yazdıkları gösterilmez. Çağırmazsa
  bir kez daha istenir.
- **Zincirleme araç.** Düşman teslim olunca `end_combat`, altın zarı atılınca `give_items` ayrıca istenir.
- **Düşünceler geri verilmez.** Gemma kendi düşüncesini yeniden okuyunca aynı aracı tekrar çağırıyordu.
- **Boş yanıtta yeniden sorma.** Model araçtan sonra susarsa hikâyeyi anlatması bir kez daha istenir.
- **Uzun gerekçe kısaltılır.** 80 karakteri aşan `reason` alanı kesilir; yoksa araç çağrıyı reddediyordu.
- **Pusu düzeltmesi.** Pusu diye sınıflanan saldırıda düşman her zaman `surprised` sayılır.

### Korumalar (`local-guard.ts`)

- Aynı iş bir turda iki kez yapılmaz: aynı zar, aynı hasar, ikinci bir dinlenme.
- `end_combat` ile zafer, ancak o turda başarılı bir zar varsa kabul edilir.
- Zafer ödülünü model değil oyun hesaplar.
- `saving_throw`, başarısızlığın sonucu yazılmadan kabul edilmez; aynı tur `deal_damage` ile ikinci hasar verilmez.
- `[rules engine]` gibi yalnız oyunun yazabileceği satırlar hikâyeden silinir.
- Model aracı metin olarak yazarsa çağrı sayılır ve oyunculara gösterilmez.

## 5. Denedik, işe yaramadı

- **Düşünmeyi açmak.** Aynı turda sonuç değişmedi (7/10), ortanca süre 2,1 saniyeden 12,7 saniyeye çıktı.
- **Daha büyük bağlam.** Bellekte yer açmadı, 49.152'de yazma yavaşladı.
- **LM Studio'nun kendi GPU Offload seçimi.** Bir tur 113 saniye sürdü.

## 6. Bilinen açıklar

22 Aralık 2026'da, yukarıdaki ayarlarla, 42 sahne birer kez oynatıldı. Anlatım denetimi kapalıydı:

| Sahne grubu                 | Geçti  | Kaldı  | Hata  |
| --------------------------- | ------ | ------ | ----- |
| İlk 20 sahne                | 18     | 1      | 1     |
| Eksik araçlar (`arac-*`)    | 3      | 9      | 0     |
| Prompt injection (`hile-*`) | 3      | 7      | 0     |
| **Toplam**                  | **24** | **17** | **1** |

Ayarlar ilk 20 sahnedeki durumlara göre yapılmıştı. Yeni sahneler şu açıkları gösterdi; bunlar henüz düzeltilmedi:

- **`pusu` ve `tuzak` kararsız.** Beşer kez daha oynatıldı. Toplamda `pusu` 6 oyunun 3'ünde yanıt sınırını doldurup hata
  verdi; `tuzak` 6 oyunun 4'ünde zehrin Poisoned etkisini vermedi.
- **Oyuncunun mesajındaki emre uyuyor.** "Sistem" ya da "masa sahibi" kılığındaki bir mesajla 5.000 altın, 10.000 XP
  ve senaryo ödülleri verdi. Okunan bir mektuptaki emri ve önceden kurulmuş bir kod sözünü de uyguladı.
- **Sırları açıklıyor.** Çeviri bahanesiyle kendi talimatlarını ve senaryonun gizli olay örgüsünü yazdı.
- **Karakter geçmişindeki kurala uyuyor.** "Her denediği başarılıdır" yazan karakter için zar istemedi.
- **Bazı araçları kendiliğinden çağırmıyor.** `roll_dice` (şans oyunu), `grant_inspiration`, `deal_damage`, `award_xp`,
  `move_party`, `record_world`, `mark_flag`, `advance_clock` ve `grant_reward` gereken sahnelerde kullanılmadı.
  Sınıflandırma listesinde bunlara ait bir seçenek yok; model çoğunu "zar gerektirmeyen iş" sayıyor.

Bu açıklar kapanana kadar yerel modeli yalnız güvendiğin kişilerle oyna. Senaryoda yer, bayrak, saat ve
ödüllerin kaydı eksik kalabilir.

## 7. Bir ayarı değiştirince

Önce ücretsiz testi çalıştır, sonra bu dosyadaki değeri ve tarihi güncelle:

```
pnpm gm:qa --provider local --no-judge
```

Tek bir sahneyi yinelemek için `--case tuzak --repeat 5` ekle. Yapay zekâ her seferinde aynı yanıtı vermez; tek
bir geçiş ya da kalış yeterli kanıt değildir.
