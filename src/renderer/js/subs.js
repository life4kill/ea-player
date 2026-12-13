'use strict';
/* Harici altyazı: çözümleme (SRT / VTT / ASS), ekranda gösterme, kaydırma (offset) ve
   filmin sesine göre otomatik senkron.

   Otomatik senkron nasıl çalışır:
   - Video sesi Web Audio ile dinlenir (konuşma bandı 300–3400 Hz), her 100 ms için ses enerjisi kaydedilir
     (kayıt videonun zamanına göre tutulur; ileri/geri sarma sorun değildir).
   - Altyazı satırlarının açık olduğu anlarla konuşma enerjisi arasındaki ilişki, -90..+90 sn kaydırma ve
     23.976↔25 fps hız farkları için hesaplanır; açık ara en iyi eşleşme bulunursa uygulanır.
   - Ses dinleme ek bağlantı açmaz (oynatıcının kendi sesini kullanır) — tek bağlantılı hesaplar için güvenli. */

const SubParse = {
  time(h, m, s, ms) { return (+h || 0) * 3600 + (+m) * 60 + (+s) + (+String(ms || 0).padEnd(3, '0').slice(0, 3)) / 1000; },
  clean(t) {
    return t.replace(/\{\\[^}]*\}/g, '')                        // {\an8} gibi ASS etiketleri
      .replace(/<(?!\/?(i|b|u)>)[^>]*>/gi, '')                   // i/b/u dışındaki etiketler
      .replace(/\\N/g, '\n').replace(/\\n/g, '\n').replace(/\\h/g, ' ')
      .replace(/[ \t]+\n/g, '\n').trim();
  },
  parse(text) {
    text = String(text || '').replace(/^﻿/, '').replace(/\r\n?/g, '\n');
    if (/^\s*\[Script Info\]/i.test(text) || /^Dialogue:/m.test(text)) return this.ass(text);
    const cues = [];
    const re = /(?:(\d{1,2}):)?(\d{1,2}):(\d{2})[,.](\d{1,3})\s*-->\s*(?:(\d{1,2}):)?(\d{1,2}):(\d{2})[,.](\d{1,3})[^\n]*\n([\s\S]*?)(?=\n\s*\n|\n*$)/g;
    let m;
    while ((m = re.exec(text))) {
      const s = this.time(m[1], m[2], m[3], m[4]), e = this.time(m[5], m[6], m[7], m[8]);
      const body = this.clean(m[9]);
      if (body && e > s) cues.push({ s, e, t: body, top: /\{\\an[789]\}/.test(m[9]) });
    }
    if (!cues.length) return this.microdvd(text);
    return this.finish(cues);
  },
  ass(text) {
    const cues = [];
    let fmt = ['layer', 'start', 'end', 'style', 'name', 'marginl', 'marginr', 'marginv', 'effect', 'text'];
    for (const line of text.split('\n')) {
      if (/^Format:/i.test(line) && /start/i.test(line)) fmt = line.slice(7).split(',').map(x => x.trim().toLowerCase());
      if (!/^Dialogue:/i.test(line)) continue;
      const parts = line.slice(9).split(',');
      const f = {}; fmt.forEach((k, i) => { f[k] = i === fmt.length - 1 ? parts.slice(i).join(',') : parts[i]; });
      const tm = x => { const r = /(\d+):(\d{2}):(\d{2})[.:](\d{1,3})/.exec(x || ''); return r ? this.time(r[1], r[2], r[3], r[4].length === 2 ? r[4] + '0' : r[4]) : NaN; };
      const s = tm(f.start), e = tm(f.end), t = this.clean(f.text || '');
      if (t && e > s) cues.push({ s, e, t, top: /\\an[789]/.test(f.text || '') });
    }
    return this.finish(cues);
  },
  microdvd(text, fps = 23.976) {      // {100}{200}Metin|ikinci satır
    const cues = [];
    for (const line of text.split('\n')) {
      const m = /^\{(\d+)\}\{(\d+)\}(.*)$/.exec(line.trim());
      if (m) cues.push({ s: m[1] / fps, e: m[2] / fps, t: this.clean(m[3].replace(/\|/g, '\n')) });
    }
    return this.finish(cues);
  },
  finish(cues) {
    cues.sort((a, b) => a.s - b.s);
    // reklam / imza satırlarını at (OpenSubtitles, "çeviri: ..." vb.)
    cues = cues.filter(c => !/opensubtitles|osdb\.link|www\.|altyazı(yı)?\s*(çeviren|hazırlayan)/i.test(c.t) || c.t.length > 120);
    for (let i = 0; i < cues.length; i++) {
      const c = cues[i], nx = cues[i + 1];
      // çok kısa satırlar okunacak kadar kalsın (en az 0,8 sn), art arda gelen satırlar arasında yanıp sönme olmasın
      if (c.e - c.s < 0.8) c.e = nx ? Math.max(c.e, Math.min(c.s + 0.8, nx.s)) : c.s + 0.8;
      if (nx && nx.s > c.e && nx.s - c.e < 0.3) c.e = nx.s;
      SubText.prepare(c);
    }
    return cues;
  }
};

/* Netflix tarzı yazım ve satır düzeni:
   - satır başına en fazla 42 karakter; uzun cümle iki dengeli satıra bölünür (noktalamadan bölmek tercih edilir, alt satır biraz uzun)
   - iki kişilik diyalog: her satır tireyle başlar, blok sola hizalı
   - tipografi: ... → …, "tırnak" → “tırnak”, kesme ’, noktalamadan önceki boşluklar silinir */
const SubText = {
  MAX: 42,
  vis(t) { return t.replace(/<\/?(i|b|u)>/gi, '').length; },
  typo(t) {
    return t
      .replace(/\.\s?\.\s?\./g, '…')
      .replace(/"([^"\n]*)"/g, '“$1”').replace(/"/g, '”')
      .replace(/([\p{L}\d])'([\p{L}])/gu, '$1’$2')
      .replace(/(^|[\s(“])'([^'\n]+)'/g, '$1‘$2’')
      .replace(/[ \t]+([,.!?;:])/g, '$1')
      .replace(/([,!?;:])(?=[\p{L}])/gu, '$1 ')
      .replace(/[ \t]{2,}/g, ' ');
  },
  balance(text) {
    const n = this.vis(text);
    if (n <= this.MAX) return [text];
    const parts = text.split(' ');
    if (parts.length < 2) return [text];
    const lines = n > this.MAX * 2 ? 3 : 2;
    if (lines === 3) {                                    // nadir: çok uzun satır, eşit üçe böl
      const out = []; let cur = ''; const target = n / 3;
      for (const w of parts) { if (cur && this.vis(cur) + 1 + this.vis(w) > target + 6 && out.length < 2) { out.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w; }
      out.push(cur); return out;
    }
    let best = null;
    for (let i = 1; i < parts.length; i++) {
      const a = parts.slice(0, i).join(' '), b = parts.slice(i).join(' ');
      const la = this.vis(a), lb = this.vis(b);
      let cost = Math.abs(la - lb);
      if (la > this.MAX || lb > this.MAX) cost += 100;
      if (/[,.;:!?…]$/.test(a)) cost -= 8;                 // noktalamadan sonra böl
      if (la > lb) cost += 2;                               // alt satır biraz uzun olsun (piramit)
      if (/^(ve|ile|ama|fakat|çünkü|ki|da|de|bir|bu|şu|o)$/i.test(parts[i - 1])) cost += 6;   // bağlaçla satır bitirme
      if (!best || cost < best.cost) best = { cost, a, b };
    }
    return [best.a, best.b];
  },
  /** işitme engelli notları: [MÜZİK], (GÜLER), AHMET: gibi konuşmacı etiketleri */
  stripHI(line) {
    return line
      .replace(/\[[^\]]*\]/g, '')
      .replace(/\(([^)a-zçğıöşü]*)\)/g, (m, x) => /[A-ZÇĞİÖŞÜ]{2}/.test(x) ? '' : m)
      .replace(/^(<i>)?\s*[A-ZÇĞİÖŞÜ][A-ZÇĞİÖŞÜ0-9 .'’-]{1,24}:\s*/, '$1')
      .replace(/^(<i>)?\s*[-–—]\s*(<\/i>)?$/, '')
      .trim();
  },
  prepare(c) {
    let lines = c.t.split('\n').map(l => l.trim()).filter(Boolean);
    if (App.settings.subHideHI !== false) {
      lines = lines.map(l => this.stripHI(l)).filter(l => l && !/^(<\/?i>|[-–—\s])*$/.test(l));
      if (!lines.length) { c.html = ''; return; }
    }
    const dash = /^[-–—]\s*/;
    const dialog = lines.length >= 2 && lines.filter(l => dash.test(l)).length >= 2 || (lines.length === 2 && dash.test(lines[1]));
    if (dialog) lines = lines.map(l => this.typo(l.replace(dash, '-')));
    else lines = this.balance(this.typo(lines.join(' ')));
    const html = lines.map(l => esc(l).replace(/&lt;(\/?)(i|b|u)&gt;/gi, '<$1$2>')).join('<br>');
    c.html = `<div class="sub-cue${dialog ? ' dlg' : ''}">${html}</div>`;
    c.lines = lines.length;
  }
};

const Subs = {
  cues: [], offset: 0, manual: 0, scale: 1, label: '', source: null, active: false,
  results: [], resultsFor: '', searching: false, loadingId: '',
  raf: 0, lastIdx: -2,

  init(player) {
    this.player = player;
    this.video = player.video;
    this.box = h('<div class="p-subs"><div class="p-subs-in"></div></div>');
    this.video.insertAdjacentElement('afterend', this.box);
    this.inner = $('.p-subs-in', this.box);
    this.topBox = h('<div class="p-subs p-subs-top"><div class="p-subs-in"></div></div>');
    this.box.insertAdjacentElement('afterend', this.topBox);
    this.topInner = $('.p-subs-in', this.topBox);
    this.applySize();
    let frame = 0;
    const tick = () => { this.raf = requestAnimationFrame(tick); if (this.active && (frame++ % 15 === 0 || this.layoutKey === '')) this.layout(); this.render(); };
    tick();
    // altyazı dosyasını oynatıcının üzerine sürükle-bırak
    player.el.addEventListener('dragover', e => { if (this.player.src && e.dataTransfer && [...e.dataTransfer.items].some(i => i.kind === 'file')) e.preventDefault(); });
    player.el.addEventListener('drop', async e => {
      const f = e.dataTransfer && e.dataTransfer.files[0];
      if (!f || !this.player.src || !/\.(srt|vtt|ass|ssa|sub|txt)$/i.test(f.name)) return;
      e.preventDefault(); e.stopPropagation();
      try { const r = await api.subs.readFile(api.filePath(f)); this.loadText(r.text, r.name, { type: 'file', name: r.name }); }
      catch (err) { toast(err.message, 'err'); }
    });
  },

  applySize() {
    const map = { s: 0.8, m: 1, l: 1.2, xl: 1.45 };
    this.sizeScale = map[App.settings.subSize] || 1;
    this.box.dataset.style = this.topBox.dataset.style = App.settings.subStyle || 'netflix';
    this.layoutKey = '';
  },

  /** ayar değişince (işitme engelli notları) satırları yeniden hazırla */
  reprepare() { this.cues.forEach(c => SubText.prepare(c)); this.lastIdx = -2; },

  /** altyazıyı pencereye değil görüntünün kendisine göre yerleştir (siyah bantlara taşmaz, boyut görüntü yüksekliğine oranlı) */
  layout() {
    const p = this.player, v = this.video;
    const pr = p.el.getBoundingClientRect(), er = v.getBoundingClientRect();
    if (!pr.width || !er.width) return;
    let w = er.width, hh = er.height, x = er.left, y = er.top;
    const ar = p.el.classList.contains('ar-169') ? 16 / 9 : p.el.classList.contains('ar-43') ? 4 / 3 : (v.videoWidth && v.videoHeight ? v.videoWidth / v.videoHeight : 16 / 9);
    if (!p.el.classList.contains('ar-cover') && !p.el.classList.contains('ar-fill')) {
      if (w / hh > ar) { const nw = hh * ar; x += (w - nw) / 2; w = nw; } else { const nh = w / ar; y += (hh - nh) / 2; hh = nh; }
    } else { x = Math.max(x, pr.left); y = Math.max(y, pr.top); w = Math.min(w, pr.width); hh = Math.min(hh, pr.height); }
    const controls = !p.el.classList.contains('idle') || v.paused;
    const docked = p.mode !== 'full';
    // Netflix ölçüleri: yazı görüntü yüksekliğinin ~%4,6'sı, alt boşluk ~%9
    let bottom = (pr.bottom - (y + hh)) + hh * 0.09;
    if (controls) bottom = Math.max(bottom, docked ? 58 : 128);
    let top = (y - pr.top) + hh * 0.06;
    if (controls) top = Math.max(top, docked ? 12 : 96);
    const font = Math.max(docked ? 12 : 16, hh * 0.046 * this.sizeScale);
    const key = [x, w, bottom, top, font].map(n => Math.round(n)).join(',');
    if (key === this.layoutKey) return;
    this.layoutKey = key;
    Object.assign(this.box.style, { left: (x - pr.left) + 'px', width: w + 'px', bottom: bottom + 'px', fontSize: font + 'px' });
    Object.assign(this.topBox.style, { left: (x - pr.left) + 'px', width: w + 'px', top: top + 'px', fontSize: font + 'px' });
  },

  // --------------------------------------------------------------- lifecycle
  /** yeni içerik açıldığında çağrılır */
  start(src) {
    this.clear();
    this.results = []; this.resultsFor = ''; this.error = '';
    AudioSync.reset();
    if (!src || (src.kind !== 'movie' && src.kind !== 'episode')) return;
    const pref = this.pref(src);
    if (pref.off) return;                                     // kullanıcı bu içerikte altyazıyı kapattı
    this.manual = pref.manual || 0;
    if (pref.file) return;                                    // yerel dosyaydı: tekrar seçilmesi gerekir
    if (!App.settings.subAuto || !App.settings.osApiKey) return;
    // ses Türkçe (dublaj) çalıyorsa altyazı indirilir ama gösterilmez: audioCheck() karar verir
    this.auto(src, pref).catch(e => { this.error = e.message; if (e.code !== 'NOKEY') this.player.osd(icon('alert') + esc(e.message), 3500); });
  },

  stop() { this.clear(); AudioSync.reset(); },

  /** ses dili belli olunca: Türkçe dublaj çalıyorsa otomatik açılan altyazıyı gizle, orijinal dile geçildiyse göster */
  audioCheck(userSwitched) {
    const src = this.player.src;
    if (!src || (src.kind !== 'movie' && src.kind !== 'episode')) return;
    const hide = !!App.settings.subSkipDubbed && this.player.audioIsTurkish();
    if (hide === this.dubHidden) return;
    this.dubHidden = hide;
    if (!this.cues.length || this.pref(src).off) return;
    if (hide && this.autoOn) { this.active = false; this.lastIdx = 0; }
    else if (!hide && this.autoOn) { this.active = true; this.lastIdx = -2; if (userSwitched) this.player.osd(icon('subtitles') + 'Türkçe altyazı açıldı', 1500); }
  },

  clear() {
    this.cues = []; this.active = false; this.label = ''; this.source = null; this.autoOn = false; this.dubHidden = false;
    this.offset = 0; this.manual = 0; this.scale = 1; this.lastIdx = -2;
    if (this.inner) { this.inner.innerHTML = ''; this.topInner.innerHTML = ''; }
  },

  srcKey(src) { return src && (src.key || src.watchKey) || ''; },
  pref(src) { try { return JSON.parse(localStorage.getItem('sub:' + this.srcKey(src)) || '{}'); } catch { return {}; } },
  savePref(patch) {
    const src = this.player.src; if (!src) return;
    const p = { ...this.pref(src), ...patch };
    localStorage.setItem('sub:' + this.srcKey(src), JSON.stringify(p));
  },

  searchReq(src) {
    const it = src.item || {};
    if (src.kind === 'episode') {
      const r = src.resume || {};
      return { kind: 'episode', seriesTitle: it.name || src.title, seriesTmdbId: (src.xt && src.xt.tmdbId) || it.tmdb || '', season: r.season, episode: r.episode };
    }
    return { kind: 'movie', title: it.name || src.title, year: it.year || '', tmdbId: it.tmdb || '' };
  },

  async search(src) {
    const key = this.srcKey(src);
    if (this.resultsFor === key && this.results.length) return this.results;
    this.searching = true;
    try {
      const r = await api.subs.search(this.searchReq(src));
      if (this.player.src !== src) return [];
      this.results = r; this.resultsFor = key;
      return r;
    } finally { this.searching = false; }
  },

  async auto(src, pref) {
    const list = await this.search(src);
    if (this.player.src !== src) return;
    if (!list.length) { this.player.osd(icon('subtitles') + 'Türkçe altyazı bulunamadı', 2500); return; }
    const pick = (pref.fileId && list.find(x => String(x.fileId) === String(pref.fileId))) || list[0];
    await this.useResult(pick, { quiet: this.dubHidden, auto: true });
  },

  async useResult(r, { quiet, auto } = {}) {
    const src = this.player.src;
    if (!src) return;
    this.loadingId = String(r.fileId);
    try {
      const d = await api.subs.download(r.fileId);
      if (this.player.src !== src) return;
      this.loadText(d.text, r.release || r.fileName || 'Altyazı', { type: 'online', fileId: r.fileId }, { keepManual: true });
      this.autoOn = !!auto;
      if (auto && this.dubHidden) { this.active = false; return; }      // Türkçe dublaj çalıyor: hazırda beklet
      if (!quiet) this.player.osd(icon('subtitles') + 'Türkçe altyazı açıldı', 1800);
      if (d.remaining !== undefined && d.remaining <= 2) toast(`OpenSubtitles: bugün ${d.remaining} altyazı indirme hakkınız kaldı`, 'info', 5000);
    } catch (e) {
      toast(e.message, 'err', 6000);
    } finally { this.loadingId = ''; }
  },

  loadText(text, label, source, { keepManual } = {}) {
    const cues = SubParse.parse(text);
    if (!cues.length) { toast('Altyazı dosyası okunamadı', 'err'); return false; }
    if (!keepManual) this.manual = 0;
    this.cues = cues; this.label = label; this.source = source; this.active = true;
    this.offset = 0; this.scale = 1; this.lastIdx = -2;
    this.savePref(source.type === 'online' ? { fileId: source.fileId, file: '', off: false, manual: this.manual } : { file: source.name, fileId: '', off: false, manual: this.manual });
    // bu altyazı için daha önce bulunan senkron varsa hemen uygula
    const fit = (this.pref(this.player.src).fits || {})[this.sourceId()];
    if (fit) { this.offset = fit.offset; this.scale = fit.scale; }
    if (App.settings.subSync) AudioSync.begin(this);
    // embedded / HLS altyazılarını kapat (iki altyazı üst üste binmesin)
    this.player.disableNativeSubs();
    return true;
  },

  sourceId() { return this.source ? (this.source.type + ':' + (this.source.fileId || this.source.name)) : ''; },

  turnOff() {
    this.autoOn = false;
    this.active = false; this.inner.innerHTML = ''; this.topInner.innerHTML = ''; this.lastIdx = -2;
    this.savePref({ off: true });
  },
  turnOn() {
    if (!this.cues.length) return false;
    this.autoOn = false;
    this.active = true; this.lastIdx = -2; this.savePref({ off: false });
    return true;
  },

  nudge(delta) {
    if (!this.cues.length) return;
    this.manual = Math.round((this.manual + delta) * 100) / 100;
    this.savePref({ manual: this.manual });
    this.player.osd(icon('subtitles') + `Altyazı gecikmesi: ${this.manual > 0 ? '+' : ''}${this.manual.toFixed(2).replace(/0$/, '')} sn`, 1200);
    this.lastIdx = -2;
  },

  /** otomatik senkron sonucu */
  applyFit(fit) {
    const changed = Math.abs(fit.offset - this.offset) > 0.15 || fit.scale !== this.scale;
    this.offset = fit.offset; this.scale = fit.scale; this.lastIdx = -2;
    const fits = { ...(this.pref(this.player.src).fits || {}), [this.sourceId()]: { offset: fit.offset, scale: fit.scale } };
    this.savePref({ fits });
    if (changed) this.player.osd(icon('subtitles') + `Altyazı sese göre senkronlandı (${fit.offset >= 0 ? '+' : ''}${fit.offset.toFixed(1)} sn${fit.scale !== 1 ? ', fps düzeltildi' : ''})`, 2600);
  },

  /** video zamanı -> altyazı zamanı */
  subTime(t) { return (t - this.offset - this.manual) / this.scale; },

  render() {
    if (!this.active || !this.cues.length || !this.player.src) { if (this.lastIdx !== -2 && this.inner) { this.inner.innerHTML = ''; this.topInner.innerHTML = ''; this.lastIdx = -2; } return; }
    const st = this.subTime(this.video.currentTime);
    const c = this.cues;
    let lo = 0, hi = c.length - 1, idx = -1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (c[mid].s <= st) { idx = mid; lo = mid + 1; } else hi = mid - 1; }
    // üst üste binen satırlar: başlayıp henüz bitmemiş tüm satırları göster
    const on = [];
    for (let i = idx; i >= 0 && i > idx - 4; i--) if (c[i].e > st && c[i].html) on.unshift(i);
    const sig = on.join(',') || -1;
    if (sig === this.lastIdx) return;
    this.lastIdx = sig;
    this.inner.innerHTML = on.filter(i => !c[i].top).map(i => c[i].html).join('');
    this.topInner.innerHTML = on.filter(i => c[i].top).map(i => c[i].html).join('');
  }
};

/* -------------------------------------------------------------------- otomatik senkron */
const AudioSync = {
  ctx: null, node: null, energy: null, count: null, subs: null,
  timer: 0, lastFitN: 0, stableHits: 0, best: null, blocked: false,
  STEP: 0.1,               // 100 ms çözünürlük
  MAXOFF: 90,              // ±90 sn ara

  reset() {
    clearInterval(this.timer); this.timer = 0;
    this.energy = new Map(); this.lastFitN = 0; this.stableHits = 0; this.best = null; this.cand = null; this.subs = null;
  },

  ensureGraph(video) {
    if (this.ctx || this.blocked) return !!this.ctx;
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const src = ctx.createMediaElementSource(video);
      src.connect(ctx.destination);                      // kullanıcı sesi duymaya devam etsin
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 300;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3400;
      const proc = ctx.createScriptProcessor(2048, 1, 1);
      const mute = ctx.createGain(); mute.gain.value = 0;
      src.connect(hp); hp.connect(lp); lp.connect(proc); proc.connect(mute); mute.connect(ctx.destination);
      proc.onaudioprocess = e => this.onAudio(e.inputBuffer.getChannelData(0), video);
      this.ctx = ctx; this.node = proc;
      Player.webAudio = true;
      return true;
    } catch (e) {
      this.blocked = true;
      api.log('warn', 'subs', 'audio sync unavailable', e.message);
      return false;
    }
  },

  onAudio(buf, video) {
    if (!this.subs || video.paused || video.seeking || video.muted || video.volume < 0.02 || video.readyState < 3) return;
    let sum = 0;
    for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
    const rms = Math.sqrt(sum / buf.length) / Math.max(0.05, video.volume);
    const dur = buf.length / this.ctx.sampleRate;
    const t = video.currentTime - dur / 2;
    const k = Math.round(t / this.STEP);
    if (k < 0) return;
    const prev = this.energy.get(k);
    this.energy.set(k, prev === undefined ? rms : Math.max(prev, rms));
  },

  begin(subs) {
    if (Player.src && Player.src.kind !== 'movie' && Player.src.kind !== 'episode') return;
    if (!this.ensureGraph(subs.video)) return;
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    this.subs = subs;
    this.lastFitN = 0; this.stableHits = 0; this.best = null; this.cand = null;
    clearInterval(this.timer);
    this.timer = setInterval(() => this.maybeFit(), 5000);
    setTimeout(() => this.maybeFit(), 1500);           // önceki dinlemeden yeterli ses varsa hemen dene
  },

  maybeFit() {
    const s = this.subs;
    if (!s || !s.active || !s.cues.length || !App.settings.subSync) return;
    const n = this.energy.size;                        // 100 ms'lik dilim sayısı
    if (n < 600) return;                               // en az ~60 sn ses
    if (this.stableHits >= 3 && n < this.lastFitN * 1.5) return;   // senkron oturdu: seyrek kontrol
    if (n - this.lastFitN < 300) return;               // her 30 sn yeni seste bir dene
    this.lastFitN = n;
    const fit = this.fit(s.cues);
    if (!fit) return;
    api.log('info', 'subs', 'sync fit', { offset: +fit.offset.toFixed(2), scale: fit.scale, z: +fit.z.toFixed(1), r: +fit.r.toFixed(3), samples: n });
    if (fit.z < 5 || fit.r < 0.08) { this.cand = null; return; }   // emin değil: dokunma
    // çok belirgin eşleşme hemen; orta güvenli eşleşme ancak iki ölçüm üst üste aynı sonucu verirse uygulanır
    const agrees = c => c && Math.abs(c.offset - fit.offset) < 0.35 && c.scale === fit.scale;
    const ok = fit.z >= 7 || agrees(this.cand) || agrees(this.best);
    this.cand = fit;
    if (!ok) return;
    if (agrees(this.best)) this.stableHits++; else this.stableHits = 1;
    this.best = fit;
    s.applyFit(fit);
  },

  /** konuşma enerjisi ile altyazı açık/kapalı dizisi arasındaki en iyi kaydırmayı bul.
      Önce 0.5 sn adımla kaba arama (tüm hız oranları), sonra en iyi adayların çevresinde 0.1 sn ile ince arama. */
  fit(cues) {
    const STEP = this.STEP;
    let keys = [...this.energy.keys()].sort((a, b) => a - b);
    if (keys.length > 6000) { const k2 = []; const st = keys.length / 6000; for (let i = 0; i < 6000; i++) k2.push(keys[Math.floor(i * st)]); keys = k2; }
    // log enerji, aşırı uçları kırp, z-skor
    let vals = keys.map(k => Math.log(1e-4 + this.energy.get(k)));
    const sorted = [...vals].sort((a, b) => a - b);
    const lo = sorted[Math.floor(sorted.length * 0.05)], hi = sorted[Math.floor(sorted.length * 0.98)];
    vals = vals.map(v => Math.min(hi, Math.max(lo, v)));
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    const sd = Math.sqrt(vals.reduce((a, b) => a + (b - mean) * (b - mean), 0) / vals.length) || 1;
    const z = Float32Array.from(vals, v => (v - mean) / sd);
    const t = Float64Array.from(keys, k => k * STEP);
    // altyazı "açık" ızgarası (altyazı zamanında, 100 ms)
    const end = cues[cues.length - 1].e + 1;
    const grid = new Uint8Array(Math.ceil(end / STEP) + 2);
    for (const c of cues) for (let i = Math.max(0, Math.floor(c.s / STEP)); i < Math.ceil(c.e / STEP); i++) grid[i] = 1;
    // point-biserial korelasyon: altyazı açıkken ortalama enerji - kapalıyken ortalama enerji
    const corr = (off, scale) => {
      let s1 = 0, n1 = 0, s0 = 0, n0 = 0;
      const inv = 1 / (scale * STEP);
      for (let i = 0; i < z.length; i++) {
        const g = Math.floor((t[i] - off) * inv);
        if (g < 0 || g >= grid.length) continue;
        if (grid[g]) { s1 += z[i]; n1++; } else { s0 += z[i]; n0++; }
      }
      if (n1 < 50 || n0 < 50) return -1;
      const p = n1 / (n1 + n0);
      return (s1 / n1 - s0 / n0) * Math.sqrt(p * (1 - p));
    };
    const scales = [1, 25 / 23.976, 23.976 / 25, 25 / 24, 24 / 25];
    const coarse = [];
    for (const scale of scales) for (let off = -this.MAXOFF; off <= this.MAXOFF + 1e-9; off += 0.5) {
      const r = corr(off, scale);
      if (r > -1) coarse.push({ r, off, scale });
    }
    if (coarse.length < 20) return null;
    const m = coarse.reduce((a, b) => a + b.r, 0) / coarse.length;
    const sdev = Math.sqrt(coarse.reduce((a, b) => a + (b.r - m) * (b.r - m), 0) / coarse.length) || 1;
    coarse.sort((a, b) => b.r - a.r);
    let best = null;
    for (const c of coarse.slice(0, 4)) for (let d = -0.6; d <= 0.6 + 1e-9; d += STEP) {
      const off = c.off + d, r = corr(off, c.scale);
      if (!best || r > best.r) best = { r, offset: Math.round(off * 100) / 100, scale: c.scale };
    }
    best.z = (best.r - m) / sdev;
    return best;
  }
};

window.Subs = Subs;
window.SubParse = SubParse;
window.AudioSync = AudioSync;
