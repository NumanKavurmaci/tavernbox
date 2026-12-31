# Arayüz (`apps/web`)

[English](../en/web-client.md) · **Türkçe**

Oyunun tarayıcı arayüzü: React, Vite, gece ve gündüz görünümü.

## Çalıştırma

Depo kökünden `pnpm dev` sunucuyu ve arayüzü birlikte açar (http://localhost:5173).

Sunucu ve Claude olmadan ekranları görmek için deneme kipi var:
http://localhost:5173/?mock adresi hazır bir sahneyi, iki sahte oyuncuyu ve zarları
tarayıcıda canlandırır. Deneme kipinde hiçbir şey sunucuya gitmez.

## Yapı

| Dosya | İçerik |
| --- | --- |
| `src/model.ts` | Ekranların çizdiği görünüm modeli (`GameView`). Ekranlar yalnızca bunu bilir |
| `src/useGame.ts` | Gerçek sunucuya WebSocket bağlantısı; mesajları görünüm modeline çevirir |
| `src/mock/` | Deneme kipi: aynı görünüm modelini sunucusuz üretir |
| `src/route.ts` | Adresler: `/` partiler, `/games/<masa>` bir masa, `/guide` kural rehberi; davet linkini okur ve yazar |
| `src/account/` | Giriş ve kayıt ekranı; partiler, davet, karakterler ve maceralar (`/api/me`); `TableGate.tsx` adresten masaya geçirir; `SiteHeader.tsx` ana sayfanın üst menüsüdür (rehberler ve deneme dövüşü) |
| `src/live/adapt.ts` | Sunucunun karakter görünümünü ekranların çizdiği biçime çevirir |
| `src/components/` | Ekran parçaları: grup, sahne ve eylem çubuğu, yan panel, zar anı, savaş |
| `src/battle/` | Savaş haritası: zemin, yaratıklar, hareket, alanların nişanı |
| `src/gm/` | GM olan oyuncunun ekranı: GM işlemlerinin formları, anlatım, not defteri, koltuğu devretme |
| `src/practice/` | Deneme dövüşü (`/?mock=savas` ya da lobideki link): Game Master olmadan, sunucudaki kural motoruyla oynanır. Kurulum ekranı burada, masası `apps/server/src/practice.ts` içindedir; hiçbir şey kaydedilmez |
| `src/guide/` | `/guide` adresindeki kural rehberi: nasıl oynanır, sınıflar, büyüler, eşyalar, canavarlar, görsellerin kaynakları (`/api/guide`) |
| `src/dice/` | 3 boyutlu zarlar ve atılışları |
| `src/synth.ts`, `src/sound.ts`, `src/stepClips.ts` | Sesler: çoğu tarayıcıda üretilir, adım sesleri `src/assets/steps` içindedir |
| `src/appearance.ts` | Cihazda saklanan ayarlar: görünüm, yanıp sönen ışık ve ani ses duyarlılığı, yaratık görselleri |
| `src/tableSettings.ts` | Masa ayarları kategorileriyle; her seçeneğin hangi kural kitabından geldiği ve kitapların ne dediği |
| `src/creation/` | Karakter oluşturma: hazır karakterler ya da adım adım. Seçenekler `/api/creation`'dan, denetim `/api/characters/preview`'dan gelir. Aynı ekran seviye atlamada da kullanılır; `PrepareSpells.tsx` hazır büyüleri değiştirir |
| `src/components/Scenarios.tsx` | Senaryo seçimi (`/api/scenarios`, `start_scenario`) ve yarım kalana dönme (`resume`); üst çubuktaki sahne adına basınca açılır |
| `src/scenes.ts`, `src/assets/scenes/` | Hikaye panelinin arka plan görselleri; dosya adı sahne etiketidir (`lighthouse.jpg`) |
| `scripts/fetch-scenes.mjs` | Wikimedia Commons'tan kamu malı sahne görseli arar ve indirir |
| `src/components/Icon.tsx`, `src/iconPaths.ts` | İkonlar (game-icons.net, bkz. [Arayüzdeki içeriğin kaynağı](arayuz-kaynaklari.md)) ve zar biçimleri |
| `src/labels.ts` | Kural terimlerinin yazımı. D&D terimleri İngilizce kalır |
| `src/i18n.ts`, `src/en.json` | Arayüzün dili: metinler kodda Türkçe yazılır, İngilizceleri `en.json` içindedir |
| `src/serverUrl.ts` | Sunucu adresinin nereden okunacağı |

## İlkeler

Arayüz kural hesaplamaz: modifier, HP, geçerli hamleler gibi her sayı sunucudan hazır gelir. Sunucu
(protokol 3) partiyi, kimin hangi karakteri oynadığını, GM'in önerdiği eylemleri, senaryonun adını ve
savaş durumunu gönderir. Oyuncu ilk girişte karakterini seçer; seçim tarayıcıda saklanır.

Savaşta harita, sıra ve sunucunun sunduğu hamleler (`TurnOptions`) görünür; seçilen hamle sunucuya
gider ve kural motoru onu yeniden denetler. Tur toplama (herkesin eylemini bekleme) henüz sunucuda
olmadığı için yalnızca deneme kipinde var.

Grup paneli varsayılan olarak dar bir ikon şerididir: her karakterin çevresindeki mavi halka HP oranını
gösterir ve HP düştükçe sağdan açılır. Oktan genişletilince tam kart görünür; tercih tarayıcıda
saklanır. Sahnenin arkasındaki görsel, partinin bulunduğu yerin `scene` etiketine göre seçilir.

Eylem kutusundaki mikrofon düğmesi tarayıcının kendi konuşma tanımasını oyunun dilinde kullanır
(`src/useDictation.ts`). Söylenen kutuya yazılır, oyuncu düzeltip gönderir. Chrome ve Safari'de çalışır,
Firefox'ta düğme kapalı görünür. Android'de duraklamalarda dinlemeyi sürdürür,
söz bitince kapanır; iPhone'da her basışta tek söyleyiş dinler. HTTPS ya da localhost ister; ses, tarayıcının seçtiği tanıma servisine
gidebilir.
