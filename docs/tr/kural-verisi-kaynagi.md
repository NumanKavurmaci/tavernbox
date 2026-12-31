# SRD verisinin kaynağı

[English](../../packages/srd-data/NOTICE.md) · **Türkçe**

Bu belgedeki yollar `packages/srd-data` klasörüne göredir.

`data/` klasöründeki JSON dosyaları [5e-bits/5e-srd-api](https://github.com/5e-bits/5e-srd-api)
deposundan (`packages/5e-database/src/2024/en`, commit `4a936a9`, 19 Aralık 2026) değiştirilmeden
kopyalandı. Depo [MIT lisanslıdır](../../packages/srd-data/LICENSE-5e-srd-api.md).

İçerik, Wizards of the Coast'un System Reference Document 5.2.1 belgesinden gelir:

> This work includes material from the System Reference Document 5.2.1 ("SRD 5.2.1") by Wizards of
> the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the
> Creative Commons Attribution 4.0 International License, available at
> https://creativecommons.org/licenses/by/4.0/legalcode.

## Güncelleme

Depoyu klonlayıp aynı klasördeki dosyaları `data/` üzerine kopyalamak yeterli. Ardından
`pnpm test` ile koleksiyonların hâlâ yüklendiğini doğrula.

## Ek veri (`data-extra/`)

5e-bits dosyalarında bulunmayan içerik bu klasörde, bu proje için yazılmış JSON dosyalarında durur;
`data/` klasörüne dokunulmaz.

- `class-options.json`: Sorcerer'ın Metamagic seçenekleri (10) ve Warlock'un Eldritch Invocation
  seçenekleri (28). İçerik SRD 5.2.1'dendir; dosyada yalnızca adlar ve yapısal alanlar (bedel, en
  düşük seviye, ön koşul, ilgili büyü) vardır, kural metni `tr/features.json` içindeki `options`
  bölümünde Türkçe özet olarak durur. Kaynak olarak D&D Beyond'daki 2024 Sorcerer ve Warlock sınıf
  sayfaları kullanıldı (Aralık 2026).

  Listede ayrıca Battle Master'ın 20 maneuver'ı vardır.
- `subclasses.json`: SRD'de olmayan 37 alt sınıf ve özellikleri (188), her zaman hazır
  büyüleriyle. 36'sı Player's Handbook 2024'ten, Shadow Sorcery *Ravenloft: The Horrors Within*
  (2026) kitabından. `third-caster.json`: Eldritch Knight ile Arcane Trickster'ın ortak büyü tablosu.
- `spells.json`: SRD'de olmayan 52 Player's Handbook 2024 büyüsü, `data/` dosyalarının biçiminde.
  Bunlarla kitabın 0-6. seviye büyülerinin tamamı veride bulunur. Açıklamalar bu proje için yazılmış
  özetlerdir, kitabın metni değildir. Sayılar dnd2024.wikidot.com ve dnd-notes-7fb.pages.dev ile
  karşılaştırıldı (Toll the Dead ve Word of Radiance aidedd.org ile de).
- `feats.json`: proje için seçilen, SRD'de olmayan 38 Player's Handbook 2024 feat'i (6 Origin, 5
  Fighting Style, 22 General, 5 Epic Boon). Crafter'ın Fast Crafting
  tablosu kural motorundadır (`FAST_CRAFTING`).
- `backgrounds.json`: SRD'de olmayan 12 Player's Handbook 2024 background'u. Kısa biçimde yazılıdır;
  `src/raw.ts` SRD dosyalarının biçimine çevirir. Eşya ve altın toplamının 50 GP ettiği testle denetlenir.
- `species.json`: Player's Handbook 2024'teki Aasimar ve özellikleri, `data/` dosyalarının biçiminde.
- `wild-magic-surge.json`: Wild Magic Surge tablosu (25 satır).
- `monster-initiative.json`: Initiative bonusu Dexterity modifier'dan yüksek olan 118 canavarın
  bonusu. Sayılar SRD 5.2.1'den, [open5e/open5e-api](https://github.com/open5e/open5e-api) verisi
  üzerinden alındı; Archmage +6 olarak düzeltildi.
- `monsters.json`: `data/` dosyalarında bulunmayan Octopus. Stat block SRD 5.2.1'dendir.
- `spell-components.json`: büyü malzemeleri kuralının sattığı 56 fiyatlı malzemenin adı, metni ve ağırlığı. Kitap bunları
  büyülerin içinde anar ama listesini vermez. Fiyatlar büyülerin istediği değerlerdir (kural motorunda
  `COMPONENT_ITEMS`); adlar, metinler ve ağırlıklar bu proje için yazıldı.

Alt sınıflar, büyüler, feat'ler, background'lar, maneuver'lar ve Aasimar SRD'nin parçası değildir ve CC-BY-4.0 kapsamında değildir.
İngilizce ve Türkçe metinler kitaptan kopyalanmadı, kuralların kısa anlatımı olarak yazıldı; sayılar
Aralık 2026'da dnd-notes-7fb.pages.dev ve (Shadow Sorcery için) dnd2024.wikidot.com sayfalarıyla,
Aasimar internetteki iki kural özetiyle karşılaştırıldı.

`src/raw.ts` bu dosyaları `data/` ile aynı görünümlerde birleştirir: `getSubclass`, `getFeature`,
`getSpell` ve `getFeat` ikisini de bulur.

`data-extra/magic-item-variants.json`, SRD'de tek kayıt olup birkaç türü olan 13 magic item'ı (Ring of
Resistance, Belt of Giant Strength, Ioun Stone gibi) tür başına bir kayda ayırır; index `<eşya>-<tür>`
biçimindedir. Kurallar eşyanın SRD 5.2.1 metninden gelir; kayıtları `src/magic-item-variants.ts` kurar,
asıl kayıt da yalnızca `variants` listesini taşır.

## Türkçe açıklamalar

`tr/` klasöründeki dosyalar bu proje için yazıldı: kural metinlerinin Türkçe, kısaltılmış
anlatımlarıdır. SRD 5.2.1'den gelenler aynı CC-BY-4.0 atfı kapsamındadır. Adlar ve kural terimleri (Fireball, Advantage,
saving throw) bilerek İngilizce bırakılmıştır. Anahtarlar `data/` ve `data-extra/` dosyalarındaki `index`
değerleridir; `pnpm test` her anahtarın veride karşılığı olduğunu denetler. Lanetli bir magic item'ın
metni lanetten söz etmez, çünkü onu oyuncular okur; GM laneti kural metninde bulur.

## İngilizce açıklamalar

`en/` klasörü üretilir, elle değiştirilmez: `pnpm --filter @dnd/srd-data build:en`. `tr/` ile aynı
dosyaları ve anahtarları taşır. Metin, `data/` ve `data-extra/` içindeki kural metninden gelir; orada
bulunmayan ya da listede gösterilemeyecek kadar uzun olanlar için `data-extra/descriptions-en.json`
içindeki 505 kısa açıklama kullanılır (bu proje için yazıldı). `pnpm test` üretilen dosyaların güncel
olduğunu denetler. Kod, dili `ruleTexts(section, language)` ve `ruleText(section, index, language)` ile seçer.
