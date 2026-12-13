'use strict';
/* Virtualized list & grid for very large playlists (100k+ items) */
class VirtualList {
  constructor(scroller, { rowHeight, render, overscan = 6, padTop = 0, padBottom = 16 }) {
    this.sc = scroller;
    this.rowHeight = rowHeight;
    this.render = render;
    this.overscan = overscan;
    this.padTop = padTop;
    this.padBottom = padBottom;
    this.count = 0;
    this.nodes = new Map();
    this.sizer = document.createElement('div');
    this.sizer.className = 'vlist-sizer';
    this.sc.appendChild(this.sizer);
    this._raf = 0;
    this._onScroll = () => { if (!this._raf) this._raf = requestAnimationFrame(() => { this._raf = 0; this.update(); }); };
    this.sc.addEventListener('scroll', this._onScroll, { passive: true });
    this._ro = new ResizeObserver(() => this._onScroll());
    this._ro.observe(this.sc);
  }
  setCount(n, keepScroll = false) {
    this.count = n;
    this.sizer.style.height = (this.padTop + n * this.rowHeight + this.padBottom) + 'px';
    if (!keepScroll) this.sc.scrollTop = 0;
    this.refresh();
  }
  setRowHeight(rh) { this.rowHeight = rh; this.setCount(this.count, true); }
  refresh() { this.nodes.forEach(n => n.remove()); this.nodes.clear(); this.update(); }
  update() {
    const top = this.sc.scrollTop - this.padTop, hgt = this.sc.clientHeight;
    const start = Math.max(0, Math.floor(top / this.rowHeight) - this.overscan);
    const end = Math.min(this.count, Math.ceil((top + hgt) / this.rowHeight) + this.overscan);
    for (const [i, n] of this.nodes) if (i < start || i >= end) { n.remove(); this.nodes.delete(i); }
    for (let i = start; i < end; i++) {
      if (this.nodes.has(i)) continue;
      const el = this.render(i);
      if (!el) continue;
      el.classList.add('vrow');
      el.style.top = (this.padTop + i * this.rowHeight) + 'px';
      el.style.height = this.rowHeight + 'px';
      el.dataset.index = i;
      this.sizer.appendChild(el);
      this.nodes.set(i, el);
    }
    if (this.onRange) this.onRange(start, end);
  }
  rerender(i) {
    const n = this.nodes.get(i);
    if (!n) return;
    const el = this.render(i);
    el.classList.add('vrow');
    el.style.top = n.style.top; el.style.height = n.style.height; el.dataset.index = i;
    n.replaceWith(el);
    this.nodes.set(i, el);
  }
  scrollToIndex(i, center = true) {
    const y = this.padTop + i * this.rowHeight;
    if (center) this.sc.scrollTop = y - this.sc.clientHeight / 2 + this.rowHeight / 2;
    else if (y < this.sc.scrollTop) this.sc.scrollTop = y;
    else if (y + this.rowHeight > this.sc.scrollTop + this.sc.clientHeight) this.sc.scrollTop = y + this.rowHeight - this.sc.clientHeight;
  }
  visibleRange() { return [...this.nodes.keys()]; }
  destroy() { this.sc.removeEventListener('scroll', this._onScroll); this._ro.disconnect(); cancelAnimationFrame(this._raf); this.sizer.remove(); }
}

class VirtualGrid {
  constructor(scroller, { minWidth = 165, gap = 18, pad = 24, caption = 72, ratio = 1.5, renderCard }) {
    this.sc = scroller;
    Object.assign(this, { minWidth, gap, pad, caption, ratio, renderCard });
    this.items = [];
    this.cols = 1;
    this.list = new VirtualList(scroller, {
      rowHeight: 300, overscan: 2, padTop: 4, padBottom: 30,
      render: r => {
        const row = document.createElement('div');
        row.className = 'grid-row';
        row.style.gridTemplateColumns = `repeat(${this.cols}, minmax(0, 1fr))`;
        const s = r * this.cols;
        for (let i = s; i < Math.min(s + this.cols, this.items.length); i++) row.appendChild(this.renderCard(this.items[i], i));
        return row;
      }
    });
    this._ro = new ResizeObserver(() => this.layout());
    this._ro.observe(scroller);
    this.layout(true);
  }
  layout(force) {
    const W = this.sc.clientWidth - this.pad * 2;
    if (W <= 0) return;
    const cols = Math.max(2, Math.floor((W + this.gap) / (this.minWidth + this.gap)));
    const cw = (W - this.gap * (cols - 1)) / cols;
    const rh = Math.round(cw * this.ratio + this.caption + this.gap);
    if (force || cols !== this.cols || rh !== this.list.rowHeight) {
      this.cols = cols;
      this.list.rowHeight = rh;
      this.list.setCount(Math.ceil(this.items.length / cols), true);
    }
  }
  setItems(items) { this.items = items; this.list.setCount(Math.ceil(items.length / this.cols)); }
  refresh() { this.list.refresh(); }
  destroy() { this._ro.disconnect(); this.list.destroy(); }
}

window.VirtualList = VirtualList;
window.VirtualGrid = VirtualGrid;
