/*
 * Dil desteği. Kodda ve index.html'de Türkçe metin yazılır; İngilizcesi aşağıdaki sözlükten bulunur.
 * {ad} yer tutucuları tr('...', { ad }) ile doldurulur. Sözlükte eksik kalan metni tests/i18n.test.js yakalar.
 */
const I18n = (() => {
  const s = (n, word) => `${n} ${word}${Number(n) === 1 ? '' : 's'}`;
  const EN = {
    // Genel
    'Tamam': 'OK', 'Evet': 'Yes', 'Vazgeç': 'Cancel', 'Kaydet': 'Save', '💾 Kaydet': '💾 Save', 'Sil': 'Delete', 'Düzenle': 'Edit',
    'Geri al': 'Undo', 'Ana Sayfa': 'Home', 'Ekle': 'Add', 'Takvim': 'Calendar', 'Özet': 'Summary', 'Ayarlar': 'Settings',
    'Açıklama': 'Description', 'Tarih': 'Date', 'Kategori': 'Category', 'Tutar': 'Amount', 'Tutar (₺)': 'Amount (₺)', 'Tür': 'Type',
    'Gelir': 'Income', 'Harcama': 'Expense', 'Harcamalar': 'Expenses', 'Diğer': 'Other', 'Nakit': 'Cash', 'Kredi Kartı': 'Credit card',
    'Değer': 'Value', 'Ay': 'Month', ' mn': 'M', ' bin': 'K',
    'Tablo olarak göster': 'Show as table', 'Aylık gelir ve harcama': 'Monthly income and expenses', 'Varlık değeri geçmişi': 'Asset value history',
    'Geçerli bir tutar girin.': 'Enter a valid amount.',
    'Geçerli bir tarih seçin. İleri tarih seçilemez.': 'Pick a valid date. Future dates are not allowed.',
    '“{name}” silindi': '“{name}” deleted', '“{name}” silinsin mi?': 'Delete “{name}”?', 'Geri alındı': 'Undone',
    'Uygulamadan çıkılsın mı?': 'Exit the app?', 'Çık': 'Exit',
    'Pencereyi kapat': 'Close', 'Atla': 'Skip', 'İleri': 'Next', 'Geri': 'Back', 'Bitir': 'Finish', 'Renk: {color}': 'Colour: {color}',
    // Ay sonu tahmini
    'Ay Sonu Tahmini': 'Month-end forecast', 'Günde en fazla ₺ {amount} harcarsanız ay sonunu çıkarırsınız.': 'Spend at most ₺ {amount} a day to make it to the end of the month.',
    'Bekleyen ödemeler eldeki parayı aşıyor.': 'Upcoming payments are more than the money you have.', 'Nasıl hesaplandı?': 'How is this calculated?', 'Nakit ve banka hesapları': 'Cash and bank accounts',
    'Kart ekstreleri': 'Card statements', 'Bekleyen faturalar': 'Unpaid bills', 'Tekrarlayan ödemeler': 'Repeating payments', 'Ay sonunda kalan': 'Left at month end',
    'Birikim hesapları, döviz ve altın sayılmaz. Kartla yapılacak yeni harcamalar sonraki ekstreye girebilir.': 'Savings accounts, foreign currency and gold are not counted. New card spending may land on the next statement.',
    'Hesap kesim günü girilmeyen kartta kesim, son ödemeden 10 gün önce varsayıldı.': 'For cards without a statement day, it is assumed to be 10 days before the due date.',
    // Ekstre
    'Hesap Kesim Günü (isteğe bağlı)': 'Statement day (optional)', 'Yazarsanız ekstre tutarı ve gelecek döneme kalan borç ayrı gösterilir.': 'If set, the statement amount and the debt left for later are shown separately.',
    'Ekstre · son ödeme {date}': 'Statement · due {date}', '{cut} ekstresi · son ödeme {date}': '{cut} statement · due {date}', 'Sonraki dönemlere kalan': 'Left for later statements',
    // Alım satım
    '💱 Döviz / Altın Al-Sat': '💱 Buy / sell currency or gold', 'Döviz ve Altın Al-Sat': 'Buy or sell currency and gold', 'Aldım': 'I bought', 'Sattım': 'I sold', 'Ne?': 'What?', 'Miktar': 'Quantity', 'Toplam Tutar (₺)': 'Total amount (₺)',
    'Dolar': 'US dollar', 'Euro': 'Euro', 'Hangi Hesaptan?': 'From which account?', 'Birim fiyat: ₺ {price} (uygulamadaki kur ₺ {rate})': 'Unit price: ₺ {price} (rate in the app ₺ {rate})',
    'Miktarı ya da tutarı yazın, diğeri kurdan hesaplanır. Bankanızın verdiği rakam farklıysa düzeltebilirsiniz.': 'Type the quantity or the amount and the other is worked out from the rate. Correct it if your bank’s figure differs.',
    'Miktarı ve tutarı girin.': 'Enter a quantity and an amount.', 'Elinizde yalnızca {have} var.': 'You only have {have}.', '✅ Alış kaydedildi': '✅ Purchase saved', '✅ Satış kaydedildi': '✅ Sale saved',
    '{name} alışı': 'Bought {name}', '{name} satışı': 'Sold {name}', 'Yalnızca alım satımlar': 'Trades only',
    // Rehber
    'Bütçem’e hoş geldiniz': 'Welcome to Bütçem', 'Üç kısa adımda kuralım. Bilmediğinizi boş bırakın, hepsi sonradan değiştirilebilir. Verileriniz yalnızca bu telefonda kalır.': 'Let’s set things up in three short steps. Leave blank what you do not know; everything can be changed later. Your data stays on this phone.',
    'Adım {n} / 3': 'Step {n} of 3', 'Şu an ne kadar paranız var?': 'How much money do you have now?', 'Harcamalar bu tutarlardan düşülür.': 'Expenses are taken from these amounts.', 'Nakit (₺)': 'Cash (₺)', 'Bankada (₺)': 'In the bank (₺)',
    'Her ay geliriniz var mı?': 'Do you have a monthly income?', 'Maaş, burs ya da harçlık her ay kendiliğinden eklenir.': 'Salary, scholarship or allowance is added every month automatically.', 'Gelirin Adı': 'Income name', 'Maaş': 'Salary', 'Ayın Kaçında Yatıyor?': 'Which day of the month?',
    'Kredi kartınız var mı?': 'Do you have a credit card?', 'Son ödeme günü yaklaşınca hatırlatılır. Başka kartları sonra ekleyebilirsiniz.': 'You get a reminder before the due date. You can add more cards later.', 'Şu Anki Borç (₺)': 'Current debt (₺)', 'Son Ödeme Günü': 'Due day',
    // Kayıt
    'Kayıtlı veriler okunamadığı için değişiklikler kaydedilmiyor. Uygulamayı kapatıp yeniden açın.': 'Your saved data could not be read, so changes are not being saved. Close the app and open it again.',
    'Veriler kaydedilemedi. Telefonda boş yer olup olmadığını kontrol edin.': 'Could not save. Check that your phone has free space.',
    'Veriler kaydedilemedi: depolama alanı doldu. Arka plan fotoğrafını kaldırmayı deneyin.': 'Could not save: storage is full. Try removing the background photo.',
    'Kayıtlı veriler okunamadı. Verileriniz silinmedi; uygulamayı kapatıp yeniden açmayı deneyin.': 'Your saved data could not be read. Nothing was deleted; try closing the app and opening it again.',
    // Varlıklar ve hesaplar
    'Toplam Varlık (₺)': 'Total assets (₺)', 'Altın (gr)': 'Gold (g)', 'Dolar ($)': 'US dollar ($)', 'Euro (€)': 'Euro (€)',
    'Türk Lirası': 'Turkish lira', 'Türk lirası': 'Turkish lira', 'Gümüş (gr)': 'Silver (g)', '{n} gr': '{n} g',
    '{n} hesap': p => s(p.n, 'account'), 'Varlıkları düzenle': 'Edit assets', 'Varlık Ekle / Güncelle': 'Add / update assets',
    'Altın (gram)': 'Gold (grams)', 'Gümüş (gram)': 'Silver (grams)',
    'TL bakiyelerini Ana Sayfa’daki Hesaplar bölümünden düzenleyin.': 'Edit lira balances in the Accounts section on the Home screen.',
    'Hesap': 'Account', 'Hesaplar': 'Accounts', 'Hesap Ekle': 'Add account', '＋ Hesap Ekle': '＋ Add account', 'Hesabı Düzenle': 'Edit account',
    'Hesap Adı': 'Account name', 'Bakiye (₺)': 'Balance (₺)', 'Vadesiz hesap': 'Checking account', 'Banka hesabı': 'Bank account', 'Birikim hesabı': 'Savings account',
    '⇄ Hesaplar Arası Aktar': '⇄ Transfer between accounts', 'Hesaplar Arası Aktarma': 'Transfer between accounts', 'Nereden': 'From', 'Nereye': 'To', '⇄ Aktar': '⇄ Transfer',
    'Farklı iki hesap seçin.': 'Pick two different accounts.', '“{name}” hesabında yalnızca ₺ {left} var.': '“{name}” only has ₺ {left}.',
    '✅ Aktarıldı': '✅ Transferred', 'Aktarma': 'Transfer', 'Aktarma silindi': 'Transfer deleted', 'Silinmiş hesap': 'Deleted account',
    'En az bir hesap olmalı.': 'You need at least one account.',
    'Hesaptaki ₺ {amount} nereye geçsin? Bu hesabın hareketleri listede kalır.': 'Where should the remaining ₺ {amount} go? This account’s transactions stay in the list.',
    'Hiçbirine (toplamdan çıksın)': 'Nowhere (remove from total)', 'Bu hesabın hareketleri listede kalır.': 'This account’s transactions stay in the list.',
    // Varlık geçmişi
    'Varlık Geçmişi': 'Asset history', 'Varlık türü': 'Asset type', 'Dönem': 'Period', 'Toplam': 'Total', 'Altın': 'Gold', 'Döviz': 'Foreign currency', 'Gümüş': 'Silver',
    'Son 30 gün': 'Last 30 days', 'Son 6 ay': 'Last 6 months', 'Son 1 yıl': 'Last year', 'Tümü': 'All',
    'Grafik, uygulamayı kullandığınız her gün için bir kayıt tutar. En az iki günlük kayıt oluşunca burada görünür.': 'The chart keeps one record for each day you use the app. It appears here once there are at least two days.',
    'Değişmedi': 'No change',
    // Hedefler
    'Birikim Hedefleri': 'Savings goals', '＋ Hedef Ekle': '＋ Add goal', 'Hedef Ekle': 'Add goal', 'Hedefi Düzenle': 'Edit goal', 'Hedef': 'Goal',
    'Hedefin Adı': 'Goal name', 'Yeni bilgisayar': 'New laptop', 'Hedef Tutar (₺)': 'Target amount (₺)', 'Şu Ana Kadar Biriken (₺)': 'Saved so far (₺)', 'Hedef Ay (isteğe bağlı)': 'Target month (optional)',
    'Hedefe para eklemek varlıklarınızı değiştirmez, yalnızca ne kadar ayırdığınızı gösterir.': 'Adding money to a goal does not change your assets; it only shows how much you have set aside.',
    '🎉 Hedefe ulaşıldı': '🎉 Goal reached', 'Hedef ayı geçti, ₺ {left} kaldı': 'Target month passed, ₺ {left} to go', '{month} için ayda ₺ {amount} ayırın': 'Save ₺ {amount} a month for {month}', '₺ {left} kaldı': '₺ {left} left',
    '＋ Para Ekle': '＋ Add money', 'Hedef tutarı girin.': 'Enter a target amount.', '{name} için eklenecek tutar (₺)': 'Amount to add to {name} (₺)', '🎉 Hedefe ulaştınız!': '🎉 You reached your goal!', '✅ Hedefe eklendi': '✅ Added to goal',
    // Kartlar
    'Kredi Kartları': 'Credit cards', '＋ Kredi Kartı Ekle': '＋ Add credit card', 'Kredi Kartı Ekle': 'Add credit card', 'Kartı Düzenle': 'Edit card', 'Kart': 'Card',
    'Banka / Kart Adı': 'Bank / card name', 'Kart Limiti (₺)': 'Card limit (₺)', 'Şu An Kullanılan (₺)': 'Currently used (₺)', 'Son Ödeme Tarihi (gün)': 'Payment due (day of month)', 'Aylık Taksit Ödemesi (₺)': 'Monthly installment payment (₺)',
    'Yalnızca uygulamaya harcama olarak girmediğiniz eski taksitler için. Yeni taksitli alışverişleri Ekle ekranından girin.': 'Only for older installments you have not entered as expenses. Enter new installment purchases on the Add screen.',
    'Kalan Taksit Sayısı': 'Installments left', 'Bu ay ödendi': 'Paid this month', 'Son ödeme: bugün': 'Due today', 'Son ödeme: {n} gün': p => `Due in ${s(p.n, 'day')}`,
    'Limit: ₺ {limit} · Ayın {day}. günü': 'Limit: ₺ {limit} · Day {day} of the month', 'Kullanılan: ₺ {used}': 'Used: ₺ {used}', 'Limit aşıldı: ₺ {over}': 'Over limit: ₺ {over}', 'Kalan: ₺ {left}': 'Left: ₺ {left}',
    'Aylık taksit: ₺ {amount}': 'Monthly installment: ₺ {amount}', 'Kalan taksit: {n}': 'Installments left: {n}', '💳 Ödeme Yap': '💳 Pay',
    '{name} için ödenen tutar (₺)': 'Amount paid for {name} (₺)', '₺ {amount} hangi hesaptan düşülsün?': 'Which account should ₺ {amount} come from?', 'Hiçbirinden düşme': 'Do not deduct', '✅ Ödeme kaydedildi': '✅ Payment saved',
    '“{name}” kartı silinsin mi? Bu kartla yapılan harcamalar listede kalır.': 'Delete the card “{name}”? Expenses made with it stay in the list.',
    // Faturalar
    'Kayıtlı Faturalar': 'Bills', '＋ Fatura Ekle': '＋ Add bill', 'Fatura Ekle': 'Add bill', 'Faturayı Düzenle': 'Edit bill', 'Fatura': 'Bill', 'Fatura Adı': 'Bill name', 'Elektrik': 'Electricity',
    'Son Ödeme Günü (ayın kaçı)': 'Due day (day of month)', '✓ Bu ay ödendi': '✓ Paid this month', 'Ödendi': 'Mark paid', '“{name}” ödendi': '“{name}” marked paid',
    // Kategoriler
    'Kategoriler': 'Categories', '＋ Kategori Ekle': '＋ Add category', 'Kategori Ekle': 'Add category', 'Kategoriyi Düzenle': 'Edit category', 'Simge ve Ad': 'Icon and name', 'Kategori adı': 'Category name',
    'Aylık Limit (₺)': 'Monthly limit (₺)', 'Limit yok': 'No limit', 'Aylık limit: ₺ {limit}': 'Monthly limit: ₺ {limit}',
    'Harcama limitin %80’ine gelince ve limit aşılınca uyarı gösterilir. Limit istemiyorsanız boş bırakın.': 'You get a warning at 80% of the limit and when you go over it. Leave empty for no limit.',
    'Kategori adı girin.': 'Enter a category name.', 'En az bir kategori olmalı.': 'You need at least one category.', 'Bu kategorideki {n} harcama “Diğer” olarak görünecek.': p => `${s(p.n, 'expense')} in this category will show as “Other”.`,
    'Limit aşıldı': 'Over limit', '🚨 Limit aşıldı': '🚨 Over limit', '⚠️ Limite yaklaşıyorsunuz': '⚠️ Close to your limit',
    '{name} için bu ay ₺ {spent} harcadınız. ₺ {limit} olan limiti ₺ {over} aştınız.': 'You spent ₺ {spent} on {name} this month. That is ₺ {over} over your ₺ {limit} limit.',
    '{name} limitinin {pct} kadarı doldu. Bu ay için ₺ {left} kaldı.': 'You have used {pct} of your {name} limit. ₺ {left} left for this month.',
    'Market': 'Groceries', 'Yeme-İçme': 'Food & drink', 'Giyim': 'Clothing', 'Hobi': 'Hobbies', 'Abonelik': 'Subscriptions', 'Ulaşım': 'Transport',
    // Ekle ekranı
    'Harcama Ekle': 'Add expense', 'Gelir Ekle': 'Add income', 'Kategori seç ve kaydet': 'Pick a category and save', 'Seçtiğiniz hesaba eklenir': 'Added to the account you pick',
    '💸 Harcama': '💸 Expense', '💰 Gelir': '💰 Income', 'Açıklama (isteğe bağlı)': 'Description (optional)', 'Maaş, burs, harçlık…': 'Salary, scholarship, allowance…',
    'Para Birimi': 'Currency', 'Kur (1 birim kaç ₺)': 'Rate (₺ per unit)', 'Geçerli bir kur girin.': 'Enter a valid rate.', '≈ ₺ {tl} olarak kaydedilir.': 'Saved as ≈ ₺ {tl}.', 'Tutarı yazın, TL karşılığı burada görünür.': 'Type an amount to see its value in lira.',
    'Bu kur yaklaşıktır; Ayarlar’dan güncelleyin ya da elle yazın.': 'This rate is approximate; update it in Settings or type your own.',
    'Geçmiş bir tarih için o günün kurunu elle yazabilirsiniz.': 'For a past date you can type that day’s rate.',
    'Ödeme Yöntemi': 'Payment method', 'Hangi Hesaba?': 'Into which account?', 'Taksit Sayısı': 'Installments', '1 (tek çekim)': '1 (pay in full)',
    'Ayda ₺ {amount}, {n} ay boyunca. Tutarın tamamı kart limitinden şimdi düşer.': '₺ {amount} a month for {n} months. The full amount uses your card limit now.', 'Toplam tutarı yazın; her ayın payı kendi ayına kaydedilir.': 'Enter the total; each month gets its own share.',
    'Taksit sayısı 1 ile {max} arasında olmalı.': 'Installments must be between 1 and {max}.', '💾 Harcamayı Kaydet': '💾 Save expense', '💾 Geliri Kaydet': '💾 Save income',
    'Hesapta ₺ {left} var, bu harcamadan az. Yine de kaydedilsin mi?': 'The account has ₺ {left}, less than this expense. Save anyway?',
    '✅ Gelir kaydedildi': '✅ Income saved', '✅ Harcama kaydedildi': '✅ Expense saved', '✅ {n} taksit kaydedildi': p => `✅ ${s(p.n, 'installment')} saved`,
    // Sık kullanılanlar
    'Sık Kullanılanlar': 'Quick add', 'Bunu sık kullanılanlara da ekle': 'Also add to quick add', 'Sık Kullanılanları Düzenle': 'Edit quick add', '✎ Düzenle': '✎ Edit',
    'Fiyat': 'Price', '{name} için yeni tutar ({cur})': 'New amount for {name} ({cur})', 'Bu kaydın kartı silinmiş. Düzenle’den silip yeniden ekleyin.': 'The card for this item was deleted. Remove the item under Edit and add it again.',
    '✅ {name} · ₺ {amount}': '✅ {name} · ₺ {amount}',
    // Hareketler
    'Harcamayı Düzenle': 'Edit expense', 'Geliri Düzenle': 'Edit income', 'Taksiti Düzenle ({no}/{count})': 'Edit installment ({no}/{count})', '💾 Değişikliği Kaydet': '💾 Save changes', '✅ Değişiklik kaydedildi': '✅ Changes saved',
    'Bu kayıt bir taksit; ödeme yöntemi değiştirilemez.': 'This is an installment; its payment method cannot be changed.', 'Silinmiş kart': 'Deleted card',
    '{fx} olarak girildi. Tutarı değiştirirseniz kur buna göre düzeltilir.': 'Entered as {fx}. If you change the amount, the rate is adjusted.',
    'Bu kayıt {count} taksitin {no}. taksiti. Hangisi silinsin? Silinen tutar kart borcundan düşülür.': 'This is installment {no} of {count}. Which should be deleted? The amount is taken off the card debt.',
    'Yalnızca bu taksit': 'Only this one', 'Tümü ({n})': 'All ({n})', '{no}/{count} taksit': 'installment {no}/{count}',
    'Hareketler': 'Transactions', '🔍 Açıklamada ara': '🔍 Search descriptions', 'Tüm hareketler': 'All transactions', 'Yalnızca gelirler': 'Income only', 'Yalnızca harcamalar': 'Expenses only', 'Yalnızca aktarmalar': 'Transfers only', 'Hareket bulunamadı': 'No transactions found', 'Hareket filtresi': 'Transaction filter',
    // Tekrarlayan
    'Her Ay Tekrarlananlar': 'Repeats every month', '＋ Tekrarlayan İşlem Ekle': '＋ Add repeating item', 'Tekrarlayan İşlem Ekle': 'Add repeating item', 'Tekrarlayan İşlemi Düzenle': 'Edit repeating item', 'Tekrarlayan': 'Repeating', 'Tekrarlayan harcama': 'Repeating expense',
    'Kira, maaş, burs, abonelik…': 'Rent, salary, scholarship, subscription…', 'Her Ayın Kaçında': 'Day of month', 'Başlangıç': 'Start', 'Bu aydan itibaren': 'From this month', 'Gelecek aydan itibaren': 'From next month',
    'Günü gelen işlem, uygulamayı ilk açtığınızda kendiliğinden eklenir.': 'When the day comes, the item is added the next time you open the app.', 'Ayın gününü 1 ile 31 arasında girin.': 'Enter a day between 1 and 31.',
    'Her ayın {day}. günü · sıradaki {date}': 'Day {day} of each month · next {date}', 'Her ayın {day}. günü · durduruldu': 'Day {day} of each month · paused', 'Durdur': 'Pause', 'Sürdür': 'Resume',
    'Maaş, burs, kira ve abonelikleri bir kez girin, her ay kendiliğinden eklensin.': 'Enter salary, scholarship, rent and subscriptions once and they are added every month.',
    've {n} işlem daha': 'and {n} more', '🔁 Tekrarlayan işlemler eklendi': '🔁 Repeating items added',
    // Takvim
    'Ödeme Takvimi': 'Payment calendar', 'Yaklaşan kart, fatura, taksit ve abonelikler': 'Upcoming cards, bills, installments and subscriptions', 'Önceki ay': 'Previous month', 'Sonraki ay': 'Next month',
    'Bekleyen ödeme': 'Upcoming payment', 'Beklenen gelir': 'Expected income', 'Tamamlandı': 'Done', 'Planlanan ödemeler': 'Planned payments', 'Henüz ödenmeyen': 'Not paid yet',
    'Kart borçları bu toplama dahil değil; taksit ve kart harcamaları zaten ayrı kayıtlı.': 'Card debt is not included here; installments and card expenses are already recorded separately.',
    'Bu ay planlı ödeme yok.': 'Nothing planned this month.', 'Bu gün için ödeme yok.': 'Nothing on this day.', 'Ödeme günü geçti': 'Past due', 'Bekliyor': 'Upcoming', 'Eklendi': 'Added', 'Ödendi ✓': 'Paid ✓', 'Taksit': 'Installment', 'Tekrarlayan ödeme': 'Repeating payment', 'Kart son ödeme günü': 'Card due date', 'Tüm ayı göster': 'Show whole month',
    // Özet
    'Gelir ve giderler': 'Income and expenses', 'Kredi Taksitleri': 'Card installments', 'Faturalar (ödenen)': 'Bills (paid)', 'Faturalar (bekleyen)': 'Bills (upcoming)', 'Toplam gider': 'Total expenses', 'BU AY KALAN': 'LEFT THIS MONTH', 'KALAN': 'LEFT',
    'Bu ay henüz gelmedi; yalnızca kaydedilmiş taksitler görünüyor.': 'This month has not started; only recorded installments are shown.', 'Faturalar ve kartlara girilen eski taksitler yalnızca içinde bulunulan ay için gösterilir.': 'Bills and older card installments are only shown for the current month.',
    'Son 6 Ay': 'Last 6 months', 'değişmedi': 'did not change', '{pct} arttı': 'up {pct}', '{pct} azaldı': 'down {pct}', 'Toplam harcama': 'Total spending',
    '{month} ile karşılaştırma': 'Compared with {month}', '{month} ile karşılaştırma (iki ayın da ilk {n} günü)': p => `Compared with ${p.month} (first ${s(p.n, 'day')} of both months)`, 'Karşılaştırma için önceki ayda da harcama kaydı gerekir.': 'A comparison needs expenses in the previous month too.',
    'Bütçe Limitleri': 'Budget limits', '🚨 ₺ {over} aşıldı': '🚨 ₺ {over} over', 'Kategoriye Göre Harcama': 'Spending by category', 'Bu ay harcama yok': 'No expenses this month',
    // Kurlar
    'Döviz Kurları': 'Exchange rates', 'Altın (gr/TRY) · ons fiyatından': 'Gold (TRY/g) · from ounce price', 'Gümüş (gr/TRY) · ons fiyatından': 'Silver (TRY/g) · from ounce price',
    '🔄 Güncel Kurları Çek': '🔄 Get current rates', '⏳ Kurlar alınıyor…': '⏳ Getting rates…', '✍️ Elle Girilen Kurları Kaydet': '✍️ Save rates typed by hand', 'Uygulama açılınca kurları otomatik güncelle': 'Update rates when the app opens',
    '⚠️ Kurlar yaklaşık değerlerde, Ayarlar’dan güncelleyin': '⚠️ Rates are approximate, update them in Settings', 'Kurlar henüz güncellenmedi (yaklaşık değerler kullanılıyor)': 'Rates not updated yet (using approximate values)', 'Güncel kurlar · {when}': 'Current rates · {when}', 'Elle girilen kurlar · {when}': 'Rates typed by hand · {when}',
    'Geçersiz yanıt': 'Invalid response', 'Kurlar alınamadı. İnternet bağlantınızı kontrol edin.': 'Could not get rates. Check your internet connection.', '✅ Kurlar güncellendi · USD {usd} ₺': '✅ Rates updated · USD {usd} ₺', '✅ Kurlar kaydedildi': '✅ Rates saved',
    'Kurlar kaydedildi. Elle girdiğiniz kurlar ezilmesin diye otomatik güncelleme kapatıldı.': 'Rates saved. Automatic updates were turned off so your rates are not overwritten.',
    // Görünüm
    'Görünüm': 'Appearance', 'Dil': 'Language', 'Telefona göre': 'Match phone', 'Tema': 'Theme', '🌙 Koyu': '🌙 Dark', '☀️ Açık': '☀️ Light', 'Arka Plan Rengi (Hex)': 'Background colour (hex)', 'Uygula': 'Apply', 'Hızlı Renkler': 'Quick colours', 'Arka Plan Fotoğrafı': 'Background photo', '📷 Galeriden Seç': '📷 Pick from gallery', 'Fotoğrafı Kaldır': 'Remove photo',
    'Geçerli bir renk kodu girin (örnek: #0a0a0a).': 'Enter a valid colour code (example: #0a0a0a).', 'Bu renk açık temada yazıları okunmaz yapar. Daha açık bir renk seçin.': 'Text would be unreadable on this colour in the light theme. Pick a lighter one.', 'Bu renk koyu temada yazıları okunmaz yapar. Daha koyu bir renk seçin.': 'Text would be unreadable on this colour in the dark theme. Pick a darker one.',
    'Lütfen bir resim dosyası seçin.': 'Please pick an image file.', 'Resim açılamadı.': 'Could not open the image.',
    // Hatırlatıcı
    '{name} kartının son ödemesi bugün': '{name} card payment is due today', '{name} kartının son ödemesi {n} gün sonra': p => `${p.name} card payment is due in ${s(p.n, 'day')}`, '{name} faturasının son ödemesi bugün': '{name} bill is due today', '{name} faturasının son ödemesi {n} gün sonra': p => `${p.name} bill is due in ${s(p.n, 'day')}`, '⏰ Yaklaşan ödemeler': '⏰ Upcoming payments',
    // Kilit ve yedek
    'Güvenlik': 'Security', 'Açılışta parmak izi ya da telefonun ekran kilidini sor': 'Ask for fingerprint or screen lock when opening', 'Kilit açıkken widget tutarı gizler ve ekran görüntüsü alınamaz.': 'While locked, the widget hides the amount and screenshots are blocked.',
    'Otomatik Yedek': 'Automatic backup', '📁 Klasörü Değiştir': '📁 Change folder', '📁 Yedek Klasörü Seç': '📁 Pick backup folder', 'Haftada bir · {folder}': 'Weekly · {folder}', 'Kapalı': 'Off', 'Seçtiğiniz klasöre haftada bir yedek kaydedilir. Son 8 yedek tutulur, daha eskiler silinir.': 'A backup is saved to the folder you pick once a week. The last 8 are kept, older ones are deleted.',
    '⚠️ Son yedek alınamadı: {error}': '⚠️ Last backup failed: {error}', 'Klasöre erişilemiyor, yeniden seçin.': 'The folder is not accessible, pick it again.', 'Dosya yazılamadı.': 'Could not write the file.', 'Son yedek: {when}': 'Last backup: {when}', 'İlk yedek hazırlanıyor…': 'Preparing the first backup…', 'Şimdi yedekle': 'Back up now', 'Otomatik yedeği kapat': 'Turn off automatic backup', 'Otomatik yedek kapatılsın mı? Klasördeki yedekler silinmez.': 'Turn off automatic backup? Existing backups are not deleted.', 'Kapat': 'Turn off',
    // Veri
    'Veri': 'Data', '📤 Veriyi Dışa Aktar (JSON)': '📤 Export data (JSON)', '📥 Veriyi İçe Aktar (Yedeği Yükle)': '📥 Import data (restore backup)', '🗑️ Tüm Verileri Sil': '🗑️ Delete all data', 'Dosya okunamadı.': 'Could not read the file.', 'Bu dosya geçerli bir Bütçem yedeği değil.': 'This file is not a valid Bütçem backup.', 'Mevcut tüm verilerin yerine yedekteki veriler yüklenecek. Devam edilsin mi?': 'All current data will be replaced with the backup. Continue?', 'Yükle': 'Restore', '✅ Yedek geri yüklendi': '✅ Backup restored', 'Tüm veriler kalıcı olarak silinecek. Emin misiniz?': 'All data will be permanently deleted. Are you sure?', 'Tüm verileri sil': 'Delete all data', 'Hepsini sil': 'Delete everything', 'Tüm veriler silindi': 'All data deleted',
  };
  const MONTHS = {
    tr: ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'],
    en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  };
  const DAYS = { tr: ['Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct', 'Pz'], en: ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'] };
  let current = 'tr';

  function tr(text, params = {}) {
    const found = current === 'en' ? EN[text] : undefined;
    if (typeof found === 'function') return found(params);
    return (found === undefined ? text : found).replace(/\{(\w+)\}/g, (all, key) => (key in params ? params[key] : all));
  }
  /** choice: 'tr', 'en' ya da 'auto' (telefonun dili Türkçe değilse İngilizce). */
  function setLang(choice, device = 'tr') {
    current = choice === 'auto' ? (/^tr\b/i.test(device) ? 'tr' : 'en') : choice === 'en' ? 'en' : 'tr';
    return current;
  }
  /** index.html'deki metinleri, alan ipuçlarını ve ekran okuyucu adlarını çevirir. */
  function translatePage(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode, text = node.nodeValue.trim();
      if (text && !['SCRIPT', 'STYLE'].includes(node.parentNode.nodeName)) node.nodeValue = node.nodeValue.replace(text, () => tr(text));
    }
    ['placeholder', 'aria-label'].forEach(name => root.querySelectorAll(`[${name}]`)
      .forEach(el => el.setAttribute(name, tr(el.getAttribute(name)))));
    document.documentElement.lang = current;
  }
  return {
    EN, tr, setLang, translatePage, lang: () => current, locale: () => (current === 'tr' ? 'tr-TR' : 'en-GB'),
    months: () => MONTHS[current], days: () => DAYS[current], variants: text => [text, EN[text]],
  };
})();

if (typeof module !== 'undefined') module.exports = I18n;
