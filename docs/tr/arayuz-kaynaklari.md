# Üçüncü taraf içerik

[English](../../apps/web/NOTICE.md) · **Türkçe**

Bu belgedeki yollar `apps/web` klasörüne göredir.

Çizerlerin ve ikonların tam listesi yalnızca [NOTICE.md](../../apps/web/NOTICE.md) içindedir; yeni ikon oraya eklenir. Rehberin ikonları bunun dışındadır.

## İkonlar

Arayüzdeki ikonlar [game-icons.net](https://game-icons.net) koleksiyonundan alındı ve
[CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) ile lisanslıdır. Yalnızca ön plan yolu alındı,
renk arayüzde `currentColor` ile veriliyor. Savaş haritasındaki yaratık ikonlarının çizerleri
[src/battle/NOTICE.md](../../apps/web/src/battle/NOTICE.md) içindedir.

Rehberin ikonları (`src/guide/iconPaths.json`) aynı koleksiyondandır. Hangi kaydın hangi ikonu
gösterdiği ve çizeri `src/guide/icons.json` içindedir, oyun bunları `/guide/credits` adresinde
listeler. Yolları `scripts/guide-icons.mjs` yazar.

Zar biçimleri (d4 ile d100 arası) ve ok işaretleri bu proje için çizildi.

## Canavar ve sahne görselleri

`src/assets/creatures/` içindeki yaratık görselleri The Battle for Wesnoth (görseline göre GNU GPL 2 ya da sonrası,
CC BY-SA 4.0 ya da CC0) ve
Wikimedia Commons'tan alındı; her birinin çizeri, lisansı ve kaynağı
[CREDITS.md](../../apps/web/src/assets/creatures/CREDITS.md) dosyasında.

`src/assets/scenes/` içindeki görseller sahne etiketiyle adlandırılır. Wikimedia Commons'tan alınan kamu malı tabloların kaynağı
aynı klasördeki `credits.json` dosyasındadır (`scripts/fetch-scenes.mjs` yazar).
`sky-castle.jpg` ve `cellar.jpg` ChatGPT ile bu oyun için üretildi (22 Aralık 2026).

## Adım sesleri

`src/assets/steps/steps.mp3` içindeki adımlar, hepsi [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) ile
kamu malına bırakılmış kayıtlardan kesildi ve birleştirildi. Kaynakların listesi [NOTICE.md](../../apps/web/NOTICE.md) içindedir.
