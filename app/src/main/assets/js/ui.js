/* Genel arayüz parçaları: onay pencereleri, bilgi balonu ve grafikler. Uygulama verisini bilmez. */

const $ = id => document.getElementById(id);
function val(id) { return $(id).value; }
function setVal(id, v) { $(id).value = v; }
const { tr } = I18n;
function fmt(n) { return Math.round(Core.num(n)).toLocaleString(I18n.locale()); }
function percent(n) { return I18n.lang() === 'tr' ? '%' + fmt2(n) : fmt2(n) + '%'; }
function fmt2(n) { return Core.num(n).toLocaleString(I18n.locale(), { minimumFractionDigits: 0, maximumFractionDigits: 2 }); }

// ========== PENCERELER ==========
let dialogQueue = Promise.resolve();
let cancelDialog = null; // açık pencereyi vazgeçerek kapatır

/** Pencere gösterir; basılan düğmenin değerini (giriş alanı varsa yazılanı), vazgeçilirse null döndürür. */
function openDialog({ title = '', text = '', input = null, select = null, buttons }) {
  const show = () => new Promise(resolve => {
    const box = $('dialog'), opener = document.activeElement;
    box.innerHTML = `
      ${title ? `<div class="dialog-title" id="dialogTitle">${Core.esc(title)}</div>` : ''}
      ${text ? `<div class="dialog-text" id="dialogText">${Core.esc(text)}</div>` : ''}
      ${input ? `<input class="inp" id="dialogInput" type="number" inputmode="decimal" value="${Core.esc(input.value || '')}" />` : ''}
      ${select ? `<select class="inp">${select.map(o => `<option value="${Core.esc(o.value)}">${Core.esc(o.label)}</option>`).join('')}</select>` : ''}
      <div class="dialog-actions">${buttons.map((b, i) => `<button class="${b.cls || 'btn-plain'}" data-i="${i}">${Core.esc(b.label)}</button>`).join('')}</div>`;
    const field = box.querySelector('input, select');
    const close = value => {
      cancelDialog = null;
      box.onclick = box.onkeydown = null;
      $('dialogOverlay').classList.remove('open');
      syncInert();
      if (opener && opener.isConnected) opener.focus({ preventScroll: true });
      resolve(value);
    };
    const press = i => close(buttons[i].value === null ? null : field ? field.value : buttons[i].value);
    box.onclick = e => { const b = e.target.closest('button[data-i]'); if (b) press(+b.dataset.i); };
    box.onkeydown = e => { if (field && e.key === 'Enter') { e.preventDefault(); press(buttons.length - 1); } };
    cancelDialog = () => close(null);
    const heading = title ? 'dialogTitle' : 'dialogText';
    box.setAttribute('aria-labelledby', heading);
    if (field) field.setAttribute('aria-labelledby', heading);
    $('dialogOverlay').classList.add('open');
    syncInert();
    if (input) { field.focus(); field.select(); } else box.focus();
  });
  dialogQueue = dialogQueue.then(show, show);
  return dialogQueue;
}
function notice(text, title) {
  return openDialog({ title, text, buttons: [{ label: tr('Tamam'), value: true, cls: 'btn-primary' }] });
}
async function ask(text, { title = '', yes = tr('Evet'), no = tr('Vazgeç'), danger = false } = {}) {
  return (await openDialog({ title, text, buttons: [
    { label: no, value: null }, { label: yes, value: true, cls: danger ? 'btn-fill-danger' : 'btn-primary' },
  ] })) === true;
}
/** Tutar sorar; geçerli tutarı döndürür, vazgeçilirse null. */
async function askAmount(title, suggested) {
  const typed = await openDialog({ title, input: { value: suggested || '' }, buttons: [
    { label: tr('Vazgeç'), value: null }, { label: tr('Kaydet'), value: true, cls: 'btn-primary' },
  ] });
  if (typed === null) return null;
  const amount = Core.parseAmount(typed);
  if (amount) return amount;
  await notice(tr('Geçerli bir tutar girin.'));
  return null;
}

let toastTimer;
/** Kısa bilgi gösterir. action: { label, run } verilirse düğmeli olur ve daha uzun kalır. */
function toast(msg, action) {
  const box = $('toast');
  box.textContent = msg;
  box.classList.toggle('with-action', !!action);
  if (action) {
    const b = document.createElement('button');
    b.textContent = action.label;
    b.onclick = () => { hideToast(); action.run(); };
    box.appendChild(b);
  }
  box.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, action ? 10000 : 2600);
}
function hideToast() { $('toast').classList.remove('show'); }

// ========== ERİŞİLEBİLİRLİK ==========
let returnFocus = null; // pencere kapanınca odağın döneceği düğme

/** Açık pencere varken arkadaki içeriği ekran okuyucudan ve klavyeden gizler. */
function syncInert() {
  const dialog = $('dialogOverlay').classList.contains('open'), modal = !!document.querySelector('.modal-overlay.open');
  document.querySelectorAll('.content, .bottom-nav').forEach(el => { el.inert = dialog || modal; });
  document.querySelectorAll('.modal-overlay').forEach(el => { el.inert = dialog; });
}
/** Görünen alan adlarını ilgili alana, pencere başlıklarını pencereye bağlar. */
function linkLabels() {
  document.querySelectorAll('.inp-label').forEach((label, i) => {
    const next = label.nextElementSibling, field = next && (next.matches('.inp') ? next : next.querySelector('.inp'));
    if (!field || field.hasAttribute('aria-label')) return;
    label.id = label.id || 'label-' + i;
    field.setAttribute('aria-labelledby', label.id);
  });
  document.querySelectorAll('.modal-sheet').forEach((sheet, i) => {
    const title = sheet.querySelector('.modal-title');
    title.id = title.id || 'modal-title-' + i;
    Object.entries({ role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': title.id, tabindex: '-1' }).forEach(([k, v]) => sheet.setAttribute(k, v));
  });
}
/** Seçili düğmeyi hem görünüşte hem ekran okuyucuda işaretler. */
function setPressed(button, on) { button.classList.toggle('active', on); button.setAttribute('aria-pressed', on); }
/** Listede tekrar eden düğmeye (Sil, Düzenle…) hangi kayda ait olduğunu ekler. */
function named(label, name) { return `aria-label="${Core.esc(label + ': ' + name)}"`; }

function openModal(id) {
  if (!document.querySelector('.modal-overlay.open')) returnFocus = document.activeElement;
  const sheet = $(id).firstElementChild;
  $(id).classList.add('open');
  syncInert();
  sheet.scrollTop = 0;
  sheet.focus();
}
function closeModal(id) {
  $(id).classList.remove('open');
  syncInert();
  if (returnFocus && returnFocus.isConnected) returnFocus.focus({ preventScroll: true });
  returnFocus = null;
}
function closeModals() { document.querySelectorAll('.modal-overlay.open').forEach(m => closeModal(m.id)); }

// ========== GRAFİKLER ==========
const Charts = (() => {
  function axisLabel(n) {
    if (Math.abs(n) >= 1e6) return fmt2(n / 1e6) + tr(' mn');
    if (Math.abs(n) >= 1e4) return fmt2(n / 1e3) + tr(' bin');
    return fmt2(n);
  }
  /** Ekseni yuvarlak sayılara böler. */
  function ticks(min, max, count = 4) {
    const raw = (max - min || Math.abs(max) || 1) / count, p = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map(k => k * p).find(s => s >= raw);
    const list = [];
    for (let v = Math.floor(min / step) * step; ; v += step) { list.push(Math.round(v * 100) / 100); if (v >= max) break; }
    return list;
  }
  const width = el => Math.max(el.clientWidth, 260);
  function gridLines(list, y, left, w) {
    return list.map(t => `<line x1="${left}" x2="${w}" y1="${y(t)}" y2="${y(t)}" stroke="var(--grid)"/>
      <text x="${left - 6}" y="${y(t) + 4}" text-anchor="end">${axisLabel(t)}</text>`).join('');
  }
  const column = (x, y, w, h, color) => {
    if (h <= 0) return '';
    const r = Math.min(4, h, w / 2);
    return `<path d="M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z" fill="${color}"/>`;
  };

  /** Yan yana iki sütunlu aylık grafik. rows: [{ label, a, b }] */
  function columns(el, rows, selected, onSelect) {
    const W = width(el), H = 190, left = 48, top = 8, bottom = 24;
    const list = ticks(0, Math.max(...rows.map(r => Math.max(r.a, r.b)), 1));
    const y = v => top + (H - top - bottom) * (1 - v / list[list.length - 1]);
    const band = (W - left) / rows.length, bar = Math.min(16, (band - 10) / 2);
    el.innerHTML = `<svg class="chart" viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${tr('Aylık gelir ve harcama')}">
      ${gridLines(list, y, left, W)}
      ${rows.map((r, i) => {
        const mid = left + band * (i + 0.5);
        return `<g data-i="${i}" style="cursor:pointer">
          <rect x="${left + band * i}" y="0" width="${band}" height="${H}" rx="8" fill="${i === selected ? 'var(--text)' : 'transparent'}" fill-opacity="0.06"/>
          ${column(mid - bar - 1, y(r.a), bar, y(0) - y(r.a), 'var(--series-1)')}
          ${column(mid + 1, y(r.b), bar, y(0) - y(r.b), 'var(--series-2)')}
          <text x="${mid}" y="${H - 6}" text-anchor="middle" class="${i === selected ? 'sel-text' : ''}">${Core.esc(r.label)}</text></g>`;
      }).join('')}</svg>`;
    el.onclick = e => { const g = e.target.closest('g[data-i]'); if (g) onSelect(+g.dataset.i); };
  }

  /** Tek serili çizgi grafik. points: [{ t, v }]; parmakla gezinince onHover(sıra), bırakınca onHover(null). */
  function line(el, points, firstLabel, lastLabel, onHover) {
    const W = width(el), H = 170, left = 56, right = 8, top = 10, bottom = 24;
    const vs = points.map(p => p.v), list = ticks(Math.min(...vs), Math.max(...vs), 3);
    const lo = list[0], hi = list[list.length - 1], t0 = points[0].t, t1 = points[points.length - 1].t;
    const y = v => top + (H - top - bottom) * (1 - (v - lo) / (hi - lo || 1));
    const x = t => left + (W - left - right) * ((t - t0) / (t1 - t0 || 1));
    const last = points[points.length - 1];
    el.innerHTML = `<svg class="chart" viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${tr('Varlık değeri geçmişi')}">
      ${gridLines(list, y, left, W)}
      <path d="${points.map((p, i) => (i ? 'L' : 'M') + x(p.t).toFixed(1) + ',' + y(p.v).toFixed(1)).join('')}" fill="none" stroke="var(--series-1)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
      <line class="cross" y1="${top}" y2="${H - bottom}" stroke="var(--text3)" visibility="hidden"/>
      <circle class="dot" cx="${x(last.t)}" cy="${y(last.v)}" r="5" fill="var(--series-1)" stroke="var(--card)" stroke-width="2"/>
      <text x="${left}" y="${H - 6}">${Core.esc(firstLabel)}</text>
      <text x="${W - right}" y="${H - 6}" text-anchor="end">${Core.esc(lastLabel)}</text></svg>`;
    const svg = el.firstElementChild, cross = svg.querySelector('.cross'), dot = svg.querySelector('.dot');
    const mark = p => { dot.setAttribute('cx', x(p.t)); dot.setAttribute('cy', y(p.v)); };
    svg.onpointermove = svg.onpointerdown = e => {
      const box = svg.getBoundingClientRect(), px = (e.clientX - box.left) * W / box.width;
      let best = 0;
      points.forEach((p, i) => { if (Math.abs(x(p.t) - px) < Math.abs(x(points[best].t) - px)) best = i; });
      cross.setAttribute('x1', x(points[best].t)); cross.setAttribute('x2', x(points[best].t));
      cross.setAttribute('visibility', 'visible');
      mark(points[best]); onHover(best);
    };
    svg.onpointerleave = svg.onpointercancel = () => { cross.setAttribute('visibility', 'hidden'); mark(last); onHover(null); };
  }

  function table(head, rows) {
    return `<details class="chart-table"><summary>${tr('Tablo olarak göster')}</summary><table>
      <tr>${head.map(h => `<th>${Core.esc(h)}</th>`).join('')}</tr>
      ${rows.map(r => `<tr>${r.map(c => `<td>${Core.esc(c)}</td>`).join('')}</tr>`).join('')}</table></details>`;
  }
  return { columns, line, table };
})();
