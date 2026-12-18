/*
 * Bütçem - hesap mantığı.
 * Bu dosya ekrana ve cihaza dokunmaz; tarayıcıda global olarak, testlerde Node modülü olarak yüklenir.
 */
const Core = (() => {
  const DEFAULT_CATEGORIES = [
    { id: 'market', name: 'Market', emoji: '🛒', limit: 0 },
    { id: 'yemek', name: 'Yeme-İçme', emoji: '🍽️', limit: 0 },
    { id: 'giyim', name: 'Giyim', emoji: '👕', limit: 0 },
    { id: 'hobi', name: 'Hobi', emoji: '🎮', limit: 0 },
    { id: 'abonelik', name: 'Abonelik', emoji: '📱', limit: 0 },
    { id: 'ulasim', name: 'Ulaşım', emoji: '🚗', limit: 0 },
  ];
  // Yalnızca internet yokken ve hiç kur çekilmemişken kullanılan yaklaşık değerler (Aralık 2026).
  const DEFAULT_RATES = { usd: 51, eur: 55, gold: 6100, silver: 71 };
  const TROY_OUNCE_GRAMS = 31.1034768;
  const MAX_SNAPSHOTS = 1100; // yaklaşık 3 yıl
  const MAX_INSTALLMENTS = 36;
  const WARN_PCT = 80;
  const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
  const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

  // ---------- Genel yardımcılar ----------
  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function num(v, def = 0) { const n = parseFloat(v); return Number.isFinite(n) ? n : def; }
  function nonNeg(v) { return Math.max(0, num(v)); }
  function intIn(v, min, max, def) { const n = parseInt(v, 10); return n >= min && n <= max ? n : def; }
  function str(v, def, max = 60) { const s = (v == null ? '' : String(v)).trim(); return (s || def).slice(0, max); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function round2(n) { return Math.round(n * 100) / 100; }
  function sum(list) { return round2(list.reduce((s, t) => s + t.amount, 0)); }
  function parseAmount(v) { const n = num(String(v).replace(',', '.')); return n > 0 ? round2(n) : 0; }
  function isValidColor(c) { return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c || ''); }

  // ---------- Tarih ----------
  const pad = n => String(n).padStart(2, '0');
  function monthKey(d) { const x = new Date(d); return x.getFullYear() + '-' + pad(x.getMonth() + 1); }
  function dayKey(d) { const x = new Date(d); return monthKey(x) + '-' + pad(x.getDate()); }
  function monthTitle(key) { const [y, m] = key.split('-').map(Number); return MONTHS[m - 1] + ' ' + y; }
  function addMonths(key, n) { const [y, m] = key.split('-').map(Number); return monthKey(new Date(y, m - 1 + n, 1)); }
  function lastDay(key) { const [y, m] = key.split('-').map(Number); return new Date(y, m, 0).getDate(); }
  /** Ayın verilen günü, öğlen 12; ay kısaysa ayın son günü. */
  function tsOf(key, day) {
    const [y, m] = key.split('-').map(Number);
    return new Date(y, m - 1, Math.min(day, lastDay(key)), 12).getTime();
  }
  /** Tarih alanını zaman damgasına çevirir; bugünse şu an. Geçersizse ya da izinsiz ileri tarihse null. */
  function parseDateInput(v, now = Date.now(), allowFuture = false) {
    if (!DAY_RE.test(v || '')) return null;
    const today = dayKey(now);
    if (v === today) return now;
    if (v > today && !allowFuture) return null;
    const ts = tsOf(v.slice(0, 7), +v.slice(8));
    return dayKey(ts) === v ? ts : null;
  }
  /** Ayın dueDay. gününe kalan gün sayısı. */
  function daysUntil(dueDay, now = Date.now()) {
    const n = new Date(now);
    const today = new Date(n.getFullYear(), n.getMonth(), n.getDate(), 12).getTime();
    const key = monthKey(now);
    let due = tsOf(key, dueDay);
    if (due < today) due = tsOf(addMonths(key, 1), dueDay);
    return Math.round((due - today) / 86400000);
  }

  // ---------- Veri doğrulama ----------
  function arr(v) { return Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : []; }
  function month(v) { return MONTH_RE.test(v) ? v : null; }
  /** Kimlikler veritabanında anahtar olduğu için tekrar edenlere yeni kimlik verir. */
  function uniqueIds(list) {
    const seen = new Set();
    list.forEach(x => { if (seen.has(x.id)) x.id = uid(); seen.add(x.id); });
    return list;
  }

  /** Kayıtlı ya da içe aktarılan veriyi güvenli, tutarlı bir yapıya çevirir. Eski sürüm yedeklerini de kabul eder. */
  function sanitizeState(p, now = Date.now()) {
    p = p && typeof p === 'object' ? p : {};
    const a = p.assets || {}, r = p.rates || {};
    const oldest = addMonths(monthKey(now), -24); // tekrarlayan işlemde geriye dönük en çok 2 yıl eklenir
    let categories = arr(p.categories).filter(c => c.id != null).map(c => ({
      id: str(c.id, uid(), 40), name: str(c.name, 'Kategori', 30), emoji: str(c.emoji, '📦', 8), limit: nonNeg(c.limit),
    }));
    if (!categories.length) categories = DEFAULT_CATEGORIES.map(c => ({ ...c }));

    const creditCards = arr(p.creditCards).map(c => ({
      id: str(c.id, uid(), 40), name: str(c.name, 'Kart', 40), limit: nonNeg(c.limit), used: nonNeg(c.used),
      dueDay: intIn(c.dueDay, 1, 31, 15), monthly: nonNeg(c.monthly), installments: intIn(c.installments, 0, 999, 0),
      paidMonth: month(c.paidMonth),
    }));
    const bills = arr(p.bills).map(b => ({
      id: str(b.id, uid(), 40), name: str(b.name, 'Fatura', 40), amount: nonNeg(b.amount),
      dueDay: intIn(b.dueDay, 1, 31, 15), paidMonth: month(b.paidMonth),
    }));
    const expenses = arr(p.expenses).map(e => {
      const amount = nonNeg(e.amount);
      const inst = e.inst && e.inst.group ? e.inst : null;
      const count = inst ? intIn(inst.count, 2, MAX_INSTALLMENTS, 0) : 0;
      return {
        id: str(e.id, uid(), 40), cat: str(e.cat, categories[0].id, 40), amount,
        applied: e.applied == null ? amount : Math.min(nonNeg(e.applied), amount),
        desc: str(e.desc, '', 80), payment: e.payment === 'kk' ? 'kk' : 'nakit',
        ccId: e.ccId != null ? String(e.ccId).slice(0, 40) : null, ts: num(e.ts, now),
        inst: count ? { group: str(inst.group, '', 40), no: intIn(inst.no, 1, count, 1), count } : null,
      };
    }).filter(e => e.amount > 0);
    const incomes = arr(p.incomes).map(g => ({
      id: str(g.id, uid(), 40), amount: nonNeg(g.amount), desc: str(g.desc, 'Gelir', 80), ts: num(g.ts, now),
    })).filter(g => g.amount > 0);
    const recurring = arr(p.recurring).map(x => ({
      id: str(x.id, uid(), 40), kind: x.kind === 'income' ? 'income' : 'expense', amount: nonNeg(x.amount),
      desc: str(x.desc, 'Tekrarlayan', 80), cat: str(x.cat, categories[0].id, 40),
      payment: x.payment === 'kk' ? 'kk' : 'nakit', ccId: x.ccId != null ? String(x.ccId).slice(0, 40) : null,
      day: intIn(x.day, 1, 31, 1), last: [month(x.last) || monthKey(now), oldest].sort()[1], active: x.active !== false,
    })).filter(x => x.amount > 0);
    const goals = arr(p.goals).map(g => ({
      id: str(g.id, uid(), 40), name: str(g.name, 'Hedef', 40), target: nonNeg(g.target), saved: nonNeg(g.saved),
      due: month(g.due),
    })).filter(g => g.target > 0);
    const byDay = new Map();
    arr(p.snapshots).filter(s => DAY_RE.test(s.d)).forEach(s => byDay.set(s.d, {
      d: s.d, tl: nonNeg(s.tl), usd: nonNeg(s.usd), eur: nonNeg(s.eur), gold: nonNeg(s.gold), silver: nonNeg(s.silver),
    }));
    const snapshots = [...byDay.values()].sort((x, y) => (x.d < y.d ? -1 : 1)).slice(-MAX_SNAPSHOTS);
    [categories, creditCards, bills, expenses, incomes, recurring, goals].forEach(uniqueIds);
    const rate = k => (num(r[k]) > 0 ? num(r[k]) : DEFAULT_RATES[k]);

    return {
      assets: { gold: nonNeg(a.gold), usd: nonNeg(a.usd), eur: nonNeg(a.eur), tl: nonNeg(a.tl), silver: nonNeg(a.silver) },
      rates: {
        usd: rate('usd'), eur: rate('eur'), gold: rate('gold'), silver: rate('silver'),
        updatedAt: num(r.updatedAt) > 0 ? num(r.updatedAt) : null,
        source: ['auto', 'manual'].includes(r.source) ? r.source : null,
        sourceDate: DAY_RE.test(r.sourceDate) ? r.sourceDate : null,
      },
      autoRates: p.autoRates !== false,
      creditCards, bills, expenses, incomes, recurring, goals, snapshots, categories,
      selectedCat: categories.some(c => c.id === p.selectedCat) ? p.selectedCat : categories[0].id,
      theme: ['dark', 'light', 'auto'].includes(p.theme) ? p.theme : 'dark',
      bgColor: isValidColor(p.bgColor) ? p.bgColor : '#0a0a0a',
      bgColorLight: isValidColor(p.bgColorLight) ? p.bgColorLight : '#f4f6f4',
      bgPhoto: typeof p.bgPhoto === 'string' && /^data:image\/[a-z+.-]+;base64,[A-Za-z0-9+/=]+$/.test(p.bgPhoto) ? p.bgPhoto : null,
    };
  }

  // ---------- Bakiye ----------
  /** Hareketi bakiyeye işler. applied: nakitten gerçekten düşülen tutar (bakiye yetmezse daha az olabilir). */
  function applyTx(state, kind, t) {
    if (kind === 'income') { state.assets.tl = round2(state.assets.tl + t.amount); return; }
    if (t.payment === 'kk') {
      const cc = state.creditCards.find(c => c.id === t.ccId);
      if (cc) cc.used = round2(cc.used + t.amount);
      t.applied = t.amount;
    } else {
      t.applied = round2(Math.min(state.assets.tl, t.amount));
      state.assets.tl = round2(state.assets.tl - t.applied);
    }
  }
  /** applyTx'in tersi. */
  function revertTx(state, kind, t) {
    if (kind === 'income') { state.assets.tl = Math.max(0, round2(state.assets.tl - t.amount)); return; }
    if (t.payment === 'kk') {
      const cc = state.creditCards.find(c => c.id === t.ccId);
      if (cc) cc.used = Math.max(0, round2(cc.used - t.amount));
    } else {
      state.assets.tl = round2(state.assets.tl + t.applied);
    }
  }
  function addTx(state, kind, t) {
    applyTx(state, kind, t);
    (kind === 'income' ? state.incomes : state.expenses).push(t);
  }

  // ---------- Taksit ----------
  /** Tutarı kuruşu kuruşuna n parçaya böler; artan kuruşlar ilk taksitlere eklenir. */
  function splitAmount(total, n) {
    const cents = Math.round(total * 100), base = Math.floor(cents / n), extra = cents - base * n;
    return Array.from({ length: n }, (_, i) => (base + (i < extra ? 1 : 0)) / 100);
  }
  /** Taksitli kart harcamasını her aya bir kayıt olacak biçimde üretir. Limit baştan tümüyle kullanılır. */
  function makeInstallments(base, n) {
    const group = uid(), first = monthKey(base.ts), day = new Date(base.ts).getDate();
    return splitAmount(base.amount, n).map((amount, i) => ({
      ...base, id: uid() + i, amount, ts: i === 0 ? base.ts : tsOf(addMonths(first, i), day),
      inst: { group, no: i + 1, count: n },
    }));
  }

  // ---------- Tekrarlayan işlemler ----------
  /** Günü gelen tekrarlayan işlemleri (kaçırılan aylar dahil) kaydeder; oluşturulanları döndürür. */
  function runRecurring(state, now = Date.now()) {
    const created = [], current = monthKey(now), today = dayKey(now);
    for (const rule of state.recurring) {
      if (!rule.active) continue;
      for (let key = addMonths(rule.last, 1); key <= current; key = addMonths(key, 1)) {
        const ts = tsOf(key, rule.day);
        if (dayKey(ts) > today) break;
        const t = rule.kind === 'income'
          ? { id: uid(), amount: rule.amount, desc: rule.desc, ts }
          : { id: uid(), cat: rule.cat, amount: rule.amount, desc: rule.desc, payment: rule.payment, ccId: rule.ccId, ts, inst: null };
        addTx(state, rule.kind, t);
        rule.last = key;
        created.push({ kind: rule.kind, t });
      }
    }
    return created;
  }
  /** Durdurulan kuralı sürdürür; durduğu süredeki aylar sonradan eklenmez. */
  function resumeRule(rule, now = Date.now()) {
    const key = monthKey(now);
    const last = dayKey(tsOf(key, rule.day)) <= dayKey(now) ? key : addMonths(key, -1);
    rule.active = true;
    if (last > rule.last) rule.last = last;
  }
  function nextRun(rule, now = Date.now()) {
    const next = addMonths(rule.last, 1), current = monthKey(now);
    return tsOf(next < current ? current : next, rule.day);
  }

  // ---------- Özet ----------
  const inMonth = key => t => monthKey(t.ts) === key;

  function monthTotals(state, key, now = Date.now()) {
    const income = sum(state.incomes.filter(inMonth(key)));
    const expense = sum(state.expenses.filter(inMonth(key)));
    const current = key === monthKey(now);
    const cards = current ? state.creditCards.reduce((s, c) => s + c.monthly, 0) : 0;
    const paidBills = current ? sum(state.bills.filter(b => b.paidMonth === key)) : 0;
    const unpaidBills = current ? sum(state.bills.filter(b => b.paidMonth !== key)) : 0;
    const out = round2(expense + cards + paidBills + unpaidBills);
    return { current, income, expense, cards, paidBills, unpaidBills, out, left: round2(income - out) };
  }
  function lastMonths(state, endKey, n) {
    return Array.from({ length: n }, (_, i) => {
      const key = addMonths(endKey, i - n + 1);
      return { key, income: sum(state.incomes.filter(inMonth(key))), expense: sum(state.expenses.filter(inMonth(key))) };
    });
  }
  /** Kategori harcamalarını önceki ayla karşılaştırır. İçinde bulunulan ayda, önceki ayın da aynı gününe kadar bakar. */
  function compareWithPrevious(state, key, now = Date.now()) {
    const prev = addMonths(key, -1), partial = key === monthKey(now);
    const untilDay = partial ? new Date(now).getDate() : 31;
    const part = k => state.expenses.filter(e => inMonth(k)(e) && new Date(e.ts).getDate() <= untilDay);
    const cur = part(key), old = part(prev);
    const row = (a, b) => ({ cur: a, prev: b, pct: b > 0 ? Math.round((a - b) / b * 100) : null });
    return {
      partial, untilDay, prevKey: prev, total: row(sum(cur), sum(old)),
      categories: state.categories.map(c => ({
        id: c.id, name: c.name, emoji: c.emoji,
        ...row(sum(cur.filter(e => e.cat === c.id)), sum(old.filter(e => e.cat === c.id))),
      })).filter(c => c.pct !== null && c.pct !== 0).sort((x, y) => Math.abs(y.cur - y.prev) - Math.abs(x.cur - x.prev)),
    };
  }

  // ---------- Bütçe limiti ----------
  function budgetStatus(state, catId, key) {
    const c = state.categories.find(x => x.id === catId);
    const limit = c ? c.limit : 0;
    const spent = sum(state.expenses.filter(e => e.cat === catId && monthKey(e.ts) === key));
    const pct = limit > 0 ? Math.round(spent / limit * 100) : 0;
    return { limit, spent, pct, level: !limit ? 'none' : spent > limit ? 'over' : pct >= WARN_PCT ? 'warn' : 'ok' };
  }
  /** Yeni harcama limiti %80'e getirdi ya da aştırdıysa uyarı metni; seviye değişmediyse null. */
  function budgetAlert(state, catId, key, before) {
    const c = state.categories.find(x => x.id === catId), now = budgetStatus(state, catId, key);
    if (!c || now.level === before.level || !['warn', 'over'].includes(now.level)) return null;
    return { level: now.level, name: c.name, ...now };
  }

  // ---------- Varlık ve hedef ----------
  function assetValues(state) {
    const a = state.assets, r = state.rates;
    const v = { tl: a.tl, usd: a.usd * r.usd, eur: a.eur * r.eur, gold: a.gold * r.gold, silver: a.silver * r.silver };
    Object.keys(v).forEach(k => { v[k] = round2(v[k]); });
    return v;
  }
  const snapshotTotal = s => round2(s.tl + s.usd + s.eur + s.gold + s.silver);
  /** Günün varlık değerini kaydeder (günde bir kayıt, gün içinde güncellenir). Kur hiç alınmadıysa tahmini değer yazmaz. */
  function recordSnapshot(state, now = Date.now()) {
    const a = state.assets, foreign = a.usd || a.eur || a.gold || a.silver;
    if (foreign && !state.rates.updatedAt) return false;
    const snap = { d: dayKey(now), ...assetValues(state) };
    if (!state.snapshots.length && snapshotTotal(snap) === 0) return false;
    const last = state.snapshots[state.snapshots.length - 1];
    if (last && last.d === snap.d) state.snapshots[state.snapshots.length - 1] = snap;
    else if (!last || last.d < snap.d) state.snapshots.push(snap);
    if (state.snapshots.length > MAX_SNAPSHOTS) state.snapshots = state.snapshots.slice(-MAX_SNAPSHOTS);
    return true;
  }
  function goalInfo(goal, now = Date.now()) {
    const left = Math.max(0, round2(goal.target - goal.saved));
    let perMonth = null, overdue = false;
    if (goal.due && left > 0) {
      const [y, m] = goal.due.split('-').map(Number), [cy, cm] = monthKey(now).split('-').map(Number);
      const months = (y - cy) * 12 + m - cm + 1;
      if (months > 0) perMonth = Math.ceil(left / months); else overdue = true;
    }
    return { left, pct: Math.min(100, Math.floor(goal.saved / goal.target * 100)), done: left === 0, perMonth, overdue };
  }

  // ---------- Kurlar ----------
  /** USD bazlı kur tablosundan TL kurlarını hesaplar; geçersizse null döner. */
  function parseRates(body) {
    const d = JSON.parse(body), u = d && d.usd;
    if (!u) return null;
    const t = num(u.try), e = num(u.eur), au = num(u.xau), ag = num(u.xag);
    if (!(t > 0 && e > 0 && au > 0 && ag > 0)) return null;
    const round = (n, k) => Math.round(n * k) / k;
    const rates = {
      usd: round(t, 10000), eur: round(t / e, 10000),
      gold: round(t / au / TROY_OUNCE_GRAMS, 100), silver: round(t / ag / TROY_OUNCE_GRAMS, 100),
      sourceDate: DAY_RE.test(d.date) ? d.date : null,
    };
    return [rates.usd, rates.eur, rates.gold, rates.silver].every(n => Number.isFinite(n) && n > 0) ? rates : null;
  }

  return {
    MAX_INSTALLMENTS, MONTHS, esc, num, nonNeg, intIn, str, uid, round2, sum, parseAmount, isValidColor,
    monthKey, dayKey, monthTitle, addMonths, tsOf, parseDateInput, daysUntil, sanitizeState,
    applyTx, revertTx, addTx, splitAmount, makeInstallments, runRecurring, resumeRule, nextRun,
    inMonth, monthTotals, lastMonths, compareWithPrevious, budgetStatus, budgetAlert,
    assetValues, snapshotTotal, recordSnapshot, goalInfo, parseRates,
  };
})();

if (typeof module !== 'undefined') module.exports = Core;
