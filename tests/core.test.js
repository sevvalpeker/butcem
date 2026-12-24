// Çalıştırmak için: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../app/src/main/assets/js/core.js');

const at = (y, m, d, h = 10) => new Date(y, m - 1, d, h).getTime();
const NOW = at(2026, 12, 18);
const make = (p = {}) => C.sanitizeState(p, NOW);
const card = (o = {}) => ({ id: 'k1', name: 'Kart', limit: 10000, used: 0, dueDay: 5, ...o });

test('bozuk veri güvenli varsayılanlara döner', () => {
  const s = make({ assets: { tl: 'abc' }, rates: { usd: -5 }, bgColor: 'red', bgPhoto: 'javascript:1', theme: 'x', expenses: [null, { amount: -3 }], goals: [{ target: 0 }] });
  assert.deepEqual(s.accounts, [{ id: 'cash', name: 'Nakit', type: 'cash', balance: 0 }]);
  assert.equal(s.rates.usd, 51);
  assert.equal(s.bgPhoto, null);
  assert.equal(s.theme, 'dark');
  assert.deepEqual([s.expenses, s.goals], [[], []]);
  assert.equal(s.categories.length, 6);
});

test('doğrulama ikinci kez uygulanınca veri değişmez', () => {
  const s = make({ assets: { tl: 100 }, creditCards: [card()], expenses: [{ id: 'a', amount: 5, payment: 'kk', ccId: 'k1', cat: 'market', ts: NOW }], recurring: [{ amount: 3, day: 1 }], snapshots: [{ d: '2026-12-01', tl: 3 }] });
  assert.deepEqual(C.sanitizeState(JSON.parse(JSON.stringify(s)), NOW), s);
});

test('esc HTML karakterlerini etkisizleştirir', () => {
  assert.equal(C.esc(`<img src="x" onerror='1'>&`), '&lt;img src=&quot;x&quot; onerror=&#39;1&#39;&gt;&amp;');
});

test('tarih: ileri tarih yalnızca izinle, geçersiz gün hiç kabul edilmez', () => {
  assert.equal(C.parseDateInput('2026-12-18', NOW), NOW);
  assert.equal(C.parseDateInput('2026-12-19', NOW), null);
  assert.equal(C.dayKey(C.parseDateInput('2027-01-01', NOW, true)), '2027-01-01');
  assert.equal(C.parseDateInput('2026-02-31', NOW), null);
});

test('son ödeme gününe kalan gün: ay sonu ve yıl geçişi', () => {
  assert.equal(C.daysUntil(18, NOW), 0);
  assert.equal(C.daysUntil(31, NOW), 13);
  assert.equal(C.daysUntil(1, NOW), 14);
  assert.equal(C.daysUntil(31, at(2027, 2, 20)), 8);
});

test('nakit yetmezse silme, düşülenden fazlasını geri eklemez', () => {
  const s = make({ assets: { tl: 100 } });
  const t = { id: 'x', amount: 300, payment: 'nakit', acc: 'cash', cat: 'market', ts: NOW };
  C.addTx(s, 'expense', t);
  assert.equal(C.tlTotal(s), 0);
  C.revertTx(s, 'expense', t);
  assert.equal(C.tlTotal(s), 100);
});

test('taksit: kuruşlar kaybolmaz, aylar kaymaz, limit baştan dolar', () => {
  assert.deepEqual(C.splitAmount(100, 3), [33.34, 33.33, 33.33]);
  const s = make({ creditCards: [card()] });
  const parts = C.makeInstallments({ amount: 1000, payment: 'kk', ccId: 'k1', cat: 'giyim', desc: 'Mont', ts: at(2026, 12, 31) }, 3);
  parts.forEach(t => C.addTx(s, 'expense', t));
  assert.deepEqual(parts.map(t => C.dayKey(t.ts)), ['2026-12-31', '2027-01-31', '2027-02-28']);
  assert.equal(C.sum(parts), 1000);
  assert.equal(s.creditCards[0].used, 1000);
  assert.equal(C.monthTotals(s, '2026-12', NOW).expense, 333.34);
  assert.equal(new Set(parts.map(t => t.id)).size, 3);
});

test('tekrarlayan işlem: kaçırılan aylar eklenir, aynı ay iki kez eklenmez', () => {
  const s = make({ assets: { tl: 0 }, recurring: [{ kind: 'income', amount: 1000, desc: 'Burs', day: 15, last: '2026-09' }] });
  assert.deepEqual(C.runRecurring(s, NOW).map(c => C.dayKey(c.t.ts)), ['2026-10-15', '2026-11-15', '2026-12-15']);
  assert.equal(C.tlTotal(s), 3000);
  assert.equal(C.runRecurring(s, NOW).length, 0);
});

test('tekrarlayan işlem: günü gelmeden eklenmez, kısa ayda son güne çekilir', () => {
  const s = make({ recurring: [{ amount: 50, day: 31, last: '2027-01', payment: 'nakit' }] });
  assert.equal(C.runRecurring(s, at(2027, 2, 27)).length, 0);
  assert.equal(C.runRecurring(s, at(2027, 2, 28)).length, 1);
});

test('durdurulan kural sürdürülünce aradaki aylar eklenmez', () => {
  const s = make({ recurring: [{ amount: 50, day: 20, last: '2026-08', active: false }] });
  assert.equal(C.runRecurring(s, NOW).length, 0);
  C.resumeRule(s.recurring[0], NOW);
  assert.equal(C.runRecurring(s, NOW).length, 0);
  assert.equal(C.runRecurring(s, at(2026, 12, 20)).length, 1);
});

test('bütçe limiti: uyarı yalnızca eşik geçilince verilir', () => {
  const s = make({ assets: { tl: 9999 }, categories: [{ id: 'm', name: 'Market', limit: 1000 }] });
  const add = amount => {
    const before = C.budgetStatus(s, 'm', '2026-12');
    C.addTx(s, 'expense', { id: C.uid(), cat: 'm', amount, payment: 'nakit', ts: NOW });
    return C.budgetAlert(s, 'm', '2026-12', before);
  };
  assert.equal(add(700), null);
  assert.equal(add(100).level, 'warn');
  assert.equal(add(50), null);
  assert.equal(add(150), null); // tam 1000: aşılmadı
  assert.equal(add(1).level, 'over');
});

test('aylık toplam: kart taksiti ve faturalar yalnızca bu ayda', () => {
  const s = make({ incomes: [{ amount: 5000, ts: NOW }], creditCards: [card({ monthly: 200 })], bills: [{ name: 'E', amount: 300, paidMonth: '2026-12' }, { name: 'S', amount: 100 }] });
  assert.deepEqual([C.monthTotals(s, '2026-12', NOW).out, C.monthTotals(s, '2026-12', NOW).left], [600, 4400]);
  assert.equal(C.monthTotals(s, '2026-11', NOW).out, 0);
});

test('karşılaştırma: süren ay, önceki ayın aynı gününe kadar olan kısmıyla kıyaslanır', () => {
  const e = (amount, ts) => ({ amount, ts, cat: 'yemek', payment: 'nakit' });
  const s = make({ expenses: [e(120, at(2026, 12, 10)), e(100, at(2026, 11, 10)), e(900, at(2026, 11, 25))] });
  const cmp = C.compareWithPrevious(s, '2026-12', NOW);
  assert.equal(cmp.total.pct, 20);
  assert.equal(cmp.categories[0].name, 'Yeme-İçme');
  assert.equal(C.compareWithPrevious(s, '2026-11', NOW).total.pct, null);
});

test('varlık geçmişi: günde tek kayıt, kur yoksa tahmini değer yazılmaz', () => {
  const s = make({ assets: { tl: 100 } });
  C.recordSnapshot(s, NOW); s.accounts[0].balance = 250; C.recordSnapshot(s, NOW + 1000);
  assert.equal(s.snapshots.length, 1);
  assert.equal(C.snapshotTotal(s.snapshots[0]), 250);
  C.recordSnapshot(s, at(2026, 12, 19));
  assert.equal(s.snapshots.length, 2);
  assert.equal(C.recordSnapshot(make({ assets: { gold: 5 } }), NOW), false);
});

test('birikim hedefi: aylık gereken tutar', () => {
  const g = { target: 1200, saved: 200, due: '2027-03' };
  assert.deepEqual(C.goalInfo(g, NOW), { left: 1000, pct: 16, done: false, perMonth: 250, overdue: false });
  assert.equal(C.goalInfo({ ...g, due: '2026-11' }, NOW).overdue, true);
  assert.equal(C.goalInfo({ ...g, saved: 1500 }, NOW).done, true);
});

test('kur yanıtı: gram altın hesabı ve bozuk yanıt', () => {
  const r = C.parseRates('{"date":"2026-12-13","usd":{"try":51.05419672,"eur":0.92710521,"xau":0.0002681121,"xag":0.02291728}}');
  assert.deepEqual([r.usd, r.eur, r.gold, r.silver], [51.0542, 55.0684, 6122.18, 71.62]);
  assert.equal(C.parseRates('{"usd":{"try":-1}}'), null);
});

test('eski sürüm verisi: tek TL bakiyesi ilk hesaba taşınır, kayıtlar ona bağlanır', () => {
  const s = make({ assets: { tl: 750.5, usd: 3 }, expenses: [{ id: 'e', amount: 5, payment: 'nakit', ts: NOW }], incomes: [{ id: 'g', amount: 9, ts: NOW }], recurring: [{ amount: 3, day: 1 }] });
  assert.deepEqual(s.accounts.map(a => [a.id, a.balance]), [['cash', 750.5]]);
  assert.equal('tl' in s.assets, false);
  assert.deepEqual([s.expenses[0].acc, s.incomes[0].acc, s.recurring[0].acc], ['cash', 'cash', 'cash']);
  assert.equal(s.lang, 'tr');
});

const twoAccounts = (a, b) => make({ accounts: [{ id: 'a', name: 'A', balance: a }, { id: 'b', name: 'B', balance: b }] });
const balances = s => s.accounts.map(x => x.balance);

test('aktarma: toplam değişmez; harcanmış para geri taşınmaz', () => {
  const s = twoAccounts(100, 20), x = { id: 'x', from: 'a', to: 'b', amount: 60, ts: NOW };
  C.addTransfer(s, x);
  assert.deepEqual(balances(s), [40, 80]);
  C.withdraw(s, 'b', 50);
  C.removeTransfer(s, x);
  assert.deepEqual([balances(s), s.transfers.length], [[70, 0], 0]);
});

test('hesap silme: para ve kurallar hedefe geçer, hareketleri bakiye değiştirmez', () => {
  const s = twoAccounts(100, 20);
  s.recurring = make({ accounts: s.accounts, recurring: [{ amount: 1, day: 1, acc: 'a' }] }).recurring;
  const t = { id: 't', amount: 10, payment: 'nakit', acc: 'a', ts: NOW };
  C.addTx(s, 'expense', t);
  C.removeAccount(s, 'a', 'b');
  assert.deepEqual([balances(s), s.recurring[0].acc], [[110], 'b']);
  C.revertTx(s, 'expense', t);
  assert.deepEqual(balances(s), [110]);
});

test('gelir düzenleme: parası harcanmışsa yoktan para oluşmaz', () => {
  const income = (amount, acc) => ({ id: 'g', amount, acc, ts: NOW });
  const s = twoAccounts(30, 0); // 100 geldi, 70'i harcandı
  C.replaceTx(s, 'income', income(100, 'a'), income(120, 'a'));
  assert.deepEqual(balances(s), [50, 0]);
  C.replaceTx(s, 'income', income(120, 'a'), income(120, 'b'));
  assert.deepEqual(balances(s), [0, 50]);
});

test('harcamayı başka hesaba alma iki bakiyeyi de düzeltir', () => {
  const s = twoAccounts(100, 100), old = { amount: 30, payment: 'nakit', acc: 'a' };
  C.addTx(s, 'expense', old);
  C.replaceTx(s, 'expense', old, { ...old, amount: 40, acc: 'b' });
  assert.deepEqual(balances(s), [100, 60]);
});

test('dövizli harcama: döviz tutarı da taksitlere bölünür, bozuk kur atılır', () => {
  const parts = C.makeInstallments({ amount: 550, fx: { cur: 'eur', amount: 10, rate: 55 }, payment: 'kk', ts: NOW }, 3);
  assert.deepEqual(parts.map(t => t.fx.amount), [3.34, 3.33, 3.33]);
  const s = make({ expenses: [{ amount: 1, fx: { cur: 'gbp', amount: 1, rate: 1 } }, { amount: 1, fx: { cur: 'usd', amount: 1, rate: 0 } }] });
  assert.deepEqual(s.expenses.map(e => e.fx), [null, null]);
});

test('takvim: bu ay ödenen, geciken ve bekleyenler; taksit ve kurallar kendi gününde', () => {
  const s = make({
    creditCards: [card({ used: 900, dueDay: 25 })],
    bills: [{ name: 'Su', amount: 100, dueDay: 10 }, { name: 'Gaz', amount: 200, dueDay: 12, paidMonth: '2026-12' }],
    recurring: [{ amount: 50, desc: 'Dizi', day: 31, last: '2026-11' }, { kind: 'income', amount: 1000, desc: 'Burs', day: 5, last: '2026-12' }, { amount: 70, desc: 'Durdu', day: 20, last: '2026-11', active: false }],
    incomes: [{ amount: 1000, desc: 'Burs', ts: at(2026, 12, 5) }],
  });
  C.makeInstallments({ amount: 300, desc: 'Mont', payment: 'kk', ccId: 'k1', cat: 'giyim', ts: at(2026, 12, 8) }, 3).forEach(t => C.addTx(s, 'expense', t));
  const c = C.paymentCalendar(s, '2026-12', NOW);
  assert.deepEqual(c.items.map(x => [x.name, +x.d.slice(8), x.done, x.late]), [
    ['Burs', 5, true, false], ['Mont 1/3', 8, true, false], ['Su', 10, false, true], ['Gaz', 12, true, false], ['Kart', 25, false, false], ['Dizi', 31, false, false],
  ]);
  assert.deepEqual([c.total, c.left, c.income], [450, 150, 1000]);
  const feb = C.paymentCalendar(s, '2027-02', NOW);
  assert.deepEqual(feb.items.filter(x => ['rule', 'inst'].includes(x.type)).map(x => x.d), ['2027-02-08', '2027-02-28']);
  assert.equal(feb.items.some(x => x.late), false);
});

test('takvim hücreleri pazartesiden başlar', () => {
  assert.deepEqual(C.monthCells('2026-12').slice(0, 3), [null, '2026-12-01', '2026-12-02']);
  assert.equal(C.monthCells('2026-02').indexOf('2026-02-01'), 6); // pazar
});

const buy = (o = {}) => ({ payment: 'kk', ccId: 'k1', cat: 'market', desc: 'x', ...o });

test('ekstre: kesimden sonraki harcama ve ileri taksitler sonraki döneme kalır, ödeme önce ekstreyi kapatır', () => {
  // Kesim 10 Aralık, son ödeme 20 Aralık; bugün 18 Aralık.
  const s = make({ creditCards: [card({ used: 1000, dueDay: 20, cutDay: 10 })] });
  C.addTx(s, 'expense', buy({ id: 'a', amount: 200, ts: at(2026, 12, 10) })); // kesim günü: ekstrede
  C.addTx(s, 'expense', buy({ id: 'b', amount: 50, ts: at(2026, 12, 11) }));
  C.makeInstallments(buy({ amount: 300, ts: at(2026, 12, 5) }), 3).forEach(t => C.addTx(s, 'expense', t));
  const k = s.creditCards[0];
  assert.deepEqual(C.cardStatement(s, k, NOW), { due: '2026-12-20', cut: '2026-12-10', closed: true, amount: 1300, later: 250 });
  assert.equal(C.cardDue(s, k, '2027-01', NOW).amount, 150); // 50 + ikinci taksit
  k.used -= 1300; k.paidMonth = '2026-12';
  assert.deepEqual(C.cardStatement(s, k, NOW), { due: '2027-01-20', cut: '2027-01-10', closed: false, amount: 150, later: 100 });
});

test('ekstre: kesim son ödemeden büyük günse önceki aydadır; günü geçen borç sıradaki ekstrede görünür', () => {
  const s = make({ creditCards: [card({ used: 500, dueDay: 5, cutDay: 25 })] });
  const st = C.cardStatement(s, s.creditCards[0], NOW);
  assert.deepEqual([st.due, st.cut, st.closed, st.amount], ['2027-01-05', '2026-12-25', false, 500]);
  const cal = C.paymentCalendar(s, '2026-12', NOW).items[0];
  assert.deepEqual([cal.late, cal.amount, cal.id], [true, 500, 'k1']);
  assert.equal(C.paymentCalendar(s, '2027-01', NOW).items[0].amount, 0); // takvimde iki kez sayılmaz
});

test('ekstre: elle girilen eski taksitlerin yalnızca bu ayki payı istenir', () => {
  const s = make({ creditCards: [card({ used: 1000, dueDay: 20, cutDay: 10, monthly: 200, installments: 4 })] });
  assert.equal(C.cardStatement(s, s.creditCards[0], NOW).amount, 400);
});

test('ay sonu tahmini: birikim sayılmaz, bekleyenler düşülür, geçmiş ve ödenmişler sayılmaz', () => {
  const s = make({
    accounts: [{ id: 'a', type: 'bank', balance: 5000 }, { id: 'b', type: 'savings', balance: 9000 }],
    bills: [{ amount: 300 }, { amount: 100, paidMonth: '2026-12' }],
    creditCards: [card({ used: 700, dueDay: 25, cutDay: 15 }), card({ id: 'k2', used: 900, dueDay: 5 })],
    recurring: [{ kind: 'income', amount: 1000, day: 30, last: '2026-11', acc: 'a' }, { amount: 200, day: 28, last: '2026-11', acc: 'a' }, { amount: 50, day: 29, last: '2026-11', payment: 'kk', ccId: 'k1' }, { amount: 999, day: 1, last: '2026-12', acc: 'a' }],
  });
  assert.deepEqual(C.forecast(s, NOW), { balance: 5000, income: 1000, bills: 300, repeating: 200, cards: 700, left: 4800, days: 14, perDay: 342, guessed: false });
  s.accounts[0].balance = 0; s.recurring = [];
  assert.deepEqual([C.forecast(s, NOW).left, C.forecast(s, NOW).perDay], [-1000, 0]);
});

test('alım satım: bakiye ve varlık birlikte değişir, silmek geri çevirir', () => {
  const s = twoAccounts(1000, 0), x = { id: 'x', side: 'buy', asset: 'usd', qty: 10, amount: 510, acc: 'a', ts: NOW };
  C.addTrade(s, x);
  assert.deepEqual([balances(s), s.assets.usd], [[490, 0], 10]);
  const y = { id: 'y', side: 'sell', asset: 'usd', qty: 4, amount: 220, acc: 'b', ts: NOW };
  C.addTrade(s, y);
  assert.deepEqual([balances(s), s.assets.usd], [[490, 220], 6]);
  C.removeTrade(s, x); // 10 doların 6'sı kaldı: tutarın da yalnızca %60'ı döner
  assert.deepEqual([balances(s), s.assets.usd, s.trades.length], [[796, 220], 0, 1]);
  C.removeTrade(s, y);
  assert.deepEqual([balances(s), s.assets.usd], [[796, 0], 4]);
});

test('açılış rehberi: boş adım atlanır, günü geçen gelir bu ay yeniden eklenmez', () => {
  const s = make({ setupDone: false });
  C.applySetup(s, { cash: '100', bank: '2500.5', income: '9000', incomeDay: '15', cardName: 'Bonus', cardDue: '20' }, NOW);
  assert.deepEqual(s.accounts.map(a => [a.type, a.balance]), [['cash', 100], ['bank', 2500.5]]);
  assert.equal(s.recurring[0].acc, s.accounts[1].id);
  assert.equal(C.runRecurring(s, NOW).length, 0);
  assert.equal(C.runRecurring(s, at(2027, 1, 15)).length, 1);
  assert.deepEqual([s.creditCards.length, s.setupDone], [1, true]);
  const empty = make({ setupDone: false });
  C.applySetup(empty, {}, NOW);
  assert.deepEqual([empty.accounts.length, empty.recurring.length, empty.creditCards.length], [1, 0, 0]);
});
