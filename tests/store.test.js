const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../app/src/main/assets/js/core.js');
const Store = require('../app/src/main/assets/js/store.js');

const NOW = new Date(2026, 11, 18, 10).getTime();
const make = p => C.sanitizeState(p, NOW);

test('durumdaki her alan veritabanına yazılır', () => {
  const s = make({ bgPhoto: 'data:image/png;base64,AAAA' });
  const rows = [...Store.flatten(s).values()];
  const saved = new Set([...Store.LISTS, ...rows.filter(r => r.type === 'value').map(r => r.id), 'bgPhoto']);
  assert.deepEqual(Object.keys(s).filter(k => !saved.has(k)), []);
});

test('yalnızca değişen satırlar yazılır', () => {
  const s = make({ assets: { tl: 100 }, expenses: [{ id: 'a', amount: 5, ts: NOW }, { id: 'b', amount: 6, ts: NOW }], bills: [{ id: 'f1' }, { id: 'f2' }] });
  const before = Store.flatten(s);
  assert.equal(Store.diff(before, Store.flatten(s)).empty, true);
  s.expenses.shift(); s.bills.shift(); s.assets.usd = 50;
  const d = Store.diff(before, Store.flatten(s));
  assert.deepEqual(d.del.map(x => x.id), ['a', 'f1']);
  assert.deepEqual(d.put.map(x => x.id).sort(), ['assets', 'f2']); // f2'nin sırası değişti, b'ninki değişmedi
});

test('tekrar eden kimlikler ayrılır, kayıt kaybolmaz', () => {
  const s = make({ expenses: [{ id: 'a', amount: 1 }, { id: 'a', amount: 2 }] });
  assert.equal([...Store.flatten(s).values()].filter(r => r.type === 'expenses').length, 2);
});

test('büyük fotoğraf parçalara bölünür, birleşince aynıdır', () => {
  const photo = 'data:image/jpeg;base64,' + 'A'.repeat(900000);
  const parts = [...Store.flatten(make({ bgPhoto: photo })).values()].filter(r => r.type === 'photo');
  assert.equal(parts.length, 3);
  assert.equal(parts.map(r => r.json).join(''), photo);
});

test('widget için kart satırının tutarı aylık taksittir', () => {
  const rows = Store.flatten(make({ creditCards: [{ id: 'k', monthly: 250, used: 900 }] }));
  assert.equal(rows.get('creditCards/k').amount, 250);
});

test('tekrarlayan kuralda çok eski tarih en çok 2 yıl geriye gider', () => {
  const s = make({ recurring: [{ amount: 1, day: 1, last: '1990-01' }] });
  assert.equal(C.runRecurring(s, NOW).length, 24);
});

test('1.3.0 verisi açılınca yeni hesap satırı ilk kayıtta yazılır', () => {
  const stored = { assets: { tl: 0, usd: 1 }, categories: [{ id: 'm', name: 'M' }] };
  const d = Store.diff(Store.flatten(stored), Store.flatten(make(stored)));
  assert.equal(d.put.some(r => r.type === 'accounts' && r.id === 'cash'), true);
  assert.equal(d.put.some(r => r.id === 'lang'), true);
});
