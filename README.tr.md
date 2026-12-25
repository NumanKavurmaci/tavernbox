# Tavernbox

[English](README.md) · **Türkçe**

**Arkadaşlarınla tarayıcıda oynadığın bir DnD oyunu.** Oyun yöneticisi (GM) **içinizden biri ya da bir yapay
zekâdır**. Zarları sunucu atar, kuralları o uygular; *yapay zekâ bir sonucu değiştiremez*.

**Sürüm:** 1.0.2 Alpha. *Bazı bölümleri az oynandı:* [sürüm notları](docs/tr/surum-notlari.md).

## Neler var

- **Karakterler:** 12 sınıf, 1-20. seviye
- Kareli haritada **savaş**
- **31 özgün senaryo** ve kayıtlı oyunlar
- **Türkçe ve İngilizce**, bilgisayarda ya da telefonda

## Başlamak

**Oyunu yalnız ev sahibi kurar.** Arkadaşları davet linkini açar, o kadar.

1. **`Tavernbox.exe`** dosyasına çift tıkla. [Node.js](https://nodejs.org/en/download) 22 ya da üstü yoksa
   kurmayı önerir.
2. Açılan panelde **masayı kur** ve oyuna gir.
3. Hesabını ve partini oluştur, sonra panelde **Davet et** düğmesine bas.

*Oyun sürerken bilgisayarını açık tut.* Dil, `.env` içindeki `GAME_LANGUAGE` satırıdır (`tr` ya da `en`);
*yazılmazsa Türkçedir*.

## GM kim olacak?

Parti kurarken seçersin, oyun sürerken değiştirebilirsin.

| GM | Ne gerekir |
| --- | --- |
| **Bir oyuncu** | Hiçbir şey. Hikâyeyi o anlatır, düşmanları o oynatır. Masaya 4 oyuncu daha oturabilir |
| **Claude** | Claude aboneliği (Claude Code girişi) ya da API anahtarı |
| **ChatGPT, Gemini ya da Grok** | API anahtarı |
| **Bilgisayarındaki bir model** | LM Studio. Ücretsiz |

**Yapay zekâ zorunlu değildir, Claude da yalnızca varsayılandır.** Yapay zekâyı panelde, Game Master
bölümünden seçersin: [nasıl kurulur](docs/tr/kurulum.md#gmi-oynatan-yapay-zekâ).

*Bir oyuncunun GM olması yenidir ve yapay zekâdan daha az denendi. Panel o zaman da Claude hesabını bağlamanı isterse atla: masa açıkken oyun
http://localhost:8787 adresindedir.*

## Arkadaşlarını davet etmek

**"Davet et" düğmesi yeter;** hesap gerekmez. *Link her seferinde değişir ve açılması dakikalar sürebilir.*

**[Tailscale](https://tailscale.com/download) isteğe bağlıdır.** O link çalışmazsa ya da hep aynı kalan bir
link istersen kullan: [nasıl kurulur](docs/tr/kurulum.md#ev-dışından-oynamak).

*Linki bilen herkes masana oturabilir ve GM yapay zekâysa aboneliğini ya da API kredini harcayabilir. Linki
yalnız birlikte oynadıklarına ver.*

## Geliştirenler için

**Node.js 22 ya da üstü** ve **pnpm 10** gerekir.

```
pnpm install
pnpm dev     # sonra http://localhost:5173 adresini aç
pnpm test
```

- [Kurulum ve ayarlar](docs/tr/kurulum.md): komutlar, klasörler, kayıtlar, dallar
- [Mimari](docs/tr/mimari.md) ve [sistem diyagramı](docs/tr/sistem-diyagrami.png)
- [Bütün belgeler](docs/README.md)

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
