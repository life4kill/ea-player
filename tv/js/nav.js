'use strict';
/* Kumanda ile gezinme.
   - Odaklanabilir her öğe .f sınıfını taşır; odak .focused sınıfıyla gösterilir.
   - [data-list] dikey liste, [data-grid="N"] N sütunlu ızgara: bunların içinde sıra numarasıyla gezilir (hızlı, binlerce öğede bile).
   - Kenara gelince ekrandaki konuma göre en yakın öğeye geçilir.
   - [data-mem] kapsayıcı, son odaklanan öğesini hatırlar (kategori listesine dönünce seçili kategoriye gelinir).
   - Katmanlar (ekran, pencere, oynatıcı) yığın olarak tutulur: en üstteki tuşları önce görür. */

const KEY = {
  LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, ENTER: 13, BACK: 10009, ESC: 27, BACKSPACE: 8,
  PLAYPAUSE: 10252, PLAY: 415, PAUSE: 19, STOP: 413, FF: 417, RW: 412, PREV: 10232, NEXT: 10233,
  CH_UP: 427, CH_DOWN: 428, RED: 403, GREEN: 404, YELLOW: 405, BLUE: 406, INFO: 457, CH_LIST: 10073,
  PRECH: 10190, IME_DONE: 65376, IME_CANCEL: 65385, PAGE_UP: 33, PAGE_DOWN: 34
};

const Nav = {
  cur: null,
  layers: [],        // {el, onKey, onBack, last}

  push(layer) {
    if (this.layers.length) this.top().last = this.cur;
    this.layers.push(layer);
    return layer;
  },
  pop(layer) {
    const i = this.layers.indexOf(layer);
    if (i === -1) return;
    this.layers.splice(i, 1);
    const t = this.top();
    if (t && i === this.layers.length) {
      if (t.last && document.body.contains(t.last) && this.visible(t.last)) this.focus(t.last, { noScroll: false });
      else this.focusFirst(t.el);
    }
  },
  top() { return this.layers[this.layers.length - 1]; },
  scope() { const t = this.top(); return t ? t.el : document.body; },

  visible(el) { return !!(el && el.offsetParent !== null && !el.classList.contains('disabled')); },

  focusFirst(root) {
    root = root || this.scope();
    const pref = root.querySelector('.f[data-autofocus]') || root.querySelector('.f.selected') || Array.from(root.querySelectorAll('.f')).find(e => this.visible(e));
    if (pref) this.focus(pref);
    return pref;
  },

  focus(el, opt) {
    if (!el) return;
    opt = opt || {};
    if (this.cur && this.cur !== el) {
      this.cur.classList.remove('focused');
      if (this.cur.tagName === 'INPUT' && document.activeElement === this.cur) this.cur.blur();
    }
    this.cur = el;
    el.classList.add('focused');
    const mem = el.closest('[data-mem]');
    if (mem) mem._last = el;
    if (!opt.noScroll) this.reveal(el);
    if (el._onFocus) el._onFocus(el);
    const box = el.closest('[data-list],[data-grid]');
    if (box && box._onFocus) box._onFocus(el, this.indexIn(box, el));
  },

  /* odaklanan öğeyi görünür alana getir (dikey .vs ve yatay .hs kaydırma kutuları) */
  reveal(el) {
    let p = el.parentElement;
    while (p && p !== document.body) {
      if (p.classList.contains('vs')) {
        const r = el.getBoundingClientRect(), pr = p.getBoundingClientRect();
        const pad = +(p.dataset.pad || 60);
        if (p.dataset.center) p.scrollTop += (r.top + r.height / 2) - (pr.top + pr.height / 2);
        else if (r.top < pr.top + pad) p.scrollTop -= (pr.top + pad - r.top);
        else if (r.bottom > pr.bottom - pad) p.scrollTop += (r.bottom - pr.bottom + pad);
      }
      if (p.classList.contains('hs')) {
        const r = el.getBoundingClientRect(), pr = p.getBoundingClientRect();
        const pad = +(p.dataset.pad || 80);
        if (r.left < pr.left + pad) p.scrollLeft -= (pr.left + pad - r.left);
        else if (r.right > pr.right - pad) p.scrollLeft += (r.right - pr.right + pad);
      }
      p = p.parentElement;
    }
  },

  items(box) { return Array.from(box.children).filter(c => c.classList.contains('f')); },
  indexIn(box, el) { return this.items(box).indexOf(el); },

  move(dir) {
    const cur = this.cur;
    if (!cur || !document.body.contains(cur) || !this.visible(cur)) { this.focusFirst(); return true; }
    const box = cur.parentElement && cur.parentElement.matches('[data-list],[data-grid]') ? cur.parentElement : null;
    if (box) {
      const list = this.items(box);
      const i = list.indexOf(cur);
      let j = -1;
      if (box.hasAttribute('data-list')) {
        const horiz = box.dataset.list === 'h';
        if ((!horiz && dir === 'up') || (horiz && dir === 'left')) j = i - 1;
        if ((!horiz && dir === 'down') || (horiz && dir === 'right')) j = i + 1;
      } else {
        const cols = +box.dataset.grid || 1;
        if (dir === 'left' && i % cols > 0) j = i - 1;
        if (dir === 'right' && i % cols < cols - 1 && i + 1 < list.length) j = i + 1;
        if (dir === 'up' && i - cols >= 0) j = i - cols;
        if (dir === 'down') {
          if (i + cols < list.length) j = i + cols;
          else if (Math.floor(i / cols) < Math.floor((list.length - 1) / cols)) j = list.length - 1;   // son satır eksikse
        }
      }
      let l2 = list;
      if (j >= 0 && box._more && j >= list.length - (+box.dataset.grid || 1) * 3) { box._more(); l2 = this.items(box); }   // tembel yükleme
      if (j >= 0 && j < l2.length) { this.focus(l2[j]); return true; }
      if (box.dataset.trap === dir) return true;
    }
    const next = this.nearest(cur, dir);
    if (next) {
      const mem = next.closest('[data-mem]');
      const target = mem && mem._last && mem._last !== cur && document.body.contains(mem._last) && this.visible(mem._last) && !mem.contains(cur) ? mem._last : next;
      this.focus(target);
      return true;
    }
    return false;
  },

  nearest(cur, dir) {
    const r = cur.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let best = null, bestScore = Infinity;
    const all = this.scope().querySelectorAll('.f');
    for (const el of all) {
      if (el === cur || !this.visible(el)) continue;
      // aynı listedeki diğer öğeleri atla (liste içi gezinme yukarıda yapıldı)
      if (cur.parentElement === el.parentElement && cur.parentElement.matches('[data-list],[data-grid]')) continue;
      const e = el.getBoundingClientRect();
      if (!e.width && !e.height) continue;
      const ex = e.left + e.width / 2, ey = e.top + e.height / 2;
      let main, cross;
      if (dir === 'right') { if (e.left < r.right - 8 && ex <= cx + 4) continue; main = e.left - r.right; cross = Math.max(0, Math.max(e.top - r.bottom, r.top - e.bottom)); }
      else if (dir === 'left') { if (e.right > r.left + 8 && ex >= cx - 4) continue; main = r.left - e.right; cross = Math.max(0, Math.max(e.top - r.bottom, r.top - e.bottom)); }
      else if (dir === 'down') { if (e.top < r.bottom - 8 && ey <= cy + 4) continue; main = e.top - r.bottom; cross = Math.max(0, Math.max(e.left - r.right, r.left - e.right)); }
      else { if (e.bottom > r.top + 8 && ey >= cy - 4) continue; main = r.top - e.bottom; cross = Math.max(0, Math.max(e.left - r.right, r.left - e.right)); }
      // ekran dışındaki öğeler (kaydırma kutusunun dışında kalan) yalnızca başka seçenek yoksa
      const off = e.bottom < 0 || e.top > window.innerHeight || e.right < 0 || e.left > window.innerWidth ? 4000 : 0;
      const score = Math.max(0, main) + cross * 3 + off;
      if (score < bestScore) { bestScore = score; best = el; }
    }
    return best;
  },

  ok() {
    const el = this.cur;
    if (!el || !document.body.contains(el)) return false;
    if (el.tagName === 'INPUT') { el.focus(); return true; }
    if (el._onOk) { el._onOk(el); return true; }
    el.click();
    return true;
  },

  handle(e) {
    const k = e.keyCode;
    if (e.repeat && k >= 37 && k <= 40) {
      const now = Date.now();
      if (now - (this.lastRep || 0) < 70) { e.preventDefault(); return; }
      this.lastRep = now;
    }
    const t = this.top();
    // metin kutusu açıkken (ekran klavyesi) okları kutuya bırak
    const ae = document.activeElement;
    if (ae && ae.tagName === 'INPUT') {
      if (k === KEY.IME_DONE || k === KEY.ENTER) { ae.blur(); if (ae._onDone) ae._onDone(ae.value); e.preventDefault(); return; }
      if (k === KEY.IME_CANCEL || k === KEY.BACK || k === KEY.ESC) { ae.blur(); e.preventDefault(); return; }
      if (k === KEY.UP || k === KEY.DOWN) { ae.blur(); }
      else return;
    }
    if (t && t.onKey && t.onKey(k, e) === true) { e.preventDefault(); return; }
    if (this.cur && this.cur._onKey && this.cur._onKey(k, e) === true) { e.preventDefault(); return; }
    let done = false;
    if (k === KEY.LEFT) done = this.move('left');
    else if (k === KEY.RIGHT) done = this.move('right');
    else if (k === KEY.UP) done = this.move('up');
    else if (k === KEY.DOWN) done = this.move('down');
    else if (k === KEY.ENTER) done = this.ok();
    else if (k === KEY.BACK || k === KEY.ESC || (k === KEY.BACKSPACE && !(ae && ae.tagName === 'INPUT'))) {
      done = true;
      if (t && t.onBack) t.onBack(); else App.back();
    }
    if (done) e.preventDefault();
  }
};

/* Basit seçim penceresi: başlık + seçenekler (kumandayla) */
function choose(title, options, opt) {
  opt = opt || {};
  return new Promise(resolve => {
    const el = h('<div class="modal"><div class="sheet ' + (opt.wide ? 'wide' : '') + '"><h2>' + esc(title) + '</h2>' +
      (opt.sub ? '<p class="sub">' + esc(opt.sub) + '</p>' : '') + '<div class="opts vs" data-list data-mem></div></div></div>');
    const box = $('.opts', el);
    options.forEach((o, i) => {
      const b = h('<div class="opt f' + (o.selected ? ' selected' : '') + (o.disabled ? ' disabled' : '') + '">' +
        (o.icon ? icon(o.icon) : '') + '<span class="t">' + esc(o.label) + '</span>' + (o.hint ? '<span class="hint">' + esc(o.hint) + '</span>' : '') +
        (o.selected ? icon('check', 'chk') : '') + '</div>');
      b._onOk = () => close(o.value !== undefined ? o.value : i);
      box.appendChild(b);
    });
    document.body.appendChild(el);
    const layer = Nav.push({ el, onBack: () => close(undefined) });
    Nav.focusFirst(el);
    function close(v) { Nav.pop(layer); el.remove(); resolve(v); }
  });
}

function confirmBox(title, sub, yes, no) {
  return choose(title, [{ label: yes || 'Evet', value: true }, { label: no || 'Vazgeç', value: false }], { sub }).then(v => v === true);
}
