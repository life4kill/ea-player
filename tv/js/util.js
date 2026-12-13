'use strict';
/* EA Player TV — ortak yardımcılar */
const ICONS = {
  eyeOff: '<path d="M10.7 5.1A10.6 10.6 0 0 1 12 5c7 0 10 7 10 7a13 13 0 0 1-1.7 2.7M6.6 6.6A13.5 13.5 0 0 0 2 12s3 7 10 7a9.7 9.7 0 0 0 5.4-1.6M2 2l20 20M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  tv: '<rect x="2.5" y="6" width="19" height="13" rx="2.5"/><path d="m8 2 4 4 4-4"/>',
  film: '<rect x="3" y="3" width="18" height="18" rx="2.5"/><path d="M7 3v18M17 3v18M3 8h4M3 12h18M3 16h4M17 8h4M17 16h4"/>',
  series: '<rect x="3" y="7" width="18" height="13" rx="2.5"/><path d="M7 3h10M5 5h14"/><path d="m10 11 5 2.5-5 2.5z"/>',
  heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8z"/>',
  heartFill: '<path fill="currentColor" d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  settings: '<path d="M12.2 2h-.4a2 2 0 0 0-2 2v.2a2 2 0 0 1-1 1.7l-.4.3a2 2 0 0 1-2 0l-.2-.1a2 2 0 0 0-2.7.7l-.2.4a2 2 0 0 0 .7 2.7l.2.1a2 2 0 0 1 1 1.7v.6a2 2 0 0 1-1 1.7l-.2.1a2 2 0 0 0-.7 2.7l.2.4a2 2 0 0 0 2.7.7l.2-.1a2 2 0 0 1 2 0l.4.3a2 2 0 0 1 1 1.7v.2a2 2 0 0 0 2 2h.4a2 2 0 0 0 2-2v-.2a2 2 0 0 1 1-1.7l.4-.3a2 2 0 0 1 2 0l.2.1a2 2 0 0 0 2.7-.7l.2-.4a2 2 0 0 0-.7-2.7l-.2-.1a2 2 0 0 1-1-1.7v-.6a2 2 0 0 1 1-1.7l.2-.1a2 2 0 0 0 .7-2.7l-.2-.4a2 2 0 0 0-2.7-.7l-.2.1a2 2 0 0 1-2 0l-.4-.3a2 2 0 0 1-1-1.7V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  play: '<path fill="currentColor" d="M7 4.5v15a1 1 0 0 0 1.5.9l12-7.5a1 1 0 0 0 0-1.8l-12-7.5A1 1 0 0 0 7 4.5z" stroke="none"/>',
  pause: '<rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/>',
  refresh: '<path d="M21 12a9 9 0 0 1-15.5 6.3L3 16M3 12a9 9 0 0 1 15.5-6.3L21 8"/><path d="M21 3v5h-5M3 21v-5h5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
  edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  chevLeft: '<path d="m15 18-6-6 6-6"/>',
  chevRight: '<path d="m9 18 6-6-6-6"/>',
  chevDown: '<path d="m6 9 6 6 6-6"/>',
  chevUp: '<path d="m18 15-6-6-6 6"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  star: '<path fill="currentColor" stroke="none" d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  skipFwd: '<path d="m5 4 10 8-10 8z" fill="currentColor"/><path d="M19 5v14"/>',
  back10: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><text x="12" y="15.5" font-size="7.5" text-anchor="middle" fill="currentColor" stroke="none" font-weight="700" font-family="Segoe UI">10</text>',
  fwd10: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/><text x="12" y="15.5" font-size="7.5" text-anchor="middle" fill="currentColor" stroke="none" font-weight="700" font-family="Segoe UI">10</text>',
  subtitles: '<rect x="2" y="5" width="20" height="14" rx="2.5"/><path d="M6 13h4M14 13h4M6 16h8M16 16h2"/>',
  audio: '<path d="M2 10v3M6 6v11M10 3v18M14 8v7M18 5v13M22 10v3"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  checkCircle: '<circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.5 2.5 5-5"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  server: '<rect x="3" y="3" width="18" height="8" rx="2"/><rect x="3" y="13" width="18" height="8" rx="2"/><path d="M7 7h.01M7 17h.01"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l4 2"/>',
  rewind: '<path d="M11 19 2 12l9-7zM22 19l-9-7 9-7z" fill="currentColor"/>',
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
  signal: '<path d="M2 20h.01M7 20v-4M12 20v-8M17 20V8M22 4v16"/>',
  logo: '<path fill="currentColor" stroke="none" d="M7 4.5v15a1 1 0 0 0 1.5.9l12-7.5a1 1 0 0 0 0-1.8l-12-7.5A1 1 0 0 0 7 4.5z"/>'
};

function icon(name, cls) {
  return '<svg class="ic ' + (cls || '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + (ICONS[name] || '') + '</svg>';
}
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function h(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
const $ = (sel, root) => (root || document).querySelector(sel);
const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
function debounce(fn, ms) { let t; return function (...a) { clearTimeout(t); t = setTimeout(() => fn.apply(this, a), ms); }; }
const sleep = ms => new Promise(r => setTimeout(r, ms));

function fmtTime(sec) {
  if (!isFinite(sec) || sec < 0) sec = 0;
  sec = Math.floor(sec);
  const hh = Math.floor(sec / 3600), mm = Math.floor((sec % 3600) / 60), ss = sec % 60;
  return (hh ? hh + ':' + String(mm).padStart(2, '0') : mm) + ':' + String(ss).padStart(2, '0');
}
function fmtClock(ts) { const d = new Date(ts); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
function fmtNum(n) { return Number(n || 0).toLocaleString('tr-TR'); }
function initials(name) {
  const s = String(name || '').replace(/^[^\p{L}\p{N}]+/u, '').replace(/^\s*[A-Z]{2,3}\s*[:|]\s*/, '');
  const p = s.split(/[\s\-_]+/).filter(Boolean);
  return ((p[0] || '?')[0] + (p[1] ? p[1][0] : (p[0] || '')[1] || '')).toUpperCase();
}
function norm(s) {
  return String(s || '').normalize('NFKC').toLocaleLowerCase('tr-TR')
    .replace(/[ıİ]/g, 'i').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's').replace(/ö/g, 'o').replace(/ç/g, 'c')
    .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
}
function matchQ(text, q) { if (!q) return true; for (const w of q.split(' ')) if (w && !text.includes(w)) return false; return true; }
function b64(s) {
  if (!s) return '';
  try { const bin = atob(s); const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i); return new TextDecoder('utf-8').decode(bytes); }
  catch (e) { return s; }
}

/* HTTP: Tizen paketli uygulamada (config.xml access origin="*") farklı sunuculara istek serbest. */
async function http(url, opt) {
  opt = opt || {};
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), opt.timeout || 30000);
  try {
    const res = await fetch(url, { method: opt.method || 'GET', headers: opt.headers || {}, body: opt.body, signal: ctrl.signal, cache: 'no-store' });
    if (opt.raw) return res;
    const text = await res.text();
    if (!res.ok) { const e = new Error('HTTP ' + res.status); e.status = res.status; e.body = text; throw e; }
    if (opt.text) return text;
    try { return JSON.parse(text); } catch (e) { const er = new Error('Sunucudan geçersiz yanıt geldi'); er.body = text; throw er; }
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('Sunucu yanıt vermedi (zaman aşımı)');
    if (e instanceof TypeError) throw new Error('Sunucuya bağlanılamadı. İnternet bağlantısını kontrol edin.');
    throw e;
  } finally { clearTimeout(t); }
}

/* Kalıcı kayıt (TV'nin yerel depolaması) */
/* kalıcı ayar deposu; okunan değerler bellekte tutulur (binlerce satırlık listede her satır için JSON çözülmesin) */
const DB = {
  mem: {},
  load(k) {
    if (!(k in this.mem)) { try { const v = localStorage.getItem('ea:' + k); this.mem[k] = v == null ? undefined : JSON.parse(v); } catch (e) { this.mem[k] = undefined; } }
    return this.mem[k];
  },
  /* kopya döner: çağıran değiştirse de depo bozulmaz */
  get(k, def) { const v = this.load(k); if (v === undefined) return def; return v !== null && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v; },
  /* yalnızca okumak için (kopyasız, hızlı): dönen nesne DEĞİŞTİRİLMEMELİ */
  peek(k, def) { const v = this.load(k); return v === undefined ? def : v; },
  set(k, v) { this.mem[k] = v === undefined ? undefined : JSON.parse(JSON.stringify(v)); try { localStorage.setItem('ea:' + k, JSON.stringify(v)); } catch (e) { console.warn('store', k, e); } },
  del(k) { delete this.mem[k]; localStorage.removeItem('ea:' + k); }
};

/* Kısa bildirim */
function toast(msg, type, ms) {
  const ic = type === 'ok' ? 'checkCircle' : type === 'err' ? 'alert' : 'info';
  const el = h('<div class="toast ' + (type || 'info') + '">' + icon(ic) + '<span>' + esc(msg) + '</span></div>');
  $('#toasts').appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 350); }, ms || 3500);
}

/* Afiş/logo: yüklenemezse baş harfli yedek kutu */
function img(url, alt, cls) {
  const ph = '<div class="ph ' + (cls || '') + '">' + esc(initials(alt)) + '</div>';
  if (!url) return ph;
  return '<img class="' + (cls || '') + '" src="' + esc(url) + '" alt="" loading="lazy" decoding="async" data-ph="' + esc(initials(alt)) + '">';
}
document.addEventListener('error', e => {
  const t = e.target;
  if (t && t.tagName === 'IMG' && t.dataset.ph !== undefined) { const d = document.createElement('div'); d.className = 'ph ' + t.className; d.textContent = t.dataset.ph; t.replaceWith(d); }
}, true);

/* "EA" logo: ince, eşit kalınlıkta düz çizgilerden geometrik harfler (sade, modern).
   anim=true → açılış: çizgiler sırayla kalemle çiziliyormuş gibi belirir (yalnızca çizgi uzunluğu oynar, TV'yi yormaz). */
const SIG_LINES = ['M22 14V106', 'M22 14H84', 'M22 60H74', 'M22 106H84', 'M112 106L147 14L182 106', 'M125 72H169'];
function sigSvg(cls, anim) {
  return '<svg class="sig ' + (cls || '') + (anim ? ' anim' : '') + '" viewBox="10 4 184 112" fill="none" stroke="#e8d2a2" stroke-width="7" stroke-linecap="square" stroke-linejoin="miter">' +
    SIG_LINES.map((d, i) => '<path pathLength="1" class="l' + i + '" d="' + d + '"/>').join('') + '</svg>';
}

/* kategori adlarını sadeleştir: baştaki süs işaretleri (⊸ • | ★ - ...) atılır, TAMAMEN BÜYÜK harfle yazılmış adlar
   düzgün yazıma çevrilir ("ULUSAL SPOR (MAÇ SAATLERİNDE)" → "Ulusal Spor (Maç Saatlerinde)"); 4K, UHD, TR gibi kısaltmalar korunur */
const CAT_KEEP = /^(TV|HD|FHD|UHD|SD|4K|8K|HDR|TR|DE|UK|US|USA|EN|FR|NL|AL|AZ|BBC|CNN|UEFA|NBA|NFL|UFC|F1|VIP|VOD|PPV|RAW|FPS|DAZN|EPL|XXX|ESPN|HBO|TRT|ATV|NTV|TLC|MTV|DMAX|BEIN)$/i;
function catName(n) {
  let s = String(n || '').replace(/^[^\p{L}\p{N}(]+/u, '').replace(/\s+/g, ' ').trim();
  const letters = s.replace(/[^\p{L}]/gu, '');
  if (letters && letters === letters.toLocaleUpperCase('tr') && letters.length > 3)
    s = s.split(' ').map(w => { const core = w.replace(/[^\p{L}\p{N}]/gu, ''); if (CAT_KEEP.test(core) || /\d/.test(core)) return w; { const L = /[İŞĞÜÖÇ]/.test(w) ? 'tr' : 'en'; return w.toLocaleLowerCase(L).replace(/(^|[(\-/])(\p{L})/gu, (m, p1, c) => p1 + c.toLocaleUpperCase(L)); } }).join(' ');
  return s || String(n || '');
}
