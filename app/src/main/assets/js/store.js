/*
 * Veriyi veritabanı satırlarına böler ve son kayıttan bu yana değişen satırları bulur.
 * Böylece her kayıtta bütün veri değil, yalnızca değişen satırlar yazılır.
 * Satır: { type, id, pos, amount, ts, json }. amount ve ts'yi widget'ın SQL sorgusu kullanır.
 */
const Store = (() => {
  const LISTS = ['expenses', 'incomes', 'creditCards', 'bills', 'recurring', 'goals', 'snapshots', 'categories',
    'accounts', 'transfers', 'favorites', 'trades'];
  const BY_DATE = ['expenses', 'incomes', 'snapshots', 'transfers', 'trades']; // sıraları tarihten gelir, konum tutulmaz
  const VALUES = ['assets', 'rates', 'autoRates', 'selectedCat', 'theme', 'bgColor', 'bgColorLight', 'lang', 'setupDone'];
  const PHOTO_PART = 400000; // Android tek satırda en çok 2 MB okuyabildiği için fotoğraf bölünür

  function flatten(state) {
    const rows = new Map();
    const put = (type, id, pos, amount, ts, json) => rows.set(type + '/' + id, { type, id, pos, amount, ts, json });
    LISTS.forEach(type => (state[type] || []).forEach((x, i) => {
      const amount = type === 'creditCards' ? x.monthly : x.amount || 0;
      put(type, x.id || x.d, BY_DATE.includes(type) ? 0 : i, amount, x.ts || 0, JSON.stringify(x));
    }));
    VALUES.forEach(key => put('value', key, 0, 0, 0, JSON.stringify(state[key])));
    const photo = state.bgPhoto || '';
    for (let i = 0; i * PHOTO_PART < photo.length; i++) {
      put('photo', String(i), i, 0, 0, photo.slice(i * PHOTO_PART, (i + 1) * PHOTO_PART));
    }
    return rows;
  }

  function diff(before, after) {
    const put = [], del = [];
    after.forEach((row, key) => {
      const old = before.get(key);
      if (!old || old.json !== row.json || old.pos !== row.pos) put.push(row);
    });
    before.forEach((row, key) => { if (!after.has(key)) del.push({ type: row.type, id: row.id }); });
    return { put, del, empty: !put.length && !del.length };
  }

  return { LISTS, flatten, diff };
})();

if (typeof module !== 'undefined') module.exports = Store;
