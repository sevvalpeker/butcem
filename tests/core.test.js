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
  assert.equal(s.assets.tl, 0);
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
  const t = { id: 'x', amount: 300, payment: 'nakit', cat: 'market', ts: NOW };
  C.addTx(s, 'expense', t);
  assert.equal(s.assets.tl, 0);
  C.revertTx(s, 'expense', t);
  assert.equal(s.assets.tl, 100);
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
  assert.equal(s.assets.tl, 3000);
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
  C.recordSnapshot(s, NOW); s.assets.tl = 250; C.recordSnapshot(s, NOW + 1000);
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
