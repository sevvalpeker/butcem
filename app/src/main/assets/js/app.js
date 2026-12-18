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
let state = Core.sanitizeState({});
let savedRows = new Map();       // veritabanında kayıtlı satırlar
let storageBroken = false;       // veri okunamadıysa üstüne boş veri yazmamak için kayıt durdurulur
let editing = {};                // açık formda düzenlenen kaydın sırası: { cc, bill, goal, rule, cat }
let editingTx = null;            // { kind, id }
let txType = 'expense';          // Ekle ekranında seçili tür
let summaryMonth = monthKey(Date.now());
let shownDay = dayKey(Date.now());

const thisMonth = () => monthKey(Date.now());
const today = () => dayKey(Date.now());
const shortDate = d => { const [y, m, g] = d.split('-').map(Number); return g + ' ' + Core.MONTHS[m - 1].slice(0, 3) + ' ' + y; };
const catById = id => state.categories.find(c => c.id === id);
const cardById = id => state.creditCards.find(c => c.id === id);
const txList = kind => (kind === 'income' ? state.incomes : state.expenses);
function dueText(days) { return days === 0 ? 'bugün' : days + ' gün'; }
function dueColor(days) { return days <= 3 ? 'var(--danger)' : days <= 7 ? 'var(--warn)' : 'var(--text2)'; }
function progress(pct, level) {
  const cls = level === 'over' ? 'progress-danger' : level === 'warn' ? 'progress-warn' : 'progress-green';
  return `<div class="progress-bg"><div class="progress-fill ${cls}" style="width:${Math.min(pct, 100)}%"></div></div>`;
}

// ========== KAYIT ==========
function save() {
  if (storageBroken) {
    notice('Kayıtlı veriler okunamadığı için değişiklikler kaydedilmiyor. Uygulamayı kapatıp yeniden açın.');
    return false;
  }
  Core.recordSnapshot(state);
  if (native) {
    const rows = Store.flatten(state), changes = Store.diff(savedRows, rows);
    if (!changes.empty && !native.saveState(JSON.stringify(changes))) {
      notice('Veriler kaydedilemedi. Telefonda boş yer olup olmadığını kontrol edin.');
      return false;
    }
    savedRows = rows;
  } else {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      notice('Veriler kaydedilemedi: depolama alanı doldu. Arka plan fotoğrafını kaldırmayı deneyin.');
      return false;
    }
  }
  syncReminders();
  return true;
}

function load() {
  let old = null;
  try { old = JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch (e) { /* bozuk kayıt */ }
  if (!native) {
    if (old) state = Core.sanitizeState(old);
    return;
  }
  try {
    const raw = native.loadState();
    if (raw == null) throw new Error('okunamadı');
    const stored = JSON.parse(raw);
    if (stored.assets) {
      state = Core.sanitizeState(stored);
      // Veritabanında olanı esas al: doğrulamanın değiştirdiği satırlar ilk kayıtta yazılır.
      savedRows = Store.flatten(Object.assign(Core.sanitizeState({}), stored));
      return;
    }
  } catch (e) {
    storageBroken = true;
    notice('Kayıtlı veriler okunamadı. Verileriniz silinmedi; uygulamayı kapatıp yeniden açmayı deneyin.');
    return;
  }
  // Veritabanı boş: eski sürümün localStorage kaydını taşı. Eski kayıt, yazılan geri okunup karşılaştırılmadan silinmez.
  if (!old) return;
  state = Core.sanitizeState(old);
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
  applyTheme();
  setupEvents();
  setVal('expDate', today());
  setTxType('expense');
  renderAll();
  if (storageBroken) return;
  processRecurring();
  save();
  renderHistory();
  checkDueReminders();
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
  $('expPayment').addEventListener('change', () => {
    $('ccSelectWrap').classList.toggle('hidden', val('expPayment') !== 'kk');
    renderCCSelect();
  });
  document.querySelectorAll('.modal-overlay').forEach(m =>
    m.addEventListener('click', e => { if (e.target === m) m.classList.remove('open'); }));
  $('dialogOverlay').addEventListener('click', e => { if (e.target === e.currentTarget && cancelDialog) cancelDialog(); });
  matchMedia('(prefers-color-scheme: light)').addListener(() => { if (state.theme === 'auto') applyTheme(); });
  window.addEventListener('resize', () => { renderHistory(); renderMonthChart(); });
  // Uygulama günlerce açık kalabilir: öne geldiğinde gün değiştiyse ekranı ve tekrarlayan işlemleri yenile.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || storageBroken) return;
    if (shownDay !== today()) {
      shownDay = today();
      summaryMonth = thisMonth();
      setVal('expDate', today());
      processRecurring();
      save(); renderAll();
    }
    refreshRatesIfOld();
  });
}

function renderAll() {
  $('dateDisplay').textContent = monthTitle(thisMonth());
  renderAssets(); renderHistory(); renderGoals(); renderCCs(); renderCCSelect(); renderBills();
  renderCatGrid(); renderRules(); renderSummary(); renderCatManage(); loadSettingsValues();
}

function showScreen(name) {
  document.querySelectorAll('.modal-overlay.open').forEach(m => m.classList.remove('open'));
  document.querySelectorAll('.screen, .nav-item').forEach(x => x.classList.remove('active'));
  $('screen-' + name).classList.add('active');
  $('nav-' + name).classList.add('active');
  if (name === 'home') renderHistory();
  if (name === 'summary') { summaryMonth = thisMonth(); renderSummary(); }
  if (name === 'expense') setVal('expDate', today());
  window.scrollTo(0, 0);
}

/** Android geri tuşu: önce açık pencereyi kapatır, sonra ana sayfaya döner, en son çıkmayı sorar. */
function handleBack() {
  if (cancelDialog) return cancelDialog();
  const open = document.querySelector('.modal-overlay.open');
  if (open) return open.classList.remove('open');
  if (!$('screen-home').classList.contains('active')) return showScreen('home');
  ask('Uygulamadan çıkılsın mı?', { yes: 'Çık' }).then(yes => { if (yes) native.exitApp(); });
}

// ========== VARLIKLAR ==========
function renderAssets() {
  const a = state.assets, v = Core.assetValues(state);
  $('totalAssetTL').textContent = '₺ ' + fmt(v.tl + v.usd + v.eur + v.gold + v.silver);
  $('ratesInfo').textContent = ratesStatusText(true);
  const card = (icon, name, amount, sub) => `<div class="asset-card"><div class="asset-icon">${icon}</div>
    <div class="asset-name">${name}</div><div class="asset-val">${amount}</div><div class="asset-tl">${sub}</div></div>`;
  $('assetGrid').innerHTML =
    card('🟡', 'Altın (gr)', fmt2(a.gold) + ' gr', '₺ ' + fmt(v.gold))
    + card('💵', 'Dolar ($)', '$ ' + fmt2(a.usd), '₺ ' + fmt(v.usd))
    + card('💶', 'Euro (€)', '€ ' + fmt2(a.eur), '₺ ' + fmt(v.eur))
    + card('🇹🇷', 'Türk Lirası', '₺ ' + fmt(a.tl), 'Nakit')
    + card('⬜', 'Gümüş (gr)', fmt2(a.silver) + ' gr', '₺ ' + fmt(v.silver));
}

const ASSET_FIELDS = { assetGold: 'gold', assetUSD: 'usd', assetEUR: 'eur', assetTL: 'tl', assetSilver: 'silver' };
function openAssetModal() {
  Object.keys(ASSET_FIELDS).forEach(id => setVal(id, state.assets[ASSET_FIELDS[id]] || ''));
  openModal('addAssetModal');
}
function saveAssets() {
  Object.keys(ASSET_FIELDS).forEach(id => { state.assets[ASSET_FIELDS[id]] = nonNeg(val(id)); });
  save(); renderAssets(); renderHistory(); closeModal('addAssetModal');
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
    $('histChart').innerHTML = '<p class="empty">Grafik, uygulamayı kullandığınız her gün için bir kayıt tutar. En az iki günlük kayıt oluşunca burada görünür.</p>';
    return;
  }
  const first = points[0], last = points[points.length - 1], change = last.v - first.v;
  const pct = first.v > 0 ? ` (%${fmt2(Math.round(Math.abs(change) / first.v * 1000) / 10)})` : '';
  const trend = change === 0 ? 'Değişmedi' : (change > 0 ? '▲ ' : '▼ ') + '₺ ' + fmt(Math.abs(change)) + pct;
  const idle = () => read(trend, '₺ ' + fmt(last.v));
  idle();
  Charts.line($('histChart'), points, shortDate(first.d), shortDate(last.d),
    i => (i === null ? idle() : read(shortDate(points[i].d), '₺ ' + fmt(points[i].v))));
  // Tabloda her ayın son kaydı yeterli; günlük liste telefonda okunmaz.
  const monthly = points.filter((p, i) => !points[i + 1] || points[i + 1].d.slice(0, 7) !== p.d.slice(0, 7));
  $('histTable').innerHTML = Charts.table(['Tarih', 'Değer'], monthly.reverse().map(p => [shortDate(p.d), '₺ ' + fmt(p.v)]));
}

// ========== BİRİKİM HEDEFLERİ ==========
function renderGoals() {
  $('goalList').innerHTML = state.goals.map((g, i) => {
    const info = Core.goalInfo(g);
    const note = info.done ? '🎉 Hedefe ulaşıldı'
      : info.overdue ? `Hedef ayı geçti, ₺ ${fmt(info.left)} kaldı`
      : info.perMonth ? `${monthTitle(g.due)} için ayda ₺ ${fmt(info.perMonth)} ayırın` : `₺ ${fmt(info.left)} kaldı`;
    return `<div class="cc-card">
      <div class="cc-header"><div class="cc-name">${esc(g.name)}</div><span class="tag tag-green">%${info.pct}</span></div>
      ${progress(info.pct, 'ok')}
      <div class="goal-row"><span>₺ ${fmt(g.saved)} / ${fmt(g.target)}</span><span>${note}</span></div>
      <div class="btn-row">
        <button class="btn-mini accent" onclick="addToGoal(${i})">＋ Para Ekle</button>
        <button class="btn-mini" onclick="openGoalModal(${i})">Düzenle</button>
        <button class="btn-mini danger" onclick="deleteGoal(${i})">Sil</button>
      </div></div>`;
  }).join('');
}
function openGoalModal(i) {
  editing.goal = i;
  const g = state.goals[i];
  $('goalTitle').textContent = g ? 'Hedefi Düzenle' : 'Hedef Ekle';
  setVal('goalName', g ? g.name : ''); setVal('goalTarget', g ? g.target : '');
  setVal('goalSaved', g ? g.saved : ''); setVal('goalDue', g && g.due ? g.due : '');
  openModal('goalModal');
}
function saveGoal() {
  const old = state.goals[editing.goal], target = Core.parseAmount(val('goalTarget'));
  if (!target) return notice('Hedef tutarı girin.');
  const goal = { id: old ? old.id : uid(), name: str(val('goalName'), 'Hedef', 40), target, saved: nonNeg(val('goalSaved')), due: val('goalDue') || null };
  if (old) state.goals[editing.goal] = goal; else state.goals.push(goal);
  save(); renderGoals(); closeModal('goalModal');
}
async function addToGoal(i) {
  const g = state.goals[i], amount = await askAmount(`${g.name} için eklenecek tutar (₺)`);
  if (!amount) return;
  const wasDone = Core.goalInfo(g).done;
  g.saved = Core.round2(g.saved + amount);
  save(); renderGoals();
  toast(!wasDone && Core.goalInfo(g).done ? '🎉 Hedefe ulaştınız!' : '✅ Hedefe eklendi');
}
async function deleteGoal(i) {
  if (!await ask(`"${state.goals[i].name}" hedefi silinsin mi?`, { yes: 'Sil', danger: true })) return;
  state.goals.splice(i, 1);
  save(); renderGoals();
}

// ========== KREDİ KARTLARI ==========
function renderCCs() {
  $('ccList').innerHTML = state.creditCards.map((cc, i) => {
    const pct = cc.limit > 0 ? cc.used / cc.limit * 100 : 0, days = Core.daysUntil(cc.dueDay), remaining = cc.limit - cc.used;
    const due = cc.paidMonth === thisMonth()
      ? '<span class="tag tag-green">Bu ay ödendi</span>'
      : `<div class="cc-due" style="color:${dueColor(days)}">Son ödeme: ${dueText(days)}</div>`;
    return `<div class="cc-card">
      <div class="cc-header">
        <div><div class="cc-name">${esc(cc.name)}</div><div class="cc-limit-txt">Limit: ₺ ${fmt(cc.limit)} · Ayın ${cc.dueDay}. günü</div></div>
        <div>${due}</div>
      </div>
      ${progress(pct, pct > 80 ? 'over' : pct > 50 ? 'warn' : 'ok')}
      <div class="cc-stats"><span>Kullanılan: ₺ ${fmt(cc.used)}</span>
        <span style="color:${remaining < 0 ? 'var(--danger)' : 'var(--text3)'}">${remaining < 0 ? 'Limit aşıldı: ₺ ' + fmt(-remaining) : 'Kalan: ₺ ' + fmt(remaining)}</span></div>
      ${cc.monthly > 0 ? `<div class="cc-installment"><span>Aylık taksit: ₺ ${fmt(cc.monthly)}</span><span>Kalan taksit: ${cc.installments}</span></div>` : ''}
      <div class="btn-row">
        <button class="btn-mini accent" onclick="payCC(${i})">💳 Ödeme Yap</button>
        <button class="btn-mini" onclick="openCCModal(${i})">Düzenle</button>
        <button class="btn-mini danger" onclick="deleteCC(${i})">Sil</button>
      </div></div>`;
  }).join('');
}
function openCCModal(i) {
  editing.cc = i;
  const cc = state.creditCards[i];
  $('ccModalTitle').textContent = cc ? 'Kartı Düzenle' : 'Kredi Kartı Ekle';
  setVal('ccName', cc ? cc.name : ''); setVal('ccLimit', cc ? cc.limit : ''); setVal('ccUsed', cc ? cc.used : '');
  setVal('ccDueDay', cc ? cc.dueDay : ''); setVal('ccMonthly', cc ? cc.monthly : ''); setVal('ccInstallments', cc ? cc.installments : '');
  openModal('addCCModal');
}
function saveCC() {
  const old = state.creditCards[editing.cc];
  const cc = {
    id: old ? old.id : uid(), name: str(val('ccName'), 'Kart', 40), limit: nonNeg(val('ccLimit')), used: nonNeg(val('ccUsed')),
    dueDay: Core.intIn(val('ccDueDay'), 1, 31, 15), monthly: nonNeg(val('ccMonthly')),
    installments: Core.intIn(val('ccInstallments'), 0, 999, 0), paidMonth: old ? old.paidMonth : null,
  };
  if (old) state.creditCards[editing.cc] = cc; else state.creditCards.push(cc);
  save(); renderCCs(); renderCCSelect(); renderSummary(); closeModal('addCCModal');
}
async function payCC(i) {
  const cc = state.creditCards[i];
  const suggested = cc.monthly > 0 ? Math.min(cc.monthly, cc.used || cc.monthly) : cc.used;
  const amount = await askAmount(`${cc.name} için ödenen tutar (₺)`, suggested ? Core.round2(suggested) : '');
  if (!amount) return;
  const fromCash = await ask(`₺ ${fmt2(amount)} nakit (TL) varlığınızdan düşülsün mü?`, { yes: 'Düşülsün', no: 'Düşülmesin' });
  cc.used = Math.max(0, Core.round2(cc.used - amount));
  if (cc.monthly > 0 && cc.installments > 0 && amount >= cc.monthly) {
    cc.installments -= 1;
    if (cc.installments === 0) cc.monthly = 0;
  }
  cc.paidMonth = thisMonth();
  if (fromCash) state.assets.tl = Math.max(0, Core.round2(state.assets.tl - amount));
  save(); refreshBalances();
}
async function deleteCC(i) {
  if (!await ask(`"${state.creditCards[i].name}" kartı silinsin mi? Bu kartla yapılan harcamalar listede kalır.`, { yes: 'Sil', danger: true })) return;
  state.creditCards.splice(i, 1);
  save(); renderCCs(); renderCCSelect(); renderRules(); renderSummary();
}

// ========== FATURALAR ==========
function renderBills() {
  $('billList').innerHTML = state.bills.map((b, i) => {
    const paid = b.paidMonth === thisMonth(), days = Core.daysUntil(b.dueDay);
    const due = paid
      ? '<div class="bill-due-date" style="color:var(--accent)">✓ Bu ay ödendi</div>'
      : `<div class="bill-due-date" style="color:${dueColor(days)}">Son ödeme: ${days === 0 ? 'bugün' : days + ' gün içinde'}</div>`;
    return `<div class="bill-row">
      <div class="${paid ? 'paid' : ''}"><div class="bill-name">${esc(b.name)}</div>${due}</div>
      <div style="text-align:right"><div class="bill-amount">₺ ${fmt(b.amount)}</div>
        <div class="btn-row" style="justify-content:flex-end">
          <button class="btn-mini ${paid ? '' : 'accent'}" onclick="toggleBillPaid(${i})">${paid ? 'Geri al' : 'Ödendi'}</button>
          <button class="btn-mini" aria-label="Düzenle" onclick="openBillModal(${i})">✎</button>
          <button class="btn-mini danger" onclick="deleteBill(${i})">Sil</button>
        </div></div></div>`;
  }).join('');
}
function openBillModal(i) {
  editing.bill = i;
  const b = state.bills[i];
  $('billModalTitle').textContent = b ? 'Faturayı Düzenle' : 'Fatura Ekle';
  setVal('billName', b ? b.name : ''); setVal('billAmount', b ? b.amount : ''); setVal('billDueDay', b ? b.dueDay : '');
  openModal('addBillModal');
}
function saveBill() {
  const old = state.bills[editing.bill];
  const bill = {
    id: old ? old.id : uid(), name: str(val('billName'), 'Fatura', 40), amount: nonNeg(val('billAmount')),
    dueDay: Core.intIn(val('billDueDay'), 1, 31, 15), paidMonth: old ? old.paidMonth : null,
  };
  if (old) state.bills[editing.bill] = bill; else state.bills.push(bill);
  save(); renderBills(); renderSummary(); closeModal('addBillModal');
}
async function toggleBillPaid(i) {
  const b = state.bills[i];
  if (b.paidMonth === thisMonth()) {
    b.paidMonth = null;
  } else {
    const fromCash = b.amount > 0 && await ask(`₺ ${fmt2(b.amount)} nakit (TL) varlığınızdan düşülsün mü?`, { yes: 'Düşülsün', no: 'Düşülmesin' });
    b.paidMonth = thisMonth();
    if (fromCash) state.assets.tl = Math.max(0, Core.round2(state.assets.tl - b.amount));
  }
  save(); refreshBalances();
}
async function deleteBill(i) {
  if (!await ask(`"${state.bills[i].name}" faturası silinsin mi?`, { yes: 'Sil', danger: true })) return;
  state.bills.splice(i, 1);
  save(); renderBills(); renderSummary();
}

// ========== KATEGORİLER VE LİMİTLER ==========
function renderCatGrid() {
  $('catGrid').innerHTML = state.categories.map((c, i) => {
    const b = Core.budgetStatus(state, c.id, thisMonth());
    return `<div class="cat-card${c.id === state.selectedCat ? ' selected' : ''}" onclick="selectCat(${i})">
      <div class="cat-emoji">${esc(c.emoji)}</div>
      <div class="cat-name">${esc(c.name)}</div>
      <div class="cat-total">₺ ${fmt(b.spent)}</div>
      ${b.limit ? `${progress(b.pct, b.level)}<div class="cat-limit">${b.level === 'over' ? 'Limit aşıldı' : '/ ₺ ' + fmt(b.limit)}</div>` : ''}
    </div>`;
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
        <div class="settings-sub">${c.limit ? 'Aylık limit: ₺ ' + fmt(c.limit) : 'Limit yok'}</div></div>
      <div class="btn-row" style="margin:0;flex-wrap:nowrap">
        <button class="btn-mini" onclick="openCatModal(${i})">Düzenle</button>
        <button class="btn-mini danger" onclick="deleteCat(${i})">Sil</button>
      </div>
    </div>`).join('');
}
function openCatModal(i) {
  editing.cat = i;
  const c = state.categories[i];
  $('catTitle').textContent = c ? 'Kategoriyi Düzenle' : 'Kategori Ekle';
  setVal('catEmoji', c ? c.emoji : ''); setVal('catName', c ? c.name : ''); setVal('catLimit', c && c.limit ? c.limit : '');
  openModal('catModal');
}
function saveCat() {
  const name = str(val('catName'), '', 30), old = state.categories[editing.cat];
  if (!name) return notice('Kategori adı girin.');
  const cat = { id: old ? old.id : 'cat_' + uid(), name, emoji: str(val('catEmoji'), '📦', 8), limit: nonNeg(val('catLimit')) };
  if (old) state.categories[editing.cat] = cat; else state.categories.push(cat);
  save(); renderCatGrid(); renderCatManage(); renderRules(); renderSummary(); closeModal('catModal');
}
async function deleteCat(i) {
  if (state.categories.length <= 1) return notice('En az bir kategori olmalı.');
  const c = state.categories[i], used = state.expenses.filter(e => e.cat === c.id).length;
  const note = used ? ` Bu kategorideki ${used} harcama "Diğer" olarak görünecek.` : '';
  if (!await ask(`"${c.name}" kategorisi silinsin mi?${note}`, { yes: 'Sil', danger: true })) return;
  state.categories.splice(i, 1);
  if (!catById(state.selectedCat)) state.selectedCat = state.categories[0].id;
  save(); renderCatGrid(); renderCatManage(); renderRules(); renderSummary();
}
/** Kayıttan sonra limit eşiği geçildiyse uyarır, geçilmediyse kısa bilgi gösterir. */
function reportSaved(message, alert) {
  if (!alert) return toast(message);
  if (alert.level === 'over') notice(`${alert.name} için bu ay ₺ ${fmt(alert.spent)} harcadınız. ₺ ${fmt(alert.limit)} olan limiti ₺ ${fmt(alert.spent - alert.limit)} aştınız.`, '🚨 Limit aşıldı');
  else notice(`${alert.name} limitinin %${alert.pct} kadarı doldu. Bu ay için ₺ ${fmt(alert.limit - alert.spent)} kaldı.`, '⚠️ Limite yaklaşıyorsunuz');
}

// ========== GELİR VE HARCAMALAR ==========
function renderCCSelect() {
  const sel = $('expCC'), current = sel.value;
  sel.innerHTML = state.creditCards.length
    ? state.creditCards.map(cc => `<option value="${esc(cc.id)}">${esc(cc.name)}</option>`).join('')
    : '<option value="">Önce kart ekleyin</option>';
  if (cardById(current)) sel.value = current;
}
async function confirmCash(amount, available) {
  return amount <= available
    || ask(`Nakit varlığınız (₺ ${fmt2(available)}) bu harcamadan az. Yine de kaydedilsin mi?`, { yes: 'Kaydet' });
}
/** Nakit, kart ya da hareketler değişince bunlara bağlı her yeri yeniler. */
function refreshBalances() {
  renderAssets(); renderHistory(); renderCCs(); renderBills(); renderCatGrid(); renderSummary();
}

function setTxType(type) {
  txType = type;
  const income = type === 'income';
  $('segExpense').classList.toggle('active', !income);
  $('segIncome').classList.toggle('active', income);
  $('catSection').classList.toggle('hidden', income);
  $('paymentSection').classList.toggle('hidden', income);
  $('txTitle').textContent = income ? 'Gelir Ekle' : 'Harcama Ekle';
  $('txSub').textContent = income ? 'Nakit (TL) varlığınıza eklenir' : 'Kategori seç ve kaydet';
  $('expDesc').placeholder = income ? 'Maaş, burs, harçlık…' : 'Açıklama (isteğe bağlı)';
  $('txSaveBtn').textContent = income ? '💾 Geliri Kaydet' : '💾 Harcamayı Kaydet';
}
function renderInstHint() {
  const n = Core.intIn(val('expInst'), 2, Core.MAX_INSTALLMENTS, 0), amount = Core.parseAmount(val('expAmount'));
  $('instHint').textContent = n && amount
    ? `Ayda ₺ ${fmt2(Core.splitAmount(amount, n)[0])}, ${n} ay boyunca. Tutarın tamamı kart limitinden şimdi düşer.`
    : 'Toplam tutarı yazın; her ayın payı kendi ayına kaydedilir.';
}

let txBusy = false; // onay beklenirken çift kayıt oluşmasın
async function saveTx() {
  if (txBusy) return;
  txBusy = true;
  try { await saveTxOnce(); } finally { txBusy = false; }
}
async function saveTxOnce() {
  const amount = Core.parseAmount(val('expAmount'));
  if (!amount) return notice('Geçerli bir tutar girin.');
  const ts = Core.parseDateInput(val('expDate'));
  if (ts === null) return notice('Geçerli bir tarih seçin. İleri tarih seçilemez.');

  const kind = txType;
  let items, alert = null;
  const month = monthKey(ts);
  if (kind === 'income') {
    items = [{ id: uid(), amount, desc: str(val('expDesc'), 'Gelir', 80), ts }];
  } else {
    const cat = catById(state.selectedCat), onCard = val('expPayment') === 'kk', cc = onCard ? cardById(val('expCC')) : null;
    if (onCard && !cc) return notice('Önce bir kredi kartı ekleyin veya seçin.');
    const typed = val('expInst').trim(), n = onCard && typed ? Core.intIn(typed, 1, Core.MAX_INSTALLMENTS, 0) : 1;
    if (!n) return notice(`Taksit sayısı 1 ile ${Core.MAX_INSTALLMENTS} arasında olmalı.`);
    if (!onCard && !await confirmCash(amount, state.assets.tl)) return;
    const t = { id: uid(), cat: cat.id, amount, desc: str(val('expDesc'), cat.name, 80), payment: onCard ? 'kk' : 'nakit', ccId: cc ? cc.id : null, ts, inst: null };
    items = n > 1 ? Core.makeInstallments(t, n) : [t];
  }
  const before = kind === 'expense' ? Core.budgetStatus(state, items[0].cat, month) : null;
  items.forEach(t => Core.addTx(state, kind, t));
  if (before && month === thisMonth()) alert = Core.budgetAlert(state, items[0].cat, month, before);
  if (!save()) { // yazılamadı: bakiyeyi ve listeyi eski hâline getir
    items.forEach(t => { Core.revertTx(state, kind, t); txList(kind).pop(); });
    return;
  }
  ['expAmount', 'expDesc', 'expInst'].forEach(id => setVal(id, ''));
  setVal('expDate', today());
  renderInstHint(); refreshBalances();
  reportSaved(kind === 'income' ? '✅ Gelir kaydedildi' : items.length > 1 ? `✅ ${items.length} taksit kaydedildi` : '✅ Harcama kaydedildi', alert);
}

async function deleteTx(kind, id) {
  const list = txList(kind), t = list.find(x => x.id === id);
  if (!t) return;
  let targets = [t];
  const group = t.inst ? list.filter(x => x.inst && x.inst.group === t.inst.group) : [];
  if (group.length > 1) {
    const choice = await openDialog({
      title: t.desc, text: `Bu kayıt ${t.inst.count} taksitin ${t.inst.no}. taksiti. Hangisi silinsin? Silinen tutar kart borcundan düşülür.`,
      buttons: [{ label: 'Vazgeç', value: null }, { label: 'Yalnızca bu taksit', value: 'one' }, { label: `Tümü (${group.length})`, value: 'all', cls: 'btn-fill-danger' }],
    });
    if (!choice) return;
    if (choice === 'all') targets = group;
  } else {
    const effect = kind === 'income' ? 'Tutar nakit varlığınızdan düşülecek.'
      : t.payment === 'kk' ? (cardById(t.ccId) ? 'Tutar kart borcundan düşülecek.' : 'Kartı bulunamadığı için bakiye değişmeyecek.')
      : `Nakit varlığınıza ₺ ${fmt2(t.applied)} geri eklenecek.`;
    if (!await ask(`₺ ${fmt2(t.amount)} tutarındaki "${t.desc}" silinsin mi? ${effect}`, { yes: 'Sil', danger: true })) return;
  }
  targets.forEach(x => { Core.revertTx(state, kind, x); list.splice(list.indexOf(x), 1); });
  save(); refreshBalances();
}

function categoryOptions(selected) {
  const list = state.categories.map(c => `<option value="${esc(c.id)}">${esc(c.emoji + ' ' + c.name)}</option>`);
  if (selected && !catById(selected)) list.unshift(`<option value="${esc(selected)}">📦 Diğer</option>`);
  return list.join('');
}
/** Ödeme yöntemi seçenekleri. Değer: "nakit" ya da "kk:<kart kimliği>". */
function methodOptions(t) {
  const list = ['<option value="nakit">Nakit (TL)</option>']
    .concat(state.creditCards.map(c => `<option value="kk:${esc(c.id)}">💳 ${esc(c.name)}</option>`));
  if (t && t.payment === 'kk' && !cardById(t.ccId)) list.push(`<option value="kk:${esc(t.ccId || '')}">💳 Silinmiş kart</option>`);
  return list.join('');
}
const methodValue = t => (t && t.payment === 'kk' ? 'kk:' + (t.ccId || '') : 'nakit');
const parseMethod = v => (v === 'nakit' ? { payment: 'nakit', ccId: null } : { payment: 'kk', ccId: v.slice(3) || null });

function openTxEdit(kind, id) {
  const t = txList(kind).find(x => x.id === id);
  if (!t) return;
  editingTx = { kind, id };
  $('editTxTitle').textContent = kind === 'income' ? 'Geliri Düzenle' : t.inst ? `Taksiti Düzenle (${t.inst.no}/${t.inst.count})` : 'Harcamayı Düzenle';
  $('editExpenseFields').classList.toggle('hidden', kind === 'income');
  setVal('editAmount', t.amount); setVal('editDesc', t.desc); setVal('editDate', dayKey(t.ts));
  if (kind === 'expense') {
    $('editCat').innerHTML = categoryOptions(t.cat); setVal('editCat', t.cat);
    $('editMethod').innerHTML = methodOptions(t); setVal('editMethod', methodValue(t));
    $('editMethod').disabled = !!t.inst;
    $('editInstHint').classList.toggle('hidden', !t.inst);
  }
  openModal('editTxModal');
}
async function saveTxEdit() {
  const { kind, id } = editingTx, list = txList(kind), idx = list.findIndex(t => t.id === id), old = list[idx];
  if (!old) return closeModal('editTxModal');
  const amount = Core.parseAmount(val('editAmount'));
  if (!amount) return notice('Geçerli bir tutar girin.');
  const ts = val('editDate') === dayKey(old.ts) ? old.ts : Core.parseDateInput(val('editDate'), Date.now(), !!old.inst);
  if (ts === null) return notice('Geçerli bir tarih seçin. İleri tarih seçilemez.');

  const t = Object.assign({}, old, { amount, ts, desc: str(val('editDesc'), old.desc, 80) });
  if (kind === 'expense') Object.assign(t, { cat: val('editCat') }, parseMethod(val('editMethod')));
  const before = kind === 'expense' ? Core.budgetStatus(state, t.cat, thisMonth()) : null;

  // Bakiye yalnızca tutar ya da ödeme yöntemi değiştiyse yeniden hesaplanır.
  if (t.amount !== old.amount || t.payment !== old.payment || t.ccId !== old.ccId) {
    if (kind === 'expense' && t.payment === 'nakit'
      && !await confirmCash(amount, state.assets.tl + (old.payment === 'nakit' ? old.applied : 0))) return;
    Core.revertTx(state, kind, old);
    Core.applyTx(state, kind, t);
  }
  list[idx] = t;
  save(); refreshBalances(); closeModal('editTxModal');
  reportSaved('✅ Değişiklik kaydedildi', before && Core.budgetAlert(state, t.cat, thisMonth(), before));
}

// ========== TEKRARLAYAN İŞLEMLER ==========
/** Günü gelen tekrarlayan işlemleri ekler ve neyin eklendiğini söyler. */
function processRecurring() {
  const created = Core.runRecurring(state);
  if (!created.length) return;
  save(); renderAll();
  const lines = created.slice(0, 8).map(({ kind, t }) => `${kind === 'income' ? '+' : '-'}₺ ${fmt2(t.amount)} ${t.desc} (${shortDate(dayKey(t.ts))})`);
  if (created.length > 8) lines.push(`ve ${created.length - 8} işlem daha`);
  notice(lines.join('\n'), '🔁 Tekrarlayan işlemler eklendi');
}
function renderRules() {
  $('ruleList').innerHTML = state.recurring.map((r, i) => {
    const income = r.kind === 'income', cat = catById(r.cat), next = dayKey(Core.nextRun(r));
    return `<div class="bill-row">
      <div class="${r.active ? '' : 'paid'}"><div class="bill-name">${income ? '💰' : esc(cat ? cat.emoji : '📦')} ${esc(r.desc)}</div>
        <div class="row-sub">Her ayın ${r.day}. günü · ${r.active ? 'sıradaki ' + shortDate(next) : 'durduruldu'}</div></div>
      <div style="text-align:right"><div class="exp-amount${income ? ' income' : ''}">${income ? '+' : '-'}₺ ${fmt2(r.amount)}</div>
        <div class="btn-row" style="justify-content:flex-end">
          <button class="btn-mini ${r.active ? '' : 'accent'}" onclick="toggleRule(${i})">${r.active ? 'Durdur' : 'Sürdür'}</button>
          <button class="btn-mini" aria-label="Düzenle" onclick="openRuleModal(${i})">✎</button>
          <button class="btn-mini danger" onclick="deleteRule(${i})">Sil</button>
        </div></div></div>`;
  }).join('') || '<p class="empty">Maaş, burs, kira ve abonelikleri bir kez girin, her ay kendiliğinden eklensin.</p>';
}
function syncRuleForm() { $('ruleExpenseFields').classList.toggle('hidden', val('ruleKind') === 'income'); }
function openRuleModal(i) {
  editing.rule = i;
  const r = state.recurring[i];
  $('ruleTitle').textContent = r ? 'Tekrarlayan İşlemi Düzenle' : 'Tekrarlayan İşlem Ekle';
  $('ruleStartWrap').classList.toggle('hidden', !!r);
  $('ruleCat').innerHTML = categoryOptions(r && r.cat); $('ruleMethod').innerHTML = methodOptions(r);
  setVal('ruleKind', r ? r.kind : 'expense'); setVal('ruleDesc', r ? r.desc : ''); setVal('ruleAmount', r ? r.amount : '');
  setVal('ruleDay', r ? r.day : ''); setVal('ruleCat', r ? r.cat : state.selectedCat); setVal('ruleMethod', methodValue(r)); setVal('ruleStart', 'this');
  syncRuleForm();
  openModal('ruleModal');
}
function saveRule() {
  const old = state.recurring[editing.rule], amount = Core.parseAmount(val('ruleAmount')), day = Core.intIn(val('ruleDay'), 1, 31, 0);
  if (!amount) return notice('Geçerli bir tutar girin.');
  if (!day) return notice('Ayın gününü 1 ile 31 arasında girin.');
  const kind = val('ruleKind') === 'income' ? 'income' : 'expense';
  const rule = Object.assign({
    id: old ? old.id : uid(), kind, amount, desc: str(val('ruleDesc'), kind === 'income' ? 'Gelir' : 'Tekrarlayan harcama', 80), cat: val('ruleCat'), day,
    last: old ? old.last : val('ruleStart') === 'this' ? addMonths(thisMonth(), -1) : thisMonth(), active: old ? old.active : true,
  }, kind === 'income' ? { payment: 'nakit', ccId: null } : parseMethod(val('ruleMethod')));
  if (old) state.recurring[editing.rule] = rule; else state.recurring.push(rule);
  closeModal('ruleModal');
  save(); renderRules();
  processRecurring();
}
function toggleRule(i) {
  const r = state.recurring[i];
  if (r.active) r.active = false; else Core.resumeRule(r);
  save(); renderRules();
}
async function deleteRule(i) {
  if (!await ask(`"${state.recurring[i].desc}" artık her ay eklenmesin mi? Daha önce eklenen kayıtlar kalır.`, { yes: 'Sil', danger: true })) return;
  state.recurring.splice(i, 1);
  save(); renderRules();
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
  $('summaryTotals').innerHTML = row('Gelir', t.income, 'var(--accent)') + row('Harcamalar', t.expense)
    + (t.current ? row('Kredi Taksitleri', t.cards) + row('Faturalar (ödenen)', t.paidBills) + row('Faturalar (bekleyen)', t.unpaidBills, 'var(--warn)') : '')
    + row('Toplam gider', t.out)
    + row(t.current ? 'BU AY KALAN' : 'KALAN', t.left, t.left < 0 ? 'var(--danger)' : '', ' total')
    + (t.current ? '' : `<div class="sum-note">${summaryMonth > thisMonth() ? 'Bu ay henüz gelmedi; yalnızca kaydedilmiş taksitler görünüyor.' : 'Faturalar ve kartlara girilen eski taksitler yalnızca içinde bulunulan ay için gösterilir.'}</div>`);

  renderMonthChart(); renderComparison(); renderLimits(); renderCatBars(); renderTxFilter(); renderTxList();
}
function renderMonthChart() {
  const rows = Core.lastMonths(state, summaryMonth, 6);
  let selected = rows.length - 1;
  const draw = () => {
    const r = rows[selected];
    $('monthRead').innerHTML = `<span>${monthTitle(r.key)}</span><span>Gelir <b>₺ ${fmt(r.income)}</b> · Harcama <b>₺ ${fmt(r.expense)}</b></span>`;
    Charts.columns($('monthChart'), rows.map(x => ({ label: Core.MONTHS[+x.key.slice(5) - 1].slice(0, 3), a: x.income, b: x.expense })),
      selected, i => { selected = i; draw(); });
  };
  draw();
  $('monthTable').innerHTML = Charts.table(['Ay', 'Gelir', 'Harcama'], rows.map(r => [monthTitle(r.key), '₺ ' + fmt(r.income), '₺ ' + fmt(r.expense)]));
}
function renderComparison() {
  if (summaryMonth > thisMonth()) { $('compareBox').innerHTML = ''; return; }
  const c = Core.compareWithPrevious(state, summaryMonth);
  const change = r => (r.pct === 0 ? 'değişmedi' : `<b>%${fmt(Math.abs(r.pct))} ${r.pct > 0 ? 'arttı' : 'azaldı'}</b>`);
  const lines = c.total.pct === null ? [] : [`Toplam harcama ${change(c.total)}`]
    .concat(c.categories.slice(0, 3).map(x => `${esc(x.emoji)} ${esc(x.name)} ${change(x)}`));
  $('compareBox').innerHTML = lines.length
    ? `<div class="sum-note">${monthTitle(c.prevKey)} ile karşılaştırma${c.partial ? ` (iki ayın da ilk ${c.untilDay} günü)` : ''}</div>`
      + lines.map(l => `<div class="compare-line">${l}</div>`).join('')
    : '<div class="sum-note">Karşılaştırma için önceki ayda da harcama kaydı gerekir.</div>';
}
function renderLimits() {
  const limited = state.categories.filter(c => c.limit > 0);
  $('limitSection').classList.toggle('hidden', !limited.length);
  $('limitList').innerHTML = limited.map(c => {
    const b = Core.budgetStatus(state, c.id, summaryMonth);
    const note = b.level === 'over' ? `🚨 ₺ ${fmt(b.spent - b.limit)} aşıldı` : `${b.level === 'warn' ? '⚠️ ' : ''}₺ ${fmt(b.limit - b.spent)} kaldı`;
    return `<div style="margin:8px 0 14px"><div class="goal-row"><span>${esc(c.emoji)} ${esc(c.name)}</span><span>${note}</span></div>
      ${progress(b.pct, b.level)}<div class="row-sub">₺ ${fmt(b.spent)} / ${fmt(b.limit)} · %${b.pct}</div></div>`;
  }).join('');
}
function renderCatBars() {
  const expenses = state.expenses.filter(Core.inMonth(summaryMonth));
  const groups = state.categories.map(c => ({ label: c.emoji + ' ' + c.name, amt: sum(expenses.filter(e => e.cat === c.id)) }));
  groups.push({ label: '📦 Diğer', amt: sum(expenses.filter(e => !catById(e.cat))) }); // silinmiş kategoriler
  const max = Math.max(...groups.map(g => g.amt), 1);
  $('catBars').innerHTML = groups.filter(g => g.amt > 0).sort((a, b) => b.amt - a.amt).map(g => `<div class="bar-row">
      <span class="bar-label">${esc(g.label)}</span>
      <div class="bar-bg"><div class="bar-fill" style="width:${Math.max(1, Math.round(g.amt / max * 100))}%;background:var(--series-2)"></div></div>
      <span class="bar-amt">₺ ${fmt(g.amt)}</span>
    </div>`).join('') || '<p class="empty">Bu ay harcama yok</p>';
}
function renderTxFilter() {
  const sel = $('txFilter'), keep = sel.value || 'all';
  sel.innerHTML = '<option value="all">Tüm hareketler</option><option value="income">Yalnızca gelirler</option><option value="expense">Yalnızca harcamalar</option>'
    + state.categories.map(c => `<option value="cat:${esc(c.id)}">${esc(c.emoji + ' ' + c.name)}</option>`).join('');
  sel.value = keep;
  if (sel.selectedIndex < 0) sel.value = 'all';
}
/** Seçili ayın hareketlerini arama ve filtreye göre, yeniden eskiye listeler. */
function renderTxList() {
  const lower = s => s.toLocaleLowerCase('tr-TR'), q = lower(val('txSearch').trim()), f = val('txFilter') || 'all';
  const items = state.incomes.map(t => ({ kind: 'income', t }))
    .concat(state.expenses.map(t => ({ kind: 'expense', t })))
    .filter(({ kind, t }) => Core.inMonth(summaryMonth)(t)
      && (f === 'all' || f === kind || (kind === 'expense' && f === 'cat:' + t.cat))
      && (!q || lower(t.desc).includes(q)))
    .sort((a, b) => b.t.ts - a.t.ts);

  const box = $('expList');
  box.innerHTML = items.map(({ kind, t }, i) => {
    const income = kind === 'income', cat = income ? null : catById(t.cat);
    const cc = !income && t.payment === 'kk' ? cardById(t.ccId) : null;
    const method = income ? 'Gelir' : t.payment === 'kk' ? 'Kredi Kartı' + (cc ? ' · ' + cc.name : '') : 'Nakit';
    return `<div class="exp-row">
      <div>
        <div class="exp-desc">${income ? '💰' : esc(cat ? cat.emoji : '📦')} ${esc(t.desc)}</div>
        <div class="exp-meta">${new Date(t.ts).toLocaleDateString('tr-TR')} · ${esc(method)}${t.inst ? ` · ${t.inst.no}/${t.inst.count} taksit` : ''}</div>
      </div>
      <div class="exp-actions">
        <div class="exp-amount${income ? ' income' : ''}">${income ? '+' : '-'}₺ ${fmt2(t.amount)}</div>
        <button class="exp-del" data-act="edit" data-i="${i}">Düzenle</button>
        <button class="exp-del" data-act="del" data-i="${i}" style="margin-left:8px">Sil</button>
      </div></div>`;
  }).join('') || '<p class="empty">Hareket bulunamadı</p>';
  box.onclick = ev => {
    const btn = ev.target.closest('button[data-act]');
    if (!btn) return;
    const { kind, t } = items[+btn.dataset.i];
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
  if (!r.updatedAt) return short ? '⚠️ Kurlar yaklaşık değerlerde, Ayarlar\'dan güncelleyin' : 'Kurlar henüz güncellenmedi (yaklaşık değerler kullanılıyor)';
  const when = new Date(r.updatedAt).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  return (r.source === 'auto' ? 'Güncel kurlar · ' : 'Elle girilen kurlar · ') + when;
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
  $('fetchRatesBtn').textContent = busy ? '⏳ Kurlar alınıyor…' : '🔄 Güncel Kurları Çek';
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
  try { if (body) rates = Core.parseRates(body); } catch (e) { err = 'Geçersiz yanıt'; }
  if (!rates) {
    if (!ratesSilent) notice('Kurlar alınamadı. İnternet bağlantınızı kontrol edin.' + (err ? `\n(${err})` : ''));
    return;
  }
  Object.assign(state.rates, rates, { updatedAt: Date.now(), source: 'auto' });
  save(); renderAssets(); renderHistory(); loadSettingsValues();
  if (!ratesSilent) toast('✅ Kurlar güncellendi · USD ' + fmt2(rates.usd) + ' ₺');
}
function saveRates() {
  Object.keys(RATE_FIELDS).forEach(id => { const n = num(val(id)); if (n > 0) state.rates[RATE_FIELDS[id]] = n; });
  Object.assign(state.rates, { updatedAt: Date.now(), source: 'manual', sourceDate: null });
  const wasAuto = state.autoRates;
  state.autoRates = false;
  save(); renderAssets(); renderHistory(); loadSettingsValues();
  if (wasAuto) notice('Kurlar kaydedildi. Elle girdiğiniz kurlar ezilmesin diye otomatik güncelleme kapatıldı.');
  else toast('✅ Kurlar kaydedildi');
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
  $('themeSegment').querySelectorAll('button').forEach(b => b.classList.toggle('active', b.dataset.themeValue === state.theme));
  $('colorPresets').innerHTML = PRESETS[light ? 'light' : 'dark'].map(c =>
    `<div class="color-dot${c === color.toLowerCase() ? ' active' : ''}" style="background:${c};outline:1px solid var(--border)" onclick="setBgColor('${c}')"></div>`).join('');
  setVal('bgColorInput', color);
  const img = $('bgImg');
  if (state.bgPhoto) img.src = state.bgPhoto; else img.removeAttribute('src');
  img.style.display = state.bgPhoto ? 'block' : 'none';
  if (native) native.setLightUi(light, color);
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
  if (!Core.isValidColor(color)) return notice('Geçerli bir renk kodu girin (örnek: #0a0a0a).');
  if (isLight() ? brightness(color) < 0.75 : brightness(color) > 0.3) {
    return notice(isLight() ? 'Bu renk açık temada yazıları okunmaz yapar. Daha açık bir renk seçin.' : 'Bu renk koyu temada yazıları okunmaz yapar. Daha koyu bir renk seçin.');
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
  if (!file.type.startsWith('image/')) return notice('Lütfen bir resim dosyası seçin.');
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
  img.onerror = () => { URL.revokeObjectURL(url); notice('Resim açılamadı.'); };
  img.src = url;
}
function removeBgPhoto() {
  state.bgPhoto = null;
  save(); applyTheme();
}

// ========== HATIRLATICI ==========
function checkDueReminders() {
  const when = days => (days === 0 ? 'bugün' : days + ' gün sonra');
  const soon = x => x.paidMonth !== thisMonth() && Core.daysUntil(x.dueDay) <= 3;
  const lines = state.creditCards.filter(soon).map(c => `${c.name} kartının son ödemesi ${when(Core.daysUntil(c.dueDay))}`)
    .concat(state.bills.filter(soon).map(b => `${b.name} faturasının son ödemesi ${when(Core.daysUntil(b.dueDay))}`));
  if (lines.length) notice(lines.join('\n'), '⏰ Yaklaşan ödemeler');
}

// ========== KİLİT VE OTOMATİK YEDEK (yalnızca telefonda) ==========
/** Android tarafı, kilit ya da yedek ayarı değişince çağırır. */
function onDeviceSettings(json) {
  const d = JSON.parse(json);
  $('deviceSection').classList.remove('hidden');
  $('lockToggle').checked = d.lock;
  $('backupActions').classList.toggle('hidden', !d.backupOn);
  $('backupFolderBtn').textContent = d.backupOn ? '📁 Klasörü Değiştir' : '📁 Yedek Klasörü Seç';
  $('backupStatus').textContent = d.backupOn ? `Haftada bir · ${d.backupFolder}` : 'Kapalı';
  $('backupDetail').textContent = !d.backupOn ? 'Seçtiğiniz klasöre haftada bir yedek kaydedilir. Son 8 yedek tutulur, daha eskiler silinir.'
    : d.backupError ? '⚠️ Son yedek alınamadı: ' + d.backupError
    : d.backupLast ? 'Son yedek: ' + new Date(d.backupLast).toLocaleString('tr-TR') : 'İlk yedek hazırlanıyor…';
}
function toggleLock(box) {
  const want = box.checked;
  box.checked = !want; // doğrulama başarılı olunca onDeviceSettings günceller
  native.setLock(want);
}
async function stopBackup() {
  if (await ask('Otomatik yedek kapatılsın mı? Klasördeki yedekler silinmez.', { yes: 'Kapat' })) native.stopBackup();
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
  reader.onerror = () => notice('Dosya okunamadı.');
  reader.onload = async () => {
    let data = null;
    try { data = JSON.parse(reader.result); } catch (e) { /* aşağıda bildirilir */ }
    if (!(data && data.assets && data.rates)) return notice('Bu dosya geçerli bir Bütçem yedeği değil.');
    if (!await ask('Mevcut tüm verilerin yerine yedekteki veriler yüklenecek. Devam edilsin mi?', { yes: 'Yükle', danger: true })) return;
    if (await replaceState(Core.sanitizeState(data))) toast('✅ Yedek geri yüklendi');
  };
  reader.readAsText(file);
}
async function clearAllData() {
  if (!await ask('Tüm veriler kalıcı olarak silinecek. Emin misiniz?', { title: 'Tüm verileri sil', yes: 'Hepsini sil', danger: true })) return;
  if (await replaceState(Core.sanitizeState({}))) { toast('Tüm veriler silindi'); refreshRatesIfOld(); }
}
async function replaceState(next) {
  const previous = state;
  state = next;
  if (!save()) { state = previous; return false; }
  applyTheme(); renderAll();
  processRecurring();
  return true;
}

document.addEventListener('DOMContentLoaded', init);
