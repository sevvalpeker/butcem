# Bütçem 💰

Kişisel bütçe takibi için basit, çevrimdışı çalışan bir Android uygulaması. Bütün veriler yalnızca telefonda saklanır; hiçbir sunucuya gönderilmez.

## Özellikler

- **Varlıklar:** Altın, gümüş (gram), dolar, euro ve Türk lirası; toplam varlık TL olarak hesaplanır.
- **Otomatik kurlar:** USD/TRY, EUR/TRY, gram altın ve gram gümüş fiyatları açılışta otomatik güncellenir (3 saatte bir). İstenirse elle de girilebilir.
- **Kredi kartları:** Limit, kullanılan tutar, taksitler, son ödeme günü, ödeme yapma ve düzenleme.
- **Faturalar:** Aylık son ödeme günü ve "ödendi" işareti.
- **Harcamalar:** Kategoriye göre kaydetme (nakit ya da kart), silince tutar geri eklenir; kategoriler düzenlenebilir.
- **Aylık özet:** Harcama, taksit ve faturaların toplamı; kategori grafiği.
- **Hatırlatıcılar:** Uygulama kapalıyken de son ödemesine 3 gün ya da daha az kalan kart ve faturalar için her gün bildirim.
- **Yedekleme:** Verileri JSON dosyası olarak dışa aktarma ve geri yükleme.
- **Görünüm:** Arka plan rengi ve fotoğrafı.

## Kur kaynağı

Kurlar ücretsiz ve anahtarsız [fawazahmed0/exchange-api](https://github.com/fawazahmed0/exchange-api) servisinden alınır (yedek adres: `currency-api.pages.dev`). Altın ve gümüş fiyatı uluslararası ons fiyatından gram fiyatına çevrilir. Bu yüzden kuyumcu ya da Kapalıçarşı gram fiyatından biraz farklı olabilir; kurlar günde birkaç kez güncellenir, anlık değildir.

## Yapı

| Dosya | Görevi |
|---|---|
| `app/src/main/assets/index.html` | Arayüz ve uygulama mantığının tamamı (HTML/CSS/JS, veriler `localStorage`'da) |
| `app/src/main/java/.../MainActivity.java` | WebView kabuğu; dosya seçme, yedek kaydetme ve kur indirme köprüsü |
| `app/src/main/java/.../ReminderReceiver.java` | Günlük ödeme hatırlatıcısı bildirimleri |

## Derleme

Gereksinimler: Android Studio (veya JDK 21 + Android SDK 36).

```bash
./gradlew assembleDebug        # APK: app/build/outputs/apk/debug/app-debug.apk
./gradlew testDebugUnitTest    # birim testleri
```

Windows'ta `gradlew.bat` kullanın. GitHub'a her gönderimde Actions iş akışı testleri çalıştırır ve debug APK'yı **Artifacts** olarak ekler.

## Gizlilik

Uygulama yalnızca kur bilgisini indirmek ve yazı tipini yüklemek için internete bağlanır. Kişisel verileriniz cihazdan çıkmaz; yedek dosyası yalnızca siz dışa aktardığınızda, seçtiğiniz yere kaydedilir.
