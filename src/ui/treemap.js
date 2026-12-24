// @ts-check
/**
 * スキルツリーの星図 (UIの洗練 2026-12)。
 *
 * ── 何を描くか ──
 * ツリーのデータはノード同士の親子を持っていない。解放は「下の段に何レベル振ったか」で決まる
 * （中級は初級に5、上級は初級＋中級に10）。なので親子の線は引かず、データにある形をそのまま描く:
 *   扇形   … 分類（基礎ステータス・会心・状態異常…）。RPG.tree.category と同じ12分類
 *   輪     … 段。内から初級・中級・上級
 *   1本の筋 … 同じ効果を伸ばすノードの系統（例: 最大HP の初級→中級→上級）。効果の種別で束ねる
 * 規則は変えていない。振る・戻すは既存の RPG.state.investNode / refundNode を通す（base.js の nodeCard）。
 *
 * ── 色（docs/作業ログ/UIの洗練.md の原則）──
 * 分類を色で塗り分けない。振った所の線と点だけを玉虫色にし（エーテルが通った所）、
 * 振れるノードは銀の縁、まだ開いていない段のノードは沈める。
 *
 * ── 視点は描き直しても残す ──
 * 振るたびにビルド画面ごと描き直される（base.js の render）。視点をここで持たないと、
 * 1つ振るたびに拡大が戻り、狙ったノードを見失う。
 */
(function (RPG) {
  'use strict';

  const TIERS = ['basic', 'mid', 'high'];
  const RADIUS = { basic: 260, mid: 500, high: 740 };
  const STEP = 44;          // 同じ系統で同じ段に2つ以上あるときの外へのずらし
  const HOME = { x: -1010, y: -1010, w: 2020, h: 2020 };
  const SVGNS = 'http://www.w3.org/2000/svg';

  /** @type {{x:number,y:number,w:number,h:number}|null} 拡大・移動した視点 */
  let view = null;
  /** @type {any} 組んだ配置（データは起動後に変わらないので1回だけ組む） */
  let layout = null;

  /** @param {any} n */
  function lineKey(n) {
    const e = (n.effects || [])[0] || {};
    return [e.kind, e.stat, e.tag, e.element, e.status, e.skill].filter((x) => x != null).join(':') || n.id;
  }

  /** 分類→系統→ノードに束ね、角度と半径を決める */
  function build() {
    const cats = (RPG.data.nodeCategories || []).map((c) => ({ cat: c, lines: /** @type {any[]} */ ([]) }));
    const byCat = new Map(cats.map((c) => [c.cat.id, c]));
    /** @type {Map<string, any>} */
    const lines = new Map();
    for (const n of RPG.tree.nodes()) {
      const c = byCat.get(RPG.tree.category(n).id);
      if (!c) continue;
      const key = c.cat.id + '|' + lineKey(n);
      if (!lines.has(key)) { const l = { key, nodes: /** @type {any[]} */ ([]) }; lines.set(key, l); c.lines.push(l); }
      lines.get(key).nodes.push(n);
    }
    for (const c of cats) {
      for (const l of c.lines) {
        l.nodes.sort((/** @type {any} */ a, /** @type {any} */ b) =>
          TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier) || a.cost - b.cost);
      }
      // 長い系統を扇の中央に寄せる（技の習得は端へ）
      c.lines.sort((a, b) => b.nodes.length - a.nodes.length);
    }
    const used = cats.filter((c) => c.lines.length);
    // 分類の間に1本ぶんの隙間を空けて、扇の境目が見えるようにする
    const total = used.reduce((s, c) => s + c.lines.length + 1, 0);
    let slot = 0;
    /** @type {any[]} */
    const placed = [];
    /** @type {any[]} */
    const sectors = [];
    for (const c of used) {
      const start = slot;
      slot += 0.5;
      for (const l of c.lines) {
        const a = (slot / total) * Math.PI * 2 - Math.PI / 2;
        /** @type {Record<string, number>} */
        const per = {};
        l.points = l.nodes.map((/** @type {any} */ n) => {
          const k = per[n.tier] = (per[n.tier] || 0) + 1;
          const r = RADIUS[/** @type {'basic'|'mid'|'high'} */ (n.tier)] + (k - 1) * STEP;
          const p = { n, x: Math.cos(a) * r, y: Math.sin(a) * r };
          placed.push(p);
          return p;
        });
        l.angle = a;
        slot += 1;
      }
      slot += 0.5;
      sectors.push({ cat: c.cat, from: start, to: slot });
    }
    return { lines: [...lines.values()], placed, sectors, total };
  }

  /** @param {string} s */
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => /** @type {any} */ ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  /**
   * 星図を組み立てる。
   * @param {{ charSave: any, selectedId: string|null, query: string,
   *           onSelect: (id: string) => void }} o
   * @returns {HTMLElement}
   */
  function view_(o) {
    if (!layout) layout = build();
    const tree = o.charSave.tree || {};
    const q = (o.query || '').trim().toLowerCase();
    const hit = (/** @type {any} */ n) => !q || RPG.tree.searchText(n).includes(q);

    let links = '';
    let lit = '';
    for (const l of layout.lines) {
      const pts = l.points;
      // 中心の円から最初のノードへ。分類の筋がどこから生えているかを示す
      const p0 = pts[0];
      const inner = `M${(Math.cos(l.angle) * 130).toFixed(1)},${(Math.sin(l.angle) * 130).toFixed(1)} L${p0.x.toFixed(1)},${p0.y.toFixed(1)}`;
      if ((tree[p0.n.id] || 0) > 0) lit += inner; else links += inner;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        const seg = `M${a.x.toFixed(1)},${a.y.toFixed(1)} L${b.x.toFixed(1)},${b.y.toFixed(1)}`;
        if ((tree[a.n.id] || 0) > 0 && (tree[b.n.id] || 0) > 0) lit += seg; else links += seg;
      }
    }

    let nodes = '';
    for (const p of layout.placed) {
      const n = p.n;
      const lv = tree[n.id] || 0;
      const open = RPG.tree.tierUnlocked(tree, n.tier);
      const can = RPG.tree.canInvest(o.charSave, n.id).ok;
      const skill = n.effects.some((/** @type {any} */ e) => e.kind === 'grant_skill');
      const r = n.tier === 'high' ? 13 : n.tier === 'mid' ? 11 : 9;
      const cls = ['tm-node',
        lv > 0 ? 'is-on' : '', lv >= n.maxLevel ? 'is-max' : '', can ? 'is-can' : '',
        open ? '' : 'is-locked', o.selectedId === n.id ? 'is-sel' : '',
        q ? (hit(n) ? 'is-hit' : 'is-dim') : ''].filter(Boolean).join(' ');
      const shape = skill
        ? `<rect x="${-r}" y="${-r}" width="${r * 2}" height="${r * 2}" transform="rotate(45)"/>`
        : `<circle r="${r}"/>`;
      nodes += `<g class="${cls}" data-id="${esc(n.id)}" transform="translate(${p.x.toFixed(1)},${p.y.toFixed(1)})" tabindex="0" role="button" aria-label="${esc(n.name)} ${lv}/${n.maxLevel}">`
        + `${lv >= n.maxLevel ? `<circle class="tm-ring" r="${r + 5}"/>` : ''}${shape}<title>${esc(n.name)}（${lv}/${n.maxLevel}）</title></g>`;
    }

    // 分類の名前は扇の外側に。境目は細い放射線で示す
    let labels = '';
    let narrow = 0;
    for (const s of layout.sectors) {
      const mid = ((s.from + s.to) / 2 / layout.total) * Math.PI * 2 - Math.PI / 2;
      // 系統の少ない分類は扇が細く、隣の名前と重なる。外側へ交互にずらす
      const lr = s.to - s.from < 6 ? (narrow++ % 2 ? 930 : 850) : 850;
      const edge = (s.from / layout.total) * Math.PI * 2 - Math.PI / 2;
      labels += `<line class="tm-sector" x1="${(Math.cos(edge) * 150).toFixed(1)}" y1="${(Math.sin(edge) * 150).toFixed(1)}" x2="${(Math.cos(edge) * 860).toFixed(1)}" y2="${(Math.sin(edge) * 860).toFixed(1)}"/>`;
      labels += `<text class="tm-cat" x="${(Math.cos(mid) * lr).toFixed(0)}" y="${(Math.sin(mid) * lr).toFixed(0)}">${esc(s.cat.label)}</text>`;
    }
    const rings = TIERS.map((t) => {
      const open = RPG.tree.tierUnlocked(tree, t);
      const def = RPG.data.skillTreeTiers[t];
      const left = RPG.tree.tierRemaining(tree, t);
      return `<circle class="tm-tier${open ? '' : ' is-locked'}" r="${RADIUS[/** @type {'basic'|'mid'|'high'} */ (t)]}"/>`
        + `<text class="tm-tier-label" y="${-RADIUS[/** @type {'basic'|'mid'|'high'} */ (t)] - 12}">${esc(def.label)}${open ? '' : `　あと${left}`}</text>`;
    }).join('');

    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('class', 'tm-svg');
    svg.setAttribute('role', 'group');
    svg.setAttribute('aria-label', 'スキルツリーの星図。扇が分類、内から初級・中級・上級');
    const v = view || HOME;
    svg.setAttribute('viewBox', `${v.x} ${v.y} ${v.w} ${v.h}`);
    svg.innerHTML = '<defs><linearGradient id="tm-iri" x1="0" y1="0" x2="1" y2="1">'
      + '<stop offset="0" stop-color="#7fd6a6"/><stop offset=".5" stop-color="#4fb3d0"/><stop offset="1" stop-color="#9a84e6"/></linearGradient></defs>'
      + rings + labels
      + `<path class="tm-link" d="${links}"/><path class="tm-link is-lit" d="${lit}"/>`
      // 中心は灰銀コア。残りSPは上の欄に出ているので、ここで同じ数字を繰り返さない
      + '<circle class="tm-core" r="120"/><circle class="tm-core-inner" r="78"/><circle class="tm-core-inner" r="36"/>'
      + nodes;

    const box = document.createElement('div');
    box.className = 'tm-box';
    box.appendChild(svg);
    const zoom = document.createElement('div');
    zoom.className = 'tm-zoom';
    zoom.innerHTML = '<button type="button" data-z="in" aria-label="拡大">＋</button>'
      + '<button type="button" data-z="out" aria-label="縮小">－</button>'
      + '<button type="button" data-z="fit" aria-label="全体を見る">全体</button>';
    box.appendChild(zoom);
    panZoom(svg, zoom, o.onSelect);
    return box;
  }

  /**
   * 拡大・移動・選択。指1本で移動、2本でつまむ、ホイールで拡大。
   * 動かした量が小さいときだけ「押した」と見る（移動のつもりで選んでしまわないように）。
   * @param {SVGSVGElement} svg @param {HTMLElement} zoom @param {(id: string) => void} onSelect
   */
  function panZoom(svg, zoom, onSelect) {
    const vb = () => svg.viewBox.baseVal;
    /** @type {Map<number, {x:number,y:number}>} */
    const pts = new Map();
    let pinch = 0, moved = 0;
    /** @param {number} x @param {number} y @param {number} w @param {number} h */
    const set = (x, y, w, h) => {
      svg.setAttribute('viewBox', `${x} ${y} ${w} ${h}`);
      view = { x, y, w, h };
    };
    /** @param {number} f @param {number} cx @param {number} cy */
    const zoomAt = (f, cx, cy) => {
      const b = vb(); const r = svg.getBoundingClientRect();
      const w = Math.max(260, Math.min(2400, b.width * f)); const k = w / b.width;
      const px = b.x + ((cx - r.left) / r.width) * b.width, py = b.y + ((cy - r.top) / r.height) * b.height;
      set(px - (px - b.x) * k, py - (py - b.y) * k, w, b.height * k);
    };
    svg.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(e.deltaY > 0 ? 1.15 : 1 / 1.15, e.clientX, e.clientY); }, { passive: false });
    svg.addEventListener('pointerdown', (e) => {
      svg.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      pinch = 0; moved = 0;
    });
    svg.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId); if (!p) return;
      const r = svg.getBoundingClientRect(); const b = vb();
      if (pts.size === 1) {
        moved += Math.abs(e.clientX - p.x) + Math.abs(e.clientY - p.y);
        set(b.x - ((e.clientX - p.x) / r.width) * b.width, b.y - ((e.clientY - p.y) / r.height) * b.height, b.width, b.height);
      }
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2) {
        const [a, c] = [...pts.values()]; const d = Math.hypot(a.x - c.x, a.y - c.y);
        if (pinch) zoomAt(pinch / d, (a.x + c.x) / 2, (a.y + c.y) / 2);
        pinch = d; moved += 10;
      }
    });
    /** @param {PointerEvent} e */
    const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = 0; };
    svg.addEventListener('pointerup', (e) => {
      // setPointerCapture していると e.target は svg になるので、座標で拾い直す
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const g = el && /** @type {any} */ (el).closest ? /** @type {any} */ (el).closest('.tm-node') : null;
      const tap = moved < 8;
      up(e);
      if (g && tap) onSelect(g.dataset.id);
    });
    svg.addEventListener('pointercancel', up);
    svg.addEventListener('keydown', (e) => {
      const g = /** @type {any} */ (e.target).closest && /** @type {any} */ (e.target).closest('.tm-node');
      if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onSelect(g.dataset.id); }
    });
    zoom.addEventListener('click', (e) => {
      const z = /** @type {any} */ (e.target).closest('button'); if (!z) return;
      const r = svg.getBoundingClientRect();
      if (z.dataset.z === 'fit') set(HOME.x, HOME.y, HOME.w, HOME.h);
      else zoomAt(z.dataset.z === 'in' ? 1 / 1.4 : 1.4, r.left + r.width / 2, r.top + r.height / 2);
    });
  }

  RPG.ui = RPG.ui || {};
  RPG.ui.treemap = { view: view_, lineKey };
})(window.RPG || (window.RPG = { data: {}, plugins: {} }));
