const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const I18n = require('../app/src/main/assets/js/i18n.js');
const C = require('../app/src/main/assets/js/core.js');

const ASSETS = path.join(__dirname, '../app/src/main/assets');
const read = f => fs.readFileSync(path.join(ASSETS, f), 'utf8');
const CODE = ['js/core.js', 'js/ui.js', 'js/app.js'].map(read).join('\n');
const SAME = new Set(['Bütçem', 'Bütçem 💰', 'Türkçe', 'English', 'USD/TRY', 'EUR/TRY', '₺ TL', '$ USD', '€ EUR', 'Garanti BBVA']);

/** index.html'deki görünen metinler ve özellikler. */
function pageTexts() {
  const html = read('index.html');
  return [...html.matchAll(/>([^<>]+)</g), ...html.matchAll(/(?:placeholder|aria-label)="([^"]+)"/g)]
    .map(m => m[1].trim()).filter(t => /[a-zçğıöşü]/i.test(t) && !SAME.has(t) && !t.startsWith('#'));
}
const codeTexts = () => [...CODE.matchAll(/\btr\([^()]*?'((?:[^'\\]|\\.)+)'/g)].map(m => m[1]);

test('her metnin İngilizcesi var', () => {
  const extra = ['Banka hesabı', 'Birikim hesabı', 'Nakit', '{pct} azaldı', 'Kart son ödeme günü', 'Tekrarlayan ödeme', 'Taksit', 'Dolar', 'Euro', 'Altın', 'Gümüş', '{name} satışı', ...C.sanitizeState({}).categories.map(c => c.name)];
  const missing = [...new Set([...pageTexts(), ...codeTexts(), ...extra])].filter(t => !(t in I18n.EN));
  assert.deepEqual(missing, []);
});

test('kodda çevrilmeden bırakılmış Türkçe metin yok', () => {
  const code = CODE.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '').replace(/\btr\((?:[^()']|'(?:[^'\\]|\\.)*')*/g, 'tr(');
  const left = code.split('\n').filter(l => /[çğıöşüÇĞİÖŞÜ]/.test(l)).map(l => l.trim());
  const allowed = /DEFAULT_CATEGORIES|^\{ id: '(yemek|ulasim)'|^card: \[|^const HOLDING_NAMES|throw new Error/;
  assert.deepEqual(left.filter(l => !allowed.test(l)), []);
});

test('çevirideki yer tutucular Türkçesiyle aynı', () => {
  const names = s => [...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort();
  Object.entries(I18n.EN).filter(([, en]) => typeof en === 'string').forEach(([tr, en]) => assert.deepEqual(names(en), names(tr), tr));
});

test('dil seçimi: telefona göre, çoğul ekler ve hazır adların çevrilmesi', () => {
  assert.equal(I18n.setLang('auto', 'tr-TR'), 'tr');
  const s = C.sanitizeState({});
  s.categories[1].name = 'Dışarıda yemek'; // kullanıcı değiştirdi, dokunulmamalı
  assert.equal(I18n.setLang('auto', 'de-DE'), 'en');
  C.localizeDefaults(s);
  assert.deepEqual([s.categories[0].name, s.categories[1].name, s.accounts[0].name], ['Groceries', 'Dışarıda yemek', 'Cash']);
  assert.equal(I18n.tr('Son ödeme: {n} gün', { n: 1 }), 'Due in 1 day');
  assert.equal(I18n.tr('Son ödeme: {n} gün', { n: 3 }), 'Due in 3 days');
  I18n.setLang('tr');
  C.localizeDefaults(s);
  assert.equal(s.categories[0].name, 'Market');
});
