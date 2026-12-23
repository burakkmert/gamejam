# Yaratıcı girdiler (madde 10)

## Ayarlar

- Her etkinlikte varsayılan olarak **iki kavram, iki renk ve bir cümle** istenir. Organizatör **Yaratıcı girdiler** sekmesinden sayıları 0–5 arasında değiştirebilir.
- Son düzenleme zamanı ayarlanabilir. Boş bırakılırsa Game Jam (yarışma) aşamasının başlangıcı kullanılır. Süre dolunca girdiler değiştirilemez.

## Katılımcı

- `/etkinlik/[slug]/yaratici` sayfasından girdilerini girer. Paneldeki **Yaratıcı girdiler** bağlantısı buraya gider.
- Kurallar:
  - kavram en fazla 40 karakter,
  - renk `#RRGGBB` biçiminde (büyük harfe çevrilerek saklanır),
  - cümle en fazla 200 karakter.
- Boş bırakılan alan kaydedilmez; süre bitene kadar tamamlanabilir.

## Gizlilik

- Takımlar kurulana kadar girdiyi **yalnızca sahibi** görür. Takımlar kurulduktan sonra **takım arkadaşları** da görür (takım çalışma alanındaki "Takımın yaratıcı girdileri" bölümü).
- Takımdan çıkarılan kişi eski takımının girdilerini artık göremez; eski takım arkadaşları da onun girdilerini görmez.
- Organizatör ve eğitmenler içerik görmez; organizatör yalnızca kimin kaç girdisinin eksik olduğunu görür.
- Kural sorguda uygulanır: `visibleOwnerIds` görüntüleyen kişinin kendisini ve güncel takım arkadaşlarını döndürür; veritabanından yalnızca onların girdileri okunur.
