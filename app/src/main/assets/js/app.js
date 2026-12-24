/* Bütçem - ekranlar ve olaylar. Hesaplar core.js'te, satırlara bölme store.js'te, pencere ve grafikler ui.js'tedir. */
const { esc, num, nonNeg, str, uid, sum, monthKey, dayKey, monthTitle, addMonths } = Core;

const RATE_URLS = [
  'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.min.json',
  'https://latest.currency-api.pages.dev/v1/currencies/usd.min.json',
];
const RATE_MAX_AGE_MS = 3 * 60 * 60 * 1000; // 3 saatten eskiyse açılışta yenile
const STORAGE_KEY = 'budgetState';          // 1.2.0 ve öncesinde kullanılan localStorage kaydı
const PRESETS = {
  dark: ['#0a0a0a', '#0d1a0d', '#0d0d1a', '#1a0d0d', '#1a1a0d', '#0d1a1a'],
  light: ['#f4f6f4', '#ffffff', '#eaf5ec', '#eaf1fb', '#fbeef1', '#fbf5e6'],
};

const native = window.Android && Android.loadState ? window.Android : null;
I18n.setLang('auto', navigator.language);
let state = Core.sanitizeState({ lang: 'auto' });
let savedRows = new Map();       // veritabanında kayıtlı satırlar
let storageBroken = false;       // veri okunamadıysa üstüne boş veri yazmamak için kayıt durdurulur
let undoState = null;            // son silme ya da kayıttan önceki hâl; "Geri al" bunu geri yükler
let editing = {};                // açık formda düzenlenen kaydın sırası: { cc, bill, goal, rule, cat, account }
let editingTx = null;            // { kind, id }
let txType = 'expense';          // Ekle ekranında seçili tür
let summaryMonth = monthKey(Date.now());
let calMonth = summaryMonth;     // Takvim ekranındaki ay ve seçili gün
let calDay = null;
let shownDay = dayKey(Date.now());

const thisMonth = () => monthKey(Date.now());
const today = () => dayKey(Date.now());
const shortDate = d => { const [y, m, g] = d.split('-').map(Number); return g + ' ' + I18n.months()[m - 1].slice(0, 3) + ' ' + y; };
const catById = id => state.categories.find(c => c.id === id);
const cardById = id => state.creditCards.find(c => c.id === id);
const accountById = id => Core.accountOf(state, id);
const txList = kind => (kind === 'income' ? state.incomes : state.expenses);
const fxText = fx => `${Core.CURRENCIES[fx.cur]} ${fmt2(fx.amount)} × ${fx.rate.toLocaleString(I18n.locale(), { maximumFractionDigits: 4 })}`;
function dueText(days) { return days === 0 ? tr('Son ödeme: bugün') : tr('Son ödeme: {n} gün', { n: days }); }
function dueColor(days) { return days <= 3 ? 'var(--danger)' : days <= 7 ? 'var(--warn)' : 'var(--text2)'; }
function progress(pct, level) {
  const cls = level === 'over' ? 'progress-danger' : level === 'warn' ? 'progress-warn' : 'progress-green';
  return `<div class="progress-bg" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(Math.min(pct, 100))}" aria-valuetext="${percent(Math.round(pct))}"><div class="progress-fill ${cls}" style="width:${Math.min(pct, 100)}%"></div></div>`;
}

// ========== KAYIT ==========
function save() {
  if (undoState) { undoState = null; hideToast(); } // araya başka değişiklik girdi; eskiye dönmek onu da silerdi
  if (storageBroken) {
    notice(tr('Kayıtlı veriler okunamadığı için değişiklikler kaydedilmiyor. Uygulamayı kapatıp yeniden açın.'));
    return false;
  }
  Core.recordSnapshot(state);
  if (native) {
    const rows = Store.flatten(state), changes = Store.diff(savedRows, rows);
    if (!changes.empty && !native.saveState(JSON.stringify(changes))) {
      notice(tr('Veriler kaydedilemedi. Telefonda boş yer olup olmadığını kontrol edin.'));
      return false;
    }
    savedRows = rows;
  } else {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      notice(tr('Veriler kaydedilemedi: depolama alanı doldu. Arka plan fotoğrafını kaldırmayı deneyin.'));
      return false;
    }
  }
  syncReminders();
  return true;
}

/** Değişikliği yapar, kaydeder ve bir süre "Geri al" düğmesi gösterir. Kaydedilemezse hiçbir şey değişmez. */
function undoable(message, change) {
  const before = JSON.parse(JSON.stringify(state));
  change();
  if (!save()) { state = before; renderAll(); return false; }
  undoState = before;
  renderAll();
  toast(message, { label: tr('Geri al'), run: undoLast });
  return true;
}
function undoLast() {
  if (!undoState) return;
  closeModals();
  state = undoState;
  undoState = null;
  if (save()) toast(tr('Geri alındı'));
  renderAll();
}

/** Veriyi, kendi dil ayarıyla kullanıma alır. Dil ayarı olmayan (1.3.0 ve öncesi) veri Türkçedir. */
function adopt(data) {
  I18n.setLang(data.lang, navigator.language);
  state = Core.sanitizeState(data);
}

function load() {
  let old = null;
  try { old = JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch (e) { /* bozuk kayıt */ }
  if (!native) {
    if (old) adopt(old); else state.setupDone = false;
    return;
  }
  try {
    const raw = native.loadState();
    if (raw == null) throw new Error('okunamadı');
    const stored = JSON.parse(raw);
    if (stored.assets) {
      adopt(stored);
      // Veritabanında olanı esas al: doğrulamanın değiştirdiği ve eklediği satırlar ilk kayıtta yazılır.
      savedRows = Store.flatten(stored);
      return;
    }
  } catch (e) {
    storageBroken = true;
    notice(tr('Kayıtlı veriler okunamadı. Verileriniz silinmedi; uygulamayı kapatıp yeniden açmayı deneyin.'));
    return;
  }
  if (!old) state.setupDone = false;
  // Veritabanı boş: eski sürümün localStorage kaydını taşı. Eski kayıt, yazılan geri okunup karşılaştırılmadan silinmez.
  if (!old) return;
  adopt(old);
  if (!save()) return;
  try {
    const check = Core.sanitizeState(JSON.parse(native.loadState()));
    if (Store.diff(savedRows, Store.flatten(check)).empty) localStorage.removeItem(STORAGE_KEY);
  } catch (e) { /* eski kayıt yerinde kalır */ }
}

/** Arka plandaki günlük bildirimler için kart ve fatura günlerini Android tarafına iletir. */
function syncReminders() {
  if (!native) return;
  native.setReminders(JSON.stringify(
    state.creditCards.map(c => ({ kind: 'cc', name: c.name, dueDay: c.dueDay, paidMonth: c.paidMonth }))
      .concat(state.bills.map(b => ({ kind: 'bill', name: b.name, dueDay: b.dueDay, paidMonth: b.paidMonth })))));
}

// ========== AÇILIŞ ==========
function init() {
  load();
  Core.localizeDefaults(state); // dil "telefona göre" ise telefonun dili değişmiş olabilir
  I18n.translatePage(document.body);
  linkLabels(); markNav();
  if (native) native.setLanguage(I18n.lang());
  applyTheme();
  setupEvents();
  setVal('expDate', today());
  setTxType('expense');
  renderAll();
  if (storageBroken) return;
  processRecurring();
  save();
  renderHistory();
  if (state.setupDone) checkDueReminders(); else openGuide();
  if (native) {
    onDeviceSettings(native.getDeviceSettings());
    openStartScreen();
  }
  refreshRatesIfOld();
}
/** Widget'tan gelindiyse istenen ekranı açar. */
function openStartScreen() {
  const screen = native.takeStartScreen();
  if (screen) showScreen(screen);
}

function setupEvents() {
  document.querySelectorAll('.modal-overlay').forEach(m =>
    m.addEventListener('click', e => { if (e.target === m) closeModal(m.id); }));
  $('dialogOverlay').addEventListener('click', e => { if (e.target === e.currentTarget && cancelDialog) cancelDialog(); });
  matchMedia('(prefers-color-scheme: light)').addListener(() => { if (state.theme === 'auto') applyTheme(); });
  // Yazı büyütülünce alt menü de uzar; sayfanın sonu altında kalmasın.
  new ResizeObserver(() => {
    const nav = document.querySelector('.bottom-nav');
    if (nav.offsetHeight) document.documentElement.style.setProperty('--nav-height', nav.offsetHeight + 'px');
  }).observe(document.querySelector('.bottom-nav'));
  window.addEventListener('resize', () => { renderHistory(); renderMonthChart(); });
  // Uygulama günlerce açık kalabilir: öne geldiğinde gün değiştiyse ekranı ve tekrarlayan işlemleri yenile.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || storageBroken) return;
    if (shownDay !== today()) {
      shownDay = today();
      summaryMonth = calMonth = thisMonth();
      calDay = null;
      setVal('expDate', today());
      processRecurring();
      save(); renderAll();
    }
    refreshRatesIfOld();
  });
}

function renderAll() {
  $('dateDisplay').textContent = monthTitle(thisMonth());
  renderAssets(); renderForecast(); renderAccounts(); renderHistory(); renderGoals(); renderCCs(); renderMethods(); renderBills(); renderFavorites();
  renderCatGrid(); renderRules(); renderCalendar(); renderSummary(); renderCatManage(); loadSettingsValues();
}

function showScreen(name) {
  closeModals();
  document.querySelectorAll('.screen, .nav-item').forEach(x => x.classList.remove('active'));
  $('screen-' + name).classList.add('active');
  $('nav-' + name).classList.add('active');
  markNav();
  if (name === 'home') renderHistory();
  if (name === 'summary') { summaryMonth = thisMonth(); renderSummary(); }
  if (name === 'calendar') { calMonth = thisMonth(); calDay = null; renderCalendar(); }
  if (name === 'expense') setVal('expDate', today());
  window.scrollTo(0, 0);
}

function markNav() {
  document.querySelectorAll('.nav-item').forEach(b => (b.classList.contains('active') ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
}

/** Android geri tuşu: önce açık pencereyi kapatır, sonra ana sayfaya döner, en son çıkmayı sorar. */
function handleBack() {
  if (cancelDialog) return cancelDialog();
  const open = document.querySelector('.modal-overlay.open');
  if (open) return closeModal(open.id);
  if (guideOpen() && guideStep > 0) return moveGuide(-1);
  if (!guideOpen() && !$('screen-home').classList.contains('active')) return showScreen('home');
  ask(tr('Uygulamadan çıkılsın mı?'), { yes: tr('Çık') }).then(yes => { if (yes) native.exitApp(); });
}

// ========== VARLIKLAR ==========
function renderAssets() {
  const a = state.assets, v = Core.assetValues(state);
  $('totalAssetTL').textContent = '₺ ' + fmt(v.tl + v.usd + v.eur + v.gold + v.silver);
  $('ratesInfo').textContent = ratesStatusText(true);
  const card = (icon, name, amount, sub) => `<div class="asset-card"><div class="asset-icon">${icon}</div>
    <div class="asset-name">${name}</div><div class="asset-val">${amount}</div><div class="asset-tl">${sub}</div></div>`;
  $('assetGrid').innerHTML =
    card('🟡', tr('Altın (gr)'), tr('{n} gr', { n: fmt2(a.gold) }), '₺ ' + fmt(v.gold))
    + card('💵', tr('Dolar ($)'), '$ ' + fmt2(a.usd), '₺ ' + fmt(v.usd))
    + card('💶', tr('Euro (€)'), '€ ' + fmt2(a.eur), '₺ ' + fmt(v.eur))
    + card('🇹🇷', tr('Türk Lirası'), '₺ ' + fmt(v.tl), tr('{n} hesap', { n: state.accounts.length }))
    + card('⬜', tr('Gümüş (gr)'), tr('{n} gr', { n: fmt2(a.silver) }), '₺ ' + fmt(v.silver));
}

const ASSET_FIELDS = { assetGold: 'gold', assetUSD: 'usd', assetEUR: 'eur', assetSilver: 'silver' };
function openAssetModal() {
  Object.keys(ASSET_FIELDS).forEach(id => setVal(id, state.assets[ASSET_FIELDS[id]] || ''));
  openModal('addAssetModal');
}
function saveAssets() {
  Object.keys(ASSET_FIELDS).forEach(id => { state.assets[ASSET_FIELDS[id]] = nonNeg(val(id)); });
  save(); renderAssets(); renderHistory(); closeModal('addAssetModal');
}

// ========== AY SONU TAHMİNİ ==========
function renderForecast() {
  const f = Core.forecast(state), box = $('forecast'), wasOpen = !!box.querySelector('details[open]');
  const used = state.accounts.length > 1 || f.balance || f.income || f.bills || f.cards || f.repeating;
  box.classList.toggle('hidden', !used);
  if (!used) return;
  const row = (label, value) => (value ? `<div class="sum-row"><span class="sum-label">${label}</span><span class="sum-val">${value < 0 ? '-' : '+'}₺ ${fmt(Math.abs(value))}</span></div>` : '');
  box.innerHTML = `<div class="total-label">${tr('Ay Sonu Tahmini')}</div>
    <div class="forecast-main" style="color:${f.left < 0 ? 'var(--danger)' : 'var(--text)'}">₺ ${fmt(f.left)}</div>
    <div class="total-sub">${f.left < 0 ? tr('Bekleyen ödemeler eldeki parayı aşıyor.') : tr('Günde en fazla ₺ {amount} harcarsanız ay sonunu çıkarırsınız.', { amount: fmt(f.perDay) })}</div>
    <details${wasOpen ? ' open' : ''}><summary>${tr('Nasıl hesaplandı?')}</summary>
      ${row(tr('Nakit ve banka hesapları'), f.balance)}${row(tr('Beklenen gelir'), f.income)}${row(tr('Bekleyen faturalar'), -f.bills)}
      ${row(tr('Kart ekstreleri'), -f.cards)}${row(tr('Tekrarlayan ödemeler'), -f.repeating)}
      <div class="sum-row total"><span>${tr('Ay sonunda kalan')}</span><span>₺ ${fmt(f.left)}</span></div>
      <div class="sum-note">${tr('Birikim hesapları, döviz ve altın sayılmaz. Kartla yapılacak yeni harcamalar sonraki ekstreye girebilir.')}${f.guessed ? ' ' + tr('Hesap kesim günü girilmeyen kartta kesim, son ödemeden 10 gün önce varsayıldı.') : ''}</div>
    </details>`;
}

// ========== DÖVİZ VE ALTIN ALIM SATIMI ==========
const HOLDING_NAMES = { usd: 'Dolar', eur: 'Euro', gold: 'Altın', silver: 'Gümüş' };
const qtyText = (asset, n) => {
  const v = n.toLocaleString(I18n.locale(), { maximumFractionDigits: 4 });
  return Core.CURRENCIES[asset] ? `${Core.CURRENCIES[asset]} ${v}` : tr('{n} gr', { n: v });
};
let tradeSide = 'buy', tradeAuto = null; // tradeAuto: kurdan kendiliğinden doldurulan alan ('qty' ya da 'amount')

function openTradeModal() {
  $('tradeAcc').innerHTML = accountOptions(state.accounts).map(o => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('');
  setVal('tradeQty', ''); setVal('tradeAmount', '');
  tradeAuto = null;
  setTradeSide('buy');
  openModal('tradeModal');
}
function setTradeSide(side) {
  tradeSide = side;
  setPressed($('tradeBuy'), side === 'buy'); setPressed($('tradeSell'), side === 'sell');
  $('tradeAccLabel').textContent = side === 'buy' ? tr('Hangi Hesaptan?') : tr('Hangi Hesaba?');
  fillTrade();
}
/** Yazılan alana göre diğerini kurdan doldurur; kullanıcının kendi yazdığı alana dokunmaz. */
function onTradeInput(field) {
  const other = field === 'qty' ? 'amount' : 'qty';
  if (tradeAuto === field) tradeAuto = null;
  else if (!val(other === 'qty' ? 'tradeQty' : 'tradeAmount')) tradeAuto = other;
  fillTrade();
}
function fillTrade() {
  const asset = val('tradeAsset'), rate = state.rates[asset];
  if (tradeAuto === 'amount') { const n = nonNeg(val('tradeQty')) * rate; setVal('tradeAmount', n ? n.toFixed(2) : ''); }
  if (tradeAuto === 'qty') { const n = nonNeg(val('tradeAmount')) / rate; setVal('tradeQty', n ? +n.toFixed(4) : ''); }
  const qty = nonNeg(val('tradeQty')), amount = nonNeg(val('tradeAmount'));
  $('tradeHint').textContent = qty && amount
    ? tr('Birim fiyat: ₺ {price} (uygulamadaki kur ₺ {rate})', { price: fmt2(amount / qty), rate: fmt2(rate) })
    : tr('Miktarı ya da tutarı yazın, diğeri kurdan hesaplanır. Bankanızın verdiği rakam farklıysa düzeltebilirsiniz.');
}
function saveTrade() {
  const asset = val('tradeAsset'), a = accountById(val('tradeAcc')), amount = Core.parseAmount(val('tradeAmount'));
  const qty = Math.round(nonNeg(val('tradeQty')) * 10000) / 10000;
  if (!qty || !amount) return notice(tr('Miktarı ve tutarı girin.'));
  if (tradeSide === 'buy' && amount > a.balance) return notice(tr('“{name}” hesabında yalnızca ₺ {left} var.', { name: a.name, left: fmt2(a.balance) }));
  if (tradeSide === 'sell' && qty > state.assets[asset]) return notice(tr('Elinizde yalnızca {have} var.', { have: qtyText(asset, state.assets[asset]) }));
  const x = { id: uid(), side: tradeSide, asset, qty, amount, acc: a.id, ts: Date.now() };
  if (undoable(tradeSide === 'buy' ? tr('✅ Alış kaydedildi') : tr('✅ Satış kaydedildi'), () => Core.addTrade(state, x))) closeModal('tradeModal');
}
const tradeName = x => {
  const name = tr(HOLDING_NAMES[x.asset]);
  return x.side === 'buy' ? tr('{name} alışı', { name }) : tr('{name} satışı', { name });
};
function deleteTrade(id) {
  const x = state.trades.find(t => t.id === id);
  undoable(tr('“{name}” silindi', { name: tradeName(x) }), () => Core.removeTrade(state, x));
}

// ========== İLK AÇILIŞ REHBERİ ==========
let guideStep = 0;
const guideOpen = () => $('guide').classList.contains('open');
function openGuide() {
  guideStep = 0;
  $('guide').classList.add('open');
  document.querySelectorAll('.content, .bottom-nav').forEach(el => { el.classList.add('hidden'); });
  renderGuide();
}
function renderGuide() {
  $('guide').querySelectorAll('[data-step]').forEach(el => el.classList.toggle('hidden', +el.dataset.step !== guideStep));
  $('guide').setAttribute('aria-labelledby', 'guideTitle' + guideStep);
  $('guideStep').textContent = guideStep ? tr('Adım {n} / 3', { n: guideStep }) : '';
  $('guideBack').textContent = guideStep ? tr('Geri') : tr('Atla');
  $('guideNext').textContent = guideStep === 3 ? tr('Bitir') : tr('İleri');
  $('guide').scrollTop = 0;
  $('guideTitle' + guideStep).focus();
}
function moveGuide(delta) {
  if (guideStep + delta < 0) return finishGuide({});
  if (guideStep + delta > 3) {
    const v = id => val('guide' + id);
    return finishGuide({
      cash: v('Cash'), bank: v('Bank'), income: v('Income'), incomeDay: v('IncomeDay'), incomeName: v('IncomeName'),
      cardName: v('CardName'), cardLimit: v('CardLimit'), cardUsed: v('CardUsed'), cardDue: v('CardDue'), cardCut: v('CardCut'),
    });
  }
  guideStep += delta;
  renderGuide();
}
function finishGuide(values) {
  Core.applySetup(state, values);
  if (!save()) return;
  $('guide').classList.remove('open');
  document.querySelectorAll('.content, .bottom-nav').forEach(el => { el.classList.remove('hidden'); });
  renderAll();
  window.scrollTo(0, 0);
  processRecurring();
}

// ========== HESAPLAR ==========
const ACCOUNT_ICONS = { cash: '👛', bank: '🏦', savings: '🐷' };
const accountLabel = a => `${ACCOUNT_ICONS[a.type]} ${a.name}`;
const accountOptions = list => list.map(a => ({ value: a.id, label: `${accountLabel(a)} · ₺ ${fmt2(a.balance)}` }));

function renderAccounts() {
  $('accountList').innerHTML = state.accounts.map((a, i) => `<div class="bill-row">
      <div><div class="bill-name">${esc(accountLabel(a))}</div></div>
      <div style="text-align:right"><div class="bill-amount">₺ ${fmt2(a.balance)}</div>
        <div class="btn-row" style="justify-content:flex-end">
          <button class="btn-mini" ${named(tr('Düzenle'), a.name)} onclick="openAccountModal(${i})">${tr('Düzenle')}</button>
          <button class="btn-mini danger" ${named(tr('Sil'), a.name)} onclick="deleteAccount(${i})">${tr('Sil')}</button>
        </div></div></div>`).join('');
  $('transferBtn').classList.toggle('hidden', state.accounts.length < 2);
}
function openAccountModal(i) {
  editing.account = i;
  const a = state.accounts[i];
  $('accountTitle').textContent = a ? tr('Hesabı Düzenle') : tr('Hesap Ekle');
  setVal('accountName', a ? a.name : ''); setVal('accountType', a ? a.type : 'bank'); setVal('accountBalance', a ? a.balance : '');
  openModal('accountModal');
}
function saveAccount() {
  const old = state.accounts[editing.account], type = val('accountType');
  const fallback = tr({ cash: 'Nakit', bank: 'Banka hesabı', savings: 'Birikim hesabı' }[type]);
  const a = { id: old ? old.id : uid(), name: str(val('accountName'), fallback, 40), type, balance: Core.round2(nonNeg(val('accountBalance'))) };
  if (old) state.accounts[editing.account] = a; else state.accounts.push(a);
  save(); refreshBalances(); renderMethods(); closeModal('accountModal');
}
async function deleteAccount(i) {
  if (state.accounts.length <= 1) return notice(tr('En az bir hesap olmalı.'));
  const a = state.accounts[i], title = tr('“{name}” silinsin mi?', { name: a.name });
  let target = '';
  if (a.balance > 0) {
    target = await openDialog({
      title, text: tr('Hesaptaki ₺ {amount} nereye geçsin? Bu hesabın hareketleri listede kalır.', { amount: fmt2(a.balance) }),
      select: accountOptions(state.accounts.filter(x => x !== a)).concat({ value: '', label: tr('Hiçbirine (toplamdan çıksın)') }),
      buttons: [{ label: tr('Vazgeç'), value: null }, { label: tr('Sil'), value: true, cls: 'btn-fill-danger' }],
    });
    if (target === null) return;
  } else if (!await ask(tr('Bu hesabın hareketleri listede kalır.'), { title, yes: tr('Sil'), danger: true })) return;
  undoable(tr('“{name}” silindi', { name: a.name }), () => Core.removeAccount(state, a.id, target));
}
function openTransferModal() {
  const options = state.accounts.map(a => `<option value="${esc(a.id)}">${esc(accountLabel(a))} · ₺ ${fmt2(a.balance)}</option>`).join('');
  $('transferFrom').innerHTML = $('transferTo').innerHTML = options;
  setVal('transferTo', state.accounts[1].id);
  setVal('transferAmount', '');
  openModal('transferModal');
}
function saveTransfer() {
  const from = accountById(val('transferFrom')), to = accountById(val('transferTo')), amount = Core.parseAmount(val('transferAmount'));
  if (from === to) return notice(tr('Farklı iki hesap seçin.'));
  if (!amount) return notice(tr('Geçerli bir tutar girin.'));
  if (amount > from.balance) return notice(tr('“{name}” hesabında yalnızca ₺ {left} var.', { name: from.name, left: fmt2(from.balance) }));
  if (undoable(tr('✅ Aktarıldı'), () => Core.addTransfer(state, { id: uid(), from: from.id, to: to.id, amount, ts: Date.now() }))) closeModal('transferModal');
}
/** Ödemenin hangi hesaptan yapıldığını sorar: hesap kimliği, hiçbiri için '', vazgeçilirse null. */
function askAccount(amount) {
  return openDialog({
    text: tr('₺ {amount} hangi hesaptan düşülsün?', { amount: fmt2(amount) }),
    select: accountOptions(state.accounts).concat({ value: '', label: tr('Hiçbirinden düşme') }),
    buttons: [{ label: tr('Vazgeç'), value: null }, { label: tr('Kaydet'), value: true, cls: 'btn-primary' }],
  });
}

// ========== VARLIK GEÇMİŞİ ==========
const HISTORY_VALUE = {
  total: Core.snapshotTotal, gold: s => s.gold, fx: s => Core.round2(s.usd + s.eur), silver: s => s.silver, tl: s => s.tl,
};
function renderHistory() {
  const from = dayKey(Date.now() - Number(val('histRange')) * 86400000);
  const value = HISTORY_VALUE[val('histSeries')];
  const points = state.snapshots.filter(s => s.d >= from).map(s => ({ d: s.d, t: Core.tsOf(s.d.slice(0, 7), +s.d.slice(8)), v: value(s) }));
  const read = (left, right) => { $('histRead').innerHTML = `<span>${left}</span><b>${right}</b>`; };
  if (points.length < 2) {
    $('histRead').innerHTML = '';
    $('histTable').innerHTML = '';
    $('histChart').innerHTML = `<p class="empty">${tr('Grafik, uygulamayı kullandığınız her gün için bir kayıt tutar. En az iki günlük kayıt oluşunca burada görünür.')}</p>`;
    return;
  }
  const first = points[0], last = points[points.length - 1], change = last.v - first.v;
  const pct = first.v > 0 ? ` (${percent(Math.round(Math.abs(change) / first.v * 1000) / 10)})` : '';
  const trend = change === 0 ? tr('Değişmedi') : (change > 0 ? '▲ ' : '▼ ') + '₺ ' + fmt(Math.abs(change)) + pct;
  const idle = () => read(trend, '₺ ' + fmt(last.v));
  idle();
  Charts.line($('histChart'), points, shortDate(first.d), shortDate(last.d),
    i => (i === null ? idle() : read(shortDate(points[i].d), '₺ ' + fmt(points[i].v))));
  // Tabloda her ayın son kaydı yeterli; günlük liste telefonda okunmaz.
  const monthly = points.filter((p, i) => !points[i + 1] || points[i + 1].d.slice(0, 7) !== p.d.slice(0, 7));
  $('histTable').innerHTML = Charts.table([tr('Tarih'), tr('Değer')], monthly.reverse().map(p => [shortDate(p.d), '₺ ' + fmt(p.v)]));
}

// ========== BİRİKİM HEDEFLERİ ==========
function renderGoals() {
  $('goalList').innerHTML = state.goals.map((g, i) => {
    const info = Core.goalInfo(g);
    const note = info.done ? tr('🎉 Hedefe ulaşıldı')
      : info.overdue ? tr('Hedef ayı geçti, ₺ {left} kaldı', { left: fmt(info.left) })
      : info.perMonth ? tr('{month} için ayda ₺ {amount} ayırın', { month: monthTitle(g.due), amount: fmt(info.perMonth) })
      : tr('₺ {left} kaldı', { left: fmt(info.left) });
    return `<div class="cc-card">
      <div class="cc-header"><div class="cc-name">${esc(g.name)}</div><span class="tag tag-green">${percent(info.pct)}</span></div>
      ${progress(info.pct, 'ok')}
      <div class="goal-row"><span>₺ ${fmt(g.saved)} / ${fmt(g.target)}</span><span>${note}</span></div>
      <div class="btn-row">
        <button class="btn-mini accent" ${named(tr('＋ Para Ekle'), g.name)} onclick="addToGoal(${i})">${tr('＋ Para Ekle')}</button>
        <button class="btn-mini" ${named(tr('Düzenle'), g.name)} onclick="openGoalModal(${i})">${tr('Düzenle')}</button>
        <button class="btn-mini danger" ${named(tr('Sil'), g.name)} onclick="deleteGoal(${i})">${tr('Sil')}</button>
      </div></div>`;
  }).join('');
}
function openGoalModal(i) {
  editing.goal = i;
  const g = state.goals[i];
  $('goalTitle').textContent = g ? tr('Hedefi Düzenle') : tr('Hedef Ekle');
  setVal('goalName', g ? g.name : ''); setVal('goalTarget', g ? g.target : '');
  setVal('goalSaved', g ? g.saved : ''); setVal('goalDue', g && g.due ? g.due : '');
  openModal('goalModal');
}
function saveGoal() {
  const old = state.goals[editing.goal], target = Core.parseAmount(val('goalTarget'));
  if (!target) return notice(tr('Hedef tutarı girin.'));
  const goal = { id: old ? old.id : uid(), name: str(val('goalName'), tr('Hedef'), 40), target, saved: nonNeg(val('goalSaved')), due: val('goalDue') || null };
  if (old) state.goals[editing.goal] = goal; else state.goals.push(goal);
  save(); renderGoals(); closeModal('goalModal');
}
async function addToGoal(i) {
  const g = state.goals[i], amount = await askAmount(tr('{name} için eklenecek tutar (₺)', { name: g.name }));
  if (!amount) return;
  const wasDone = Core.goalInfo(g).done;
  const done = !wasDone && Core.goalInfo({ ...g, saved: g.saved + amount }).done;
  undoable(done ? tr('🎉 Hedefe ulaştınız!') : tr('✅ Hedefe eklendi'), () => { g.saved = Core.round2(g.saved + amount); });
}
/** Listeden bir kaydı, geri alınabilir biçimde siler. */
function removeFrom(list, i, name) {
  undoable(tr('“{name}” silindi', { name }), () => list.splice(i, 1));
}
function deleteGoal(i) { removeFrom(state.goals, i, state.goals[i].name); }

// ========== KREDİ KARTLARI ==========
function renderCCs() {
  $('ccList').innerHTML = state.creditCards.map((cc, i) => {
    const pct = cc.limit > 0 ? cc.used / cc.limit * 100 : 0, days = Core.daysUntil(cc.dueDay), remaining = cc.limit - cc.used;
    const due = cc.paidMonth === thisMonth()
      ? `<span class="tag tag-green">${tr('Bu ay ödendi')}</span>`
      : `<div class="cc-due" style="color:${dueColor(days)}">${dueText(days)}</div>`;
    return `<div class="cc-card">
      <div class="cc-header">
        <div><div class="cc-name">${esc(cc.name)}</div><div class="cc-limit-txt">${tr('Limit: ₺ {limit} · Ayın {day}. günü', { limit: fmt(cc.limit), day: cc.dueDay })}</div></div>
        <div>${due}</div>
      </div>
      ${progress(pct, pct > 80 ? 'over' : pct > 50 ? 'warn' : 'ok')}
      <div class="cc-stats"><span>${tr('Kullanılan: ₺ {used}', { used: fmt(cc.used) })}</span>
        <span style="color:${remaining < 0 ? 'var(--danger)' : 'var(--text3)'}">${remaining < 0 ? tr('Limit aşıldı: ₺ {over}', { over: fmt(-remaining) }) : tr('Kalan: ₺ {left}', { left: fmt(remaining) })}</span></div>
      ${cc.cutDay && cc.used > 0 ? statementRows(cc) : ''}
      ${cc.monthly > 0 ? `<div class="cc-installment"><span>${tr('Aylık taksit: ₺ {amount}', { amount: fmt(cc.monthly) })}</span><span>${tr('Kalan taksit: {n}', { n: cc.installments })}</span></div>` : ''}
      <div class="btn-row">
        <button class="btn-mini accent" ${named(tr('💳 Ödeme Yap'), cc.name)} onclick="payCC(${i})">${tr('💳 Ödeme Yap')}</button>
        <button class="btn-mini" ${named(tr('Düzenle'), cc.name)} onclick="openCCModal(${i})">${tr('Düzenle')}</button>
        <button class="btn-mini danger" ${named(tr('Sil'), cc.name)} onclick="deleteCC(${i})">${tr('Sil')}</button>
      </div></div>`;
  }).join('');
}
function statementRows(cc) {
  const s = Core.cardStatement(state, cc), dayMonth = d => shortDate(d).slice(0, -5), date = dayMonth(s.due);
  const label = s.closed ? tr('Ekstre · son ödeme {date}', { date }) : tr('{cut} ekstresi · son ödeme {date}', { cut: dayMonth(s.cut), date });
  return `<div class="cc-installment"><span>${label}</span><b>₺ ${fmt2(s.amount)}</b></div>
    <div class="cc-stats" style="margin-top:6px;color:var(--text2)"><span>${tr('Sonraki dönemlere kalan')}</span><span>₺ ${fmt2(s.later)}</span></div>`;
}
function openCCModal(i) {
  editing.cc = i;
  const cc = state.creditCards[i];
  $('ccModalTitle').textContent = cc ? tr('Kartı Düzenle') : tr('Kredi Kartı Ekle');
  setVal('ccName', cc ? cc.name : ''); setVal('ccLimit', cc ? cc.limit : ''); setVal('ccUsed', cc ? cc.used : '');
  setVal('ccDueDay', cc ? cc.dueDay : ''); setVal('ccMonthly', cc ? cc.monthly : ''); setVal('ccInstallments', cc ? cc.installments : '');
  setVal('ccCutDay', cc && cc.cutDay ? cc.cutDay : '');
  openModal('addCCModal');
}
function saveCC() {
  const old = state.creditCards[editing.cc];
  const cc = {
    id: old ? old.id : uid(), name: str(val('ccName'), tr('Kart'), 40), limit: nonNeg(val('ccLimit')), used: nonNeg(val('ccUsed')),
    dueDay: Core.intIn(val('ccDueDay'), 1, 31, 15), cutDay: Core.intIn(val('ccCutDay'), 1, 31, 0), monthly: nonNeg(val('ccMonthly')),
    installments: Core.intIn(val('ccInstallments'), 0, 999, 0), paidMonth: old ? old.paidMonth : null,
  };
  if (old) state.creditCards[editing.cc] = cc; else state.creditCards.push(cc);
  save(); refreshBalances(); renderMethods(); closeModal('addCCModal');
}
async function payCC(i) {
  const cc = state.creditCards[i];
  const suggested = cc.cutDay ? Core.cardStatement(state, cc).amount || cc.used : cc.monthly > 0 ? Math.min(cc.monthly, cc.used || cc.monthly) : cc.used;
  const amount = await askAmount(tr('{name} için ödenen tutar (₺)', { name: cc.name }), suggested ? Core.round2(suggested) : '');
  if (!amount) return;
  const from = await askAccount(amount);
  if (from === null) return;
  undoable(tr('✅ Ödeme kaydedildi'), () => {
    cc.used = Math.max(0, Core.round2(cc.used - amount));
    if (cc.monthly > 0 && cc.installments > 0 && amount >= cc.monthly) {
      cc.installments -= 1;
      if (cc.installments === 0) cc.monthly = 0;
    }
    cc.paidMonth = thisMonth();
    Core.withdraw(state, from, amount);
  });
}
async function deleteCC(i) {
  const { name } = state.creditCards[i];
  if (!await ask(tr('“{name}” kartı silinsin mi? Bu kartla yapılan harcamalar listede kalır.', { name }), { yes: tr('Sil'), danger: true })) return;
  removeFrom(state.creditCards, i, name);
}

// ========== FATURALAR ==========
function renderBills() {
  $('billList').innerHTML = state.bills.map((b, i) => {
    const paid = b.paidMonth === thisMonth(), days = Core.daysUntil(b.dueDay);
    const due = paid
      ? `<div class="bill-due-date" style="color:var(--accent)">${tr('✓ Bu ay ödendi')}</div>`
      : `<div class="bill-due-date" style="color:${dueColor(days)}">${dueText(days)}</div>`;
    return `<div class="bill-row">
      <div class="${paid ? 'paid' : ''}"><div class="bill-name">${esc(b.name)}</div>${due}</div>
      <div style="text-align:right"><div class="bill-amount">₺ ${fmt(b.amount)}</div>
        <div class="btn-row" style="justify-content:flex-end">
          <button class="btn-mini ${paid ? '' : 'accent'}" ${named(paid ? tr('Geri al') : tr('Ödendi'), b.name)} onclick="toggleBillPaid(${i})">${paid ? tr('Geri al') : tr('Ödendi')}</button>
          <button class="btn-mini" ${named(tr('Düzenle'), b.name)} onclick="openBillModal(${i})">✎</button>
          <button class="btn-mini danger" ${named(tr('Sil'), b.name)} onclick="deleteBill(${i})">${tr('Sil')}</button>
        </div></div></div>`;
  }).join('');
}
function openBillModal(i) {
  editing.bill = i;
  const b = state.bills[i];
  $('billModalTitle').textContent = b ? tr('Faturayı Düzenle') : tr('Fatura Ekle');
  setVal('billName', b ? b.name : ''); setVal('billAmount', b ? b.amount : ''); setVal('billDueDay', b ? b.dueDay : '');
  openModal('addBillModal');
}
function saveBill() {
  const old = state.bills[editing.bill];
  const bill = {
    id: old ? old.id : uid(), name: str(val('billName'), tr('Fatura'), 40), amount: nonNeg(val('billAmount')),
    dueDay: Core.intIn(val('billDueDay'), 1, 31, 15), paidMonth: old ? old.paidMonth : null,
  };
  if (old) state.bills[editing.bill] = bill; else state.bills.push(bill);
  save(); refreshBalances(); closeModal('addBillModal');
}
async function toggleBillPaid(i) {
  const b = state.bills[i];
  if (b.paidMonth === thisMonth()) {
    b.paidMonth = null;
    save(); refreshBalances();
    return;
  }
  const from = b.amount > 0 ? await askAccount(b.amount) : '';
  if (from === null) return;
  undoable(tr('“{name}” ödendi', { name: b.name }), () => {
    b.paidMonth = thisMonth();
    Core.withdraw(state, from, b.amount);
  });
}
function deleteBill(i) { removeFrom(state.bills, i, state.bills[i].name); }

// ========== KATEGORİLER VE LİMİTLER ==========
function renderCatGrid() {
  $('catGrid').innerHTML = state.categories.map((c, i) => {
    const b = Core.budgetStatus(state, c.id, thisMonth());
    return `<button class="cat-card${c.id === state.selectedCat ? ' selected' : ''}" aria-pressed="${c.id === state.selectedCat}" onclick="selectCat(${i})">
      <div class="cat-emoji">${esc(c.emoji)}</div>
      <div class="cat-name">${esc(c.name)}</div>
      <div class="cat-total">₺ ${fmt(b.spent)}</div>
      ${b.limit ? `${progress(b.pct, b.level)}<div class="cat-limit">${b.level === 'over' ? tr('Limit aşıldı') : '/ ₺ ' + fmt(b.limit)}</div>` : ''}
    </button>`;
  }).join('');
}
function selectCat(i) {
  state.selectedCat = state.categories[i].id;
  renderCatGrid();
}
function renderCatManage() {
  $('catManage').innerHTML = state.categories.map((c, i) => `
    <div class="settings-row" style="cursor:default">
      <div><div class="settings-title">${esc(c.emoji)} ${esc(c.name)}</div>
        <div class="settings-sub">${c.limit ? tr('Aylık limit: ₺ {limit}', { limit: fmt(c.limit) }) : tr('Limit yok')}</div></div>
      <div class="btn-row" style="margin:0;flex-wrap:nowrap">
        <button class="btn-mini" ${named(tr('Düzenle'), c.name)} onclick="openCatModal(${i})">${tr('Düzenle')}</button>
        <button class="btn-mini danger" ${named(tr('Sil'), c.name)} onclick="deleteCat(${i})">${tr('Sil')}</button>
      </div>
    </div>`).join('');
}
function openCatModal(i) {
  editing.cat = i;
  const c = state.categories[i];
  $('catTitle').textContent = c ? tr('Kategoriyi Düzenle') : tr('Kategori Ekle');
  setVal('catEmoji', c ? c.emoji : ''); setVal('catName', c ? c.name : ''); setVal('catLimit', c && c.limit ? c.limit : '');
  openModal('catModal');
}
function saveCat() {
  const name = str(val('catName'), '', 30), old = state.categories[editing.cat];
  if (!name) return notice(tr('Kategori adı girin.'));
  const cat = { id: old ? old.id : 'cat_' + uid(), name, emoji: str(val('catEmoji'), '📦', 8), limit: nonNeg(val('catLimit')) };
  if (old) state.categories[editing.cat] = cat; else state.categories.push(cat);
  save(); renderCatGrid(); renderCatManage(); renderRules(); renderSummary(); closeModal('catModal');
}
async function deleteCat(i) {
  if (state.categories.length <= 1) return notice(tr('En az bir kategori olmalı.'));
  const c = state.categories[i], used = state.expenses.filter(e => e.cat === c.id).length;
  const note = used ? tr('Bu kategorideki {n} harcama “Diğer” olarak görünecek.', { n: used }) : '';
  if (!await ask(note, { title: tr('“{name}” silinsin mi?', { name: c.name }), yes: tr('Sil'), danger: true })) return;
  undoable(tr('“{name}” silindi', { name: c.name }), () => {
    state.categories.splice(i, 1);
    if (!catById(state.selectedCat)) state.selectedCat = state.categories[0].id;
  });
}
/** Harcama limit eşiğini geçtiyse uyarır. */
function warnLimit(alert) {
  if (!alert) return;
  const { name } = alert;
  if (alert.level === 'over') notice(tr('{name} için bu ay ₺ {spent} harcadınız. ₺ {limit} olan limiti ₺ {over} aştınız.', { name, spent: fmt(alert.spent), limit: fmt(alert.limit), over: fmt(alert.spent - alert.limit) }), tr('🚨 Limit aşıldı'));
  else notice(tr('{name} limitinin {pct} kadarı doldu. Bu ay için ₺ {left} kaldı.', { name, pct: percent(alert.pct), left: fmt(alert.limit - alert.spent) }), tr('⚠️ Limite yaklaşıyorsunuz'));
}

// ========== GELİR VE HARCAMALAR ==========
/** Ödeme yöntemi seçenekleri. Değer: "acc:<hesap kimliği>" ya da "kk:<kart kimliği>". Gelirde yalnızca hesaplar listelenir. */
function methodOptions(kind, t) {
  const option = (value, label) => `<option value="${esc(value)}">${esc(label)}</option>`;
  const list = state.accounts.map(a => option('acc:' + a.id, accountLabel(a)));
  if (kind === 'expense') list.push(...state.creditCards.map(c => option('kk:' + c.id, '💳 ' + c.name)));
  if (t && t.payment === 'kk' && !cardById(t.ccId)) list.push(option(methodValue(t), '💳 ' + tr('Silinmiş kart')));
  if (t && t.payment !== 'kk' && !accountById(t.acc)) list.push(option(methodValue(t), tr('Silinmiş hesap')));
  return list.join('');
}
const methodValue = t => (t.payment === 'kk' ? 'kk:' + (t.ccId || '') : 'acc:' + t.acc);
const parseMethod = v => (v.startsWith('kk:') ? { payment: 'kk', ccId: v.slice(3) || null, acc: null } : { payment: 'nakit', ccId: null, acc: v.slice(4) });
const methodLabel = kind => (kind === 'income' ? tr('Hangi Hesaba?') : tr('Ödeme Yöntemi'));
const methodName = t => {
  if (t.payment === 'kk') { const cc = cardById(t.ccId); return tr('Kredi Kartı') + (cc ? ' · ' + cc.name : ''); }
  const a = accountById(t.acc);
  return a ? a.name : tr('Silinmiş hesap');
};
function renderMethods() {
  const keep = val('expMethod');
  $('expMethod').innerHTML = methodOptions(txType);
  if ([...$('expMethod').options].some(o => o.value === keep)) setVal('expMethod', keep);
  renderHints();
}
async function confirmCash(amount, accId, extra = 0) {
  const a = accountById(accId);
  if (!a || amount <= a.balance + extra) return true;
  return ask(tr('Hesapta ₺ {left} var, bu harcamadan az. Yine de kaydedilsin mi?', { left: fmt2(a.balance + extra) }), { title: a.name, yes: tr('Kaydet') });
}
/** Hesap, kart ya da hareketler değişince bunlara bağlı her yeri yeniler. */
function refreshBalances() {
  renderAssets(); renderForecast(); renderAccounts(); renderHistory(); renderCCs(); renderBills(); renderCatGrid(); renderCalendar(); renderSummary();
}

function setTxType(type) {
  txType = type;
  const income = type === 'income';
  setPressed($('segExpense'), !income); setPressed($('segIncome'), income);
  $('catSection').classList.toggle('hidden', income);
  $('methodLabel').textContent = methodLabel(type);
  $('txTitle').textContent = income ? tr('Gelir Ekle') : tr('Harcama Ekle');
  $('txSub').textContent = income ? tr('Seçtiğiniz hesaba eklenir') : tr('Kategori seç ve kaydet');
  $('expDesc').placeholder = income ? tr('Maaş, burs, harçlık…') : tr('Açıklama (isteğe bağlı)');
  $('txSaveBtn').textContent = income ? tr('💾 Geliri Kaydet') : tr('💾 Harcamayı Kaydet');
  renderMethods(); renderFavorites();
}
function onCurrencyChange() {
  const cur = val('expCur');
  if (cur) setVal('expRate', state.rates[cur]);
  renderHints();
}
/** Formdaki tutarın TL karşılığı; eksik ya da geçersizse 0. */
function formAmount() {
  const typed = Core.parseAmount(val('expAmount'));
  return val('expCur') ? Core.round2(typed * nonNeg(val('expRate'))) : typed;
}
function renderHints() {
  const cur = val('expCur'), amount = formAmount();
  $('fxSection').classList.toggle('hidden', !cur);
  if (cur) {
    const lines = [amount ? tr('≈ ₺ {tl} olarak kaydedilir.', { tl: fmt2(amount) }) : tr('Tutarı yazın, TL karşılığı burada görünür.')];
    if (num(val('expRate')) === state.rates[cur] && !state.rates.updatedAt) lines.push(tr('Bu kur yaklaşıktır; Ayarlar’dan güncelleyin ya da elle yazın.'));
    else if (val('expDate') < today()) lines.push(tr('Geçmiş bir tarih için o günün kurunu elle yazabilirsiniz.'));
    $('fxHint').textContent = lines.join(' ');
  }
  $('instSection').classList.toggle('hidden', !val('expMethod').startsWith('kk:'));
  const n = Core.intIn(val('expInst'), 2, Core.MAX_INSTALLMENTS, 0);
  $('instHint').textContent = n && amount
    ? tr('Ayda ₺ {amount}, {n} ay boyunca. Tutarın tamamı kart limitinden şimdi düşer.', { amount: fmt2(Core.splitAmount(amount, n)[0]), n })
    : tr('Toplam tutarı yazın; her ayın payı kendi ayına kaydedilir.');
}

let txBusy = false; // onay beklenirken çift kayıt oluşmasın
async function once(action) {
  if (txBusy) return;
  txBusy = true;
  try { await action(); } finally { txBusy = false; }
}
/** Hareketleri ekler; limit eşiği geçildiyse uyarır. Kaydedilemezse false döner. */
function recordTx(kind, items, message, favorite) {
  const month = monthKey(items[0].ts), before = kind === 'expense' ? Core.budgetStatus(state, items[0].cat, month) : null;
  const saved = undoable(message, () => {
    items.forEach(t => Core.addTx(state, kind, t));
    if (favorite) state.favorites.push(favorite);
  });
  if (saved && before && month === thisMonth()) warnLimit(Core.budgetAlert(state, items[0].cat, month, before));
  return saved;
}
const saveTx = () => once(async () => {
  const kind = txType, typed = Core.parseAmount(val('expAmount')), cur = val('expCur');
  if (!typed) return notice(tr('Geçerli bir tutar girin.'));
  if (cur && !nonNeg(val('expRate'))) return notice(tr('Geçerli bir kur girin.'));
  const amount = formAmount();
  if (!amount) return notice(tr('Geçerli bir tutar girin.'));
  const ts = Core.parseDateInput(val('expDate'));
  if (ts === null) return notice(tr('Geçerli bir tarih seçin. İleri tarih seçilemez.'));

  const method = parseMethod(val('expMethod')), cat = catById(state.selectedCat);
  const desc = str(val('expDesc'), kind === 'income' ? tr('Gelir') : cat.name, 80);
  const fx = cur ? { cur, amount: typed, rate: nonNeg(val('expRate')) } : null;
  let items = [{ id: uid(), amount, desc, acc: method.acc, fx, ts }];
  if (kind === 'expense') {
    const inst = method.payment === 'kk' ? val('expInst').trim() : '', n = inst ? Core.intIn(inst, 1, Core.MAX_INSTALLMENTS, 0) : 1;
    if (!n) return notice(tr('Taksit sayısı 1 ile {max} arasında olmalı.', { max: Core.MAX_INSTALLMENTS }));
    if (method.acc && !await confirmCash(amount, method.acc)) return;
    const t = { ...items[0], ...method, cat: cat.id, inst: null };
    items = n > 1 ? Core.makeInstallments(t, n) : [t];
  }
  const favorite = $('expFav').checked ? { id: uid(), kind, cat: cat.id, amount: typed, cur: cur || null, desc, ...method } : null;
  const message = kind === 'income' ? tr('✅ Gelir kaydedildi') : items.length > 1 ? tr('✅ {n} taksit kaydedildi', { n: items.length }) : tr('✅ Harcama kaydedildi');
  if (!recordTx(kind, items, message, favorite)) return;
  ['expAmount', 'expDesc', 'expInst', 'expCur'].forEach(id => setVal(id, ''));
  $('expFav').checked = false;
  setVal('expDate', today());
  renderHints();
});

// ========== SIK KULLANILANLAR ==========
const favIcon = f => { const cat = catById(f.cat); return f.kind === 'income' ? '💰' : cat ? cat.emoji : '📦'; };
const favPrice = f => `${f.cur ? Core.CURRENCIES[f.cur] : '₺'} ${fmt2(f.amount)}`;
function renderFavorites() {
  const list = state.favorites.map((f, i) => ({ f, i }));
  $('favSection').classList.toggle('hidden', !list.some(x => x.f.kind === txType));
  $('favRow').innerHTML = list.filter(x => x.f.kind === txType).map(({ f, i }) =>
    `<button class="fav" onclick="useFavorite(${i})">${esc(favIcon(f))} ${esc(f.desc)}<b>${favPrice(f)}</b></button>`).join('')
    + `<button class="fav" onclick="openModal('favModal')">${tr('✎ Düzenle')}</button>`;
  $('favManage').innerHTML = list.map(({ f, i }) => `<div class="bill-row">
      <div><div class="bill-name">${esc(favIcon(f))} ${esc(f.desc)}</div><div class="row-sub">${favPrice(f)} · ${esc(methodName(f))}</div></div>
      <div class="btn-row" style="margin:0">
        <button class="btn-mini" ${named(tr('Fiyat'), f.desc)} onclick="editFavorite(${i})">${tr('Fiyat')}</button>
        <button class="btn-mini danger" ${named(tr('Sil'), f.desc)} onclick="deleteFavorite(${i})">${tr('Sil')}</button>
      </div></div>`).join('');
}
/** Tek dokunuşla bugüne kaydeder; yanlış dokunuş bilgi balonundan geri alınır. */
const useFavorite = i => once(async () => {
  const f = state.favorites[i], rate = f.cur ? state.rates[f.cur] : 1, amount = Core.round2(f.amount * rate);
  if (f.payment === 'kk' && !cardById(f.ccId)) return notice(tr('Bu kaydın kartı silinmiş. Düzenle’den silip yeniden ekleyin.'));
  const t = { id: uid(), amount, desc: f.desc, acc: f.acc, fx: f.cur ? { cur: f.cur, amount: f.amount, rate } : null, ts: Date.now() };
  if (f.kind === 'expense') {
    if (f.acc && !await confirmCash(amount, f.acc)) return;
    Object.assign(t, { cat: f.cat, payment: f.payment, ccId: f.ccId, inst: null });
  }
  recordTx(f.kind, [t], tr('✅ {name} · ₺ {amount}', { name: f.desc, amount: fmt2(amount) }));
});
async function editFavorite(i) {
  const f = state.favorites[i];
  const amount = await askAmount(tr('{name} için yeni tutar ({cur})', { name: f.desc, cur: f.cur ? Core.CURRENCIES[f.cur] : '₺' }), f.amount);
  if (!amount) return;
  f.amount = amount;
  save(); renderFavorites();
}
function deleteFavorite(i) {
  if (state.favorites.length === 1) closeModal('favModal');
  removeFrom(state.favorites, i, state.favorites[i].desc);
}

// ========== HAREKET SİLME VE DÜZENLEME ==========
async function deleteTx(kind, id) {
  const list = txList(kind), t = list.find(x => x.id === id);
  if (!t) return;
  let targets = [t];
  const group = t.inst ? list.filter(x => x.inst && x.inst.group === t.inst.group) : [];
  if (group.length > 1) {
    const choice = await openDialog({
      title: t.desc, text: tr('Bu kayıt {count} taksitin {no}. taksiti. Hangisi silinsin? Silinen tutar kart borcundan düşülür.', t.inst),
      buttons: [{ label: tr('Vazgeç'), value: null }, { label: tr('Yalnızca bu taksit'), value: 'one' }, { label: tr('Tümü ({n})', { n: group.length }), value: 'all', cls: 'btn-fill-danger' }],
    });
    if (!choice) return;
    if (choice === 'all') targets = group;
  }
  undoable(tr('“{name}” silindi', { name: t.desc }), () =>
    targets.forEach(x => { Core.revertTx(state, kind, x); list.splice(list.indexOf(x), 1); }));
}
function deleteTransfer(id) {
  undoable(tr('Aktarma silindi'), () => Core.removeTransfer(state, state.transfers.find(x => x.id === id)));
}

function categoryOptions(selected) {
  const list = state.categories.map(c => `<option value="${esc(c.id)}">${esc(c.emoji + ' ' + c.name)}</option>`);
  if (selected && !catById(selected)) list.unshift(`<option value="${esc(selected)}">📦 ${tr('Diğer')}</option>`);
  return list.join('');
}
function openTxEdit(kind, id) {
  const t = txList(kind).find(x => x.id === id);
  if (!t) return;
  editingTx = { kind, id };
  $('editTxTitle').textContent = kind === 'income' ? tr('Geliri Düzenle') : t.inst ? tr('Taksiti Düzenle ({no}/{count})', t.inst) : tr('Harcamayı Düzenle');
  $('editExpenseFields').classList.toggle('hidden', kind === 'income');
  setVal('editAmount', t.amount); setVal('editDesc', t.desc); setVal('editDate', dayKey(t.ts));
  if (kind === 'expense') { $('editCat').innerHTML = categoryOptions(t.cat); setVal('editCat', t.cat); }
  $('editFxHint').textContent = t.fx ? tr('{fx} olarak girildi. Tutarı değiştirirseniz kur buna göre düzeltilir.', { fx: fxText(t.fx) }) : '';
  $('editMethodLabel').textContent = methodLabel(kind);
  $('editMethod').innerHTML = methodOptions(kind, t); setVal('editMethod', methodValue(t));
  $('editMethod').disabled = !!t.inst;
  $('editInstHint').classList.toggle('hidden', !t.inst);
  openModal('editTxModal');
}
async function saveTxEdit() {
  const { kind, id } = editingTx, list = txList(kind), idx = list.findIndex(t => t.id === id), old = list[idx];
  if (!old) return closeModal('editTxModal');
  const amount = Core.parseAmount(val('editAmount'));
  if (!amount) return notice(tr('Geçerli bir tutar girin.'));
  const ts = val('editDate') === dayKey(old.ts) ? old.ts : Core.parseDateInput(val('editDate'), Date.now(), !!old.inst);
  if (ts === null) return notice(tr('Geçerli bir tarih seçin. İleri tarih seçilemez.'));

  const t = Object.assign({}, old, { amount, ts, desc: str(val('editDesc'), old.desc, 80) });
  const method = parseMethod(val('editMethod'));
  if (kind === 'expense') Object.assign(t, { cat: val('editCat') }, method); else t.acc = method.acc;
  if (t.fx && amount !== old.amount) t.fx = { ...t.fx, rate: Math.round(amount / t.fx.amount * 10000) / 10000 };

  // Bakiye yalnızca tutar ya da ödeme yöntemi değiştiyse yeniden hesaplanır.
  const moved = t.amount !== old.amount || t.payment !== old.payment || t.ccId !== old.ccId || t.acc !== old.acc;
  if (moved && kind === 'expense' && t.acc && !await confirmCash(amount, t.acc, old.acc === t.acc ? old.applied : 0)) return;
  const before = kind === 'expense' ? Core.budgetStatus(state, t.cat, thisMonth()) : null;
  const saved = undoable(tr('✅ Değişiklik kaydedildi'), () => {
    if (moved) Core.replaceTx(state, kind, old, t);
    list[idx] = t;
  });
  if (!saved) return;
  closeModal('editTxModal');
  if (before) warnLimit(Core.budgetAlert(state, t.cat, thisMonth(), before));
}

// ========== TEKRARLAYAN İŞLEMLER ==========
/** Günü gelen tekrarlayan işlemleri ekler ve neyin eklendiğini söyler. */
function processRecurring() {
  const created = Core.runRecurring(state);
  if (!created.length) return;
  save(); renderAll();
  const lines = created.slice(0, 8).map(({ kind, t }) => `${kind === 'income' ? '+' : '-'}₺ ${fmt2(t.amount)} ${t.desc} (${shortDate(dayKey(t.ts))})`);
  if (created.length > 8) lines.push(tr('ve {n} işlem daha', { n: created.length - 8 }));
  notice(lines.join('\n'), tr('🔁 Tekrarlayan işlemler eklendi'));
}
function renderRules() {
  $('ruleList').innerHTML = state.recurring.map((r, i) => {
    const income = r.kind === 'income', cat = catById(r.cat), next = dayKey(Core.nextRun(r));
    return `<div class="bill-row">
      <div class="${r.active ? '' : 'paid'}"><div class="bill-name">${income ? '💰' : esc(cat ? cat.emoji : '📦')} ${esc(r.desc)}</div>
        <div class="row-sub">${r.active ? tr('Her ayın {day}. günü · sıradaki {date}', { day: r.day, date: shortDate(next) }) : tr('Her ayın {day}. günü · durduruldu', { day: r.day })}</div></div>
      <div style="text-align:right"><div class="exp-amount${income ? ' income' : ''}">${income ? '+' : '-'}₺ ${fmt2(r.amount)}</div>
        <div class="btn-row" style="justify-content:flex-end">
          <button class="btn-mini ${r.active ? '' : 'accent'}" ${named(r.active ? tr('Durdur') : tr('Sürdür'), r.desc)} onclick="toggleRule(${i})">${r.active ? tr('Durdur') : tr('Sürdür')}</button>
          <button class="btn-mini" ${named(tr('Düzenle'), r.desc)} onclick="openRuleModal(${i})">✎</button>
          <button class="btn-mini danger" ${named(tr('Sil'), r.desc)} onclick="deleteRule(${i})">${tr('Sil')}</button>
        </div></div></div>`;
  }).join('') || `<p class="empty">${tr('Maaş, burs, kira ve abonelikleri bir kez girin, her ay kendiliğinden eklensin.')}</p>`;
}
/** Tür değişince kategori alanını ve seçilebilecek hesap/kart listesini uydurur. */
function syncRuleForm(rule) {
  const kind = val('ruleKind'), keep = rule ? methodValue(rule) : val('ruleMethod');
  $('ruleExpenseFields').classList.toggle('hidden', kind === 'income');
  $('ruleMethodLabel').textContent = methodLabel(kind);
  $('ruleMethod').innerHTML = methodOptions(kind, rule);
  if ([...$('ruleMethod').options].some(o => o.value === keep)) setVal('ruleMethod', keep);
}
function openRuleModal(i) {
  editing.rule = i;
  const r = state.recurring[i];
  $('ruleTitle').textContent = r ? tr('Tekrarlayan İşlemi Düzenle') : tr('Tekrarlayan İşlem Ekle');
  $('ruleStartWrap').classList.toggle('hidden', !!r);
  $('ruleCat').innerHTML = categoryOptions(r && r.cat);
  setVal('ruleKind', r ? r.kind : 'expense'); setVal('ruleDesc', r ? r.desc : ''); setVal('ruleAmount', r ? r.amount : '');
  setVal('ruleDay', r ? r.day : ''); setVal('ruleCat', r ? r.cat : state.selectedCat); setVal('ruleStart', 'this');
  syncRuleForm(r);
  openModal('ruleModal');
}
function saveRule() {
  const old = state.recurring[editing.rule], amount = Core.parseAmount(val('ruleAmount')), day = Core.intIn(val('ruleDay'), 1, 31, 0);
  if (!amount) return notice(tr('Geçerli bir tutar girin.'));
  if (!day) return notice(tr('Ayın gününü 1 ile 31 arasında girin.'));
  const kind = val('ruleKind') === 'income' ? 'income' : 'expense';
  const rule = Object.assign({
    id: old ? old.id : uid(), kind, amount, desc: str(val('ruleDesc'), kind === 'income' ? tr('Gelir') : tr('Tekrarlayan harcama'), 80), cat: val('ruleCat'), day,
    last: old ? old.last : val('ruleStart') === 'this' ? addMonths(thisMonth(), -1) : thisMonth(), active: old ? old.active : true,
  }, parseMethod(val('ruleMethod')));
  if (old) state.recurring[editing.rule] = rule; else state.recurring.push(rule);
  closeModal('ruleModal');
  save(); renderRules(); renderCalendar(); renderForecast();
  processRecurring();
}
function toggleRule(i) {
  const r = state.recurring[i];
  if (r.active) r.active = false; else Core.resumeRule(r);
  save(); renderRules(); renderCalendar(); renderForecast();
}
function deleteRule(i) { removeFrom(state.recurring, i, state.recurring[i].desc); }

// ========== TAKVİM ==========
const CAL_TYPES = {
  card: ['💳', 'Kart son ödeme günü'], bill: ['🧾', 'Fatura'], inst: ['🛍️', 'Taksit'], rule: ['🔁', 'Tekrarlayan ödeme'], income: ['💰', 'Gelir'],
};
function shiftCalendar(delta) {
  calMonth = addMonths(calMonth, delta);
  calDay = null;
  renderCalendar();
}
function selectCalDay(d) {
  calDay = d === calDay ? null : d;
  renderCalendar();
}
function payFromCalendar(type, id) {
  if (type === 'card') payCC(state.creditCards.findIndex(c => c.id === id));
  else toggleBillPaid(state.bills.findIndex(b => b.id === id));
}
function renderCalendar() {
  const c = Core.paymentCalendar(state, calMonth);
  $('calLabel').textContent = monthTitle(calMonth);
  $('calPrev').disabled = calMonth <= thisMonth();
  $('calNext').disabled = calMonth >= addMonths(thisMonth(), 11);
  $('calGrid').innerHTML = I18n.days().map(d => `<div class="cal-head">${d}</div>`).join('') + Core.monthCells(calMonth).map(d => {
    if (!d) return '<span></span>';
    const items = c.items.filter(x => x.d === d);
    const dots = [...new Set(items.map(x => (x.done ? 'done' : x.type === 'income' ? 'in' : 'open')))];
    const cls = (items.length ? ' busy' : '') + (d === today() ? ' today' : '') + (d === calDay ? ' selected' : '');
    const label = shortDate(d) + (items.length ? ': ' + items.map(x => x.name).join(', ') : '');
    return `<button class="cal-day${cls}" aria-pressed="${d === calDay}" aria-label="${esc(label)}" onclick="selectCalDay('${d}')">${+d.slice(8)}<div class="cal-dots">${dots.map(x => `<i class="${x}"></i>`).join('')}</div></button>`;
  }).join('');
  const row = (label, value, color) => `<div class="sum-row"><span class="sum-label">${label}</span><span class="sum-val"${color ? ` style="color:${color}"` : ''}>₺ ${fmt(value)}</span></div>`;
  $('calTotals').innerHTML = row(tr('Planlanan ödemeler'), c.total) + row(tr('Henüz ödenmeyen'), c.left, 'var(--warn)') + row(tr('Beklenen gelir'), c.income, 'var(--accent)')
    + `<div class="sum-note">${tr('Kart borçları bu toplama dahil değil; taksit ve kart harcamaları zaten ayrı kayıtlı.')}</div>`;
  $('calListTitle').textContent = calDay ? shortDate(calDay) : monthTitle(calMonth);
  $('calAllBtn').classList.toggle('hidden', !calDay);
  $('calList').innerHTML = c.items.filter(x => !calDay || x.d === calDay).map(x => {
    const [icon, type] = CAL_TYPES[x.type], income = x.type === 'income', recorded = income || x.type === 'rule' || x.type === 'inst';
    const status = x.done ? (recorded ? tr('Eklendi') : tr('Ödendi ✓')) : x.late ? tr('Ödeme günü geçti') : tr('Bekliyor');
    return `<div class="exp-row${x.done ? ' paid' : ''}">
      <div><div class="exp-desc">${icon} ${esc(x.name)}</div><div class="exp-meta">${shortDate(x.d)} · ${tr(type)}</div></div>
      <div class="exp-actions">${x.amount ? `<div class="exp-amount${income ? ' income' : ''}">₺ ${fmt2(x.amount)}</div>` : ''}
        ${x.id && !x.done && calMonth === thisMonth() ? `<button class="btn-mini accent" style="margin-top:6px" ${named(x.type === 'card' ? tr('💳 Ödeme Yap') : tr('Ödendi'), x.name)} onclick="payFromCalendar('${x.type}','${esc(x.id)}')">${x.type === 'card' ? tr('💳 Ödeme Yap') : tr('Ödendi')}</button>` : ''}
        <div class="exp-meta"${x.late ? ' style="color:var(--danger)"' : ''}>${status}</div></div></div>`;
  }).join('') || `<p class="empty">${calDay ? tr('Bu gün için ödeme yok.') : tr('Bu ay planlı ödeme yok.')}</p>`;
}

// ========== ÖZET ==========
/** İleri aylara, yalnızca taksit kaydı olan son aya kadar gidilebilir. */
function lastSummaryMonth() {
  return state.expenses.reduce((max, e) => { const k = monthKey(e.ts); return k > max ? k : max; }, thisMonth());
}
function shiftMonth(delta) {
  const key = addMonths(summaryMonth, delta);
  if (key > lastSummaryMonth()) return;
  summaryMonth = key;
  renderSummary();
}
function renderSummary() {
  const t = Core.monthTotals(state, summaryMonth);
  $('monthLabel').textContent = monthTitle(summaryMonth);
  $('nextMonthBtn').disabled = summaryMonth >= lastSummaryMonth();

  const row = (label, value, color, cls) =>
    `<div class="sum-row${cls || ''}"><span class="sum-label">${label}</span><span class="sum-val"${color ? ` style="color:${color}"` : ''}>₺ ${fmt(value)}</span></div>`;
  $('summaryTotals').innerHTML = row(tr('Gelir'), t.income, 'var(--accent)') + row(tr('Harcamalar'), t.expense)
    + (t.current ? row(tr('Kredi Taksitleri'), t.cards) + row(tr('Faturalar (ödenen)'), t.paidBills) + row(tr('Faturalar (bekleyen)'), t.unpaidBills, 'var(--warn)') : '')
    + row(tr('Toplam gider'), t.out)
    + row(t.current ? tr('BU AY KALAN') : tr('KALAN'), t.left, t.left < 0 ? 'var(--danger)' : '', ' total')
    + (t.current ? '' : `<div class="sum-note">${summaryMonth > thisMonth() ? tr('Bu ay henüz gelmedi; yalnızca kaydedilmiş taksitler görünüyor.') : tr('Faturalar ve kartlara girilen eski taksitler yalnızca içinde bulunulan ay için gösterilir.')}</div>`);

  renderMonthChart(); renderComparison(); renderLimits(); renderCatBars(); renderTxFilter(); renderTxList();
}
function renderMonthChart() {
  const rows = Core.lastMonths(state, summaryMonth, 6);
  let selected = rows.length - 1;
  const draw = () => {
    const r = rows[selected];
    $('monthRead').innerHTML = `<span>${monthTitle(r.key)}</span><span>${tr('Gelir')} <b>₺ ${fmt(r.income)}</b> · ${tr('Harcama')} <b>₺ ${fmt(r.expense)}</b></span>`;
    Charts.columns($('monthChart'), rows.map(x => ({ label: I18n.months()[+x.key.slice(5) - 1].slice(0, 3), a: x.income, b: x.expense })),
      selected, i => { selected = i; draw(); });
  };
  draw();
  $('monthTable').innerHTML = Charts.table([tr('Ay'), tr('Gelir'), tr('Harcama')], rows.map(r => [monthTitle(r.key), '₺ ' + fmt(r.income), '₺ ' + fmt(r.expense)]));
}
function renderComparison() {
  if (summaryMonth > thisMonth()) { $('compareBox').innerHTML = ''; return; }
  const c = Core.compareWithPrevious(state, summaryMonth);
  const change = r => (r.pct === 0 ? tr('değişmedi') : `<b>${tr(r.pct > 0 ? '{pct} arttı' : '{pct} azaldı', { pct: percent(Math.abs(r.pct)) })}</b>`);
  const lines = c.total.pct === null ? [] : [`${tr('Toplam harcama')} ${change(c.total)}`]
    .concat(c.categories.slice(0, 3).map(x => `${esc(x.emoji)} ${esc(x.name)} ${change(x)}`));
  $('compareBox').innerHTML = lines.length
    ? `<div class="sum-note">${c.partial ? tr('{month} ile karşılaştırma (iki ayın da ilk {n} günü)', { month: monthTitle(c.prevKey), n: c.untilDay }) : tr('{month} ile karşılaştırma', { month: monthTitle(c.prevKey) })}</div>`
      + lines.map(l => `<div class="compare-line">${l}</div>`).join('')
    : `<div class="sum-note">${tr('Karşılaştırma için önceki ayda da harcama kaydı gerekir.')}</div>`;
}
function renderLimits() {
  const limited = state.categories.filter(c => c.limit > 0);
  $('limitSection').classList.toggle('hidden', !limited.length);
  $('limitList').innerHTML = limited.map(c => {
    const b = Core.budgetStatus(state, c.id, summaryMonth);
    const note = b.level === 'over' ? tr('🚨 ₺ {over} aşıldı', { over: fmt(b.spent - b.limit) })
      : (b.level === 'warn' ? '⚠️ ' : '') + tr('₺ {left} kaldı', { left: fmt(b.limit - b.spent) });
    return `<div style="margin:8px 0 14px"><div class="goal-row"><span>${esc(c.emoji)} ${esc(c.name)}</span><span>${note}</span></div>
      ${progress(b.pct, b.level)}<div class="row-sub">₺ ${fmt(b.spent)} / ${fmt(b.limit)} · ${percent(b.pct)}</div></div>`;
  }).join('');
}
function renderCatBars() {
  const expenses = state.expenses.filter(Core.inMonth(summaryMonth));
  const groups = state.categories.map(c => ({ label: c.emoji + ' ' + c.name, amt: sum(expenses.filter(e => e.cat === c.id)) }));
  groups.push({ label: '📦 ' + tr('Diğer'), amt: sum(expenses.filter(e => !catById(e.cat))) }); // silinmiş kategoriler
  const max = Math.max(...groups.map(g => g.amt), 1);
  $('catBars').innerHTML = groups.filter(g => g.amt > 0).sort((a, b) => b.amt - a.amt).map(g => `<div class="bar-row">
      <span class="bar-label">${esc(g.label)}</span>
      <div class="bar-bg"><div class="bar-fill" style="width:${Math.max(1, Math.round(g.amt / max * 100))}%;background:var(--series-2)"></div></div>
      <span class="bar-amt">₺ ${fmt(g.amt)}</span>
    </div>`).join('') || `<p class="empty">${tr('Bu ay harcama yok')}</p>`;
}
function renderTxFilter() {
  const sel = $('txFilter'), keep = sel.value || 'all';
  sel.innerHTML = `<option value="all">${tr('Tüm hareketler')}</option><option value="income">${tr('Yalnızca gelirler')}</option>
    <option value="expense">${tr('Yalnızca harcamalar')}</option><option value="transfer">${tr('Yalnızca aktarmalar')}</option>
    <option value="trade">${tr('Yalnızca alım satımlar')}</option>`
    + state.categories.map(c => `<option value="cat:${esc(c.id)}">${esc(c.emoji + ' ' + c.name)}</option>`).join('')
    + state.accounts.map(a => `<option value="acc:${esc(a.id)}">${esc(accountLabel(a))}</option>`).join('');
  sel.value = keep;
  if (sel.selectedIndex < 0) sel.value = 'all';
}
const accountName = id => { const a = accountById(id); return a ? a.name : tr('Silinmiş hesap'); };
/** Seçili ayın hareketlerini arama ve filtreye göre, yeniden eskiye listeler. */
function renderTxList() {
  const lower = s => s.toLocaleLowerCase(I18n.locale()), q = lower(val('txSearch').trim()), f = val('txFilter') || 'all';
  const items = state.incomes.map(t => ({ kind: 'income', t }))
    .concat(state.expenses.map(t => ({ kind: 'expense', t })))
    .concat(state.transfers.map(x => ({ kind: 'transfer', t: { ...x, desc: accountName(x.from) + ' → ' + accountName(x.to) } })))
    .concat(state.trades.map(x => ({ kind: 'trade', t: { ...x, desc: tradeName(x) } })))
    .filter(({ kind, t }) => Core.inMonth(summaryMonth)(t)
      && (f === 'all' || f === kind || (kind === 'expense' && f === 'cat:' + t.cat) || [t.acc, t.from, t.to].some(a => a && f === 'acc:' + a))
      && (!q || lower(t.desc).includes(q)))
    .sort((a, b) => b.t.ts - a.t.ts);

  const box = $('expList');
  box.innerHTML = items.map(({ kind, t }, i) => {
    const income = kind === 'income', trade = kind === 'trade', transfer = kind === 'transfer' || trade, cat = catById(t.cat);
    const icon = income ? '💰' : trade ? '💱' : transfer ? '⇄' : esc(cat ? cat.emoji : '📦');
    const meta = [new Date(t.ts).toLocaleDateString(I18n.locale()), trade ? qtyText(t.asset, t.qty) + ' · ' + accountName(t.acc) : transfer ? tr('Aktarma') : methodName(t)];
    if (t.inst) meta.push(tr('{no}/{count} taksit', t.inst));
    if (t.fx) meta.push(fxText(t.fx));
    return `<div class="exp-row">
      <div>
        <div class="exp-desc">${icon} ${esc(t.desc)}</div>
        <div class="exp-meta">${esc(meta.join(' · '))}</div>
      </div>
      <div class="exp-actions">
        <div class="exp-amount${income ? ' income' : ''}"${transfer ? ' style="color:var(--text2)"' : ''}>${transfer ? '' : income ? '+' : '-'}₺ ${fmt2(t.amount)}</div>
        ${transfer ? '' : `<button class="exp-del" ${named(tr('Düzenle'), t.desc)} data-act="edit" data-i="${i}">${tr('Düzenle')}</button>`}
        <button class="exp-del" ${named(tr('Sil'), t.desc)} data-act="del" data-i="${i}" style="margin-left:8px">${tr('Sil')}</button>
      </div></div>`;
  }).join('') || `<p class="empty">${tr('Hareket bulunamadı')}</p>`;
  box.onclick = ev => {
    const btn = ev.target.closest('button[data-act]');
    if (!btn) return;
    const { kind, t } = items[+btn.dataset.i];
    if (kind === 'trade') return deleteTrade(t.id);
    if (kind === 'transfer') return deleteTransfer(t.id);
    (btn.dataset.act === 'edit' ? openTxEdit : deleteTx)(kind, t.id);
  };
}

// ========== KURLAR ==========
const RATE_FIELDS = { rateUSD: 'usd', rateEUR: 'eur', rateGold: 'gold', rateSilver: 'silver' };
let ratesBusy = false, ratesSilent = true;

function loadSettingsValues() {
  Object.keys(RATE_FIELDS).forEach(id => setVal(id, state.rates[RATE_FIELDS[id]]));
  $('ratesUpdated').textContent = ratesStatusText(false);
  $('autoRatesToggle').checked = state.autoRates;
}
function ratesStatusText(short) {
  const r = state.rates;
  if (!r.updatedAt) return short ? tr('⚠️ Kurlar yaklaşık değerlerde, Ayarlar’dan güncelleyin') : tr('Kurlar henüz güncellenmedi (yaklaşık değerler kullanılıyor)');
  const when = new Date(r.updatedAt).toLocaleString(I18n.locale(), { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  return r.source === 'auto' ? tr('Güncel kurlar · {when}', { when }) : tr('Elle girilen kurlar · {when}', { when });
}
function setAutoRates(on) {
  state.autoRates = !!on;
  save();
  if (on && state.rates.source !== 'auto') requestRates(false);
}
function refreshRatesIfOld() {
  if (state.autoRates && (!state.rates.updatedAt || Date.now() - state.rates.updatedAt > RATE_MAX_AGE_MS)) requestRates(true);
}
function setRatesBusy(busy) {
  ratesBusy = busy;
  $('fetchRatesBtn').disabled = busy;
  $('fetchRatesBtn').textContent = busy ? tr('⏳ Kurlar alınıyor…') : tr('🔄 Güncel Kurları Çek');
}
/** Android'de Java köprüsüyle, tarayıcıda fetch ile güncel kurları ister. */
async function requestRates(silent) {
  if (ratesBusy) return;
  ratesSilent = silent;
  setRatesBusy(true);
  if (native) return native.fetchRates();
  let error = null;
  for (const url of RATE_URLS) {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return onRatesFetched(await res.text(), null);
    } catch (e) { error = e; }
  }
  onRatesFetched(null, String(error));
}
function onRatesFetched(body, err) {
  setRatesBusy(false);
  let rates = null;
  try { if (body) rates = Core.parseRates(body); } catch (e) { err = tr('Geçersiz yanıt'); }
  if (!rates) {
    if (!ratesSilent) notice(tr('Kurlar alınamadı. İnternet bağlantınızı kontrol edin.') + (err ? `\n(${err})` : ''));
    return;
  }
  Object.assign(state.rates, rates, { updatedAt: Date.now(), source: 'auto' });
  const undo = undoState;
  undoState = null;
  save();
  if (undo) { undo.rates = { ...state.rates }; undoState = undo; } // kurlar "Geri al" düğmesini kaldırmasın, o da kurları eskitmesin
  renderAssets(); renderHistory(); loadSettingsValues();
  if (!ratesSilent) toast(tr('✅ Kurlar güncellendi · USD {usd} ₺', { usd: fmt2(rates.usd) }));
}
function saveRates() {
  Object.keys(RATE_FIELDS).forEach(id => { const n = num(val(id)); if (n > 0) state.rates[RATE_FIELDS[id]] = n; });
  Object.assign(state.rates, { updatedAt: Date.now(), source: 'manual', sourceDate: null });
  const wasAuto = state.autoRates;
  state.autoRates = false;
  save(); renderAssets(); renderHistory(); loadSettingsValues();
  if (wasAuto) notice(tr('Kurlar kaydedildi. Elle girdiğiniz kurlar ezilmesin diye otomatik güncelleme kapatıldı.'));
  else toast(tr('✅ Kurlar kaydedildi'));
}

// ========== GÖRÜNÜM ==========
function isLight() {
  return state.theme === 'light' || (state.theme === 'auto' && matchMedia('(prefers-color-scheme: light)').matches);
}
const bgKey = () => (isLight() ? 'bgColorLight' : 'bgColor'); // her temanın arka plan rengi ayrı tutulur

function applyTheme() {
  const light = isLight(), color = state[bgKey()];
  document.documentElement.dataset.theme = light ? 'light' : 'dark';
  document.body.style.background = document.querySelector('.bg-layer').style.background = color;
  $('themeSegment').querySelectorAll('button').forEach(b => setPressed(b, b.dataset.themeValue === state.theme));
  document.querySelectorAll('[data-lang-value]').forEach(b =>
    setPressed(b, b.dataset.langValue === (guideOpen() || !state.setupDone ? I18n.lang() : state.lang)));
  $('colorPresets').innerHTML = PRESETS[light ? 'light' : 'dark'].map(c =>
    `<button class="color-dot${c === color.toLowerCase() ? ' active' : ''}" aria-pressed="${c === color.toLowerCase()}" aria-label="${tr('Renk: {color}', { color: c })}" style="background:${c};outline:1px solid var(--border)" onclick="setBgColor('${c}')"></button>`).join('');
  setVal('bgColorInput', color);
  const img = $('bgImg');
  if (state.bgPhoto) img.src = state.bgPhoto; else img.removeAttribute('src');
  img.style.display = state.bgPhoto ? 'block' : 'none';
  if (native) native.setLightUi(light, color);
}
function setLanguage(choice) {
  state.lang = choice;
  I18n.setLang(choice, navigator.language);
  Core.localizeDefaults(state);
  if (save()) location.reload(); // bütün ekran yeni dille baştan kurulur
}
function setTheme(theme) {
  state.theme = theme;
  save(); applyTheme();
}
/** Rengin parlaklığı (0 siyah, 1 beyaz); yazının okunamayacağı arka planları elemek için. */
function brightness(hex) {
  const h = hex.length === 4 ? hex.replace(/[0-9a-f]/gi, '$&$&') : hex;
  const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}
function setBgColor(color) {
  if (!Core.isValidColor(color)) return notice(tr('Geçerli bir renk kodu girin (örnek: #0a0a0a).'));
  if (isLight() ? brightness(color) < 0.75 : brightness(color) > 0.3) {
    return notice(isLight() ? tr('Bu renk açık temada yazıları okunmaz yapar. Daha açık bir renk seçin.') : tr('Bu renk koyu temada yazıları okunmaz yapar. Daha koyu bir renk seçin.'));
  }
  state[bgKey()] = color;
  save(); applyTheme();
}
function applyBgColor() {
  const color = val('bgColorInput').trim();
  setBgColor(color && color[0] !== '#' ? '#' + color : color);
}
/** Fotoğrafı küçültüp sıkıştırarak saklar. */
function handleBgFile(input) {
  const file = input.files[0];
  input.value = '';
  if (!file) return;
  if (!file.type.startsWith('image/')) return notice(tr('Lütfen bir resim dosyası seçin.'));
  const url = URL.createObjectURL(file), img = new Image();
  img.onload = () => {
    const scale = Math.min(1, 1280 / Math.max(img.width, img.height)), canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(url);
    const previous = state.bgPhoto;
    state.bgPhoto = canvas.toDataURL('image/jpeg', 0.75);
    if (!save()) state.bgPhoto = previous;
    applyTheme();
  };
  img.onerror = () => { URL.revokeObjectURL(url); notice(tr('Resim açılamadı.')); };
  img.src = url;
}
function removeBgPhoto() {
  state.bgPhoto = null;
  save(); applyTheme();
}

// ========== HATIRLATICI ==========
function checkDueReminders() {
  const soon = x => x.paidMonth !== thisMonth() && Core.daysUntil(x.dueDay) <= 3;
  const lines = state.creditCards.filter(soon).map(({ name, dueDay }) => {
    const n = Core.daysUntil(dueDay);
    return n ? tr('{name} kartının son ödemesi {n} gün sonra', { name, n }) : tr('{name} kartının son ödemesi bugün', { name });
  }).concat(state.bills.filter(soon).map(({ name, dueDay }) => {
    const n = Core.daysUntil(dueDay);
    return n ? tr('{name} faturasının son ödemesi {n} gün sonra', { name, n }) : tr('{name} faturasının son ödemesi bugün', { name });
  }));
  if (lines.length) notice(lines.join('\n'), tr('⏰ Yaklaşan ödemeler'));
}

// ========== KİLİT VE OTOMATİK YEDEK (yalnızca telefonda) ==========
/** Android tarafı, kilit ya da yedek ayarı değişince çağırır. */
function onDeviceSettings(json) {
  const d = JSON.parse(json);
  $('deviceSection').classList.remove('hidden');
  $('lockToggle').checked = d.lock;
  $('backupActions').classList.toggle('hidden', !d.backupOn);
  $('backupFolderBtn').textContent = d.backupOn ? tr('📁 Klasörü Değiştir') : tr('📁 Yedek Klasörü Seç');
  $('backupStatus').textContent = d.backupOn ? tr('Haftada bir · {folder}', { folder: d.backupFolder }) : tr('Kapalı');
  $('backupDetail').textContent = !d.backupOn ? tr('Seçtiğiniz klasöre haftada bir yedek kaydedilir. Son 8 yedek tutulur, daha eskiler silinir.')
    : d.backupError ? tr('⚠️ Son yedek alınamadı: {error}', { error: tr(d.backupError) })
    : d.backupLast ? tr('Son yedek: {when}', { when: new Date(d.backupLast).toLocaleString(I18n.locale()) }) : tr('İlk yedek hazırlanıyor…');
}
function toggleLock(box) {
  const want = box.checked;
  box.checked = !want; // doğrulama başarılı olunca onDeviceSettings günceller
  native.setLock(want);
}
async function stopBackup() {
  if (await ask(tr('Otomatik yedek kapatılsın mı? Klasördeki yedekler silinmez.'), { yes: tr('Kapat') })) native.stopBackup();
}

// ========== YEDEK DOSYASI ==========
function exportData() {
  const json = JSON.stringify(state, null, 2), name = 'butcem_yedek_' + today() + '.json';
  if (native) return native.saveFile(name, json);
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' })), a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function importData(input) {
  const file = input.files[0];
  input.value = '';
  if (!file) return;
  const reader = new FileReader();
  reader.onerror = () => notice(tr('Dosya okunamadı.'));
  reader.onload = async () => {
    let data = null;
    try { data = JSON.parse(reader.result); } catch (e) { /* aşağıda bildirilir */ }
    if (!(data && data.assets && data.rates)) return notice(tr('Bu dosya geçerli bir Bütçem yedeği değil.'));
    if (!await ask(tr('Mevcut tüm verilerin yerine yedekteki veriler yüklenecek. Devam edilsin mi?'), { yes: tr('Yükle'), danger: true })) return;
    if (await replaceState(Core.sanitizeState({ ...data, lang: state.lang }))) toast(tr('✅ Yedek geri yüklendi'));
  };
  reader.readAsText(file);
}
async function clearAllData() {
  if (!await ask(tr('Tüm veriler kalıcı olarak silinecek. Emin misiniz?'), { title: tr('Tüm verileri sil'), yes: tr('Hepsini sil'), danger: true })) return;
  if (await replaceState(Core.sanitizeState({ lang: state.lang }))) { toast(tr('Tüm veriler silindi')); refreshRatesIfOld(); }
}
async function replaceState(next) {
  const previous = state;
  Core.localizeDefaults(next);
  state = next;
  if (!save()) { state = previous; return false; }
  applyTheme(); renderAll();
  processRecurring();
  return true;
}

document.addEventListener('DOMContentLoaded', init);
