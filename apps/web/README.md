# @dnd/web

Oyunun tarayıcı arayüzü: React, Vite, yalnızca koyu tema. Ekranların ve akışların
tasarımı: https://claude.ai/artifact/6FaXpzWrcxenpNrcgsDSvU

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
| `src/route.ts` | Adresler: `/` partiler, `/games/<masa>` bir masa; davet linkini okur ve yazar |
| `src/account/` | Giriş ve kayıt ekranı; partiler, davet, karakterler ve maceralar (`/api/me`); `TableGate.tsx` adresten masaya geçirir |
| `src/live/adapt.ts` | Sunucunun karakter görünümünü ekranların çizdiği biçime çevirir |
| `src/components/` | Ekran parçaları: grup, sahne ve eylem çubuğu, yan panel, zar anı |
| `src/creation/` | Karakter oluşturma: hazır karakterler ve yedi adım. Seçenekler `/api/creation`'dan, denetim `/api/characters/preview`'dan gelir; Türkçe açıklamalar `@dnd/srd-data/tr` içinden. Aynı ekran seviye atlamada da kullanılır; `PrepareSpells.tsx` hazır büyüleri değiştirir |
| `src/components/Scenarios.tsx` | Senaryo seçimi (`/api/scenarios`, `start_scenario`); üst çubuktaki sahne adına basınca açılır |
| `src/scenes.ts`, `src/assets/scenes/` | Hikaye panelinin arka plan görselleri; dosya adı sahne etiketidir (`lighthouse.jpg`) |
| `scripts/fetch-scenes.mjs` | Wikimedia Commons'tan kamu malı sahne görseli arar ve indirir |
| `src/components/Icon.tsx`, `src/iconPaths.ts` | İkonlar (game-icons.net, bkz. `NOTICE.md`) ve zar biçimleri |
| `src/labels.ts` | Kural terimlerinin yazımı. D&D terimleri İngilizce kalır |
| `src/serverUrl.ts` | Sunucu adresinin nereden okunacağı |

Arayüz kural hesaplamaz: modifier, HP, geçerli hamleler gibi her sayı sunucudan
hazır gelir. Sunucu (protokol 3) partiyi, kimin hangi karakteri oynadığını, GM'in
önerdiği eylemleri, senaryonun adını ve savaş durumunu gönderir. Oyuncu ilk girişte
karakterini seçer; seçim tarayıcıda saklanır. Savaşta bölgeler, sıra ve sunucunun
sunduğu hamleler (`TurnOptions`) düğme olarak görünür; seçilen hamle sunucuya gider
ve kural motoru onu yeniden denetler. Tur toplama (herkesin eylemini bekleme) henüz
sunucuda olmadığı için yalnızca deneme kipinde var.

Grup paneli varsayılan olarak dar bir ikon şerididir: her karakterin çevresindeki mavi
halka HP oranını gösterir ve HP düştükçe sağdan açılır. Oktan genişletilince tam kart
görünür; tercih tarayıcıda saklanır. Sahnenin arkasındaki görsel `GameView.sceneImage`
alanından gelir; sunucu henüz göndermediği için gerçek bağlantıda yalnızca hafif bir
ışık geçişi görünür.

Eylem kutusundaki mikrofon düğmesi tarayıcının kendi konuşma tanımasını kullanır
(`src/useDictation.ts`, dil `tr-TR`). Söylenen kutuya yazılır, oyuncu düzeltip gönderir.
Chrome ve Safari'de çalışır, Firefox'ta düğme kapalı görünür. HTTPS ya da localhost ister;
ses, tarayıcının seçtiği tanıma servisine gidebilir.
