# Bütçem 💰

Kişisel bütçe takibi için basit, çevrimdışı çalışan bir Android uygulaması. Bütün veriler yalnızca telefonda saklanır; hiçbir sunucuya gönderilmez.

## Özellikler

- **Varlıklar:** Altın, gümüş (gram), dolar, euro ve Türk lirası; toplam varlık TL olarak hesaplanır.
- **Ay sonu tahmini:** Eldeki paradan bekleyen fatura, ekstre ve tekrarlayan ödemeleri düşer; ay sonunda ne kalacağını ve günde en fazla ne harcanabileceğini gösterir.
- **Döviz ve altın alım satımı:** Alışta hesaptan TL düşer, varlık artar; satışta tersi.
- **Hesaplar:** Nakit, banka ve birikim hesapları ayrı bakiyeyle; hesaplar arası aktarma.
- **Otomatik kurlar:** USD/TRY, EUR/TRY, gram altın ve gram gümüş fiyatları açılışta otomatik güncellenir (3 saatte bir). İstenirse elle de girilebilir.
- **Kredi kartları:** Limit, kullanılan tutar, hesap kesim gününe göre ekstre ve sonraki döneme kalan borç, taksitler, son ödeme günü, ödeme yapma ve düzenleme.
- **Faturalar:** Aylık son ödeme günü ve "ödendi" işareti.
- **Ödeme takvimi:** Kart, fatura, taksit ve tekrarlayan işlemler ay görünümünde; bir yıl ilerisine kadar. Bu ayın kart ve faturaları buradan ödenebilir.
- **Sık kullanılanlar:** Kahve, ulaşım gibi harcamalar tek dokunuşla eklenir.
- **Dövizli harcama:** Dolar ya da euroyla girilen tutar güncel (ya da elle yazılan) kurla TL'ye çevrilir.
- **Taksitli harcama:** Toplam tutar ve taksit sayısı girilir; her ayın payı kendi ayına yazılır.
- **Tekrarlayan işlemler:** Maaş, burs, kira ve abonelikler her ay kendiliğinden eklenir.
- **Bütçe limitleri:** Kategori başına aylık limit; %80'e gelince ve aşılınca uyarı.
- **Gelir ve harcamalar:** Tarihli kayıt, sonradan düzenleme ve silme; hesap ve kart bakiyesi kendiliğinden düzeltilir. Yanlışlıkla yapılan işlem "Geri al" ile döner.
- **Aylık özet:** Gelir, gider ve kalan tutar; son 6 ayın grafiği, önceki ayla karşılaştırma, arama ve filtre.
- **Birikim hedefleri:** Hedef tutar, ilerleme ve ayda ne kadar ayırmak gerektiği.
- **Varlık geçmişi:** Toplam varlığın, altının, dövizin ve gümüşün zaman içindeki TL değeri.
- **Ana ekran widget'ı:** Bu ayın kalanı ve tek dokunuşla harcama ekleme.
- **Hatırlatıcılar:** Uygulama kapalıyken de son ödemesine 3 gün ya da daha az kalan kart ve faturalar için her gün bildirim.
- **Yedekleme:** Verileri JSON dosyası olarak dışa aktarma ve geri yükleme; istenirse seçilen klasöre haftalık otomatik yedek (son 8 yedek tutulur).
- **Uygulama kilidi:** Parmak izi ya da telefonun ekran kilidi.
- **İlk açılış rehberi:** Hesap, gelir ve kart üç adımda girilir; istenirse atlanır.
- **Dil:** Türkçe ve İngilizce.
- **Erişilebilirlik:** Ekran okuyucu için adlandırılmış düğme ve alanlar, telefonun büyük yazı ayarına uyan düzen, yeterli renk kontrastı.
- **Görünüm:** Koyu, açık ya da telefona uyan tema; arka plan rengi ve fotoğrafı.

## Kur kaynağı

Kurlar ücretsiz ve anahtarsız [fawazahmed0/exchange-api](https://github.com/fawazahmed0/exchange-api) servisinden alınır (yedek adres: `currency-api.pages.dev`). Altın ve gümüş fiyatı uluslararası ons fiyatından gram fiyatına çevrilir. Bu yüzden kuyumcu ya da Kapalıçarşı gram fiyatından biraz farklı olabilir; kurlar günde bir kez güncellenir, anlık değildir.

## Yapı

| Dosya | Görevi |
|---|---|
| `app/src/main/assets/index.html`, `css/app.css` | Ekranlar ve görünüm |
| `app/src/main/assets/js/i18n.js` | Çeviriler: kodda Türkçe metin yazılır, İngilizcesi buradaki sözlüktedir |
| `app/src/main/assets/js/core.js` | Hesaplar ve veri doğrulama (ekrandan bağımsız, testli) |
| `app/src/main/assets/js/store.js` | Veriyi veritabanı satırlarına bölme, değişenleri bulma |
| `app/src/main/assets/js/ui.js` | Onay pencereleri ve grafikler |
| `app/src/main/assets/js/app.js` | Ekranların işleyişi |
| `app/src/main/java/.../MainActivity.java` | WebView kabuğu; veri, dosya, kur ve kilit köprüsü |
| `app/src/main/java/.../BudgetDatabase.java`, `Record*.java`, `StateJson.java` | SQLite (Room) veritabanı |
| `app/src/main/java/.../L10n.java` | Bildirim ve widget metinlerini uygulamanın dilinde verir |
| `app/src/main/java/.../BudgetWidget.java` | Ana ekran widget'ı |
| `app/src/main/java/.../BackupWorker.java` | Haftalık otomatik yedek |
| `app/src/main/java/.../ReminderReceiver.java` | Günlük ödeme hatırlatıcısı bildirimleri |
| `tests/` | JavaScript testleri |

Veriler 1.3.0'dan itibaren SQLite'ta durur; eski sürümün kayıtları ilk açılışta taşınır. 1.4.0'da tek TL bakiyesi "Nakit" hesabına dönüşür.

## Derleme

Gereksinimler: Android Studio (veya JDK 21 + Android SDK 36).

```bash
./gradlew assembleDebug        # APK: app/build/outputs/apk/debug/app-debug.apk
./gradlew testDebugUnitTest    # Java birim testleri
./gradlew connectedDebugAndroidTest  # veritabanı testleri (bağlı cihaz ya da emülatör gerekir; uygulamayı cihazdan kaldırır)
node --test "tests/*.test.js"  # JavaScript testleri (Node 22 veya üstü)
```

Windows'ta `gradlew.bat` kullanın. GitHub'a her gönderimde Actions iş akışı testleri çalıştırır ve debug APK'yı **Artifacts** olarak ekler.

Windows'ta kullanıcı klasörünün adında Türkçe harf varsa Gradle "Unable to establish loopback connection" hatası verebilir. Çözümü, derlemeden önce şunu çalıştırmaktır:

```powershell
$env:JAVA_TOOL_OPTIONS="-Djdk.net.unixdomain.tmpdir=C:/Users/Public"
```

## Yayınlama

`v1.5.0` gibi bir etiket gönderilince Actions imzalı APK'yı üretip **Releases** sayfasına ekler. Etiket, `app/build.gradle` içindeki `versionName` ile aynı olmalı; her sürümde `versionCode` da artırılmalıdır.

Bir kez yapılacak hazırlık:

1. İmza anahtarı oluşturun (parolayı siz belirlersiniz):
   ```powershell
   & "C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe" -genkeypair -keystore "$env:USERPROFILE\butcem-release.jks" -alias butcem -keyalg RSA -keysize 2048 -validity 10000
   ```
2. Anahtarı metin olarak panoya kopyalayın:
   ```powershell
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("$env:USERPROFILE\butcem-release.jks")) | Set-Clipboard
   ```
3. GitHub deposunda **Settings → Secrets and variables → Actions** altına `KEYSTORE_BASE64` (panodaki metin), `KEYSTORE_PASSWORD` ve `KEY_ALIAS` (`butcem`) değerlerini ekleyin.

Anahtar dosyasını ve parolayı yedekleyin, depoya eklemeyin. Kaybolursa kurulu uygulamalar güncellenemez.

## Gizlilik

Uygulama yalnızca kur bilgisini indirmek için internete bağlanır ve verilerinizi hiçbir sunucuya göndermez. Yedek dosyaları yalnızca sizin seçtiğiniz yere kaydedilir. Telefonda Google yedeklemesi açıksa Android, diğer uygulamalar gibi Bütçem'in verisini de Google hesabınıza yedekleyebilir.

Yazı tipi: [Space Grotesk](https://github.com/floriankarsten/space-grotesk), SIL Open Font License 1.1.
