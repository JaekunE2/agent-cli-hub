/* Sakuga VFX · https://github.com/finktheartist/sakuga-vfx/tree/7528b254aad27dbb60273ad37961457139da6680
Combined by Hub: duplicate embedded cores removed.
MIT License

Copyright (c) 2026 Justin Finkelman

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
// Sakuga Cape-Whip Folding Accordion: bold pink spin-arrow + jagged seam crack + razor wind spears (シュッ!)
// → curved billowing anime cape unfold + curved inner fold + twin spiral wind vortices & floor clouds + pink impact wedges (バサッ!)
// → horizontal speed-line row cascade + floating dust puffs → calm open card with pink sparkles (パチン! on close)
(() => {
function component(fx) {
const { Spring, clamp, out, inn, back, later, at, esc, add, P, capeVortex, windSpear, puff, lines, shards, ticks, donut, kira, sfx } = fx;

class SakugaAccordion extends fx.Base {
  static delegates = true;
  static observedAttributes = ['open', 'heading'];
  static css = `
    :host { display: inline-block; width: 256px; }
    .shell { position: relative; width: 100%; user-select: none; -webkit-user-select: none; perspective: 580px; }
    .card { position: relative; width: 100%; will-change: transform; transform-origin: 50% 0%; }
    svg.frame { position: absolute; inset: -34px; width: calc(100% + 68px); height: calc(100% + 68px); overflow: visible; pointer-events: none; z-index: 0; }
    .sh { fill: var(--sk-soft); }
    .bg { fill: var(--sk-card); stroke: var(--sk-ink); stroke-width: 3.2; stroke-linejoin: round; }
    .hdr-fill { fill: #b8b3ff; opacity: 0; transition: opacity .12s; }
    .card.open .hdr-fill { opacity: 1; }
    .fold { fill: #b8b3ff; stroke: var(--sk-ink); stroke-width: 2.2; stroke-linejoin: round; opacity: 0; }
    .fold.show { opacity: 1; }
    .seam-crack { fill: none; stroke: var(--sk-ink); stroke-width: 2.8; stroke-linecap: round; stroke-linejoin: round; opacity: 0; }
    .seam-crack.show { opacity: 1; }
    .hdr { position: relative; z-index: 2; width: 100%; height: 48px; padding: 0 16px; border: 0; background: transparent; display: flex; align-items: center; justify-content: space-between; cursor: pointer; font: 800 14.5px/1.1 -apple-system, "Segoe UI", system-ui, sans-serif; color: var(--sk-ink); text-align: left; }
    .hdr-txt { transition: opacity .08s; }
    .card.whip .hdr-txt, .card.cracking .hdr-txt, .card.whip .chev-wrap { opacity: 0; }
    .chev-wrap { position: relative; width: 24px; height: 24px; display: inline-flex; align-items: center; justify-content: center; transition: transform .1s; }
    .card.cracking .chev-wrap { transform: translateX(-100px) scale(1.35); }
    .chev { width: 16px; height: 16px; fill: none; stroke: var(--sk-ink); stroke-width: 3.0; stroke-linecap: round; stroke-linejoin: round; will-change: transform; }
    .spin-arc { position: absolute; left: 50%; top: 50%; width: 58px; height: 58px; margin: -29px 0 0 -29px; pointer-events: none; opacity: 0; }
    .spin-arc.show { opacity: 1; }
    .spin-arc path.arc { fill: none; stroke: var(--sk-acc); stroke-width: 4.4; stroke-linecap: round; }
    .spin-arc polygon { fill: var(--sk-acc); }
    .body { position: relative; z-index: 2; overflow: hidden; height: 0; }
    .rows { border-top: 2.4px solid var(--sk-ink); transition: opacity .08s; }
    .card.whip .rows { opacity: 0; }
    .row { display: flex; align-items: center; justify-content: space-between; padding: 11px 16px; font: 700 13.5px/1.2 -apple-system, "Segoe UI", system-ui, sans-serif; color: var(--sk-ink); border-bottom: 1.8px solid rgba(29,26,74,.18); opacity: 0; transform: translateX(-14px); transition: opacity .10s, transform .16s cubic-bezier(.22,1.28,.36,1); }
    .row:last-child { border-bottom: 0; }
    .row.in { opacity: 1; transform: translateX(0); }
    .row span:last-child { font: 700 11px/1 ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--sk-dim); }
  `;

  get isOpen() { return !!this._open; }
  set isOpen(v) { v ? this.open() : this.close(); }

  render() {
    const heading = esc(this.getAttribute('heading') || 'Tool trace · 3 steps');
    return `<div class="shell">
      <div class="card" part="card">
        <svg class="frame" aria-hidden="true">
          <defs><clipPath id="sk-acc-clip"><path class="clip-p" d=""/></clipPath></defs>
          <path class="sh" d=""/>
          <path class="bg" d=""/>
          <path class="hdr-fill" d="" clip-path="url(#sk-acc-clip)"/>
          <path class="fold" d="" clip-path="url(#sk-acc-clip)"/>
          <path class="out" d="" fill="none" stroke="var(--sk-ink)" stroke-width="3.2" stroke-linejoin="round"/>
          <path class="seam-crack" d=""/>
        </svg>
        <button class="hdr" part="header" type="button" aria-expanded="false">
          <span class="hdr-txt">${heading}</span>
          <span class="chev-wrap">
            <svg class="spin-arc" viewBox="0 0 60 60" aria-hidden="true">
              <path class="arc" d="M22 10 A21 21 0 1 1 13 43"/>
              <polygon points="8,36 16,52 24,38"/>
            </svg>
            <svg class="chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 6l4.5 4.5L12.5 6"/></svg>
          </span>
        </button>
        <div class="body" part="body">
          <div class="rows">
            <div class="row"><span>1. Search</span><span>42ms</span></div>
            <div class="row"><span>2. Parse</span><span>18ms</span></div>
            <div class="row"><span>3. Answer</span><span>96ms</span></div>
          </div>
        </div>
      </div>
    </div>`;
  }

  setup() {
    this.card = this.$('.card');
    this.hdr = this.$('.hdr');
    this.body = this.$('.body');
    this.rows = this.$$('.row');
    this.chev = this.$('.chev');
    this.spinArc = this.$('.spin-arc');
    this.frameSvg = this.$('svg.frame');
    this.shP = this.$('.sh');
    this.bgP = this.$('.bg');
    this.hdrFillP = this.$('.hdr-fill');
    this.foldP = this.$('.fold');
    this.clipP = this.$('.clip-p');
    this.outP = this.$('.out');
    this.crackP = this.$('.seam-crack');
    this.back = this.backLayer();

    this._open = false;
    this.seq = 0;
    this.fullBodyH = 122;
    this.hSpr = new Spring(0, 340, 15);
    this.cape = new Spring(0, 260, 11);   // curved billowing anime cape deformation!
    this.crack = new Spring(0, 420, 14);  // Beat 2 bottom seam crack bow!
    this.rx = new Spring(0, 300, 14);     // 3D perspective cape swing!
    this.rot = new Spring(0, 420, 16);    // chevron rotation

    this.hdr.addEventListener('click', () => this.toggle());
    this.drawBox(48, 0, 0);
  }

  toggle() { this._open ? this.close() : this.open(); }

  // Bold sculpted hot-pink impact wedges flanking the cape corners (matching concept-h Frame 3!)
  capeWedges(cx, topY, botY) {
    const specs = [
      // Upper-left twin dramatic wedges shooting up-left
      { x: cx - 122, y: topY + 20, ang: -2.28, len: 54, w: 15 },
      { x: cx - 126, y: topY + 42, ang: -2.62, len: 36, w: 10 },
      // Upper-right twin dramatic wedges shooting up-right
      { x: cx + 122, y: topY + 20, ang: -0.86, len: 54, w: 15 },
      { x: cx + 126, y: topY + 42, ang: -0.52, len: 36, w: 10 },
      // Lower-left & lower-right floor wedges tucked between the clouds
      { x: cx - 34,  y: botY + 12, ang:  2.05, len: 36, w: 11 },
      { x: cx + 34,  y: botY + 12, ang:  1.09, len: 36, w: 11 },
    ];
    add(0.19, (k, t) => {
      const sc = back(clamp(t / 0.06)) * (1 - inn(clamp((k - 0.50) / 0.50)));
      if (sc < 0.08) return;
      const g = fx.g;
      for (const s of specs) {
        const ca = Math.cos(s.ang), sa = Math.sin(s.ang), nx = -sa, ny = ca;
        const L = s.len * sc, W = s.w * sc;
        const x1 = s.x + ca * L, y1 = s.y + sa * L;
        g.beginPath();
        g.moveTo(s.x, s.y);
        g.lineTo(x1 + nx * W * 0.5, y1 + ny * W * 0.5);
        g.lineTo(x1 - nx * W * 0.5, y1 - ny * W * 0.5);
        g.closePath();
        g.fillStyle = P.accent; g.fill();
      }
    });
  }

  open() {
    if (this._open) return;
    const n = ++this.seq;
    this._open = true;
    this.hdr.setAttribute('aria-expanded', 'true');
    this.rows.forEach((r) => r.classList.remove('in'));

    const c = at(this.hdr);
    // Beat 2: CRACK OPEN — big centered hot-pink 280° spin-arrow + jagged bottom seam split + twin razor horizontal cel wind spears + シュッ!
    this.card.classList.add('cracking');
    this.rot.x = -90; this.rot.to = -90; // bold '>' mid-spin chevron inside the pink arrow!
    this.spinArc.classList.add('show');
    this.crackP.classList.add('show');
    this.crack.x = 1.0; this.crack.to = 1.0;
    this.hSpr.x = 16; this.hSpr.to = 16;
    windSpear(c.x - 16, c.y + 32, { dir: -1, len: 146, thick: 9.0, life: 0.10 });
    windSpear(c.x + 16, c.y + 32, { dir:  1, len: 146, thick: 9.0, life: 0.10 });
    shards(c.x, c.y + 42, { n: 2, speed: 95, size: 5.0, dir: Math.PI / 2, arc: 0.8, grav: 240, life: 0.10 });
    sfx('shu', c.x - 10, c.y - 54, { size: 96, rot: -0.14, life: 0.095 });

    // Beat 3: CAPE-WHIP UNFOLD! Full tall billowing curved SVG cape + inner fold crease + twin OUTWARD spiral wind vortices & floor clouds + bold hot-pink wedges + バサッ!
    later(105, () => {
      if (n !== this.seq) return;
      this.card.classList.remove('cracking');
      this.card.classList.add('open', 'whip');
      this.spinArc.classList.remove('show');
      this.crackP.classList.remove('show');
      this.foldP.classList.add('show');
      this.crack.to = 0;
      this.rot.to = 180;
      this.hSpr.x = this.fullBodyH * 0.94;
      this.hSpr.to = this.fullBodyH;
      this.hSpr.v = 340;
      this.cape.x = 1.45; this.cape.to = 0;
      this.rx.x = -20; this.rx.to = 0;

      const topY = c.y - 24;
      const botY = c.y + 24 + this.fullBodyH;
      capeVortex(c.x - 74, botY - 8, { dir: -1, scale: 1.05, life: 0.21 });
      capeVortex(c.x + 74, botY - 8, { dir:  1, scale: 1.05, life: 0.21 });
      this.capeWedges(c.x, topY, botY);
      sfx('basa', c.x + 6, c.y - 62, { size: 148, rot: -0.06, life: 0.24 });
    });

    // Beat 4: SETTLE CASCADE! Snap cape flat, cascade rows in with sharp horizontal speed streaks & floating side lavender puffs!
    later(255, () => {
      if (n !== this.seq) return;
      this.card.classList.remove('whip');
      this.foldP.classList.remove('show');
      this.cape.x = 0; this.cape.to = 0;
      const botY = c.y + 24 + this.fullBodyH;
      puff(c.x + 144, c.y + 52, { size: 9, n: 3, vx: 22, vy: -8, life: 0.20 });
      puff(c.x + 152, botY - 26, { size: 10.5, n: 3, vx: 28, vy: 4, life: 0.21 });
      puff(c.x + 132, botY + 14, { size: 7.5, n: 2, vx: 16, vy: 12, life: 0.20 });
    });

    this.rows.forEach((row, i) => {
      later(255 + i * 32, () => {
        if (n !== this.seq) return;
        row.classList.add('in');
        const r = at(row);
        lines(r.x - 118, r.y, { n: 4, dir: Math.PI, len: 70, spread: 7, life: 0.16 });
        lines(r.x + 118, r.y, { n: 3, dir: 0, len: 56, spread: 7, life: 0.16 });
      });
    });

    // Beat 5: CALM OPEN! Clean crisp card + hot-pink corner sparkles!
    later(470, () => {
      if (n !== this.seq) return;
      const topR = at(this.card, 1, 0), botR = at(this.card, 1, 1), topL = at(this.card, 0, 0);
      kira(topL.x - 10, topL.y + 8,  { r: 13, life: 0.78 });
      kira(topR.x + 8,  topR.y + 18, { r: 10, life: 0.72 });
      kira(botR.x + 10, botR.y - 4,  { r: 16, life: 0.88 });
      later(60, () => kira(botR.x - 8, botR.y + 14, { r: 8.5, life: 0.64 }));
    });

    this.emit('toggle', { open: true });
  }

  close() {
    if (!this._open) return;
    const n = ++this.seq;
    this._open = false;
    this.hdr.setAttribute('aria-expanded', 'false');
    this.rows.forEach((r) => r.classList.remove('in'));
    this.card.classList.remove('open', 'whip', 'cracking');
    this.spinArc.classList.remove('show');
    this.crackP.classList.remove('show');
    this.foldP.classList.remove('show');
    this.rot.to = 0;
    this.hSpr.to = 0;
    this.cape.x = -0.35; this.cape.to = 0;
    this.crack.to = 0;
    const c = at(this.hdr);
    donut(c.x, c.y + 38, { r: 24, vx: 0, vy: -12, life: 0.78 });
    ticks(c.x + 132, c.y + 20, { dir: 0, n: 3, r: 6, len: 12, fan: 0.45, life: 0.34 });
    sfx('pachin', c.x + 6, c.y + 46, { size: 96, rot: -0.06, life: 0.65 });
    this.emit('toggle', { open: false });
  }

  // Elastic SVG box path: calm rounded rectangle at rest, cracked bowing seam on Beat 2, billowing curved anime cape on Beat 3!
  boxPath(ox, oy, w, h, r, cape, crack) {
    const x0 = ox, x1 = ox + w, y0 = oy, y1 = oy + h;
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    const cp = clamp(cape, -0.5, 1.5) * clamp((h - 48) / 85);
    const cr = clamp(crack, 0, 1.2);

    // Beat 2: bowed top/bottom seam cracking open
    if (cr > 0.15 && Math.abs(cp) < 0.15) {
      const topDip = 5 * cr, botDip = 10 * cr;
      return `M${(x0 + r).toFixed(1)} ${y0.toFixed(1)} ` +
        `Q${mx.toFixed(1)} ${(y0 + topDip).toFixed(1)} ${(x1 - r).toFixed(1)} ${y0.toFixed(1)} ` +
        `Q${x1.toFixed(1)} ${y0.toFixed(1)} ${x1.toFixed(1)} ${(y0 + r).toFixed(1)} ` +
        `L${x1.toFixed(1)} ${(y1 - r).toFixed(1)} ` +
        `Q${x1.toFixed(1)} ${y1.toFixed(1)} ${(x1 - r).toFixed(1)} ${(y1 + botDip * 0.4).toFixed(1)} ` +
        `Q${mx.toFixed(1)} ${(y1 + botDip).toFixed(1)} ${(x0 + r).toFixed(1)} ${(y1 + botDip * 0.4).toFixed(1)} ` +
        `Q${x0.toFixed(1)} ${y1.toFixed(1)} ${x0.toFixed(1)} ${(y1 - r).toFixed(1)} ` +
        `L${x0.toFixed(1)} ${(y0 + r).toFixed(1)} ` +
        `Q${x0.toFixed(1)} ${y0.toFixed(1)} ${(x0 + r).toFixed(1)} ${y0.toFixed(1)}Z`;
    }

    // Beat 3: Sculpted billowing anime cape silhouette (flaring top corners, sweeping curved cloth sides & billowing bottom hem!)
    const topFlare = 12 * cp;
    const sideBillowL = 22 * cp;
    const sideBillowR = 26 * cp;
    const botCurve = 16 * cp;
    const tlX = x0 - topFlare, trX = x1 + topFlare;
    const blX = x0 + 6 * cp, brX = x1 + 12 * cp;
    return `M${(tlX + r).toFixed(1)} ${y0.toFixed(1)} ` +
      `Q${mx.toFixed(1)} ${(y0 + 7 * cp).toFixed(1)} ${(trX - r).toFixed(1)} ${y0.toFixed(1)} ` +
      `Q${trX.toFixed(1)} ${y0.toFixed(1)} ${trX.toFixed(1)} ${(y0 + r).toFixed(1)} ` +
      `C${(trX - sideBillowR * 0.65).toFixed(1)} ${(y0 + h * 0.34).toFixed(1)} ${(brX + sideBillowR * 0.45).toFixed(1)} ${(y0 + h * 0.70).toFixed(1)} ${brX.toFixed(1)} ${(y1 - r).toFixed(1)} ` +
      `Q${brX.toFixed(1)} ${y1.toFixed(1)} ${(brX - r).toFixed(1)} ${y1.toFixed(1)} ` +
      `Q${mx.toFixed(1)} ${(y1 + botCurve).toFixed(1)} ${(blX + r).toFixed(1)} ${y1.toFixed(1)} ` +
      `Q${blX.toFixed(1)} ${y1.toFixed(1)} ${blX.toFixed(1)} ${(y1 - r).toFixed(1)} ` +
      `C${(blX + sideBillowL * 0.45).toFixed(1)} ${(y0 + h * 0.68).toFixed(1)} ${(tlX + sideBillowL * 0.95).toFixed(1)} ${(y0 + h * 0.36).toFixed(1)} ${tlX.toFixed(1)} ${(y0 + r).toFixed(1)} ` +
      `Q${tlX.toFixed(1)} ${y0.toFixed(1)} ${(tlX + r).toFixed(1)} ${y0.toFixed(1)}Z`;
  }

  drawBox(totalH, cape, crack) {
    const w = 256, r = 14;
    this.frameSvg.setAttribute('viewBox', `-34 -34 ${w + 68} ${Math.round(totalH) + 68}`);
    const mainD = this.boxPath(0, 0, w, totalH, r, cape, crack);
    const shD = this.boxPath(5.5, 6.5, w, totalH, r, cape, crack);
    this.shP.setAttribute('d', shD);
    this.bgP.setAttribute('d', mainD);
    this.clipP.setAttribute('d', mainD);
    this.outP.setAttribute('d', mainD);

    // Header lavender fill curving gently with the cape flap!
    const cp = clamp(cape, 0, 1.5) * clamp((totalH - 48) / 85);
    const hy = 48 + 4 * cp;
    this.hdrFillP.setAttribute('d', `M-20 -10 L${w + 20} -10 L${w + 20} ${hy.toFixed(1)} Q${w * 0.5} ${(hy - 9 * cp).toFixed(1)} -20 ${hy.toFixed(1)} Z`);

    // Inner curved cape cloth fold shadow on left flank during Beat 3 (matching concept-h Frame 3!)
    if (cp > 0.12) {
      const fW = 36 * cp;
      this.foldP.setAttribute('d',
        `M${(-12 * cp).toFixed(1)} ${(hy - 2).toFixed(1)} ` +
        `Q${(fW * 0.9).toFixed(1)} ${(totalH * 0.55).toFixed(1)} ${(fW * 1.15).toFixed(1)} ${(totalH + 6).toFixed(1)} ` +
        `L${(-12).toFixed(1)} ${(totalH + 6).toFixed(1)} Z`);
    } else {
      this.foldP.setAttribute('d', '');
    }

    // Jagged lightning seam crack splitting the bottom lip during Beat 2 (matching concept-h Frame 2!)
    if (crack > 0.15) {
      const mx = w * 0.5, by = totalH + 4 * crack;
      this.crackP.setAttribute('d',
        `M${(mx - 12).toFixed(1)} ${(by - 12).toFixed(1)} L${(mx + 2).toFixed(1)} ${(by - 2).toFixed(1)} ` +
        `L${(mx - 8).toFixed(1)} ${(by + 5).toFixed(1)} L${(mx + 6).toFixed(1)} ${(by + 16).toFixed(1)}`);
    } else {
      this.crackP.setAttribute('d', '');
    }
  }

  frame(dt) {
    const bh = Math.max(0, this.hSpr.step(dt));
    const cp = this.cape.step(dt);
    const cr = this.crack.step(dt);
    const rx = this.rx.step(dt);
    const rot = this.rot.step(dt);
    this.body.style.height = bh < 0.3 ? '0px' : `${bh.toFixed(1)}px`;
    this.chev.style.transform = Math.abs(rot) < 0.2 ? '' : `rotate(${rot.toFixed(1)}deg)`;
    this.card.style.transform = Math.abs(rx) < 0.08 ? '' : `rotateX(${rx.toFixed(2)}deg)`;
    this.drawBox(48 + bh, cp, cr);
  }
}
fx.define('sakuga-accordion', SakugaAccordion);
}
component(window.SakugaFX);
})();
// Sakuga Checkbox: tick it and two crescents swing round the box, crystals fly, the tick draws itself, and ズザッ lands in dotted letters.
// Untick it and it goes out in a small puff.
//
// One file, no dependencies. Load it with a script tag and use <sakuga-checkbox>Remember me</sakuga-checkbox>.
// Read el.checked. It fires change. With a name, it is sent with its form like a checkbox.
(() => {
function component(fx) {
const { Spring, later, at, puff, slash, lines, shards, kira, sfx, dotted } = fx;

class SakugaCheckbox extends fx.Base {
  static delegates = true;
  static formAssociated = true;
  static observedAttributes = ['checked', 'disabled'];
  static css = `
    label { display: flex; align-items: center; gap: 12px; cursor: pointer; user-select: none; -webkit-user-select: none; }
    input { position: absolute; opacity: 0; width: 1px; height: 1px; margin: 0; }
    .box { display: grid; place-items: center; flex: none; width: 38px; height: 38px; border: var(--sk-bw) solid var(--sk-ink); border-radius: 9px; background: var(--sk-card); box-shadow: var(--sk-sh); will-change: transform; }
    svg { width: 26px; height: 26px; fill: none; stroke: var(--sk-tick); stroke-width: 4.6; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 30; stroke-dashoffset: 30; transition: stroke-dashoffset .24s cubic-bezier(.2, .9, .3, 1) .08s; }
    input:checked + .box svg { stroke-dashoffset: 0; }
    input:focus-visible + .box { outline: 2.5px solid var(--sk-acc); outline-offset: 3px; }
    :host([disabled]) label { opacity: .5; cursor: not-allowed; }`;
  get checked() { return this.inp ? this.inp.checked : this.hasAttribute('checked'); }
  set checked(v) { if (this.inp) { this.inp.checked = !!v; this.form(); } else this.toggleAttribute('checked', !!v); }
  get disabled() { return this.hasAttribute('disabled'); }
  set disabled(v) { this.toggleAttribute('disabled', !!v); }
  get value() { return this.getAttribute('value') || 'on'; }
  attributeChangedCallback(name) { if (!this.inp) return; if (name === 'checked') this.checked = this.hasAttribute('checked'); else this.inp.disabled = this.disabled; }
  form() { this.internals.setFormValue(this.checked ? this.value : null); }
  static mark(x,y,checked) {
    if (checked) kira(x + 6, y - 6, {r:8, life:.32});
    else puff(x, y, {size:4, n:2, life:.21});
  }
  render() {
    const mark = `<span class="box" part="box"><svg part="tick" viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 10.5l4.5 4.5 8.5-10"/></svg></span>`;
    if (this.hasAttribute('hub')) return '<slot></slot>' + mark;
    return `<label part="label"><input type="checkbox"${this.hasAttribute('checked') ? ' checked' : ''}${this.disabled ? ' disabled' : ''}>${mark}<slot></slot></label>`;
  }
  setup() {
    if (this.hasAttribute('hub')) {
      this.addEventListener('change', e => {
        if (!window.hubSakuga?.enabled()) return;
        const c = at(this.$('.box'));
        SakugaCheckbox.mark(c.x,c.y,e.target.checked);
      });
      return;
    }
    const inp = this.inp = this.$('input'), box = this.box = this.$('.box'); this.s = new Spring(1, 600, 13); this.form();
    inp.addEventListener('change', () => {
      this.form(); this.s.x = 0.68; const c = at(box);
      if (!inp.checked) puff(c.x, c.y, { size: 7, n: 3, life: 0.4 });
      else {
        slash(c.x + 8, c.y + 2, { len: 150, ang: -0.42, thick: 13, life: 0.5 }); slash(c.x - 6, c.y + 12, { len: 110, ang: 2.72, thick: 7, life: 0.55 }); lines(c.x - 34, c.y + 26, { n: 6, dir: 2.75, len: 60, spread: 14 });
        shards(c.x, c.y, { n: 6, speed: 190, size: 6, arc: 6.28, grav: 260 }); later(380, () => kira(c.x + 24, c.y - 22, { r: 9 }));
        sfx('zuza', c.x + 30, c.y - 62, { size: 112, rot: -0.12, ...dotted() });
      }
      this.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }
  frame(dt) { if (!this.s) return this.rest(); const y = this.s.step(dt); this.box.style.transform = Math.abs(y - 1) < 0.001 ? '' : `scale(${y}) rotate(${(1 - y) * 20}deg)`; }
}
fx.define('sakuga-checkbox', SakugaCheckbox);
}

component(window.SakugaFX);
})();
// Sakuga Command Palette (⌘K): slams onto the page framed by tapered radial manga focus lines (集中線) + バシッ!,
// slices the selected row with a sweeping hot-pink crescent slash + crystal chips (スパッ!), and executes with an inverted impact hit (ドン!).
(() => {
function component(fx) {
const { Spring, later, at, esc, squashy, focusLines, slashWrap, inkBurst, smokePlume, puff, donut, sfx } = fx;

const DEFAULT_ITEMS = [
  { id: 'deploy', label: 'Deploy to prod', activeText: 'Deploying...' },
  { id: 'theme',  label: 'Switch theme',   activeText: 'Switching...' },
  { id: 'canvas', label: 'Open canvas',    activeText: 'Opening...' },
];

class SakugaCommand extends fx.Base {
  static delegates = true;
  static css = `
    :host { display: inline-block; width: 100%; max-width: 310px; }
    .stage { display: flex; flex-direction: column; align-items: center; gap: 12px; width: 100%; }
    .trig { display: inline-flex; align-items: center; gap: 10px; padding: 9px 15px; border: var(--sk-bw) solid var(--sk-ink); border-radius: 13px; background: var(--sk-card); color: var(--sk-ink); font: 700 14px/1.1 -apple-system, "Segoe UI", system-ui, sans-serif; box-shadow: 4px 5px 0 var(--sk-soft); cursor: pointer; user-select: none; will-change: transform; }
    .kbd { display: inline-flex; align-items: center; justify-content: center; padding: 3px 7px; border: 2px solid var(--sk-ink); border-radius: 7px; background: var(--sk-card); font: 800 12px/1 -apple-system, "Segoe UI", system-ui, sans-serif; }
    .pal { position: relative; width: 100%; border: var(--sk-bw) solid var(--sk-ink); border-radius: 15px; background: var(--sk-card); box-shadow: var(--sk-sh); overflow: visible; will-change: transform; }
    .pal.closed { display: none; }
    .bar { display: flex; align-items: center; gap: 8px; padding: 10px 12px; border-bottom: 2.2px solid var(--sk-ink); }
    .bar .k { font: 800 13px/1 -apple-system, "Segoe UI", system-ui, sans-serif; color: var(--sk-ink); flex: none; }
    .bar input { width: 100%; border: 0; outline: 0; background: transparent; font: 600 14px/1.2 -apple-system, "Segoe UI", system-ui, sans-serif; color: var(--sk-ink); }
    .bar input::placeholder { color: var(--sk-dim); }
    .list { display: flex; flex-direction: column; padding: 4px 0; }
    .row { position: relative; display: flex; align-items: center; justify-content: space-between; width: 100%; padding: 10px 14px; border: 0; border-top: 1.5px solid rgba(29,26,74,.14); background: transparent; color: var(--sk-ink); font: 700 14.5px/1.2 -apple-system, "Segoe UI", system-ui, sans-serif; text-align: left; cursor: pointer; }
    .row:first-child { border-top: 0; }
    .row[aria-selected="true"] { background: #d6d3ff; color: var(--sk-ink); }
    .row.exec { background: var(--sk-ink); color: var(--sk-card); }
    .ret { display: inline-flex; align-items: center; justify-content: center; width: 26px; height: 22px; border: 2px solid var(--sk-ink); border-radius: 6px; font: 800 12px/1 sans-serif; opacity: 0; transform: scale(.8); transition: transform .12s; }
    .row[aria-selected="true"] .ret { opacity: 1; transform: scale(1); background: var(--sk-card); color: var(--sk-ink); }
    .row.exec .ret { opacity: 1; background: var(--sk-acc); border-color: var(--sk-card); color: #fff; }
  `;

  render() {
    return `<div class="stage">
      <div class="pal" role="dialog" aria-label="Command palette">
        <div class="bar"><span class="k">⌘K</span><input type="text" placeholder="Search commands..." aria-label="Search commands"></div>
        <div class="list" role="listbox"></div>
      </div>
      <button class="trig" type="button"><span class="kbd">⌘K</span><span>Re-trigger Cut-In</span></button>
    </div>`;
  }

  setup() {
    this.trig = this.$('.trig');
    this.pal = this.$('.pal');
    this.inp = this.$('.bar input');
    this.listEl = this.$('.list');
    this.back = this.backLayer();
    this.tsq = squashy(this.trig, { low: 0.78, wide: 0.28 });
    this.ps = new Spring(1, 460, 17);
    this.ppop = new Spring(1, 340, 14);
    this.ptilt = new Spring(0, 280, 12);
    this.items = DEFAULT_ITEMS.map((x) => ({ ...x }));
    this.filtered = [...this.items];
    this.idx = 0;
    this.execIdx = -1;
    this.open = true;
    this.seq = 0;

    this.renderRows();
    this.trig.addEventListener('click', () => this.cutIn());
    this.inp.addEventListener('input', () => {
      const q = this.inp.value.trim().toLowerCase();
      this.filtered = this.items.filter((it) => it.label.toLowerCase().includes(q));
      this.idx = 0; this.execIdx = -1;
      this.renderRows();
    });
    this.inp.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); this.select((this.idx + 1) % Math.max(1, this.filtered.length), true); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); this.select((this.idx - 1 + this.filtered.length) % Math.max(1, this.filtered.length), true); }
      else if (e.key === 'Enter') { e.preventDefault(); this.execute(this.idx); }
      else if (e.key === 'Escape') { e.preventDefault(); this.close(); }
    });
    this._onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); this.cutIn(); }
    };
    window.addEventListener('keydown', this._onKey);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener('keydown', this._onKey);
  }

  renderRows() {
    this.listEl.innerHTML = this.filtered.map((it, i) => {
      const isExec = i === this.execIdx;
      const sel = i === this.idx;
      return `<button type="button" class="row${isExec ? ' exec' : ''}" role="option" aria-selected="${sel}" data-i="${i}"><span>${esc(isExec ? it.activeText : it.label)}</span><span class="ret" aria-hidden="true">↵</span></button>`;
    }).join('');
    this.$$('.row').forEach((btn) => {
      btn.addEventListener('click', () => {
        const i = +btn.dataset.i;
        if (i !== this.idx) {
          this.select(i, true);
        } else {
          this.execute(i);
        }
      });
    });
  }

  // Beat 1: ⌘K Manga Focus-Line Cut-In + twin sculpted corner Yoshinari smoke plumes (matching concept-b!)
  cutIn() {
    this.open = true;
    this.execIdx = -1;
    this.pal.classList.remove('closed');
    this.renderRows();
    this.ps.x = 0.72; this.ps.to = 1;
    this.ppop.x = 1.18; this.ppop.to = 1;
    this.ptilt.x = -3.2; this.ptilt.to = 0;

    const c = at(this.pal);
    focusLines(c.x, c.y, { rx: c.w * 0.56, ry: c.h * 0.60, outer: Math.max(c.w, c.h) * 1.48, n: 56, life: 0.38 });
    smokePlume(c.x - c.w * 0.42, c.y + c.h * 0.36, { ang: 2.52, startR: 8, len: 92, headR: 26, life: 0.44 });
    smokePlume(c.x + c.w * 0.42, c.y + c.h * 0.36, { ang: 0.62, startR: 8, len: 92, headR: 26, life: 0.44 });
    puff(c.x - c.w * 0.56, c.y + c.h * 0.08, { size: 9, n: 3, vx: -26, vy: -12, life: 0.42 });
    puff(c.x + c.w * 0.56, c.y + c.h * 0.08, { size: 9, n: 3, vx:  26, vy: -12, life: 0.42 });
    sfx('bashi', c.x, c.y - c.h / 2 - 44, { size: 152, rot: -0.07, life: 0.38 });
    this.inp.focus({ preventScroll: true });
  }

  close() {
    const c = at(this.pal);
    puff(c.x, c.y, { size: 12, n: 4, vy: -14, life: 0.5 });
    this.open = false;
    this.pal.classList.add('closed');
  }

  // Beat 2: 360° Wrapping Hot-Pink Anime Slash Ribbon + Faceted Diamond Crystal Shards outside perimeter (matching concept-b!)
  select(i, withSlash = true) {
    if (!this.filtered.length) return;
    this.idx = Math.max(0, Math.min(this.filtered.length - 1, i));
    this.execIdx = -1;
    this.renderRows();
    if (!withSlash) return;
    const row = this.$$('.row')[this.idx];
    if (!row) return;
    const c = at(this.pal);
    this.ptilt.x = 2.6; this.ptilt.to = 0;
    this.ps.x = 0.9; this.ps.to = 1;
    slashWrap(c.x, c.y, c.w, c.h, { life: 0.38, backLayer: this.back });
    sfx('supa', c.x + c.w * 0.28, c.y - c.h / 2 - 48, { size: 146, rot: -0.14, life: 0.42 });
  }

  // Beat 3: Execute Hit (inverted dark navy row + bold heavy-inked alternating pink/lavender starburst + twin tilted smoke rings + ドン!)
  execute(i) {
    if (!this.filtered[i]) return;
    const n = ++this.seq;
    this.idx = i;
    this.execIdx = i;
    this.renderRows();
    const c = at(this.pal);
    this.ps.x = 0.78; this.ps.to = 1;
    this.ppop.x = 1.16; this.ppop.to = 1;
    this.ptilt.x = -3.8; this.ptilt.to = 0;
    inkBurst(c.x, c.y, { r: c.w * 0.70, spikes: 14, life: 0.46, doubleLayer: false, layer: this.back });
    sfx('don', c.x + c.w * 0.36, c.y + c.h * 0.32, { size: 146, rot: -0.09, life: 0.68 });
    later(90, () => {
      if (n !== this.seq) return;
      donut(c.x + c.w * 0.42, c.y - c.h / 2 - 34, { r: 24, vx: 18, vy: -26, life: 0.85, tilt: 0.16 });
      later(60, () => donut(c.x + c.w * 0.22, c.y - c.h / 2 - 14, { r: 14, vx: 12, vy: -18, life: 0.75, tilt: 0.12 }));
    });
    later(1300, () => {
      if (n !== this.seq) return;
      this.execIdx = -1;
      this.renderRows();
    });
    this.emit('execute', { item: this.filtered[i] });
  }

  frame(dt) {
    this.tsq.step(dt);
    const y = this.ps.step(dt), p = this.ppop.step(dt), r = this.ptilt.step(dt);
    const still = Math.abs(y - 1) < 0.001 && Math.abs(this.ps.v) < 0.01 && Math.abs(p - 1) < 0.001 && Math.abs(r) < 0.02;
    this.pal.style.transform = still ? '' : `rotate(${r.toFixed(2)}deg) scale(${((1 + (1 - y) * 0.2) * p).toFixed(3)}, ${(y * p).toFixed(3)})`;
  }
}
fx.define('sakuga-command', SakugaCommand);
}
component(window.SakugaFX);
})();
// Sakuga Beam-Launch AI Prompt Composer: typing micro-pulses (カタカタ)
// → 3D compressed lavender piston squash + blazing 8-point hot-pink cross-flare & converging navy tension needles (ignition)
// → ↑ orb rockets straight up on tapered cel exhaust beam + 3D pedestal collar + wide 3D front/back shockwave ring + huge Yoshinari base clouds + blazing pink nose flames + flanking 3D perspective cubes (ドーン!!)
// → cleared input + graceful S-curve smoke wisp flowing into a wavy cel smoke ring
(() => {
function component(fx) {
const { Spring, later, at, esc, ignitionFlare, beamJet, smokeRingWisp, yutaponCubes, ticks, sfx } = fx;

class SakugaComposer extends fx.Base {
  static delegates = true;
  static observedAttributes = ['placeholder'];
  static css = `
    :host { display: inline-block; width: 276px; }
    .wrap { position: relative; display: flex; flex-direction: column; align-items: center; gap: 14px; user-select: none; -webkit-user-select: none; }
    .bar { position: relative; width: 100%; height: 52px; display: flex; align-items: center; gap: 8px; padding: 0 7px 0 16px; border: var(--sk-bw) solid var(--sk-ink); border-radius: 999px; background: var(--sk-card); box-shadow: 5px 6px 0 var(--sk-soft); will-change: transform; }
    input { flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; font: 700 14.5px/1.2 -apple-system, "Segoe UI", system-ui, sans-serif; color: var(--sk-ink); }
    input::placeholder { color: var(--sk-dim); font-weight: 600; }
    .socket { position: relative; width: 38px; height: 38px; flex: none; border-radius: 50%; background: #efeeff; display: flex; align-items: center; justify-content: center; }
    .send { position: relative; z-index: 4; width: 38px; height: 38px; border: 0; border-radius: 50%; background: var(--sk-ink); color: var(--sk-card); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; touch-action: manipulation; will-change: transform; transition: box-shadow .06s; }
    .send.ignite { box-shadow: 0 9px 0 #b8b3ff, 0 11.5px 0 var(--sk-ink); border: 2px solid var(--sk-ink); }
    .send.gone { opacity: 0; pointer-events: none; }
    .send svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 3.1; stroke-linecap: round; stroke-linejoin: round; }
    .demo-btn { padding: 6px 12px; border: 2px solid var(--sk-ink); border-radius: 9px; background: var(--sk-card); color: var(--sk-ink); font: 700 12px/1 -apple-system, "Segoe UI", system-ui, sans-serif; cursor: pointer; }
    .demo-btn:hover { background: #efeeff; }
  `;

  render() {
    const ph = esc(this.getAttribute('placeholder') || 'Ask anything...');
    return `<div class="wrap">
      <div class="bar" part="bar">
        <input part="input" type="text" placeholder="${ph}" aria-label="${ph}">
        <div class="socket">
          <button class="send" part="button" type="button" aria-label="Send prompt">
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 15V5M5 9.5L10 4.5l5 5"/></svg>
          </button>
        </div>
      </div>
      <button class="demo-btn" type="button">Simulate beam send ↑</button>
    </div>`;
  }

  setup() {
    this.bar = this.$('.bar');
    this.inp = this.$('input');
    this.socket = this.$('.socket');
    this.sendBtn = this.$('.send');
    this.back = this.backLayer();

    this.barSy = new Spring(1, 520, 16);
    this.btnY = new Spring(0, 320, 14);
    this.btnSx = new Spring(1, 480, 14);
    this.btnSy = new Spring(1, 480, 14);
    this.btnSc = new Spring(1, 460, 15);
    this.launching = false;
    this.seq = 0;
    this.t = 0;
    this.typeSfxT = -9;

    this.inp.addEventListener('input', () => this.onType());
    this.inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); this.send(); }
    });
    this.sendBtn.addEventListener('click', () => this.send());
    this.$('.demo-btn').addEventListener('click', () => this.simulateSend());
  }

  onType() {
    this.barSy.x = 0.94; this.barSy.to = 1;
    this.btnSc.x = 1.10; this.btnSc.to = 1;
    const s = at(this.sendBtn);
    ticks(s.x + 20, s.y - 14, { dir: -0.65, n: 2, r: 5, len: 11, fan: 0.5, life: 0.24, col: fx.P.shade });
    ticks(s.x + 18, s.y + 18, { dir:  0.75, n: 2, r: 5, len: 11, fan: 0.5, life: 0.24, col: fx.P.shade });
    if (this.t - this.typeSfxT > 0.75) {
      this.typeSfxT = this.t;
      const b = at(this.bar);
      sfx('katakata', b.x - 14, b.y - 50, { size: 80, rot: -0.07, life: 0.17 });
    }
  }

  simulateSend() {
    const n = ++this.seq;
    this.inp.value = 'Build v2 FX';
    this.onType();
    later(180, () => {
      if (n !== this.seq) return;
      this.send(true);
    });
  }

  send(fromDemo = false) {
    const n = fromDemo ? this.seq : ++this.seq;
    const text = this.inp.value.trim() || 'Build v2 FX';
    if (!this.inp.value.trim()) this.inp.value = text;
    this.launching = true;

    const s = at(this.socket);
    // Beat 3: IGNITION CHARGE — compress send button into 3D squashed lavender-piston disc + massive canvas 8-point hot-pink cross-flare & 14 converging navy tension needles!
    this.sendBtn.classList.add('ignite');
    this.btnY.x = 4; this.btnY.to = 4;
    this.btnSx.x = 1.24; this.btnSx.to = 1.22;
    this.btnSy.x = 0.64; this.btnSy.to = 0.68;
    this.barSy.x = 0.90; this.barSy.to = 1;
    ignitionFlare(s.x, s.y + 2, { r: 80, life: 0.20 });

    // Beat 4: BEAM LAUNCH! Massive symmetrical Yoshinari base clouds + 3D launch pedestal + tapered cel exhaust beam + front/back 3D shockwave ring + blazing pink nose flames + crisp ↑ orb + flanking 3D cubes + ドーン!!
    later(135, () => {
      if (n !== this.seq) return;
      this.sendBtn.classList.remove('ignite');
      this.sendBtn.classList.add('gone');
      this.barSy.x = 0.84; this.barSy.to = 1;

      beamJet(s.x, s.y, { height: 146, width: 34, life: 0.45, drawOrb: true });
      // Crisp 3D perspective cel cubes strictly flanking LEFT & RIGHT of the beam, spread nicely across upper & lower flanks!
      yutaponCubes(s.x - 58, s.y - 72, { n: 3, speed: 165, size: 12.5, life: 0.54, grav: 140, spread: 34, dir: -2.55, arc: 1.45, focal: 165 });
      yutaponCubes(s.x + 58, s.y - 72, { n: 3, speed: 165, size: 12.5, life: 0.54, grav: 140, spread: 34, dir: -0.59, arc: 1.45, focal: 165 });
      sfx('doon', s.x - 2, s.y - 218, { size: 144, rot: -0.05, life: 0.46 });
    });

    // Beat 5: CLEARED! Reset input, pop ↑ button cleanly back into socket, release single graceful S-tail cel smoke ring wisp!
    later(610, () => {
      if (n !== this.seq) return;
      this.inp.value = '';
      this.launching = false;
      this.sendBtn.classList.remove('gone', 'ignite');
      this.btnY.x = 0; this.btnY.v = 0; this.btnY.to = 0;
      this.btnSx.x = 1; this.btnSx.to = 1;
      this.btnSy.x = 1; this.btnSy.to = 1;
      this.btnSc.x = 0.46; this.btnSc.to = 1;
      smokeRingWisp(s.x, s.y - 12, { r: 30, life: 0.96 });
    });

    this.emit('send', { text });
  }

  frame(dt) {
    this.t += dt;
    const by = this.barSy.step(dt);
    const ty = this.btnY.step(dt), bsx = this.btnSx.step(dt), bsy = this.btnSy.step(dt), bsc = this.btnSc.step(dt);
    const barStill = Math.abs(by - 1) < 0.001 && Math.abs(this.barSy.v) < 0.01;
    this.bar.style.transform = barStill ? '' : `scale(${(1 + (1 - by) * 0.14).toFixed(3)}, ${by.toFixed(3)})`;
    const btnStill = Math.abs(ty) < 0.2 && Math.abs(bsx - 1) < 0.002 && Math.abs(bsy - 1) < 0.002 && Math.abs(bsc - 1) < 0.002;
    this.sendBtn.style.transform = btnStill ? '' : `translateY(${ty.toFixed(1)}px) scale(${(bsx * bsc).toFixed(3)}, ${(bsy * bsc).toFixed(3)})`;
  }
}
fx.define('sakuga-composer', SakugaComposer);
}
component(window.SakugaFX);
})();
// Sakuga Impact Frame Copy Pill: aim brackets pinch → 2-frame B&W inversion flash + hot-pink starburst (カシャッ!)
// → 3D faceted debris cubes + Copied! pop badge → twin hot-pink sparkles
(() => {
function component(fx) {
const { Spring, TAU, rnd, later, at, esc, impactFlash, yutaponCubes, shards, wob, ticks, kira, sfx } = fx;

class SakugaCopy extends fx.Base {
  static delegates = true;
  static observedAttributes = ['value', 'label'];
  static css = `
    :host { display: inline-block; }
    .wrap { position: relative; display: inline-block; user-select: none; -webkit-user-select: none; }
    .pill { position: relative; display: inline-flex; align-items: center; justify-content: space-between; gap: 14px; min-width: 248px; height: 52px; padding: 0 8px 0 18px; border: var(--sk-bw) solid var(--sk-ink); border-radius: 999px; background: var(--sk-card); color: var(--sk-ink); box-shadow: 5px 6px 0 var(--sk-soft); cursor: pointer; touch-action: manipulation; will-change: transform; }
    .pill.inv { background: var(--sk-ink); color: var(--sk-card); }
    .pill.inv .btn { background: var(--sk-card); color: var(--sk-ink); }
    .code { font: 700 14px/1 ui-monospace, SFMono-Regular, Menlo, monospace; letter-spacing: -.01em; white-space: nowrap; }
    .btn-wrap { position: relative; display: inline-flex; align-items: center; justify-content: center; }
    .btn { position: relative; z-index: 2; display: inline-flex; align-items: center; justify-content: center; width: 34px; height: 34px; border-radius: 10px; background: var(--sk-ink); color: var(--sk-card); will-change: transform; }
    .btn svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 2.3; stroke-linecap: round; stroke-linejoin: round; }
    .btn .chk { display: none; stroke: var(--sk-acc); stroke-width: 3.4; }
    .pill.copied .btn .ico { display: none; }
    .pill.copied .btn .chk { display: block; }
    .brackets { position: absolute; inset: -13px; width: calc(100% + 26px); height: calc(100% + 26px); pointer-events: none; z-index: 3; overflow: visible; opacity: 0; transform: scale(1.38); }
    .brackets.show { opacity: 1; }
    .brackets path { fill: none; stroke: var(--sk-acc); stroke-width: 3.6; stroke-linecap: square; }
    .pop-tag { position: absolute; right: -10px; top: -38px; z-index: 5; padding: 5px 10px; border: 2.4px solid var(--sk-ink); border-radius: 9px; background: var(--sk-card); color: var(--sk-ink); font: 800 12px/1 -apple-system, "Segoe UI", system-ui, sans-serif; box-shadow: 3px 3px 0 var(--sk-soft); pointer-events: none; opacity: 0; transform-origin: 60% 100%; }
    .pop-tag.show { opacity: 1; }
    .pop-tag::after { content: ''; position: absolute; right: 20px; bottom: -6px; width: 9px; height: 9px; background: var(--sk-card); border-right: 2.4px solid var(--sk-ink); border-bottom: 2.4px solid var(--sk-ink); transform: rotate(45deg); }
  `;

  get value() { return this.getAttribute('value') || 'npm i sakuga-vfx'; }

  render() {
    const val = esc(this.value);
    return `<div class="wrap">
      <div class="pill" part="pill" role="button" tabindex="0" aria-label="Copy ${val}">
        <span class="code">${val}</span>
        <span class="btn-wrap">
          <svg class="brackets" viewBox="0 0 52 52" aria-hidden="true">
            <path d="M12 4H4v8M40 4h8v8M4 40v8h8M48 40v8h-8"/>
          </svg>
          <span class="pop-tag" aria-hidden="true">Copied!</span>
          <span class="btn" part="button">
            <svg class="ico" viewBox="0 0 20 20" aria-hidden="true"><rect x="7" y="7" width="9" height="10" rx="2"/><path d="M5 13H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v1"/></svg>
            <svg class="chk" viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 10.5l4.2 4.2L16.5 5.5"/></svg>
          </span>
        </span>
      </div>
    </div>`;
  }

  setup() {
    this.pill = this.$('.pill');
    this.codeEl = this.$('.code');
    this.btn = this.$('.btn');
    this.brack = this.$('.brackets');
    this.tag = this.$('.pop-tag');
    this.back = this.backLayer();

    this.sy = new Spring(1, 520, 15);
    this.pop = new Spring(1, 360, 13);
    this.btnSc = new Spring(1, 540, 14);
    this.brSc = new Spring(1.38, 600, 18);
    this.tagSc = new Spring(0, 460, 13);
    this.seq = 0;

    this.pill.addEventListener('click', () => this.copy());
    this.pill.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.copy(); }
    });
  }

  copy() {
    const n = ++this.seq;
    try { navigator.clipboard?.writeText?.(this.value).catch?.(() => {}); } catch {}

    // Reset state for clean re-trigger
    this.pill.classList.remove('copied', 'inv');
    this.codeEl.textContent = this.value;
    this.tag.classList.remove('show');
    this.tagSc.x = 0; this.tagSc.to = 0;

    // Beat 2: Press anticipation + pink aim brackets pinch tightly around copy button!
    this.btnSc.x = 0.78; this.btnSc.to = 0.88;
    this.sy.x = 0.92; this.sy.to = 0.94;
    this.brack.classList.add('show');
    this.brSc.x = 1.38; this.brSc.to = 0.98;
    const b = at(this.btn);
    wob(b.x - 24, b.y, { dir: -1, r: 9, life: 0.22 });
    wob(b.x + 24, b.y, { dir: 1, r: 9, life: 0.22 });

    // Beat 3: 2-frame B&W IMPACT FRAME flash + bold hot-pink starburst + diagonal slash rays + カシャッ! (clears cleanly before Beat 4!)
    later(95, () => {
      if (n !== this.seq) return;
      this.brack.classList.remove('show');
      this.pill.classList.add('inv');
      this.sy.x = 0.78; this.sy.to = 1;
      this.pop.x = 1.12; this.pop.to = 1;
      this.btnSc.x = 1.18; this.btnSc.to = 1;
      const c = at(this.pill);
      impactFlash(c.x, c.y, { r: 108, life: 0.14, layer: this.back });
      sfx('kasha', c.x - 18, c.y - 82, { size: 138, rot: -0.1, life: 0.14 });
    });

    // Beat 4: Snap back crisp white + 3D cubes & triangular sparks cleanly OUTSIDE "Copied!" bubble + hot-pink checkmark!
    later(240, () => {
      if (n !== this.seq) return;
      this.pill.classList.remove('inv');
      this.pill.classList.add('copied');
      this.sy.x = 1.14; this.sy.to = 1;
      this.tag.classList.add('show');
      this.tagSc.x = 0.2; this.tagSc.to = 1;
      const q = at(this.btn);
      yutaponCubes(q.x - 28, q.y - 38, { n: 3, speed: 160, size: 11.0, life: 0.30, grav: 210, spread: 24, dir: -2.15, arc: 0.9, focal: 185 });
      yutaponCubes(q.x + 6,  q.y + 38, { n: 3, speed: 155, size: 11.0, life: 0.30, grav: 220, spread: 26, dir:  1.45, arc: 1.1, focal: 185 });
      shards(q.x - 22, q.y - 28, { n: 4, speed: 170, size: 4.8, dir: -2.0, arc: 1.2, grav: 190, life: 0.28 });
      shards(q.x + 14, q.y + 30, { n: 4, speed: 170, size: 4.8, dir:  1.2, arc: 1.2, grav: 190, life: 0.28 });
    });

    // Beat 5: Settle inline "Copied!" + twin hot-pink anime sparkles (zero leftover debris!)
    later(580, () => {
      if (n !== this.seq) return;
      this.tag.classList.remove('show');
      this.tagSc.to = 0;
      this.codeEl.textContent = 'Copied!';
      const p = at(this.pill, 1, 0);
      kira(p.x - 2,  p.y - 10, { r: 17, life: 0.85 });
      later(55, () => kira(p.x + 14, p.y + 6,  { r: 10, life: 0.68 }));
    });

    // Calm return to rest after ~2.4s
    later(2400, () => {
      if (n !== this.seq) return;
      this.pill.classList.remove('copied');
      this.codeEl.textContent = this.value;
    });

    this.emit('copy', { value: this.value });
  }

  frame(dt) {
    const y = this.sy.step(dt), p = this.pop.step(dt);
    const bs = this.btnSc.step(dt), br = this.brSc.step(dt), ts = Math.max(0, this.tagSc.step(dt));
    const still = Math.abs(y - 1) < 0.001 && Math.abs(this.sy.v) < 0.01 && Math.abs(p - 1) < 0.001;
    this.pill.style.transform = still ? '' : `scale(${((1 + (1 - y) * 0.22) * p).toFixed(3)}, ${(y * p).toFixed(3)})`;
    this.btn.style.transform = Math.abs(bs - 1) < 0.002 ? '' : `scale(${bs.toFixed(3)})`;
    if (this.brack.classList.contains('show')) this.brack.style.transform = `scale(${br.toFixed(3)})`;
    if (ts > 0.02) this.tag.style.transform = `translateY(${((1 - ts) * 10).toFixed(1)}px) scale(${ts.toFixed(3)})`;
  }
}
fx.define('sakuga-copy', SakugaCopy);
}
component(window.SakugaFX);
})();
// Sakuga Overdrive Tachometer Dial (<sakuga-dial>):
// Escalating energy as you approach Overdrive — calm & rock-steady at low RPM, progressive needle vibration + crackling sparks/lightning/steam & filling redline arc as you climb through Turbo,
// erupting into a MASSIVE Overdrive Burst (double-layer starburst + 4 Yoshinari exhaust plumes + twin roaring flames + shockwave ring + 4 anime lightning bolts + 8 Yutapon 3D cubes + ドドド!!)
// with sustained fierce redline needle shake & live sparks at 2.0 · MAX! Works on BOTH direct gauge scrubbing AND preset buttons!
(() => {
function component(fx) {
const { Spring, clamp, later, at, animeBolt, dialBackfire, inkBurst, yutaponCubes, puff, lines, ticks, kira, sfx } = fx;

const MIN_ANG = -124, MAX_ANG = 124; // degrees from 12 o'clock (-124° lower-left → +124° lower-right)
const degToRad = (d) => ((d - 90) * Math.PI) / 180;
const arcD = (cx, cy, r, a0, a1) => {
  if (Math.abs(a1 - a0) < 1) return '';
  const r0 = degToRad(a0), r1 = degToRad(a1);
  const x0 = cx + Math.cos(r0) * r, y0 = cy + Math.sin(r0) * r;
  const x1 = cx + Math.cos(r1) * r, y1 = cy + Math.sin(r1) * r;
  const large = Math.abs(a1 - a0) > 180 ? 1 : 0;
  return `M${x0.toFixed(1)} ${y0.toFixed(1)} A${r} ${r} 0 ${large} ${a1 >= a0 ? 1 : 0} ${x1.toFixed(1)} ${y1.toFixed(1)}`;
};
const wedgeD = (cx, cy, r, a0, a1) => {
  if (Math.abs(a1 - a0) < 2) return '';
  const r0 = degToRad(a0), r1 = degToRad(a1);
  const x0 = cx + Math.cos(r0) * r, y0 = cy + Math.sin(r0) * r;
  const x1 = cx + Math.cos(r1) * r, y1 = cy + Math.sin(r1) * r;
  const large = Math.abs(a1 - a0) > 180 ? 1 : 0;
  return `M${cx} ${cy} L${x0.toFixed(1)} ${y0.toFixed(1)} A${r} ${r} 0 ${large} ${a1 >= a0 ? 1 : 0} ${x1.toFixed(1)} ${y1.toFixed(1)} Z`;
};

class SakugaDial extends fx.Base {
  static delegates = true;
  static observedAttributes = ['value', 'vram'];
  static css = `
    :host { display: inline-block; width: 210px; }
    .wrap { position: relative; display: flex; flex-direction: column; align-items: center; gap: 10px; user-select: none; -webkit-user-select: none; }
    .gauge { position: relative; width: 176px; height: 148px; cursor: grab; touch-action: none; will-change: transform; }
    .gauge:active { cursor: grabbing; }
    svg.dial { width: 100%; height: 100%; overflow: visible; }
    .arc-sh { fill: none; stroke: var(--sk-soft); stroke-width: 11; stroke-linecap: round; }
    .arc-red { fill: none; stroke: var(--sk-acc); stroke-width: 14; stroke-linecap: butt; opacity: 0; transition: opacity .08s; }
    .arc-red.show { opacity: 1; }
    .arc-out { fill: none; stroke: var(--sk-ink); stroke-width: 3.4; stroke-linecap: round; }
    .ticks line { stroke: var(--sk-ink); stroke-linecap: round; }
    .smear-a { fill: #e3e0ff; opacity: 0; }
    .smear-b { fill: #c6c1ff; opacity: 0; }
    .smear-c { fill: #a49ef8; opacity: 0; }
    .smear-lines { fill: none; stroke: var(--sk-ink); stroke-width: 2.2; stroke-linecap: round; opacity: 0; }
    .shake-ghost { fill: #ff5fa8; opacity: 0; }
    .shake-lines { fill: none; stroke: var(--sk-ink); stroke-width: 2.0; stroke-linecap: round; opacity: 0; }
    .needle { fill: var(--sk-ink); }
    .hub { fill: var(--sk-ink); }
    .read { position: absolute; left: 0; right: 0; bottom: 16px; text-align: center; font: 900 15px/1 -apple-system, "Segoe UI", system-ui, sans-serif; color: var(--sk-ink); pointer-events: none; transition: color .1s; }
    .read.hot { color: var(--sk-acc); }
    .presets { display: flex; gap: 6px; }
    .presets button { padding: 5px 10px; border: 2px solid var(--sk-ink); border-radius: 9px; background: var(--sk-card); color: var(--sk-ink); font: 700 11.5px/1 -apple-system, "Segoe UI", system-ui, sans-serif; cursor: pointer; }
    .presets button:hover { background: #efeeff; }
    .presets button.hot { border-color: var(--sk-acc); color: var(--sk-acc); }
    :host([hub]) .gauge { cursor:default; touch-action:auto; }
    :host([hub]) .read { bottom:9px; font-size:21px; }
    :host([hub]) .needle { fill:var(--sk-acc); }
    :host([hub][vram]) .arc-sh { display:none; }
    :host([hub][vram]) svg.dial { overflow:hidden; }
    :host([hub][vram]) .read { bottom:6px; font-size:20px; }
    .mem-track, .mem-fill { fill:none; stroke-width:8; }
    .mem-track { stroke:var(--sk-ink); opacity:.12; }
    .mem-fill { stroke:var(--sk-fill); }
    .mem-label { display:flex; align-items:center; justify-content:center; gap:6px; font:700 20px/1.2 system-ui,sans-serif; color:var(--sk-ink); }
    .mem-label::before { content:""; width:16px; height:8px; background:var(--sk-fill); }
    :host(:not([vram])) :is(.mem-label,.mem-track,.mem-fill) { display:none; }
    :host([vram]) .wrap { gap:0; }
  `;

  attributeChangedCallback(name) {
    if (!this.ang || !this.hasAttribute('hub')) return;
    const percent = clamp(Number(this.getAttribute('value')) || 0, 0, 100);
    const memory = this.hasAttribute('vram') ? clamp(Number(this.getAttribute('vram')) || 0, 0, 100) : null;
    if (this.memArc && name !== 'value') {
      this.memArc.setAttribute('d', memory == null ? '' : arcD(88, 88, 83, MIN_ANG, this.valToAng(memory / 50)));
      this.memLabel.textContent = memory == null ? '' : 'VRAM ' + memory + '%';
    }
    if (name === 'vram') return;
    this._val = percent;
    this.read.textContent = (memory == null ? '' : '코어 ') + percent + '%';
    this.gauge.setAttribute('aria-valuenow', percent);
    this.ang.to = this.valToAng(percent / 50);
    this.updateRedArc(percent / 50);
    // Device readings must agree with the number even between animation frames.
    if (this.memArc || this.closest('[data-gpu-view],[data-gpu-device]') || window.hubMotion?.reduced?.()) {
      this.ang.x = this.ang.to;
      this.ang.v = 0;
      this.ptr.setAttribute('transform', `translate(88 88) rotate(${this.ang.x})`);
    } else this.wake();
  }

  get value() { return this._val ?? 0.4; }
  set value(v) { this.setValue(v, true); }

  render() {
    const cx = 88, cy = 88, R = 74;
    const tks = [];
    for (let i = 0; i <= 24; i++) {
      const a = MIN_ANG + (i / 24) * (MAX_ANG - MIN_ANG);
      const rad = degToRad(a);
      const major = i % 4 === 0;
      const r0 = R - (major ? 14 : 8), r1 = R - 2;
      tks.push(`<line x1="${(cx + Math.cos(rad) * r0).toFixed(1)}" y1="${(cy + Math.sin(rad) * r0).toFixed(1)}" x2="${(cx + Math.cos(rad) * r1).toFixed(1)}" y2="${(cy + Math.sin(rad) * r1).toFixed(1)}" stroke-width="${major ? 2.8 : 1.7}"/>`);
    }
    return `<div class="wrap">
      <div class="gauge" part="gauge" role="slider" tabindex="0" aria-valuemin="0" aria-valuemax="2" aria-valuenow="0.4" aria-label="Overdrive dial">
        <svg class="dial" viewBox="0 0 176 148" aria-hidden="true">
          <path class="arc-sh" d="${arcD(cx - 2, cy + 3, R + 2, MIN_ANG, -55)}"/>
          <circle cx="${cx}" cy="${cy}" r="${R}" fill="var(--sk-card)"/>
          <path class="arc-red" d=""/>
          <path class="smear-a" d=""/>
          <path class="smear-b" d=""/>
          <path class="smear-c" d=""/>
          <path class="smear-lines" d=""/>
          <path class="shake-lines" d=""/>
          <g class="ticks">${tks.join('')}</g>
          <path class="arc-out" d="${arcD(cx, cy, R, MIN_ANG, MAX_ANG)}"/>
          <g class="ptr-ghost" transform="translate(88 88) rotate(-74)">
            <polygon class="shake-ghost" points="-4,6 0,-60 4,6"/>
          </g>
          <g class="ptr" transform="translate(88 88) rotate(-74)">
            <polygon class="needle" points="-5,10 0,-60 5,10"/>
            <circle class="hub" cx="0" cy="0" r="9.5"/>
          </g>
        </svg>
        <div class="read">0.4 · Calm</div>
      </div>
      <div class="presets">
        <button type="button" data-v="0.4">Calm</button>
        <button type="button" data-v="1.8">Turbo</button>
        <button type="button" class="hot" data-demo="1">Overdrive ▶</button>
      </div>
    </div>`;
  }

  setup() {
    this.gauge = this.$('.gauge');
    this.ptr = this.$('.ptr');
    this.ptrGhost = this.$('.ptr-ghost');
    this.shakeGhost = this.$('.shake-ghost');
    this.shakeLines = this.$('.shake-lines');
    this.arcRed = this.$('.arc-red');
    this.smA = this.$('.smear-a');
    this.smB = this.$('.smear-b');
    this.smC = this.$('.smear-c');
    this.smL = this.$('.smear-lines');
    this.read = this.$('.read');
    if (this.hasAttribute('hub')) {
      this.$('.presets').remove();
      this.gauge.removeAttribute('tabindex');
      this.gauge.setAttribute('role', 'meter');
      this.gauge.setAttribute('aria-label', this.getAttribute('label'));
      this.gauge.setAttribute('aria-valuemax', '100');
      if (this.hasAttribute('vram')) {
        this.$('svg.dial').insertAdjacentHTML('beforeend', `
          <path class="mem-track" d="${arcD(88, 88, 83, MIN_ANG, MAX_ANG)}"/>
          <path class="mem-fill"/>`);
        this.memArc = this.$('.mem-fill');
        this.memLabel = document.createElement('div');
        this.memLabel.className = 'mem-label';
        this.gauge.after(this.memLabel);
      }
      this.ang = new Spring(MIN_ANG, 210, 24);
      this.attributeChangedCallback();
      return;
    }
    this.back = this.backLayer();

    this._val = 0.4;
    this.seq = 0;
    this._t = 0;
    this._fxAcc = 0;
    this._burstShake = 0;
    this._burstCd = 0;
    this.ang = new Spring(this.valToAng(0.4), 260, 14);
    this.trailAng = this.ang.x;
    this.sy = new Spring(1, 520, 14);
    this.pop = new Spring(1, 360, 13);

    this.$$('[data-v]').forEach((b) => b.addEventListener('click', () => {
      this.seq++;
      this.setValue(+b.dataset.v, true);
    }));
    this.$('[data-demo]').addEventListener('click', () => this.simulateOverdrive());

    // Direct drag/click scrubbing right on the gauge with FULL live escalating FX & Overdrive burst!
    const fromPtr = (e) => {
      const r = this.gauge.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width * 0.5), dy = e.clientY - (r.top + r.height * 0.59);
      let deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
      if (deg > 180) deg -= 360;
      const u = clamp((deg - MIN_ANG) / (MAX_ANG - MIN_ANG));
      return Math.round(u * 20) / 10;
    };
    let down = false;
    this.gauge.addEventListener('pointerdown', (e) => {
      down = true;
      this.seq++;
      try { this.gauge.setPointerCapture(e.pointerId); } catch {}
      this.setValue(fromPtr(e), true);
    });
    this.gauge.addEventListener('pointermove', (e) => {
      if (!down) return;
      const v = fromPtr(e);
      if (v !== this._val) this.setValue(v, true, true);
    });
    this.gauge.addEventListener('pointerup', () => { down = false; });
    this.gauge.addEventListener('pointercancel', () => { down = false; });
  }

  valToAng(v) { return MIN_ANG + (clamp(v, 0, 2) / 2) * (MAX_ANG - MIN_ANG); }

  tagFor(v) {
    if (v >= 1.95) return `${v.toFixed(1)} · MAX`;
    if (v >= 1.4)  return `${v.toFixed(1)} · Turbo`;
    if (v >= 1.0)  return `${v.toFixed(1)} · Rev`;
    return `${v.toFixed(1)} · Calm`;
  }

  updateRedArc(v) {
    if (v >= 1.95) {
      this.arcRed.setAttribute('d', arcD(88, 88, 67, MIN_ANG, MAX_ANG));
      this.arcRed.classList.add('show');
    } else if (v >= 1.05) {
      // Progressive hot-pink redline arc charging upward with the needle as you approach Overdrive!
      const tipA = Math.max(8, this.valToAng(v));
      this.arcRed.setAttribute('d', arcD(88, 88, 67, 0, tipA));
      this.arcRed.classList.add('show');
    } else {
      this.arcRed.classList.remove('show');
    }
    this.read.classList.toggle('hot', v >= 1.95);
  }

  // BIG OVERDRIVE BURST ANIMATION! Fires on both Overdrive ▶ AND manual drag all the way to 2.0 MAX!
  triggerOverdriveBurst() {
    const c = at(this.gauge);
    this.sy.x = 0.74; this.sy.to = 1;
    this.pop.x = 1.20; this.pop.to = 1;
    this._burstShake = 1.0;
    this._burstCd = 0.45;

    // 1. Massive double-layer lavender + hot-pink anime impact starburst behind the entire dial!
    inkBurst(c.x, c.y + 6, { r: 128, spikes: 16, life: 0.40, doubleLayer: true, layer: this.back });
    // 2. Upgraded big Overdrive backfire: 4 Yoshinari exhaust plumes + twin roaring hot-pink flames + shockwave ring + 4 radial lightning bolts!
    dialBackfire(c.x, c.y + 8, 74, { life: 0.44, big: true });
    // 3. Tumbling 3D Yutapon cubes erupting out across upper fan!
    yutaponCubes(c.x, c.y - 36, { n: 8, speed: 230, size: 12.2, life: 0.42, grav: 215, spread: 58, dir: -Math.PI / 2, arc: 2.1, focal: 175 });
    // 4. Radial speed bursts framing the dial rim!
    ticks(c.x, c.y + 6, { n: 10, r: 76, len: 24, fan: Math.PI * 1.4, dir: -Math.PI / 2, life: 0.30 });
    sfx('dododo', c.x + 2, c.y - 96, { size: 148, rot: -0.05, life: 0.36 });
  }

  setValue(v, withFx = true, scrubbing = false) {
    const next = clamp(Math.round(v * 10) / 10, 0, 2);
    const prev = this._val;
    this._val = next;
    this.ang.to = this.valToAng(next);
    this.read.textContent = this.tagFor(next);
    this.gauge.setAttribute('aria-valuenow', String(next));
    this.updateRedArc(next);

    if (withFx) {
      const c = at(this.gauge);
      const enteredMax = next >= 1.95 && (prev < 1.95 || !scrubbing);
      const enteredTurbo = next >= 1.4 && next < 1.95 && (prev < 1.4 || (!scrubbing && Math.abs(next - prev) >= 0.4));

      if (enteredMax && this._burstCd <= 0) {
        this.triggerOverdriveBurst();
      } else if (enteredTurbo) {
        this.sy.x = 0.90; this.sy.to = 1;
        animeBolt(c.x + 42, c.y - 42, c.x + 96, c.y - 102, { width: 14, color: 'pink', life: 0.24 });
        animeBolt(c.x + 56, c.y - 24, c.x + 106, c.y - 58, { width: 11, color: 'pink', life: 0.22 });
        lines(c.x + 64, c.y - 22, { n: 5, dir: -0.45, len: 38, spread: 34, life: 0.22 });
        sfx('buon', c.x - 16, c.y - 84, { size: 118, rot: -0.10, life: 0.22 });
      } else if (scrubbing && next > prev && next >= 1.0) {
        // Immediate tactile spark feedback as you scrub closer to Overdrive!
        const rad = degToRad(this.valToAng(next));
        const tx = c.x + Math.cos(rad) * 72, ty = c.y + 12 + Math.sin(rad) * 72;
        ticks(tx, ty, { n: 3, dir: rad, r: 4, len: 14 + (next - 1) * 10, fan: 0.85, life: 0.16 });
        if (next >= 1.6) {
          animeBolt(tx, ty, tx + Math.cos(rad) * 44, ty + Math.sin(rad) * 44, { width: 9.5, color: 'pink', life: 0.16 });
        }
      }
    }
    this.emit('change', { value: next });
  }

  // Full 5-beat Overdrive Sequence:
  // Calm → Whip Turn (smear fan + ビュン!) → Turbo Redline (climbing active needle shake + bolts + ブォン!!) → HUGE OVERDRIVE BURST (ドドド!!) → Sustained roaring Overdrive needle shake + sparks!
  simulateOverdrive() {
    const n = ++this.seq;
    this._burstCd = 0;
    this._burstShake = 0;
    this.setValue(0.4, false);
    this.ang.x = this.trailAng = this.valToAng(0.4);
    const c = at(this.gauge);

    // Beat 2: WHIP TURN! Sweeping needle + curved multi-frame flat-lavender smear fan + ビュン!
    later(20, () => {
      if (n !== this.seq) return;
      this._val = 1.3;
      this.ang.to = this.valToAng(1.3);
      this.ang.v = 1180;
      this.updateRedArc(1.3);
      this.read.textContent = '';
      sfx('byun', c.x + 4, c.y + 44, { size: 102, rot: -0.08, life: 0.17 });
    });

    // Beat 3: APPROACHING OVERDRIVE / REDLINE (1.8 · Turbo)! Active needle shake + hot-pink lightning bolts + ブォン!!
    later(205, () => {
      if (n !== this.seq) return;
      this.setValue(1.8, true);
    });

    // Beat 4: MASSIVE OVERDRIVE BURST (2.0 · MAX)! Double starburst + 4 plumes + roaring flames + shockwave + 4 bolts + 8 3D cubes + ドドド!!
    later(445, () => {
      if (n !== this.seq) return;
      this._burstCd = 0;
      this.setValue(2.0, true);
    });

    // Beat 5: OVERDRIVE ACTIVE! Needle keeps shaking fiercely at 2.0 · MAX with live crackling sparks + hot-pink glints!
    later(845, () => {
      if (n !== this.seq) return;
      kira(c.x + 74, c.y - 52, { r: 17, life: 0.85 });
      later(55, () => {
        if (n !== this.seq) return;
        kira(c.x + 92, c.y - 30, { r: 9.5, life: 0.72 });
      });
    });
  }

  // Emit progressive ambient sparks/bolts/steam scaled smoothly by proximity to Overdrive!
  emitHeatPulse(heat) {
    const r = this.gauge.getBoundingClientRect();
    if (r.width === 0 || r.bottom < 0 || r.top > window.innerHeight) return;
    const c = { x: r.left + r.width * 0.5, y: r.top + r.height * 0.59 };
    const rad = degToRad(this.ang.x);
    const tipX = c.x + Math.cos(rad) * 70, tipY = c.y + Math.sin(rad) * 70;

    if (heat >= 0.96) {
      // OVERDRIVE MAX: continuous crackling bolts, hot-pink spark bursts, & sizzling lower vent steam!
      const side = Math.random() < 0.5 ? -1 : 1;
      const bAng = -Math.PI * 0.5 + side * (0.45 + Math.random() * 0.95);
      const bx0 = c.x + Math.cos(bAng) * 68, by0 = c.y + Math.sin(bAng) * 68;
      animeBolt(bx0, by0, bx0 + Math.cos(bAng) * 44, by0 + Math.sin(bAng) * 44, { width: 10.5, color: Math.random() < 0.72 ? 'pink' : 'lav', life: 0.16 });
      ticks(tipX, tipY, { n: 3, dir: rad + (Math.random() - 0.5) * 0.6, r: 5, len: 18, fan: 0.9, life: 0.16 });
      puff(c.x + side * 68, c.y + 20, { size: 7.5, n: 2, vx: side * 42, vy: -18, life: 0.22, layer: this.back });
      if (Math.random() < 0.35) kira(c.x + side * (62 + Math.random() * 24), c.y - 36 - Math.random() * 28, { r: 10 + Math.random() * 5, life: 0.34 });
    } else if (heat >= 0.52) {
      // TURBO / APPROACHING OVERDRIVE (1.4 .. 1.9): crackling rim sparks, mini lightning, & speed lines!
      ticks(tipX, tipY, { n: 2 + (heat > 0.75 ? 1 : 0), dir: rad, r: 4, len: 14 + heat * 8, fan: 0.85, life: 0.16 });
      if (heat >= 0.68 || Math.random() < 0.55) {
        const bAng = rad + (Math.random() - 0.5) * 0.55;
        const bx0 = c.x + Math.cos(bAng) * 66, by0 = c.y + Math.sin(bAng) * 66;
        animeBolt(bx0, by0, bx0 + Math.cos(bAng) * (28 + heat * 20), by0 + Math.sin(bAng) * (28 + heat * 20), { width: 8.5 + heat * 2.5, color: 'pink', life: 0.15 });
      }
      if (Math.random() < 0.55) {
        const side = Math.random() < 0.5 ? -1 : 1;
        puff(c.x + side * 66, c.y + 22, { size: 6.5, n: 2, vx: side * 28, vy: -14, life: 0.20, layer: this.back });
      }
    } else {
      // WARMING UP / REVVING (0.95 .. 1.35): subtle energetic ticks & tiny steam puff
      ticks(tipX, tipY, { n: 2, dir: rad, r: 4, len: 11, fan: 0.7, life: 0.14 });
    }
  }

  frame(dt) {
    if (this.hasAttribute('hub')) {
      const angle = this.ang.step(dt);
      this.ptr.setAttribute('transform', `translate(88 88) rotate(${angle})`);
      if (Math.abs(angle - this.ang.to) < .05 && Math.abs(this.ang.v) < 1) this.rest();
      return;
    }
    this._t += dt;
    if (this._burstCd > 0) this._burstCd = Math.max(0, this._burstCd - dt);
    if (this._burstShake > 0) this._burstShake = Math.max(0, this._burstShake - dt * 2.4);

    const a = this.ang.step(dt);
    const y = this.sy.step(dt), p = this.pop.step(dt);
    this.trailAng += (a - this.trailAng) * Math.min(1, dt * 11);
    const delta = a - this.trailAng;

    // Continuous escalating heat (0 at Calm <= 0.75 → 1.0 at Overdrive 2.0 MAX!)
    const heat = clamp((this._val - 0.75) / 1.25);
    let jitterDeg = 0;
    if (heat > 0.02 || this._burstShake > 0.01) {
      const freq = 34 + heat * 36;
      const amp = heat * heat * 6.8 + this._burstShake * 5.2;
      jitterDeg = (
        Math.sin(this._t * freq) * 0.55 +
        Math.sin(this._t * freq * 1.73 + 1.1) * 0.30 +
        Math.cos(this._t * freq * 2.41 + 2.3) * 0.15
      ) * amp;
    }

    const renderA = a + jitterDeg;
    this.ptr.setAttribute('transform', `translate(88 88) rotate(${renderA.toFixed(2)})`);

    // Crisp visual needle-shake echo & vibration arcs flanking the roaring needle as heat climbs!
    if (heat >= 0.36 || this._burstShake > 0.08) {
      const echoSpan = 4.5 + heat * 8.5 + this._burstShake * 5;
      const ghostA = a - jitterDeg * 1.15;
      this.ptrGhost.setAttribute('transform', `translate(88 88) rotate(${ghostA.toFixed(2)})`);
      this.shakeGhost.style.opacity = String(Math.min(0.42, 0.16 + heat * 0.24));
      this.shakeLines.setAttribute('d', `${arcD(88, 88, 56, renderA - echoSpan, renderA - 3.5)} ${arcD(88, 88, 56, renderA + 3.5, renderA + echoSpan)} ${arcD(88, 88, 84, renderA - echoSpan * 1.15, renderA + echoSpan * 1.15)}`);
      this.shakeLines.style.opacity = String(Math.min(1, 0.45 + heat * 0.55));
    } else {
      this.shakeGhost.style.opacity = '0';
      this.shakeLines.style.opacity = '0';
    }

    // Curved multi-frame lavender smear fan during fast needle sweeps
    if (Math.abs(delta) > 6) {
      const a0 = this.trailAng, a1 = a;
      this.smA.setAttribute('d', wedgeD(88, 88, 66, a0, a1));
      this.smB.setAttribute('d', wedgeD(88, 88, 66, a0 + delta * 0.35, a1));
      this.smC.setAttribute('d', wedgeD(88, 88, 66, a0 + delta * 0.68, a1));
      this.smL.setAttribute('d', `${arcD(88, 88, 84, a0 - 12, a1 + 8)} ${arcD(88, 88, 92, a0 + 18, a1 + 16)}`);
      this.smA.style.opacity = '1';
      this.smB.style.opacity = '1';
      this.smC.style.opacity = '1';
      this.smL.style.opacity = '1';
    } else {
      this.smA.style.opacity = '0';
      this.smB.style.opacity = '0';
      this.smC.style.opacity = '0';
      this.smL.style.opacity = '0';
    }

    // Escalating live ambient effects as dial gets closer to Overdrive (and roaring at 2.0 MAX!)
    if (heat >= 0.16 && document.visibilityState === 'visible') {
      const interval = heat >= 0.96 ? 0.13 : (0.42 - heat * 0.28);
      this._fxAcc += dt;
      if (this._fxAcc >= interval) {
        this._fxAcc = 0;
        this.emitHeatPulse(heat);
      }
    } else {
      this._fxAcc = 0;
    }

    // Engine micro-rumble + heavy Overdrive burst shake on the gauge body!
    const rumble = (heat > 0.48 ? (heat - 0.48) * 3.1 : 0) + this._burstShake * 7.0;
    const rx = rumble > 0.05 ? Math.sin(this._t * 62) * rumble : 0;
    const ry = rumble > 0.05 ? Math.cos(this._t * 79 + 0.7) * rumble * 0.85 : 0;
    const still = rumble < 0.05 && Math.abs(y - 1) < 0.001 && Math.abs(this.sy.v) < 0.01 && Math.abs(p - 1) < 0.001;
    this.gauge.style.transform = still
      ? ''
      : `translate(${rx.toFixed(1)}px, ${ry.toFixed(1)}px) scale(${((1 + (1 - y) * 0.22) * p).toFixed(3)}, ${(y * p).toFixed(3)})`;
  }
}
fx.define('sakuga-dial', SakugaDial);
}
component(window.SakugaFX);
})();
// Sakuga Ground-Slam Modal Dialog: angled 3D slate drop + long dense vertical Nakamura smear (ヒュン!)
// → heavy inward-sagging pancake squash + towering symmetrical Yoshinari smoke plumes + jagged hot-pink crater bolts + flanking 3D perspective cubes (ズドン!)
// → calm flat readable modal → narrow 3D blade zipping straight up pulling a sleek tapered cel vortex tail out of a circular floor cloud ring (シュッ!)
(() => {
function component(fx) {
const { Spring, clamp, later, at, esc, smearTrail, groundSlamSmoke, dialogZipDismiss, yutaponCubes, sfx } = fx;

class SakugaDialog extends fx.Base {
  static delegates = true;
  static observedAttributes = ['heading', 'open'];
  static css = `
    :host { display: inline-block; width: 280px; }
    .stage { position: relative; width: 100%; min-height: 184px; display: flex; flex-direction: column; align-items: center; justify-content: center; user-select: none; -webkit-user-select: none; perspective: 520px; }
    .trig { padding: 11px 22px; border: var(--sk-bw) solid var(--sk-ink); border-radius: 12px; background: var(--sk-card); color: var(--sk-ink); font: 800 15px/1 -apple-system, "Segoe UI", system-ui, sans-serif; box-shadow: 5px 6px 0 var(--sk-soft); cursor: pointer; touch-action: manipulation; transition: transform .1s, opacity .12s; }
    .trig:hover { transform: translateY(-1px); }
    .trig.hide { opacity: 0; pointer-events: none; }
    .modal { position: absolute; z-index: 4; width: 256px; padding: 18px 18px 16px; color: var(--sk-ink); pointer-events: none; opacity: 0; will-change: transform; transform-origin: 50% 100%; }
    .modal.vis { opacity: 1; pointer-events: auto; }
    .modal.fly { pointer-events: none; }
    svg.chrome { position: absolute; inset: -24px; width: calc(100% + 48px); height: calc(100% + 48px); overflow: visible; pointer-events: none; z-index: 0; }
    .sh { fill: var(--sk-soft); }
    .bg { fill: var(--sk-card); stroke: var(--sk-ink); stroke-width: 3.4; stroke-linejoin: round; }
    .crease { fill: var(--sk-soft); opacity: 0; }
    .crease.show { opacity: 1; }
    .inner { position: relative; z-index: 2; transition: opacity .08s; }
    .modal.smear .inner { opacity: 0; }
    h3 { margin: 0 0 6px; font: 800 17px/1.2 -apple-system, "Segoe UI", system-ui, sans-serif; text-align: center; }
    p { margin: 0 0 15px; font: 600 12.5px/1.35 -apple-system, "Segoe UI", system-ui, sans-serif; color: var(--sk-dim); text-align: center; }
    .acts { display: flex; gap: 8px; justify-content: center; }
    .acts button { flex: 1; padding: 8px 12px; border: 2.4px solid var(--sk-ink); border-radius: 9px; font: 800 13px/1 -apple-system, "Segoe UI", system-ui, sans-serif; cursor: pointer; touch-action: manipulation; }
    .acts .cancel { background: var(--sk-card); color: var(--sk-ink); }
    .acts .confirm { background: var(--sk-ink); color: var(--sk-card); }
  `;

  render() {
    const heading = esc(this.getAttribute('heading') || 'Deploy release?');
    return `<div class="stage">
      <button class="trig" part="trigger" type="button">Open Dialog</button>
      <div class="modal" part="dialog" role="dialog" aria-modal="false" aria-label="${heading}">
        <svg class="chrome" aria-hidden="true">
          <defs><clipPath id="sk-dlg-clip"><path class="clip-p" d=""/></clipPath></defs>
          <path class="sh" d=""/>
          <path class="bg" d=""/>
          <path class="crease" d="" clip-path="url(#sk-dlg-clip)"/>
          <path class="out" d="" fill="none" stroke="var(--sk-ink)" stroke-width="3.4" stroke-linejoin="round"/>
        </svg>
        <div class="inner">
          <h3>${heading}</h3>
          <p>Ship Sakuga VFX v2 to production.</p>
          <div class="acts">
            <button class="cancel" type="button">Cancel</button>
            <button class="confirm" type="button">Confirm</button>
          </div>
        </div>
      </div>
    </div>`;
  }

  setup() {
    this.stage = this.$('.stage');
    this.trig = this.$('.trig');
    this.modal = this.$('.modal');
    this.chromeSvg = this.$('svg.chrome');
    this.shP = this.$('.sh');
    this.bgP = this.$('.bg');
    this.creaseP = this.$('.crease');
    this.clipP = this.$('.clip-p');
    this.outP = this.$('.out');
    this.back = this.backLayer();

    this._open = false;
    this.seq = 0;
    this.my = new Spring(-155, 380, 18);
    this.sx = new Spring(1, 440, 14);
    this.sy = new Spring(1, 440, 14);
    this.rx = new Spring(0, 320, 13);
    this.ry = new Spring(0, 340, 14);
    this.bow = new Spring(0, 300, 12); // heavy inward sagging top-lip pancake curve on slam!

    this.trig.addEventListener('click', () => this.open());
    this.$('.cancel').addEventListener('click', () => this.close('cancel'));
    this.$('.confirm').addEventListener('click', () => this.close('confirm'));
    this.drawChrome(0, 0);
  }

  // Elastic SVG modal frame: flat rounded dialog at rest, heavy inward-sagging pancake on slam, 3D thickness edge on angled drop/zip!
  boxPath(ox, oy, w, h, r, bow) {
    const x0 = ox, x1 = ox + w, y0 = oy, y1 = oy + h;
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    const sag = bow;           // +bow pushes top edge inward/downward like heavy impact pancake!
    const bulge = bow * 0.55;  // sides puff outward as top sags!
    return `M${(x0 + r).toFixed(1)} ${y0.toFixed(1)} ` +
      `Q${mx.toFixed(1)} ${(y0 + sag).toFixed(1)} ${(x1 - r).toFixed(1)} ${y0.toFixed(1)} ` +
      `Q${x1.toFixed(1)} ${y0.toFixed(1)} ${x1.toFixed(1)} ${(y0 + r).toFixed(1)} ` +
      `Q${(x1 + bulge).toFixed(1)} ${my.toFixed(1)} ${x1.toFixed(1)} ${(y1 - r).toFixed(1)} ` +
      `Q${x1.toFixed(1)} ${y1.toFixed(1)} ${(x1 - r).toFixed(1)} ${y1.toFixed(1)} ` +
      `Q${mx.toFixed(1)} ${(y1 + sag * 0.22).toFixed(1)} ${(x0 + r).toFixed(1)} ${y1.toFixed(1)} ` +
      `Q${x0.toFixed(1)} ${y1.toFixed(1)} ${x0.toFixed(1)} ${(y1 - r).toFixed(1)} ` +
      `Q${(x0 - bulge).toFixed(1)} ${my.toFixed(1)} ${x0.toFixed(1)} ${(y0 + r).toFixed(1)} ` +
      `Q${x0.toFixed(1)} ${y0.toFixed(1)} ${(x0 + r).toFixed(1)} ${y0.toFixed(1)}Z`;
  }

  drawChrome(bow, ry) {
    const w = this.modal.offsetWidth || 256;
    const h = this.modal.offsetHeight || 136;
    const r = 16;
    this.chromeSvg.setAttribute('viewBox', `-24 -24 ${w + 48} ${h + 48}`);
    const mainD = this.boxPath(0, 0, w, h, r, bow);
    // Offset lavender shadow doubles as crisp 3D card-edge thickness during angled 3D drop/zip!
    const shX = Math.abs(ry) > 5 ? (ry < 0 ? 11 : -11) : 6;
    const shY = Math.abs(ry) > 5 ? 4 : 7;
    const shD = this.boxPath(shX, shY, w, h, r, bow);
    this.shP.setAttribute('d', shD);
    this.bgP.setAttribute('d', mainD);
    this.clipP.setAttribute('d', mainD);
    this.outP.setAttribute('d', mainD);

    // Underside shadow crease band inside the squashed pancake slab (matching concept-l Frame 3!)
    if (bow > 4) {
      this.creaseP.classList.add('show');
      this.creaseP.setAttribute('d', `M-12 ${(h - 24).toFixed(1)} Q${(w * 0.5).toFixed(1)} ${(h - 14 + bow * 0.2).toFixed(1)} ${(w + 12).toFixed(1)} ${(h - 24).toFixed(1)} L${(w + 12).toFixed(1)} ${(h + 16).toFixed(1)} L-12 ${(h + 16).toFixed(1)} Z`);
    } else {
      this.creaseP.classList.remove('show');
      this.creaseP.setAttribute('d', '');
    }
  }

  open() {
    if (this._open) return;
    const n = ++this.seq;
    this._open = true;
    this.trig.classList.add('hide');
    this.modal.classList.add('vis', 'fly', 'smear');

    const c = at(this.stage);
    // Beat 2: DROP SMEAR — tall narrow angled 3D slate plummeting from top + dense towering vertical Nakamura cel streaks cleanly behind top edge + ヒュン!
    this.my.x = -148; this.my.v = 680; this.my.to = 0;
    this.sx.x = 0.56; this.sx.to = 0.64;
    this.sy.x = 1.48; this.sy.to = 1.38;
    this.rx.x = 8;    this.rx.to = 6;
    this.ry.x = -28;  this.ry.to = -24;
    this.bow.x = 0;   this.bow.to = 0;
    smearTrail(c.x, c.y - 122, 134, 96, { dir: 1, tail: 196, travel: 76, life: 0.145, vertical: true, layer: this.back });
    sfx('hyun', c.x - 102, c.y - 118, { size: 104, rot: -0.14, life: 0.14 });

    // Beat 3: GROUND SLAM! Heavy inward-sagging pancake squash + towering symmetrical Yoshinari smoke plumes curling up past top corners + jagged hot-pink bolts + soaring 3D cubes + ズドン!
    later(145, () => {
      if (n !== this.seq) return;
      this.modal.classList.remove('fly');
      this.sx.x = 1.24; this.sx.to = 1;
      this.sy.x = 0.50; this.sy.to = 1;
      this.rx.x = 14;   this.rx.to = 0;
      this.ry.x = 0;    this.ry.to = 0;
      this.bow.x = 28;  this.bow.to = 0;

      const baseY = c.y + 66;
      groundSlamSmoke(c.x, baseY, { halfW: 122, height: 142, life: 0.40, bolts: true });
      groundSlamSmoke(c.x, baseY - 6, { halfW: 108, height: 126, life: 0.36, bolts: false, layer: this.back });
      // Crisp wide-angle 3D perspective cel cubes erupting cleanly UP & OUT into open crater air (matching concept-l Frame 3!)
      yutaponCubes(c.x - 54, baseY - 76, { n: 3, speed: 245, size: 14.0, life: 0.40, grav: 250, spread: 30, dir: -1.85, arc: 1.05, focal: 175 });
      yutaponCubes(c.x + 54, baseY - 76, { n: 3, speed: 245, size: 14.0, life: 0.40, grav: 250, spread: 30, dir: -1.29, arc: 1.05, focal: 175 });
      sfx('zudon', c.x, c.y - 160, { size: 156, rot: -0.06, life: 0.38 });

      // Reveal crisp readable UI copy cleanly right as the pancake rebounds into Beat 4 (settled)!
      later(95, () => { if (n === this.seq) this.modal.classList.remove('smear'); });
    });

    this.emit('open');
  }

  close(reason = 'close') {
    if (!this._open) return;
    const n = ++this.seq;
    this._open = false;
    // Immediately replace DOM box with the seamless unified rising 3D blade + melting cel vortex tail + hollow O-ring floor cloud (answers s84 / crop-s84-2e.png!)
    this.modal.classList.remove('vis', 'fly', 'smear');

    const c = at(this.stage);
    dialogZipDismiss(c.x, c.y + 4, { bladeW: 54, bladeH: 124, tailH: 144, life: 0.36 });
    sfx('shu', c.x + 86, c.y - 10, { size: 96, rot: -0.06, life: 0.36 });

    later(250, () => {
      if (n !== this.seq) return;
      this.trig.classList.remove('hide');
    });

    this.emit('close', { reason });
  }

  frame(dt) {
    const y = this.my.step(dt), sx = this.sx.step(dt), sy = this.sy.step(dt);
    const rx = this.rx.step(dt), ry = this.ry.step(dt), bow = this.bow.step(dt);
    if (!this.modal.classList.contains('vis')) return;
    this.drawChrome(bow, ry);
    const still = Math.abs(y) < 0.2 && Math.abs(sx - 1) < 0.002 && Math.abs(sy - 1) < 0.002 && Math.abs(rx) < 0.06 && Math.abs(ry) < 0.06;
    this.modal.style.transform = still
      ? ''
      : `translateY(${y.toFixed(1)}px) rotateY(${ry.toFixed(2)}deg) rotateX(${rx.toFixed(2)}deg) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
  }
}
fx.define('sakuga-dialog', SakugaDialog);
}
component(window.SakugaFX);
})();
// Sakuga Crater Dropzone: dashed drop box that bows in 3D perspective under drag hover with levitating 3D rocks (ゴゴゴゴ),
// then slams dropped files in with wide-angle perspective Yutapon monolith cubes, Yoshinari crater plumes, impact thrust beams & ドゴォン!!
(() => {
function component(fx) {
const { Spring, clamp, rnd, later, at, esc, burst, puff, ring, yutaponCubes, smokePlume, impactRays, windRibbon, pebble, donut, wob, ticks, kira, sfx } = fx;

class SakugaDropzone extends fx.Base {
  static delegates = true;
  static observedAttributes = ['label', 'accept'];
  static css = `
    :host([hub]) .zone { width:100%; height:auto; min-height:52px; }
    :host([hub]) .zone svg.box { inset:0; width:100%; height:100%; display:var(--hub-zone,none); }
    :host([hub]) .zone path { vector-effect:non-scaling-stroke; }
    :host([hub]) .zone .bg { stroke-width:1.5; }
    :host([hub]) .zone .dash { stroke-width:1; }
    :host([hub]) ::slotted(button) { width:100%; position:relative; z-index:1; }
    :host { display: inline-block; }
    .wrap { position: relative; display: flex; flex-direction: column; align-items: center; gap: 14px; user-select: none; -webkit-user-select: none; perspective: 560px; }
    .demo-pill { display: inline-flex; align-items: center; gap: 7px; padding: 6px 13px; border: 2.6px solid var(--sk-ink); border-radius: 10px; background: var(--sk-card); color: var(--sk-ink); font: 700 13px/1.1 -apple-system, "Segoe UI", system-ui, sans-serif; box-shadow: 3px 4px 0 var(--sk-soft); cursor: grab; touch-action: none; transition: transform .12s; }
    .demo-pill:active { cursor: grabbing; }
    .demo-pill svg { width: 14px; height: 16px; stroke: var(--sk-ink); fill: none; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
    .demo-pill.hidden { visibility: hidden; }
    .ghost { position: fixed; z-index: 2147482000; pointer-events: none; display: inline-flex; align-items: center; gap: 7px; padding: 7px 14px; border: 2.8px solid var(--sk-ink); border-radius: 10px; background: var(--sk-card); color: var(--sk-ink); font: 800 13px/1.1 -apple-system, "Segoe UI", system-ui, sans-serif; box-shadow: 4px 5px 0 var(--sk-soft); transform: translate(-50%, -50%) rotate(-4deg) scale(1.06); }
    .zone { position: relative; width: 216px; height: 176px; display: flex; flex-direction: column; align-items: center; justify-content: center; cursor: pointer; touch-action: manipulation; will-change: transform; }
    .zone svg.box { position: absolute; inset: -14px; width: calc(100% + 28px); height: calc(100% + 28px); overflow: visible; pointer-events: none; }
    .zone .sh { fill: var(--sk-soft); stroke: none; }
    .zone .bg { fill: var(--sk-card); stroke: var(--sk-ink); stroke-width: 3.4; stroke-linejoin: round; }
    .zone .dash { fill: none; stroke: var(--sk-ink); stroke-width: 2.1; stroke-dasharray: 7 5; stroke-linecap: round; opacity: .78; }
    .zone.inv .bg { fill: var(--sk-ink); stroke: var(--sk-ink); }
    .zone.inv .lbl, .zone.inv .sub { color: var(--sk-card); }
    .zone.inv .dash { stroke: var(--sk-card); }
    .lbl { position: relative; z-index: 1; font: 800 19px/1.15 -apple-system, "Segoe UI", system-ui, sans-serif; color: var(--sk-ink); text-align: center; pointer-events: none; padding: 0 18px; }
    .sub { position: relative; z-index: 1; margin-top: 6px; font: 600 12px/1.2 -apple-system, "Segoe UI", system-ui, sans-serif; color: var(--sk-dim); pointer-events: none; }
    .uploaded { position: relative; z-index: 1; display: none; flex-direction: column; align-items: center; gap: 8px; }
    .zone.done .idle-copy, .zone.slammed .idle-copy { display: none; }
    .zone.done .uploaded { display: flex; }
    .zone.done .dash { opacity: 0; }
    .chk { width: 34px; height: 26px; fill: none; stroke: var(--sk-acc); stroke-width: 5; stroke-linecap: round; stroke-linejoin: round; transform: scale(var(--ok, 0)); }
    .fname { font: 800 17px/1.15 -apple-system, "Segoe UI", system-ui, sans-serif; color: var(--sk-ink); max-width: 176px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .reset { margin-top: 2px; border: 0; background: none; color: var(--sk-dim); font: 700 12px/1 -apple-system, "Segoe UI", system-ui, sans-serif; text-decoration: underline; cursor: pointer; padding: 4px 8px; }
    .reset:hover { color: var(--sk-ink); }
    .impact-doc { position: absolute; z-index: 4; top: 50%; left: 50%; display: inline-flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; width: 78px; height: 92px; padding: 6px; border: 3px solid var(--sk-ink); border-radius: 9px; background: var(--sk-card); color: var(--sk-ink); font: 800 11px/1.1 -apple-system, "Segoe UI", system-ui, sans-serif; box-shadow: 5px 6px 0 var(--sk-soft); pointer-events: none; opacity: 0; transform: translate(-50%, -50%) rotate(-14deg) scale(0.4); transition: opacity .06s; }
    .impact-doc.show { opacity: 1; }
    .impact-doc span { max-width: 64px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    input[type=file] { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
  `;

  render() {
    const label = esc(this.getAttribute('label') || 'Drop file here');
    return `<div class="wrap">
      <div class="demo-pill" part="demo" role="button" tabindex="0" title="Drag onto dropzone or click to test">
        <svg viewBox="0 0 16 18" aria-hidden="true"><path d="M3 1h7l4 4v12H3z"/><path d="M10 1v4h4"/></svg>
        <span>report.pdf</span>
      </div>
      <div class="zone" part="zone" role="button" tabindex="0" aria-label="${label}">
        <svg class="box" viewBox="-14 -14 244 204" aria-hidden="true">
          <path class="sh" d=""/>
          <path class="bg" d=""/>
          <path class="dash" d=""/>
        </svg>
        <div class="idle-copy">
          <div class="lbl">${label}</div>
          <div class="sub">or drag report.pdf</div>
        </div>
        <div class="uploaded">
          <svg class="chk" viewBox="0 0 34 26" aria-hidden="true"><path d="M4 13.5l8.5 8.5L30 4"/></svg>
          <div class="fname">report.pdf</div>
          <button class="reset" type="button">Reset</button>
        </div>
        <div class="impact-doc" aria-hidden="true"><span>report.pdf</span></div>
        <input type="file" ${this.getAttribute('accept') ? `accept="${esc(this.getAttribute('accept'))}"` : ''}>
      </div>
    </div>`;
  }

  // Bowed rounded-rect SVG path: bow > 0 pulls edges inward (drag anticipation), bow < 0 bulges outward (impact rebound)
  boxPath(x, y, w, h, r, bow) {
    const b = bow, mx = x + w / 2, my = y + h / 2;
    return `M${x + r} ${y} Q${mx} ${y + b} ${x + w - r} ${y} Q${x + w} ${y} ${x + w} ${y + r} ` +
      `Q${x + w - b} ${my} ${x + w} ${y + h - r} Q${x + w} ${y + h} ${x + w - r} ${y + h} ` +
      `Q${mx} ${y + h - b} ${x + r} ${y + h} Q${x} ${y + h} ${x} ${y + h - r} ` +
      `Q${x + b} ${my} ${x} ${y + r} Q${x} ${y} ${x + r} ${y}Z`;
  }

  setup() {
    this.zone = this.$('.zone');
    this.shPath = this.$('.sh');
    this.bgPath = this.$('.bg');
    this.dashPath = this.$('.dash');
    this.fname = this.$('.fname');
    this.impactDoc = this.$('.impact-doc');
    this.fileIn = this.$('input[type=file]');
    this.demo = this.$('.demo-pill');
    this.back = this.backLayer();

    this.bow = new Spring(0, 340, 16);
    this.sy = new Spring(1, 460, 16);
    this.pop = new Spring(1, 320, 13);
    this.tilt = new Spring(0, 260, 11);
    this.rx = new Spring(0, 280, 13);
    this.ry = new Spring(0, 280, 13);
    this.docSc = new Spring(0, 380, 14);
    this.ok = new Spring(0, 420, 13);
    this.hovering = false;
    this.hoverAcc = 0;
    this.hoverSfxT = -9;
    this.t = 0;
    this.seq = 0;
    this.file = null;
    if (this.hasAttribute('hub')) {
      this.demo.remove();
      this.zone.removeAttribute('role');
      this.zone.removeAttribute('aria-label');
      this.zone.removeAttribute('tabindex');
      this.zone.replaceChildren(this.$('svg.box'), document.createElement('slot'));
      this.$('svg.box').setAttribute('preserveAspectRatio','none');
      this.zone.addEventListener('dragover', e => {
        if (!e.dataTransfer.types.includes('Files') || !window.hubSakuga?.enabled()) return;
        this.wake();
        this.setHover(true);
      });
      const leave = () => this.setHover(false);
      this.zone.addEventListener('dragleave', leave);
      this.zone.addEventListener('drop', leave);
      return;
    }

    // Click dropzone opens file picker (or if done, ignores reset button handled separately)
    this.zone.addEventListener('click', (e) => {
      if (e.target.closest('.reset')) return;
      this.fileIn.click();
    });
    this.zone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.fileIn.click(); }
    });
    this.$('.reset').addEventListener('click', (e) => {
      e.stopPropagation();
      this.reset();
    });
    this.fileIn.addEventListener('change', () => {
      const f = this.fileIn.files?.[0];
      if (f) this.dropFile(f.name);
      this.fileIn.value = '';
    });

    // Real OS drag & drop
    let dragDepth = 0;
    this.zone.addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; this.setHover(true); });
    this.zone.addEventListener('dragover', (e) => { e.preventDefault(); });
    this.zone.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; this.setHover(false); } });
    this.zone.addEventListener('drop', (e) => {
      e.preventDefault(); dragDepth = 0; this.setHover(false);
      const f = e.dataTransfer?.files?.[0];
      this.dropFile(f ? f.name : 'dropped-file.png');
    });

    // Built-in pointer-draggable demo file pill (works seamlessly on desktop & touch/iPhone!)
    let ghost = null, moved = false, startX = 0, startY = 0;
    this.demo.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.demo.setPointerCapture(e.pointerId);
      startX = e.clientX; startY = e.clientY; moved = false;
      this.demo.classList.add('dragging');
      ghost = document.createElement('div');
      ghost.className = 'ghost';
      ghost.innerHTML = `<svg width="14" height="16" viewBox="0 0 16 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 1h7l4 4v12H3z"/><path d="M10 1v4h4"/></svg><span>report.pdf</span>`;
      ghost.style.left = e.clientX + 'px'; ghost.style.top = e.clientY + 'px';
      this.root.append(ghost);
    });
    this.demo.addEventListener('pointermove', (e) => {
      if (!ghost) return;
      if (Math.hypot(e.clientX - startX, e.clientY - startY) > 6) moved = true;
      ghost.style.left = e.clientX + 'px'; ghost.style.top = e.clientY + 'px';
      const r = this.zone.getBoundingClientRect();
      const inside = e.clientX >= r.left - 18 && e.clientX <= r.right + 18 && e.clientY >= r.top - 18 && e.clientY <= r.bottom + 18;
      this.setHover(inside);
    });
    const finishDrag = (e) => {
      if (!ghost) return;
      ghost.remove(); ghost = null;
      this.demo.classList.remove('dragging');
      const wasHover = this.hovering;
      this.setHover(false);
      if (wasHover || !moved) this.dropFile('report.pdf');
    };
    this.demo.addEventListener('pointerup', finishDrag);
    this.demo.addEventListener('pointercancel', () => { if (ghost) { ghost.remove(); ghost = null; } this.demo.classList.remove('dragging'); this.setHover(false); });
    this.demo.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.dropFile('report.pdf'); } });
  }

  setHover(on) {
    if (on === this.hovering) return;
    this.hovering = on;
    this.bow.to = on ? 13 : 0;
    this.rx.to = on ? 9 : 0;
    if (on) {
      const c = at(this.zone);
      wob(c.x - c.w / 2 - 10, c.y, { dir: -1, r: 12, life: 0.38 });
      wob(c.x + c.w / 2 + 10, c.y, { dir: 1, r: 12, life: 0.38 });
      for (let i = 0; i < 4; i++) pebble(c.x + rnd(-68, 68), c.y + c.h / 2 + 28, { size: rnd(7.2, 10.5), vy: -rnd(26, 44), life: rnd(0.7, 1.05) });
      if (this.t - this.hoverSfxT > 1.1) {
        this.hoverSfxT = this.t;
        sfx('gogo', c.x + c.w / 2 + 22, c.y - c.h / 2 - 20, { size: 76, rot: -0.1, life: 0.24 });
      }
    }
  }

  dropFile(name = 'report.pdf') {
    const n = ++this.seq;
    this.file = name;
    this.fname.textContent = name;
    this.impactDoc.firstElementChild.textContent = name;
    this.zone.classList.remove('done');
    this.demo.classList.add('hidden');
    this.ok.x = 0; this.ok.to = 0;

    // Beat 3: Wide-angle 3D crater impact!
    const c = at(this.zone);
    this.bow.x = -16; this.bow.to = 0;
    this.sy.x = 0.72; this.sy.to = 1;
    this.pop.x = 1.16; this.pop.to = 1;
    this.tilt.x = -6.5; this.tilt.to = 0;
    this.rx.x = 22; this.rx.to = 0;
    this.ry.x = -12; this.ry.to = 0;
    this.docSc.x = 1.22; this.docSc.to = 1;
    this.impactDoc.classList.add('show');
    this.zone.classList.add('inv', 'slammed');
    later(125, () => this.zone.classList.remove('inv'));
    later(295, () => { if (n === this.seq) { this.impactDoc.classList.remove('show'); this.docSc.to = 0; } });

    // Perspective thrust wedges, hot-pink Promare spikes & starburst behind the crater
    impactRays(c.x, c.y, { innerR: 62, outerR: 196, life: 0.44, layer: this.back });
    burst(c.x, c.y, { r: 122, spikes: 15, life: 0.42, layer: this.back });
    // Tilted perspective shockwave ring
    ring(c.x, c.y, { rx: 98, ry: 84, rot: -0.22, life: 0.48, w: 14 });
    // Dual-layer true-perspective Yutapon monoliths, chiseled slabs & fast Promare shards!
    yutaponCubes(c.x, c.y, { n: 5,  speed: 250, size: 15, life: 0.54, grav: 320, spread: 36, focal: 200, depth: 'back',  layer: this.back });
    yutaponCubes(c.x, c.y, { n: 12, speed: 295, size: 19, life: 0.58, grav: 310, spread: 40, focal: 195, depth: 'front' });
    // Sculpted asymmetric Yoshinari angled crater smoke plumes erupting outward FROM the shockwave rim!
    smokePlume(c.x, c.y, { ang: -0.74, startR: 72, len: 138, headR: 34, life: 0.54 });
    smokePlume(c.x, c.y, { ang:  0.70, startR: 72, len: 134, headR: 32, life: 0.52 });
    smokePlume(c.x, c.y, { ang:  Math.PI - 0.16, startR: 68, len: 118, headR: 26, life: 0.50, layer: this.back });
    sfx('dogon', c.x + 4, c.y - c.h / 2 - 64, { size: 176, rot: -0.09, life: 0.56 });

    // Beat 4: Settle rebound with sweeping anime wind-smoke ribbons & floating smoke rings
    later(195, () => {
      if (n !== this.seq) return;
      this.sy.x = 1.16;
      wob(c.x - c.w / 2 - 12, c.y, { dir: -1, r: 16 });
      wob(c.x + c.w / 2 + 12, c.y, { dir: 1, r: 16 });
      windRibbon(c.x + 74, c.y - 46, { len: 108, ang: -0.45, curl: -0.9, thick: 9.5, life: 0.42 });
      windRibbon(c.x - 76, c.y + 42, { len: 102, ang:  2.72, curl:  0.85, thick: 9.0, life: 0.40, layer: this.back });
      donut(c.x + 54, c.y - c.h / 2 - 18, { r: 22, vx: 26, vy: -42, life: 0.52 });
      later(60, () => donut(c.x - 56, c.y + c.h / 2 - 4, { r: 16, vx: -28, vy: -20, life: 0.48 }));
    });

    // Beat 5: Uploaded file card + pink checkmark + bold top-right sparkles (clean settled state!)
    later(420, () => {
      if (n !== this.seq) return;
      this.zone.classList.add('done');
      this.ok.to = 1;
      const q = at(this.zone, 1, 0);
      kira(q.x + 6,  q.y - 6,  { r: 22, life: 0.95 });
      later(70, () => kira(q.x - 20, q.y - 24, { r: 11, life: 0.78 }));
    });
    this.emit('change', { name });
  }

  reset() {
    this.seq++;
    this.file = null;
    this.zone.classList.remove('done', 'inv', 'slammed');
    this.impactDoc.classList.remove('show');
    this.demo.classList.remove('hidden');
    this.ok.to = 0; this.ok.x = 0; this.docSc.to = 0; this.docSc.x = 0; this.rx.to = 0; this.ry.to = 0;
    this.sy.x = 0.86; this.sy.to = 1;
    const c = at(this.zone);
    puff(c.x - 64, c.y, { size: 8, n: 3, vx: -28, vy: -10, life: 0.5 });
    puff(c.x + 64, c.y, { size: 8, n: 3, vx: 28, vy: -10, life: 0.5 });
  }

  frame(dt) {
    this.t += dt;
    const bow = this.bow.step(dt);
    const y = this.sy.step(dt), p = this.pop.step(dt), r = this.tilt.step(dt);
    const rx = this.rx.step(dt), ry = this.ry.step(dt), dsc = Math.max(0, this.docSc.step(dt));
    const ok = Math.max(0, this.ok.step(dt));
    this.zone.style.setProperty('--ok', ok.toFixed(3));
    if (dsc > 0.04) this.impactDoc.style.transform = `translate(-50%, -50%) rotate(${(-14 + r * 0.6).toFixed(1)}deg) scale(${dsc.toFixed(3)})`;

    const dMain = this.boxPath(0, 0, 216, 176, 18, bow);
    const dSh = this.boxPath(6, 7, 216, 176, 18, bow);
    const dDash = this.boxPath(9, 9, 198, 158, 13, bow * 0.92);
    this.bgPath.setAttribute('d', dMain);
    this.shPath.setAttribute('d', dSh);
    this.dashPath.setAttribute('d', dDash);

    const still = Math.abs(y - 1) < 0.001 && Math.abs(this.sy.v) < 0.01 && Math.abs(p - 1) < 0.001 && Math.abs(r) < 0.02 && Math.abs(rx) < 0.05 && Math.abs(ry) < 0.05;
    this.zone.style.transform = still ? '' : `rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) rotateZ(${r.toFixed(2)}deg) scale(${((1 + (1 - y) * 0.28) * p).toFixed(3)}, ${(y * p).toFixed(3)})`;

    if (this.hasAttribute('hub') && !this.hovering && still && Math.abs(bow) < .02) this.rest();
    if (this.hovering) {
      this.hoverAcc += dt * 4.5;
      if (this.hoverAcc >= 1) {
        this.hoverAcc -= 1;
        const c = at(this.zone);
        pebble(c.x + rnd(-70, 70), c.y + c.h / 2 + 18, { size: rnd(6.4, 9.6), vy: -rnd(26, 46), life: 0.78 });
      }
    }
  }
}
fx.define('sakuga-dropzone', SakugaDropzone);
}
component(window.SakugaFX);
})();
// Sakuga Power-Charge Hold-to-Confirm Button (<sakuga-hold-button>):
// idle ("Hold to deploy") → charging (lavender progress fill + inward suction lines + pulled 3D rocks + ギギギ...)
// → critical (95% tight squash + jagged hot-pink stress cracks + tension lines)
// → release shatter (inverted dark core + double-layer pink/lavender starburst + tilted 3D shockwave ring + 3D cubes & pink diamonds + twin Yoshinari plumes + ズバァン!!)
// → deployed (calm white "✓ Deployed" + twin pink sparkles)
(() => {
function component(fx) {
const { Spring, clamp, rnd, later, at, esc, suctionLines, inkBurst, ring, smokePlume, yutaponCubes, pebble, shards, ticks, kira, sfx } = fx;

class SakugaHoldButton extends fx.Base {
  static delegates = true;
  static observedAttributes = ['label', 'done-label'];
  static css = `
    :host { display: inline-block; }
    .wrap { position: relative; display: flex; flex-direction: column; align-items: center; gap: 12px; user-select: none; -webkit-user-select: none; }
    .btn { position: relative; min-width: 196px; height: 54px; padding: 0 24px; border: var(--sk-bw) solid var(--sk-ink); border-radius: 16px; background: var(--sk-card); color: var(--sk-ink); box-shadow: 5px 6px 0 var(--sk-soft); overflow: hidden; cursor: pointer; touch-action: none; display: inline-flex; align-items: center; justify-content: center; gap: 8px; font: 800 16px/1 -apple-system, "Segoe UI", system-ui, sans-serif; will-change: transform; }
    .btn.inv { background: var(--sk-ink); color: var(--sk-card); }
    .fill { position: absolute; left: 0; top: 0; bottom: 0; width: 0%; background: var(--sk-soft); z-index: 0; pointer-events: none; }
    .btn.inv .fill { opacity: 0; }
    svg.cracks { position: absolute; inset: 0; width: 100%; height: 100%; z-index: 2; pointer-events: none; opacity: 0; }
    .btn.crit svg.cracks { opacity: 1; }
    svg.cracks path { fill: none; stroke: var(--sk-acc); stroke-width: 3.4; stroke-linecap: round; stroke-linejoin: round; }
    .lbl { position: relative; z-index: 3; display: inline-flex; align-items: center; gap: 8px; }
    .chk { display: none; width: 20px; height: 16px; fill: none; stroke: var(--sk-acc); stroke-width: 4.2; stroke-linecap: round; stroke-linejoin: round; }
    .btn.done .chk { display: block; }
    .tri { display: none; width: 16px; height: 16px; fill: var(--sk-soft); }
    .btn.inv .tri { display: block; }
    .btn.inv .txt, .btn.inv .chk { display: none; }
    .demo-btn { padding: 6px 12px; border: 2px solid var(--sk-ink); border-radius: 9px; background: var(--sk-card); color: var(--sk-ink); font: 700 12px/1 -apple-system, "Segoe UI", system-ui, sans-serif; cursor: pointer; }
    .demo-btn:hover { background: #efeeff; }
  `;

  render() {
    const label = esc(this.getAttribute('label') || 'Hold to deploy');
    return `<div class="wrap">
      <button class="btn" part="button" type="button">
        <span class="fill" aria-hidden="true"></span>
        <svg class="cracks" viewBox="0 0 200 54" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 24 L26 20 L38 29 L56 19 M26 20 L42 0 M38 29 L30 54 M200 30 L170 25 L154 33 L138 22 M170 25 L156 0 M154 33 L166 54"/>
        </svg>
        <span class="lbl">
          <svg class="chk" viewBox="0 0 20 16" aria-hidden="true"><path d="M2.5 8.5l4.8 4.8L17.5 2.5"/></svg>
          <svg class="tri" viewBox="0 0 16 16" aria-hidden="true"><polygon points="2,3 14,3 8,14"/></svg>
          <span class="txt">${label}</span>
        </span>
      </button>
      <button class="demo-btn" type="button">Simulate full charge ▶</button>
    </div>`;
  }

  setup() {
    this.btn = this.$('.btn');
    this.fill = this.$('.fill');
    this.txt = this.$('.txt');
    this.back = this.backLayer();

    this.baseLabel = this.getAttribute('label') || 'Hold to deploy';
    this.doneLabel = this.getAttribute('done-label') || 'Deployed';
    this.holding = false;
    this.demoing = false;
    this.done = false;
    this.charge = 0; // 0..1
    this.seq = 0;
    this.acc = 0;
    this.sfxDone = { gigigi: false, crit: false };

    this.sy = new Spring(1, 520, 14);
    this.pop = new Spring(1, 340, 12);
    this.jit = 0;

    const startHold = (e) => {
      if (e.button && e.button !== 0) return;
      if (this.done) { this.reset(); return; }
      this.seq++;
      this.holding = true;
      this.demoing = false;
      this.sfxDone = { gigigi: false, crit: false };
      this.btn.setPointerCapture?.(e.pointerId);
    };
    const endHold = () => {
      if (!this.holding) return;
      this.holding = false;
      if (!this.done) {
        this.btn.classList.remove('crit');
        this.charge = 0;
        this.fill.style.width = '0%';
        this.txt.textContent = this.baseLabel;
      }
    };
    this.btn.addEventListener('pointerdown', startHold);
    this.btn.addEventListener('pointerup', endHold);
    this.btn.addEventListener('pointercancel', endHold);
    this.btn.addEventListener('keydown', (e) => {
      if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); this.simulateCharge(); }
    });
    this.$('.demo-btn').addEventListener('click', () => this.simulateCharge());
  }

  reset() {
    this.seq++;
    this.holding = false;
    this.demoing = false;
    this.done = false;
    this.charge = 0;
    this.btn.classList.remove('done', 'inv', 'crit');
    this.fill.style.width = '0%';
    this.txt.textContent = this.baseLabel;
    this.sy.x = 0.9; this.sy.to = 1;
  }

  simulateCharge() {
    this.reset();
    const n = ++this.seq;
    this.demoing = true;
    this.sfxDone = { gigigi: false, crit: false };
    // Drive smoothly from 0% → 60% → 95% → 100% release over ~0.58s (matches 5-beat storyboard cleanly!)
    later(10, () => { if (n === this.seq) this.holding = true; });
  }

  triggerRelease() {
    const n = this.seq;
    this.holding = false;
    this.demoing = false;
    this.done = true;
    this.charge = 1;
    this.btn.classList.remove('crit');
    this.btn.classList.add('inv');
    this.sy.x = 0.68; this.sy.to = 1;
    this.pop.x = 1.24; this.pop.to = 1;

    const c = at(this.btn);
    // Beat 4: RELEASE SHATTER! Inverted dark core + huge double-layer pink/lavender starburst + tilted 3D shockwave ring + twin Yoshinari plumes + 3D cubes & pink crystal diamonds + ズバァン!!
    inkBurst(c.x, c.y, { r: 128, spikes: 14, life: 0.28, doubleLayer: true, layer: this.back });
    ring(c.x, c.y, { rx: 108, ry: 34, rot: -0.34, life: 0.28, w: 12 });
    smokePlume(c.x, c.y, { ang: -0.78, startR: 48, len: 108, headR: 26, life: 0.28 });
    smokePlume(c.x, c.y, { ang:  2.36, startR: 48, len: 108, headR: 26, life: 0.28 });
    yutaponCubes(c.x, c.y, { n: 6, speed: 245, size: 14.5, life: 0.30, grav: 220, spread: 34, focal: 175 });
    shards(c.x, c.y, { n: 6, speed: 240, size: 7.0, dir: 0, arc: fx.TAU, grav: 160, life: 0.28, col: fx.P.accent });
    sfx('zubaan', c.x + 2, c.y - 84, { size: 158, rot: -0.07, life: 0.28 });

    // Beat 5: DEPLOYED! Clean calm white button ("✓ Deployed") + twin hot-pink sparkles top-right & bottom-left!
    later(320, () => {
      if (n !== this.seq) return;
      this.btn.classList.remove('inv');
      this.btn.classList.add('done');
      this.fill.style.width = '0%';
      this.txt.textContent = this.doneLabel;
      this.sy.x = 1.12; this.sy.to = 1;
      const topR = at(this.btn, 1, 0), botL = at(this.btn, 0, 1);
      kira(topR.x + 12, topR.y - 6,  { r: 19, life: 0.85 });
      kira(topR.x - 10, topR.y - 24, { r: 10, life: 0.70 });
      kira(botL.x - 14, botL.y + 10, { r: 14, life: 0.80 });
      later(60, () => kira(botL.x + 10, botL.y + 22, { r: 8.5, life: 0.64 }));
    });

    this.emit('confirm');
  }

  frame(dt) {
    if (this.holding && !this.done) {
      const rate = this.demoing ? 1.85 : 1.05;
      this.charge = clamp(this.charge + dt * rate);
      const pct = Math.round(this.charge * 100);
      this.fill.style.width = `${pct}%`;
      this.txt.textContent = `${pct}%`;
      this.jit += dt * 48;

      const c = at(this.btn);
      if (this.charge >= 0.22 && !this.sfxDone.gigigi) {
        this.sfxDone.gigigi = true;
        suctionLines(c.x, c.y, c.w * 0.46, c.h * 0.46, { n: 18, len: 42, life: 0.20 });
        for (const [ox, oy] of [[-78, -42], [78, -46], [-72, 46], [80, 44]]) {
          pebble(c.x + ox, c.y + oy, { size: rnd(8.5, 11.5), vy: oy > 0 ? -38 : 34, drift: ox > 0 ? -36 : 36, life: 0.22 });
        }
        sfx('gigigi', c.x + 4, c.y - 62, { size: 112, rot: -0.06, life: 0.22 });
      }
      if (this.charge >= 0.74 && !this.sfxDone.crit) {
        this.sfxDone.crit = true;
        this.btn.classList.add('crit');
        this.sy.x = 0.84; this.sy.to = 0.88;
        ticks(c.x - c.w * 0.48, c.y - 28, { dir: -2.35, n: 2, r: 6, len: 18, life: 0.16 });
        ticks(c.x + c.w * 0.48, c.y - 28, { dir: -0.78, n: 2, r: 6, len: 18, life: 0.16 });
        ticks(c.x - c.w * 0.48, c.y + 28, { dir:  2.35, n: 2, r: 6, len: 18, life: 0.16 });
        ticks(c.x + c.w * 0.48, c.y + 28, { dir:  0.78, n: 2, r: 6, len: 18, life: 0.16 });
      }
      if (this.charge >= 1) this.triggerRelease();
    }

    const y = this.sy.step(dt), p = this.pop.step(dt);
    const vibX = this.holding ? Math.sin(this.jit) * (1.2 + this.charge * 2.8) : 0;
    const vibY = this.holding ? Math.cos(this.jit * 1.3) * (0.8 + this.charge * 1.8) : 0;
    const still = !this.holding && Math.abs(y - 1) < 0.001 && Math.abs(this.sy.v) < 0.01 && Math.abs(p - 1) < 0.001;
    this.btn.style.transform = still ? '' : `translate(${vibX.toFixed(1)}px, ${vibY.toFixed(1)}px) scale(${((1 + (1 - y) * 0.24) * p).toFixed(3)}, ${(y * p).toFixed(3)})`;
  }
}
fx.define('sakuga-hold-button', SakugaHoldButton);
}
component(window.SakugaFX);
})();
// Sakuga Input: a text field that kicks up dust. Focus it and wedges fly off the corner; every key throws a puff of dust (and now and then
// a chip) from where the caret is, and the box gives a little.
//
// One file, no dependencies. Load it with a script tag and use <sakuga-input label="Name" placeholder="Type something"></sakuga-input>.
// Read and set el.value. It fires input and change like a text input. With a name, it is sent with its form.
(() => {
function component(fx) {
const { Spring, rnd, at, esc, ticks, lines, puff, shards } = fx;
const TYPES = ['text', 'email', 'search', 'url', 'tel', 'password'];

class SakugaInput extends fx.Base {
  static delegates = true;
  static formAssociated = true;
  static observedAttributes = ['value', 'placeholder', 'disabled', 'label'];
  static css = `
    input { width: var(--sk-input-width, 230px); max-width: 100%; padding: 13px 16px; border: var(--sk-bw) solid var(--sk-ink); border-radius: var(--sk-r); background: var(--sk-card); box-shadow: var(--sk-sh); font-weight: 600; font-size: 16px; outline: none; caret-color: var(--sk-ink); will-change: transform; }
    input::placeholder { color: var(--sk-dim); } input:disabled { opacity: .5; }`;
  get value() { return this.inp ? this.inp.value : this.getAttribute('value') || ''; }
  set value(v) { if (this.inp) { this.inp.value = v; this.internals.setFormValue(this.inp.value); } else this.setAttribute('value', v); }
  get disabled() { return this.hasAttribute('disabled'); }
  set disabled(v) { this.toggleAttribute('disabled', !!v); }
  attributeChangedCallback(name, _, v) {
    if (!this.inp) return;
    if (name === 'value') this.value = v ?? ''; else if (name === 'disabled') this.inp.disabled = this.disabled;
    else if (name === 'label') this.inp.setAttribute('aria-label', v || 'Text'); else this.inp.placeholder = v ?? '';
  }
  render() {
    const a = (n, d = '') => esc(this.getAttribute(n) ?? d), type = TYPES.includes(this.getAttribute('type')) ? this.getAttribute('type') : 'text';
    return `<input part="input" type="${type}" value="${a('value')}" placeholder="${a('placeholder')}" aria-label="${a('label', 'Text')}" autocomplete="${a('autocomplete', 'off')}"${this.disabled ? ' disabled' : ''}>`;
  }
  setup() {
    const inp = this.inp = this.$('input'), m = document.createElement('canvas').getContext('2d'); this.s = new Spring(1, 700, 16); this.internals.setFormValue(inp.value);
    inp.addEventListener('focus', () => { const c = at(inp, 1, 0); this.s.x = 1.04; ticks(c.x - 6, c.y - 4, { dir: -1.05, n: 3, r: 5, len: 17, fan: 0.36, life: 0.5 }); });
    inp.addEventListener('input', () => {   // every key kicks up a little dust where the caret is
      this.internals.setFormValue(inp.value);
      const cs = getComputedStyle(inp); m.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const shown = inp.type === 'password' ? '•'.repeat(inp.selectionStart ?? inp.value.length) : inp.value.slice(0, inp.selectionStart ?? inp.value.length);
      const c = at(inp, 0, 0.5), x = c.x + 18 + Math.min(c.w - 38, m.measureText(shown).width);
      this.s.x = 0.985; puff(x, c.y + 10, { size: rnd(4, 6), n: 2, vy: -22, vx: rnd(-10, 10), life: 0.4 }); if (Math.random() < 0.35) shards(x, c.y + 6, { n: 2, speed: 110, size: 3, life: 0.5 });
    });
    inp.addEventListener('change', () => this.dispatchEvent(new Event('change', { bubbles: true })));
  }
  frame(dt) { const y = this.s.step(dt); this.inp.style.transform = Math.abs(y - 1) < 0.0006 ? '' : `scale(${y})`; }
}
fx.define('sakuga-input', SakugaInput);
}

component(window.SakugaFX);
})();
// Sakuga Itano Circus Notification Stack (<sakuga-notify-stack>):
// Continuous 60fps Itano Circus motion — incoming toast swoops on a corkscrew contrail & lands pixel-exact into slot 0 while siblings glide smoothly down;
// Clear All launches each real DOM toast from its exact (x, y, w, h, 0°) along 3 intersecting corkscrew contrails straight into synchronized mid-air Yoshinari bursts right at the missiles' tips!
(() => {
function component(fx) {
const { Spring, later, at, esc, itanoContrail, smokePlume, inkBurst, yutaponCubes, smokeRingWisp, kira, sfx } = fx;

const SEED = ['Build passed', 'PR #42 merged', 'Deploy ready'];
const EXTRA = ['Tests green', 'PR #43 merged', 'Release v2.1', 'Build passed'];

class SakugaNotifyStack extends fx.Base {
  static delegates = true;
  static css = `
    :host { display: inline-block; width: 224px; }
    .stage { position: relative; min-height: 184px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; user-select: none; -webkit-user-select: none; }
    .body { position: relative; width: 100%; min-height: 142px; display: flex; flex-direction: column; justify-content: flex-start; padding-top: 2px; }
    .stack { width: 100%; display: flex; flex-direction: column; gap: 8px; }
    .toast { position: relative; width: 100%; padding: 10px 14px; border: var(--sk-bw) solid var(--sk-ink); border-radius: 12px; background: var(--sk-card); color: var(--sk-ink); box-shadow: 4px 5px 0 var(--sk-soft); display: flex; align-items: center; justify-content: space-between; font: 800 13.5px/1.15 -apple-system, "Segoe UI", system-ui, sans-serif; will-change: transform; cursor: pointer; }
    .toast.ghost { visibility: hidden; pointer-events: none; }
    .toast .x { font-size: 13px; color: var(--sk-dim); font-weight: 800; }
    .toast:hover .x { color: var(--sk-acc); }
    .empty { position: absolute; left: 0; right: 0; top: 50%; margin-top: -22px; padding: 12px 16px; border: var(--sk-bw) solid var(--sk-ink); border-radius: 13px; background: var(--sk-card); color: var(--sk-ink); box-shadow: 4px 5px 0 var(--sk-soft); text-align: center; font: 800 14px/1.15 -apple-system, "Segoe UI", system-ui, sans-serif; opacity: 0; pointer-events: none; transition: opacity .18s ease-out; will-change: transform, opacity; }
    .empty.show { opacity: 1; pointer-events: auto; }
    .acts { display: flex; gap: 8px; transition: opacity .16s; }
    .acts.dim { opacity: 0.25; pointer-events: none; }
    .clear { padding: 6px 14px; border: 0; border-radius: 999px; background: var(--sk-ink); color: var(--sk-card); font: 800 12px/1 -apple-system, "Segoe UI", system-ui, sans-serif; cursor: pointer; transition: opacity .15s; }
    .clear.hide { display: none; }
    .add-btn { padding: 6px 12px; border: 2px solid var(--sk-ink); border-radius: 999px; background: var(--sk-card); color: var(--sk-ink); font: 700 12px/1 -apple-system, "Segoe UI", system-ui, sans-serif; cursor: pointer; }
    .add-btn:hover { background: #efeeff; }
  `;

  render() {
    return `<div class="stage">
      <div class="body">
        <div class="stack" part="stack"></div>
        <div class="empty" part="empty">All caught up</div>
      </div>
      <div class="acts">
        <button class="clear" type="button">Clear all</button>
        <button class="add-btn" type="button">+ Incoming</button>
      </div>
    </div>`;
  }

  setup() {
    this.stage = this.$('.stage');
    this.body = this.$('.body');
    this.stack = this.$('.stack');
    this.emptyEl = this.$('.empty');
    this.clearBtn = this.$('.clear');
    this.acts = this.$('.acts');
    this.back = this.backLayer();
    this.items = [...SEED];
    this.nextExtra = 0;
    this.seq = 0;
    this.rowY = [];
    this.rowSy = [];
    this.emptySc = new Spring(0, 360, 20);
    this.renderStack();

    this.clearBtn.addEventListener('click', () => this.clearAll());
    this.$('.add-btn').addEventListener('click', () => this.incoming(EXTRA[this.nextExtra++ % EXTRA.length]));
  }

  renderStack(hideIdx = -1, slideFrom = 0, slideFromIdx = 0) {
    this.clearBtn.classList.toggle('hide', this.items.length === 0);
    this.emptyEl.classList.toggle('show', this.items.length === 0);
    if (this.items.length === 0) this.emptySc.to = 1;
    else { this.emptySc.x = 0; this.emptySc.to = 0; }

    this.stack.innerHTML = this.items.map((txt, i) => `<div class="toast${i === hideIdx ? ' ghost' : ''}" data-i="${i}" role="button" tabindex="0"><span>${esc(txt)}</span><span class="x" aria-hidden="true">×</span></div>`).join('');
    this.rowEls = this.$$('.toast');
    this.rowY = this.rowEls.map((_, i) => {
      const startY = i >= slideFromIdx && i !== hideIdx ? slideFrom : 0;
      const sp = new Spring(startY, 340, 22);
      sp.to = 0;
      return sp;
    });
    this.rowSy = this.rowEls.map(() => new Spring(1, 460, 16));
    this.rowEls.forEach((el) => {
      el.addEventListener('click', () => this.dismissOne(+el.dataset.i));
    });
  }

  // Smooth continuous incoming flight: existing rows glide smoothly down to make room while the new toast sweeps around the left flank on a billowing corkscrew contrail & lands pixel-exact into slot 0 at 0°!
  incoming(label = 'Tests green') {
    const n = ++this.seq;
    // Reserve slot 0 immediately (invisible placeholder) so siblings glide smoothly down from their exact old slots AND we have exact pixel landing coordinates!
    this.items = [label, ...this.items].slice(0, 3);
    this.emptyEl.classList.remove('show');
    this.acts.classList.remove('dim');
    this.renderStack(0, -48, 1);
    const slot0 = this.rowEls[0];
    const target = at(slot0);
    // Cubic Bézier swooping cleanly out around the left flank & gliding horizontally into exact slot 0 so smoke trails off the left edge (never obscuring label text!)
    const p0x = target.x - 168, p0y = target.y + 70;
    const p1x = target.x - 204, p1y = target.y - 44;
    const p2x = target.x - 118, p2y = target.y - 14;
    const p3x = target.x,       p3y = target.y;

    itanoContrail((u) => {
      const m = 1 - u;
      const bx = m * m * m * p0x + 3 * m * m * u * p1x + 3 * m * u * u * p2x + u * u * u * p3x;
      const by = m * m * m * p0y + 3 * m * m * u * p1y + 3 * m * u * u * p2y + u * u * u * p3y;
      const s = Math.sin(u * Math.PI);
      const rip = 10 * Math.sin(u * Math.PI * 3) * s;
      return [bx + rip * 0.4, by + rip];
    }, {
      width: 18, life: 0.50, flightFrac: 0.62, cardLabel: label, flames: false,
      cardW: target.w, cardH: target.h, startScale: 0.78, alignEnd: true, bankScale: 0.42, trailLayer: this.back,
      // Exact rAF-locked handoff at u = 1 (0ms drift!): real DOM toast appears with juicy landing squash while smoke disperses cleanly to the left!
      onArrive: () => {
        if (n !== this.seq) return;
        slot0.classList.remove('ghost');
        this.rowSy[0].x = 0.84; this.rowSy[0].to = 1;
      },
    });
    sfx('hyururu', target.x - 122, target.y - 102, { size: 96, rot: -0.14, life: 0.28 });
  }

  dismissOne(idx) {
    const el = this.rowEls[idx];
    const label = this.items[idx] || '';
    if (!el) return;
    const r = at(el);
    const endX = r.x + 124, endY = r.y - 92;

    itanoContrail((u) => {
      const loop = Math.sin(u * Math.PI);
      return [
        r.x + (endX - r.x) * u + Math.sin(u * Math.PI * 2) * 24 * loop,
        r.y + (endY - r.y) * u - Math.sin(u * Math.PI * 1.5) * 18 * loop,
      ];
    }, {
      width: 15, life: 0.46, flightFrac: 0.60, cardLabel: label, flames: true,
      cardW: r.w, cardH: r.h, endW: 132, endH: 32, alignStart: true,
      onArrive: () => {
        smokePlume(endX, endY, { ang: -0.78, startR: 4, len: 58, headR: 22, life: 0.30 });
        sfx('bon', endX, endY - 40, { size: 88, rot: -0.08, life: 0.30 });
      },
    });

    this.items.splice(idx, 1);
    this.renderStack(-1, 48, idx);
    if (this.items.length === 0) {
      this.emptySc.x = 0.76; this.emptySc.to = 1;
    }
  }

  // Smooth continuous CLEAR ALL: launches EACH real DOM toast from its exact (x, y, w, h, 0°) along 3 intersecting corkscrew contrails,
  // smoothly foreshortening into flaming missiles & detonating 3 synchronized Yoshinari bursts on the EXACT rAF arrival frame!
  clearAll() {
    if (!this.items.length) return;
    const n = ++this.seq;
    const rects = this.rowEls.map((el) => at(el));
    const labels = [...this.items];
    const c = at(this.body);

    // Clear list visually (keep empty card hidden until mid-air detonation clears!)
    this.items = [];
    this.stack.innerHTML = '';
    this.rowEls = [];
    this.clearBtn.classList.add('hide');
    this.acts.classList.add('dim');

    // 3 distinct wide-fanned continuous corkscrew paths from each card's exact (r.x, r.y) to 3 well-spaced mid-air detonation points!
    const targets = [
      { ex: c.x - 122, ey: c.y - 90,  kickX: -62, loopSign: -1, rad: 38 },
      { ex: c.x + 8,   ey: c.y - 124, kickX:  18, loopSign:  1, rad: 32 },
      { ex: c.x + 124, ey: c.y - 78,  kickX:  68, loopSign:  1, rad: 40 },
    ];
    rects.forEach((r, i) => {
      const tg = targets[i % targets.length];
      itanoContrail((u) => {
        const s = Math.sin(u * Math.PI);
        const a = tg.loopSign * u * Math.PI * 1.9;
        const bx = r.x + (tg.ex - r.x) * u + tg.kickX * s * (1 - u * 0.4);
        const by = r.y + (tg.ey - r.y) * u;
        return [bx + Math.sin(a) * tg.rad * s, by + (1 - Math.cos(a)) * (tg.rad * 0.36) * s];
      }, {
        width: 17, life: 0.50, flightFrac: 0.60, cardLabel: labels[i], flames: true,
        cardW: r.w, cardH: r.h, endW: 128, endH: 32, alignStart: true, bankScale: 0.54,
        // Exact frame-locked synchronized detonation on missile arrival (ZERO drift!)
        onArrive: i === 0 ? () => {
          if (n !== this.seq) return;
          inkBurst(c.x + 4, c.y - 76, { r: 74, spikes: 10, life: 0.28, doubleLayer: true, layer: this.back });
          rects.forEach((_, j) => {
            const tgj = targets[j % targets.length];
            const ang = Math.atan2(tgj.ey - c.y, tgj.ex - c.x);
            smokePlume(tgj.ex, tgj.ey, { ang, startR: 4, len: 54, headR: 28, life: 0.30 });
          });
          yutaponCubes(c.x, c.y - 72, { n: 5, speed: 185, size: 11.0, life: 0.30, grav: 170, spread: 56, focal: 175 });
          sfx('bon', c.x + 2, c.y + 62, { size: 132, rot: -0.06, life: 0.28 });

          // Smoothly glide "All caught up" into view as the smoke bursts finish clearing!
          later(230, () => {
            if (n !== this.seq) return;
            this.acts.classList.remove('dim');
            this.emptyEl.classList.add('show');
            this.emptySc.x = 0.76; this.emptySc.to = 1;
            const e = at(this.emptyEl);
            smokeRingWisp(e.x + 8, e.y - 24, { r: 28, life: 0.90 });
            kira(e.x + 54, e.y - 74, { r: 15, life: 0.82 });
            kira(e.x - 24, e.y - 44, { r: 9.5, life: 0.70 });
          });
        } : null,
      });
    });
    sfx('shubaba', c.x + 4, c.y + 88, { size: 108, rot: -0.07, life: 0.26 });

    this.emit('clear');
  }

  frame(dt) {
    for (let i = 0; i < (this.rowEls?.length || 0); i++) {
      const y = this.rowY[i].step(dt), sy = this.rowSy[i].step(dt);
      const still = Math.abs(y) < 0.2 && Math.abs(sy - 1) < 0.002;
      this.rowEls[i].style.transform = still ? '' : `translateY(${y.toFixed(1)}px) scale(${(1 + (1 - sy) * 0.16).toFixed(3)}, ${sy.toFixed(3)})`;
    }
    const es = Math.max(0, this.emptySc.step(dt));
    if (this.emptyEl.classList.contains('show')) {
      this.emptyEl.style.transform = Math.abs(es - 1) < 0.002 ? '' : `scale(${es.toFixed(3)})`;
    }
  }
}
fx.define('sakuga-notify-stack', SakugaNotifyStack);
}
component(window.SakugaFX);
})();
// Sakuga Combo-Chain OTP Input: 4-hit escalating anime combo — stamp hits (カッ!) → box-to-box lightning link + 3D cubes (バチッ!)
// → 4th-digit full-row electric Kutsuna starburst finisher (ドン!) → verified badge & sparkles
(() => {
function component(fx) {
const { Spring, later, at, focusLines, animeBolt, inkBurst, yutaponCubes, puff, ticks, kira, sfx } = fx;

class SakugaOtp extends fx.Base {
  static delegates = true;
  static css = `
    :host { display: inline-block; }
    .wrap { position: relative; display: flex; flex-direction: column; align-items: center; gap: 16px; user-select: none; -webkit-user-select: none; }
    .row { position: relative; display: inline-flex; align-items: center; gap: 10px; }
    .cell { position: relative; width: 48px; height: 56px; border: var(--sk-bw) solid var(--sk-ink); border-radius: 13px; background: var(--sk-card); box-shadow: 4px 5px 0 var(--sk-soft); display: flex; align-items: center; justify-content: center; will-change: transform; transition: background .14s; }
    .cell.hot { background: #e8e6ff; }
    .cell.done { background: #d5d1ff; }
    .cell input { width: 100%; height: 100%; border: 0; outline: 0; background: transparent; text-align: center; font: 900 24px/1 -apple-system, "Segoe UI", system-ui, sans-serif; color: var(--sk-ink); caret-color: var(--sk-acc); }
    .badge { position: absolute; right: -12px; top: -12px; z-index: 6; width: 26px; height: 26px; border-radius: 50%; background: var(--sk-acc); border: 2.5px solid var(--sk-ink); display: flex; align-items: center; justify-content: center; pointer-events: none; opacity: 0; will-change: transform; }
    .badge.show { opacity: 1; }
    .badge svg { width: 14px; height: 14px; fill: none; stroke: #fff; stroke-width: 3.4; stroke-linecap: round; stroke-linejoin: round; }
    .demo-btn { padding: 6px 12px; border: 2px solid var(--sk-ink); border-radius: 9px; background: var(--sk-card); color: var(--sk-ink); font: 700 12px/1 -apple-system, "Segoe UI", system-ui, sans-serif; cursor: pointer; }
    .demo-btn:hover { background: #efeeff; }
  `;

  render() {
    return `<div class="wrap">
      <div class="row" part="row">
        ${[0, 1, 2, 3].map((i) => `<div class="cell" data-i="${i}"><input type="text" inputmode="numeric" maxlength="1" autocomplete="one-time-code" aria-label="Digit ${i + 1}"></div>`).join('')}
        <span class="badge" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M3 8.5l3.2 3.2L13 4.5"/></svg></span>
      </div>
      <button class="demo-btn" type="button">Simulate 4-hit combo ▶</button>
    </div>`;
  }

  setup() {
    this.row = this.$('.row');
    this.cells = this.$$('.cell');
    this.inputs = this.$$('input');
    this.badge = this.$('.badge');
    this.back = this.backLayer();

    this.sy = this.cells.map(() => new Spring(1, 480, 13));
    this.pop = this.cells.map(() => new Spring(1, 340, 12));
    this.badgeSc = new Spring(0, 440, 12);
    this.seq = 0;

    this.inputs.forEach((inp, i) => {
      inp.addEventListener('input', () => {
        const ch = (inp.value || '').replace(/\D/g, '').slice(-1);
        inp.value = ch;
        if (ch) {
          this.hit(i);
          if (i < 3) this.inputs[i + 1].focus();
        } else {
          this.cells[i].classList.remove('hot', 'done');
          this.badge.classList.remove('show');
          this.badgeSc.to = 0;
        }
      });
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Backspace' && !inp.value && i > 0) this.inputs[i - 1].focus();
      });
      inp.addEventListener('paste', (e) => {
        const txt = (e.clipboardData?.getData('text') || '').replace(/\D/g, '').slice(0, 4);
        if (txt.length >= 2) {
          e.preventDefault();
          this.runDigits(txt.padEnd(4, '0').slice(0, 4));
        }
      });
    });

    this.$('.demo-btn').addEventListener('click', () => this.simulateCombo());
  }

  clearAll() {
    this.seq++;
    this.inputs.forEach((inp, i) => {
      inp.value = '';
      this.cells[i].classList.remove('hot', 'done');
    });
    this.badge.classList.remove('show');
    this.badgeSc.x = 0; this.badgeSc.to = 0;
  }

  simulateCombo() {
    this.runDigits('4720');
  }

  runDigits(code = '4720') {
    this.clearAll();
    const n = ++this.seq;
    [0, 1, 2, 3].forEach((i) => {
      later(i * 220, () => {
        if (n !== this.seq) return;
        this.inputs[i].value = code[i];
        this.hit(i);
      });
    });
  }

  hit(i) {
    const n = this.seq;
    const c = at(this.cells[i]);
    const filled = this.inputs.filter((x) => x.value).length;

    if (i === 0 || i === 1) {
      // Hits 1–2: Snappy stamp squash + radial manga speed lines + 4 diagonal lavender puffs + カッ! (matching concept-k Panel 2!)
      this.sy[i].x = 0.72; this.sy[i].to = 1;
      this.pop[i].x = 1.18; this.pop[i].to = 1;
      focusLines(c.x, c.y, { rx: 46, ry: 48, outer: 158, n: 26, life: 0.19, layer: this.back });
      puff(c.x - 32, c.y - 32, { size: 9.0, n: 3, vx: -18, vy: -14, life: 0.21 });
      puff(c.x + 32, c.y - 32, { size: 9.0, n: 3, vx:  18, vy: -14, life: 0.21 });
      puff(c.x - 32, c.y + 32, { size: 9.0, n: 3, vx: -18, vy:  12, life: 0.21 });
      puff(c.x + 32, c.y + 32, { size: 9.0, n: 3, vx:  18, vy:  12, life: 0.21 });
      if (i === 1) sfx('ka', c.x - 6, c.y - 62, { size: 96, rot: -0.08, life: 0.19 });
    } else if (i === 2) {
      // Hit 3 (COMBO HEAT!): Hot-pink zigzag lightning bolt across Box 2 → Box 3 + 3D cubes flying cleanly ABOVE & BELOW row + バチッ! (matching concept-k Panel 3!)
      this.cells[i].classList.add('hot');
      this.sy[i].x = 0.66; this.sy[i].to = 1;
      this.pop[i].x = 1.22; this.pop[i].to = 1;
      const prev = at(this.cells[1]);
      animeBolt(prev.x - 16, prev.y + 22, c.x + 18, c.y - 24, { width: 12, color: 'pink', life: 0.21 });
      yutaponCubes(c.x - 8, c.y - 44, { n: 3, speed: 155, size: 12.5, life: 0.22, grav: 210, spread: 34, dir: -1.55, arc: 1.4, focal: 180 });
      yutaponCubes(c.x - 8, c.y + 44, { n: 3, speed: 155, size: 12.5, life: 0.22, grav: 210, spread: 34, dir:  1.55, arc: 1.4, focal: 180 });
      ticks(c.x - 8, c.y - 34, { dir: -Math.PI / 2, n: 3, r: 8, len: 16, fan: 0.85, life: 0.20 });
      ticks(c.x - 8, c.y + 34, { dir:  Math.PI / 2, n: 3, r: 8, len: 16, fan: 0.85, life: 0.20 });
      sfx('bachi', (prev.x + c.x) * 0.5 + 4, c.y - 68, { size: 112, rot: -0.08, life: 0.20 });
    }

    // 4th-digit FINISHER! Layered double starburst (lavender outer + hot-pink inner) + full-row pink/white bolt + flanking 3D cubes + ドン! (matching concept-k Panel 4!)
    if (filled === 4) {
      const r = at(this.row);
      const first = at(this.cells[0]), last = at(this.cells[3]);
      this.cells.forEach((cell, q) => {
        this.sy[q].x = 0.68; this.sy[q].to = 1;
        this.pop[q].x = 1.18; this.pop[q].to = 1;
      });
      inkBurst(r.x, r.y, { r: 148, spikes: 14, life: 0.29, doubleLayer: true, layer: this.back });
      animeBolt(first.x - 24, first.y + 24, last.x + 24, last.y - 26, { width: 15, color: 'pink', life: 0.29 });
      yutaponCubes(r.x - 42, r.y - 54, { n: 3, speed: 190, size: 13.5, life: 0.30, grav: 220, spread: 36, dir: -2.05, arc: 1.1, focal: 180 });
      yutaponCubes(r.x + 48, r.y + 46, { n: 3, speed: 190, size: 13.5, life: 0.30, grav: 220, spread: 36, dir:  0.85, arc: 1.1, focal: 180 });
      sfx('don', r.x + 4, r.y - 78, { size: 152, rot: -0.07, life: 0.29 });

      // Beat 5: VERIFIED! Clean lavender locked row + hot-pink circular checkmark badge + 4 framing hot-pink sparkles (matching concept-k Panel 5!)
      later(360, () => {
        if (n !== this.seq) return;
        this.cells.forEach((cell) => { cell.classList.remove('hot'); cell.classList.add('done'); });
        this.badge.classList.add('show');
        this.badgeSc.x = 0.2; this.badgeSc.to = 1;
        kira(first.x - 14, first.y - 42, { r: 17, life: 0.85 });
        kira(last.x + 22,  last.y - 36,  { r: 12, life: 0.78 });
        kira(first.x - 18, first.y + 42, { r: 11, life: 0.76 });
        later(55, () => kira(last.x + 12, last.y + 44, { r: 15, life: 0.82 }));
      });
      const code = this.inputs.map((x) => x.value).join('');
      this.emit('complete', { code });
    }
  }

  frame(dt) {
    for (let i = 0; i < this.cells.length; i++) {
      const y = this.sy[i].step(dt), p = this.pop[i].step(dt);
      const still = Math.abs(y - 1) < 0.001 && Math.abs(this.sy[i].v) < 0.01 && Math.abs(p - 1) < 0.001;
      this.cells[i].style.transform = still ? '' : `scale(${((1 + (1 - y) * 0.24) * p).toFixed(3)}, ${(y * p).toFixed(3)})`;
    }
    const bs = Math.max(0, this.badgeSc.step(dt));
    if (this.badge.classList.contains('show')) this.badge.style.transform = `scale(${bs.toFixed(3)})`;
  }
}
fx.define('sakuga-otp', SakugaOtp);
}
component(window.SakugaFX);
})();
// Sakuga Ninja-Scroll Unfurl Popover (<sakuga-popover>):
// Continuous 60fps scroll animation — fluffy ninja smoke poof parts directly into the REAL DOM popover continuously unrolling behind a lockstep 3D spinning scroll roller + twin curling wind ribbons;
// closing continuously rolls the real popover UP from bottom to top into a thickening 3D cylinder that pops into a hollow O-ring smoke cloud (trigger button never blinks away!)
(() => {
function component(fx) {
const { Spring, clamp, back, inn, later, at, esc, add, P, puff, scrollUnfurl, scrollRollShut, kira, sfx } = fx;

class SakugaPopover extends fx.Base {
  static delegates = true;
  static observedAttributes = ['label'];
  static css = `
    :host { display: inline-block; width: 176px; }
    .wrap { position: relative; display: flex; flex-direction: column; align-items: center; user-select: none; -webkit-user-select: none; }
    .trig { position: relative; z-index: 4; display: inline-flex; align-items: center; gap: 8px; padding: 10px 18px; border: var(--sk-bw) solid var(--sk-ink); border-radius: 999px; background: var(--sk-card); color: var(--sk-ink); font: 800 15px/1 -apple-system, "Segoe UI", system-ui, sans-serif; box-shadow: 4px 5px 0 var(--sk-soft); cursor: pointer; touch-action: manipulation; will-change: transform; }
    .pop { position: relative; z-index: 3; width: 164px; margin-top: 12px; border: var(--sk-bw) solid var(--sk-ink); border-radius: 14px; background: var(--sk-card); box-shadow: 5px 6px 0 var(--sk-soft); padding: 6px 0; opacity: 0; pointer-events: none; will-change: clip-path, transform; }
    .pop.vis { opacity: 1; }
    .pop.ready { pointer-events: auto; }
    .pop::before { content: ''; position: absolute; left: 50%; top: -8px; width: 12px; height: 12px; margin-left: -6px; background: var(--sk-card); border-left: var(--sk-bw) solid var(--sk-ink); border-top: var(--sk-bw) solid var(--sk-ink); transform: rotate(45deg); }
    .item { position: relative; width: 100%; padding: 9px 14px; border: 0; background: transparent; color: var(--sk-ink); text-align: left; font: 700 14px/1.2 -apple-system, "Segoe UI", system-ui, sans-serif; cursor: pointer; display: flex; align-items: center; justify-content: space-between; }
    .item:hover, .item.active { background: #e8e5ff; }
    .item:hover::before, .item.active::before { content: ''; position: absolute; left: 0; top: 3px; bottom: 3px; width: 4.5px; border-radius: 0 4px 4px 0; background: var(--sk-acc); }
  `;

  render() {
    const label = esc(this.getAttribute('label') || 'Actions');
    return `<div class="wrap">
      <button class="trig" part="trigger" type="button" aria-expanded="false"><span>${label}</span><span>▾</span></button>
      <div class="pop" part="popover" role="menu">
        <button class="item active" type="button" role="menuitem">Duplicate</button>
        <button class="item" type="button" role="menuitem">Share link</button>
        <button class="item" type="button" role="menuitem">Archive</button>
      </div>
    </div>`;
  }

  setup() {
    this.trig = this.$('.trig');
    this.pop = this.$('.pop');
    this.items = this.$$('.item');
    this.back = this.backLayer();
    this._open = false;
    this._p = 0;
    this.seq = 0;
    this.tsy = new Spring(1, 520, 16);

    this.trig.addEventListener('click', () => (this._open ? this.close() : this.open()));
    this.items.forEach((it) => {
      it.addEventListener('click', () => {
        this.items.forEach((x) => x.classList.remove('active'));
        it.classList.add('active');
        this.emit('action', { action: it.textContent.trim() });
        this.close();
      });
    });
  }

  setClip(p) {
    this._p = clamp(p);
    if (this._p >= 0.996) {
      this.pop.style.clipPath = '';
    } else if (this._p <= 0.008) {
      this.pop.style.clipPath = 'inset(0px -14px 100% -14px)';
    } else {
      const top = (-12 * clamp(this._p / 0.14)).toFixed(1);
      const botPct = ((1 - this._p) * 100).toFixed(2);
      const shReveal = (this._p > 0.84 ? ((this._p - 0.84) / 0.16) * 14 : 0).toFixed(1);
      this.pop.style.clipPath = `inset(${top}px -14px calc(${botPct}% - ${shReveal}px) -14px)`;
    }
  }

  open() {
    if (this._open) return;
    const n = ++this.seq;
    this._open = true;
    this.trig.setAttribute('aria-expanded', 'true');
    this.tsy.x = 0.86; this.tsy.to = 1;

    const t = at(this.trig);
    // Outward-parting ninja seam smoke puffs positioned cleanly below & outside the trigger flanks (never covering Actions or menu text!)
    puff(t.x - 56, t.y + 38, { size: 13, n: 4, vx: -62, vy: 8, life: 0.18 });
    puff(t.x + 56, t.y + 38, { size: 13, n: 4, vx:  62, vy: 8, life: 0.18 });
    add(0.16, (k, tm) => {
      const s = back(clamp(tm / 0.04)) * (1 - inn(clamp((k - 0.48) / 0.52)));
      if (s < 0.08) return;
      const g = fx.g;
      for (const [ox, oy, ang, len, w] of [
        [-64, -18, -2.35, 28, 9.5], [56, -20, -1.05, 30, 9.0],
        [68,  20,  0.18, 26, 8.5], [-64, 42,  2.55, 24, 7.5],
      ]) {
        const ca = Math.cos(ang), sa = Math.sin(ang), nx = -sa, ny = ca;
        const x0 = t.x + ox, y0 = t.y + oy, x1 = x0 + ca * len * s, y1 = y0 + sa * len * s;
        g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1 + nx * w * 0.5 * s, y1 + ny * w * 0.5 * s); g.lineTo(x1 - nx * w * 0.5 * s, y1 - ny * w * 0.5 * s);
        g.closePath(); g.fillStyle = P.accent; g.fill();
      }
    });
    sfx('pon', t.x + 98, t.y - 16, { size: 74, rot: -0.10, life: 0.11 });

    // INSTANT continuous 60fps scroll unfurl: real DOM .pop unrolls smoothly from 0 → 1 in exact lockstep behind the spinning 3D scroll roller!
    this.pop.classList.add('vis');
    this.setClip(this._p);
    const pr = at(this.pop);
    const topY = pr.y - pr.h * 0.5;
    scrollUnfurl(pr.x, topY, pr.w, pr.h, {
      life: 0.34,
      startP: this._p,
      isAlive: () => n === this.seq,
      onStep: (p) => { if (n === this.seq) this.setClip(p); },
      onDone: () => {
        if (n !== this.seq || !this._open) return;
        this.setClip(1);
        this.pop.classList.add('ready');
        const tr = at(this.trig, 1, 0), bl = at(this.pop, 0, 1);
        kira(tr.x + 8, tr.y - 10, { r: 14, life: 0.30 });
        kira(bl.x - 10, bl.y + 6, { r: 11, life: 0.28 });
      },
    });
    later(125, () => {
      if (n !== this.seq || !this._open) return;
      sfx('shururu', pr.x, topY + pr.h + 36, { size: 96, rot: -0.06, life: 0.24 });
    });

    this.emit('toggle', { open: true });
  }

  close() {
    if (!this._open) return;
    const n = ++this.seq;
    this._open = false;
    this.trig.setAttribute('aria-expanded', 'false');
    this.pop.classList.remove('ready');
    this.tsy.x = 0.90; this.tsy.to = 1;

    const pr = at(this.pop);
    const topY = pr.y - pr.h * 0.5;
    // INSTANT continuous S-curve scroll roll-up: rolls real DOM .pop smoothly upward into thickening 3D cylinder that pops briskly into an expanding hollow O-ring cloud (trigger NEVER blinks!)
    scrollRollShut(pr.x, topY, pr.w, pr.h, {
      life: 0.40,
      startP: this._p,
      isAlive: () => n === this.seq,
      onStep: (p) => {
        if (n !== this.seq) return;
        this.setClip(p);
        if (p <= 0.015) this.pop.classList.remove('vis');
      },
      onDone: () => {
        if (n !== this.seq || this._open) return;
        this.setClip(0);
        this.pop.classList.remove('vis');
      },
    });
    later(150, () => {
      if (n !== this.seq) return;
      sfx('shu', pr.x, topY + 102, { size: 96, rot: -0.07, life: 0.24 });
    });

    this.emit('toggle', { open: false });
  }

  frame(dt) {
    const ty = this.tsy.step(dt);
    const tStill = Math.abs(ty - 1) < 0.001 && Math.abs(this.tsy.v) < 0.01;
    this.trig.style.transform = tStill ? '' : `scale(${(1 + (1 - ty) * 0.2).toFixed(3)}, ${ty.toFixed(3)})`;
  }
}
fx.define('sakuga-popover', SakugaPopover);
}
component(window.SakugaFX);
})();
// Sakuga Progress: a loading bar with a storm cloud riding the leading edge.
// The cloud grows as the bar fills and drags back when it surges; wisps tear off it and speed lines trail it. Pebbles lift off a ground
// line as the edge passes over them, and ゴゴゴゴ rumbles once it is under way. At 100 a burst goes off behind the bar with ドン!, a check
// lands above it, and two small clouds are left on the ground.
//
// One file, no dependencies. Load it with a script tag and use <sakuga-progress label="Loading"></sakuga-progress>,
// then call el.set(n) with progress from 0 to 1. It fires sakuga:done once when the bar reaches the end.
// With the demo attribute it plays a load by itself, on a loop.
(() => {
function component(fx) {
const { Spring, clamp, lerp, rnd, at, esc, persist, blob, shape, puff, lines, ticks, burst, shards, sfx } = fx;
const LOBES = [[0, -0.95, 1], [0.78, -0.55, 0.74], [-0.72, -0.78, 0.72], [0.36, -1.7, 0.7], [-0.4, -1.62, 0.62], [1.1, -1.32, 0.52], [-1.18, -0.28, 0.52], [0.62, 0.3, 0.5], [-0.86, 0.5, 0.52], [-1.5, 0.82, 0.38], [-2.05, 1.0, 0.24], [0.16, 0.72, 0.4]];

class SakugaProgress extends fx.Base {
  static observedAttributes = ['value', 'label'];
  static css = `
    :host { display: block; width: var(--sk-progress-width, 280px); max-width: 100%; }
    .prog { position: relative; padding-top: 70px; }
    :host([demo]) .prog { cursor: pointer; }
    .bar { position: relative; height: 38px; border: 4px solid var(--sk-ink); border-radius: 19px; background: var(--sk-card); overflow: hidden; }
    .bar i { position: relative; display: block; height: 100%; width: calc(var(--v, 0) * 100%); background: var(--sk-fill); }
    .bar i::before, .bar i::after { content: ""; position: absolute; top: 5px; height: 11px; width: 9px; background: #fff; border-radius: 2px; transform: skewX(-28deg); left: 22px; opacity: .92; }
    .bar i::after { left: 37px; width: 6px; }
    .pct { display: table; margin: 64px auto 0; padding: 3px 13px 4px; border: 2.5px solid var(--sk-ink); background: var(--sk-card); box-shadow: 5px 5px 0 var(--sk-fill); transform: skewX(-12deg); font: italic 900 21px/1.1 "Marker Felt", "Chalkboard SE", "Comic Sans MS", -apple-system, "Segoe UI", sans-serif; letter-spacing: -.01em; white-space: nowrap; will-change: transform; }`;
  get value() { return this.goal; }
  get done() { return !!this.doneAt; }
  attributeChangedCallback(name, _, v) { if (!this.box) return; if (name === 'value') this.set(v === null ? 0 : +v); else this.box.setAttribute('aria-label', v || 'Loading'); }
  render() { return `<div class="prog" role="progressbar" part="progress" aria-label="${esc(this.getAttribute('label') || 'Loading')}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div class="bar" part="bar"><i></i></div><span class="pct" part="label">0%</span></div>`; }
  // progress from 0 to 1. The bar eases toward it, so a jump still gets ridden. instant goes straight there.
  set(n, instant) {
    n = clamp(+n || 0); if (this.doneAt && n >= 1) return;
    if (n < this.p - 0.001 || instant) { if (n < this.p) this.clear(); this.p = n; }
    this.goal = n;
    if (this.hasAttribute('hub')) this.wake();
  }
  reset() { this.clear(); this.p = 0; this.goal = 0; }
  clear() { this.doneAt = 0; this.said = false; }
  setup() {
    this.box = this.$('.prog'); this.bar = this.$('.bar'); this.pct = this.$('.pct');
    if (this.hasAttribute('hub')) {
      this.goal = clamp(+this.getAttribute('value') || 0);
      return;
    }
    this.back = this.backLayer();
    this.p = 0; this.goal = clamp(+this.getAttribute('value') || 0); this.doneAt = 0; this.said = false; this.t = 0; this.acc = 0; this.spd = 0; this.lastPct = ''; this.vis = false;
    this.lobes = LOBES.map(([x, y, r], i) => ({ x, y, r, ph: rnd(6.28), w: rnd(1.4, 2.6), i }));
    this.peb = [0.14, 0.31, 0.5, 0.69, 0.87].map((u) => ({ u, s: rnd(3.4, 5.6), ph: rnd(6.28), rot: rnd(-0.5, 0.5), lift: new Spring(0, 70, 7), pts: [[-1, 0.4], [-0.5, -0.8], [0.5, -1], [1, 0.1], [0.3, 0.9]].map(([x, y]) => [x * rnd(0.8, 1.2), y * rnd(0.8, 1.2)]) }));
    this.size = new Spring(0, 90, 13); this.lag = new Spring(0, 120, 16); this.ck = new Spring(0, 260, 13); this.tag = new Spring(1, 500, 13); this.rest = new Spring(0, 160, 14);
    this.box.addEventListener('click', () => { if (this.hasAttribute('demo')) this.reset(); });
  }
  connectedCallback() { super.connectedCallback(); if (!this.hasAttribute('hub') && this.ready && !this.layer) this.layer = persist((k, tt, dt) => this.paint(tt, dt)); }
  disconnectedCallback() { super.disconnectedCallback(); if (this.layer) { this.layer.dead = true; this.layer = null; } }
  // the ground, the pebbles, the cloud and the check: drawn every frame on the effects layer
  paint(tt, dt) {
    if (!this.vis) return; const g = fx.g, P = fx.P, b = at(this.bar), L = b.x - b.w / 2, R = b.x + b.w / 2, p = this.p, done = this.doneAt, lead = L + 4 + (b.w - 8) * p, cy = b.y, gy = cy + b.h / 2 + 30;
    const reach = clamp(p * 1.25 + (done ? 1 : 0)), gx1 = lerp(L + 10, R - 10, reach);   // the ground draws itself out under the fill
    if (reach > 0.02) { g.strokeStyle = P.line; g.lineWidth = 1.4; g.beginPath(); g.moveTo(L + 10, gy); g.lineTo(gx1, gy); for (let x = L + 26; x < gx1 - 6; x += 37) { g.moveTo(x, gy); g.lineTo(x + 3, gy - 4); g.moveTo(x + 5, gy); g.lineTo(x + 6.5, gy - 2.5); } g.stroke(); }
    for (const q of this.peb) {   // a pebble lifts when the edge goes over it and drops when the load is done
      const px = L + b.w * q.u; q.lift.to = !done && lead > px - 16 ? 1 : 0; const up = q.lift.step(dt); if (reach < q.u - 0.04 && up < 0.01) continue;
      const y = gy - q.s * 0.7 - up * (7 + q.s * 1.5) + Math.sin(tt * 3 + q.ph) * 2 * up, path = new Path2D();
      g.save(); g.translate(px, y); g.rotate(q.rot + up * Math.sin(tt * 2 + q.ph) * 0.5); q.pts.forEach(([x, yy], n) => path[n ? 'lineTo' : 'moveTo'](x * q.s, yy * q.s)); path.closePath(); shape(path, 1.1, q.s * 0.5); g.restore();
      if (up > 0.15 && up < 0.9 && q.lift.v > 0.6) { g.save(); g.strokeStyle = P.accent; g.lineWidth = 2.4; g.beginPath(); for (const a of [-1.9, -1.57, -1.24]) { g.moveTo(px + Math.cos(a) * (q.s + 5), y + Math.sin(a) * (q.s + 5)); g.lineTo(px + Math.cos(a) * (q.s + 11), y + Math.sin(a) * (q.s + 11)); } g.stroke(); g.restore(); }
    }
    this.rest.to = done ? 1 : 0; const rs = Math.max(0, this.rest.step(dt));   // the two small clouds left on the ground when it is over
    if (rs > 0.02) for (const [x, d] of [[L + 34, -1], [R - 40, 1]]) { blob([[x, gy - 9 * rs, 8 * rs], [x + 8 * d, gy - 6 * rs, 6 * rs], [x - 6 * d, gy - 5 * rs, 5.5 * rs], [x + 2 * d, gy - 15 * rs, 5.5 * rs]].map(([cx, cyy, r], n) => [cx, cyy, r * (1 + Math.sin(tt * 3 + n) * 0.06)]), 1.3, true, { lx: 1, arcs: true }); g.strokeStyle = P.line; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x + d * 18, gy - 6); g.lineTo(x + d * 25, gy - 6); g.moveTo(x + d * 19, gy - 1.5); g.lineTo(x + d * 23, gy - 1.5); g.stroke(); }
    this.size.to = done || p < 0.015 ? 0 : 10 + 25 * Math.sqrt(p); this.lag.to = this.spd; const S = Math.max(0, this.size.step(dt)), drag = this.lag.step(dt);   // the cloud
    if (S > 0.6) blob(this.lobes.map((l) => { const boil = 1 + 0.16 * Math.sin(tt * l.w + l.ph), roll = 0.82 + 0.22 * Math.sin(tt * 2.6 - l.i * 0.9);   // lobes swell in turn, so it reads as rolling forward
      return [lead + 3 + (l.x + Math.cos(tt * l.w * 0.7 + l.ph) * 0.1 - drag * 1.6 * Math.max(0, -l.y) * 0.5) * S, cy - 3 + (l.y + Math.sin(tt * l.w * 0.7 + l.ph) * 0.1) * S, l.r * S * boil * roll]; }), 1.6, true, { lx: 1, arcs: true, deep: 1.7 });
    this.ck.to = done ? 1 : 0; const c = Math.max(0, this.ck.step(dt));   // the check
    if (c > 0.02) { const x = b.x + 4, y = cy - b.h / 2 - 56; g.save(); g.translate(x, y); g.rotate((1 - c) * -0.5); g.scale(c, c);
      g.save(); g.strokeStyle = P.accent; g.lineWidth = 9; g.lineJoin = 'miter'; g.lineCap = 'butt'; g.beginPath(); g.moveTo(-28, 2); g.lineTo(-8, 22); g.lineTo(30, -26); g.stroke();
      g.lineCap = 'round'; g.lineWidth = 4; g.beginPath(); for (const [a, d] of [[-2.6, 58], [-2.95, 60], [-0.35, 56], [-0.1, 60]]) { g.moveTo(Math.cos(a) * d, Math.sin(a) * d * 0.7); g.lineTo(Math.cos(a) * (d + 13), Math.sin(a) * (d + 13) * 0.7); } g.stroke(); g.restore();
      const s = 15 * (0.9 + 0.1 * Math.sin(tt * 5)), q = s * 0.14, sp = new Path2D(); g.translate(74, 28); sp.moveTo(0, -s); sp.quadraticCurveTo(q, -q, s * 0.75, 0); sp.quadraticCurveTo(q, q, 0, s); sp.quadraticCurveTo(-q, q, -s * 0.75, 0); sp.quadraticCurveTo(-q, -q, 0, -s); g.fillStyle = P.fill; g.fill(sp); g.strokeStyle = P.ink; g.lineWidth = 2.4; g.stroke(sp); g.restore(); }
  }
  frame(dt) {
    if (this.hasAttribute('hub')) {
      this.box.style.setProperty('--v', this.goal);
      this.box.setAttribute('aria-valuenow', Math.round(this.goal * 100));
      return this.rest();
    }
    this.t += dt; const r = this.box.getBoundingClientRect(); this.vis = r.bottom > -80 && r.top < innerHeight + 80;
    const demo = this.hasAttribute('demo');
    if (demo && !this.doneAt) this.goal = Math.min(1, this.goal + dt * (0.14 + 0.115 * Math.sin(this.t * 2.1) + 0.07 * Math.sin(this.t * 4.7)));   // it loads in surges, not at one speed
    const was = this.p; if (!this.doneAt && this.p < this.goal) this.p = Math.min(this.goal, this.p + dt * clamp((this.goal - this.p) * 3, 0.12, 0.9));
    this.spd = lerp(this.spd, dt > 0 ? (this.p - was) / dt : 0, Math.min(1, dt * 8));
    const b = at(this.bar), L = b.x - b.w / 2, lead = L + 4 + (b.w - 8) * this.p, top = b.y - b.h / 2, p = this.p, spd = this.spd;
    if (!this.doneAt && this.vis) {
      if (p > 0.06 && spd > 0.02) { this.acc += dt * (4 + spd * 60);   // wisps torn off the back of the cloud, and the lines of its speed
        while (this.acc > 1) { this.acc -= 1; const S = 10 + 25 * Math.sqrt(p);
          if (Math.random() < 0.5) puff(lead - S * rnd(0.9, 1.6), top - S * rnd(0.1, 0.9), { size: rnd(3, 5.5) + p * 3, n: 2, vx: -rnd(40, 90), vy: rnd(-12, 4), life: rnd(0.4, 0.7) });
          else lines(lead - S * 1.4, top - S * rnd(0.2, 1.3), { n: 1, dir: Math.PI, len: 30 + spd * 160, spread: 3, life: 0.3 });
          if (Math.random() < 0.16) ticks(lead + S * 1.1, top - S * 1.5, { dir: -0.7, n: 3, r: 4, len: 8, life: 0.35 }); } }
      if (!this.said && p > 0.3 && p < 0.9) { this.said = true; sfx('gogo', b.x - 34, top - 66, { size: 150, rot: -0.1, life: 2.9 }); ticks(b.x + 52, top - 84, { dir: -0.5, n: 2, r: 4, len: 10, life: 0.6 }); ticks(L + 8, top - 40, { dir: Math.PI + 0.3, n: 2, r: 4, len: 10, life: 0.6 }); }
    }
    if (!this.doneAt && p >= 1) {   // the end: a burst behind the bar, ドン!, clouds all round
      this.doneAt = this.t; const R = b.x + b.w / 2;
      if (this.vis) { burst(R - 74, b.y, { r: 92, spikes: 15, life: 0.5, layer: this.back }); burst(R - 60, b.y, { r: 40, life: 0.3 }); shards(R - 60, b.y, { n: 11, speed: 270, size: 7, life: 0.9, arc: 6.28 });
        for (let i = 0; i < 7; i++) { const a = i / 7 * 6.28 + rnd(0.5); puff(R - 70 + Math.cos(a) * 70, b.y + Math.sin(a) * 34, { size: rnd(8, 13), n: 4, vx: Math.cos(a) * 46, vy: Math.sin(a) * 30 - 8, life: rnd(0.6, 1) }); }
        sfx('don', b.x - 26, top - 62, { size: 170, rot: -0.12, life: 1.05 }); }
      this.tag.x = 1.5; this.emit('sakuga:done');
    } else if (demo && this.doneAt && this.t - this.doneAt > 3.6) this.reset();
    const n = this.doneAt ? 100 : Math.floor(p * 100), key = this.doneAt ? (this.getAttribute('done-label') || 'Complete ✓') : n + '%';
    if (key !== this.lastPct) { this.lastPct = key; this.pct.textContent = key; if (n % 5 === 0 && !this.doneAt) this.tag.x = 1.1; }
    this.pct.style.transform = `skewX(-12deg) scale(${this.tag.step(dt)})`;
    this.box.style.setProperty('--v', p); this.box.setAttribute('aria-valuenow', n);
  }
}
fx.define('sakuga-progress', SakugaProgress);
}

component(window.SakugaFX);
})();
// Sakuga Pull-to-Refresh: pulling down stretches the white card itself as ONE unified pure-white liquid silhouette
// (single continuous navy outline & lavender offset shadow, zero interior intersection border — genuinely tearing into 2 pieces!);
// releasing snaps the neck cleanly into surrounding liquid splash jets, arcing two-tone cel teardrops & バシャッ!
(() => {
function component(fx) {
const { Spring, clamp, lerp, later, at, liquidBurst, kira, ticks, sfx } = fx;

class SakugaPullRefresh extends fx.Base {
  static css = `
    :host { display: inline-block; width: 256px; }
    .shell { position: relative; width: 100%; user-select: none; -webkit-user-select: none; }
    svg.chrome { position: absolute; left: 0; top: 0; width: 256px; height: 320px; pointer-events: none; z-index: 2; overflow: visible; }
    .topbar { position: relative; z-index: 3; height: 46px; display: flex; align-items: center; justify-content: space-between; padding: 0 15px; background: transparent; }
    .topbar svg { width: 18px; height: 18px; stroke: var(--sk-ink); fill: none; stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round; }
    .top-r { display: flex; align-items: center; gap: 10px; }
    .list { position: relative; z-index: 3; margin-top: 12px; padding: 14px 16px; background: transparent; cursor: grab; touch-action: none; will-change: transform; }
    .list:active { cursor: grabbing; }
    .lh { display: flex; align-items: center; justify-content: space-between; font: 800 15px/1.2 -apple-system, "Segoe UI", system-ui, sans-serif; color: var(--sk-ink); }
    .hint { font: 600 11.5px/1.2 -apple-system, "Segoe UI", system-ui, sans-serif; color: var(--sk-dim); }
    .items { margin-top: 10px; display: flex; flex-direction: column; gap: 7px; }
    .it { display: flex; align-items: center; justify-content: space-between; padding: 7px 10px; border: 2px solid rgba(29,26,74,.16); border-radius: 9px; background: #fff; font: 600 13px/1.2 -apple-system, "Segoe UI", system-ui, sans-serif; color: var(--sk-ink); }
    .it span:last-child { color: var(--sk-dim); font-size: 11px; font-weight: 700; }
    .demo-btn { position: relative; z-index: 0; margin-top: 20px; width: 100%; padding: 7px 12px; border: 2.2px solid var(--sk-ink); border-radius: 10px; background: var(--sk-card); color: var(--sk-ink); font: 700 12.5px/1 -apple-system, "Segoe UI", system-ui, sans-serif; cursor: pointer; }
    .demo-btn:hover { background: #efeeff; }
  `;

  render() {
    return `<div class="shell">
      <svg class="chrome" viewBox="0 0 256 320" aria-hidden="true">
        <defs><clipPath id="sk-pr-clip"><path class="clip-p" d=""/></clipPath></defs>
        <path class="sh-p" d="" fill="var(--sk-soft)"/>
        <path class="bg-p" d="" fill="var(--sk-card)"/>
        <path class="neck-sh" d="" fill="var(--sk-soft)" clip-path="url(#sk-pr-clip)"/>
        <path class="out-p" d="" fill="none" stroke="var(--sk-ink)" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
      <div class="topbar" part="bar">
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5h14M3 10h14M3 15h14"/></svg>
        <div class="top-r">
          <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="9" cy="9" r="5.5"/><path d="M13.5 13.5L17 17"/></svg>
          <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="7" r="3.2"/><path d="M4.5 17c.8-3 2.8-4.5 5.5-4.5s4.7 1.5 5.5 4.5"/></svg>
        </div>
      </div>
      <div class="list" part="list">
        <div class="lh"><span>Feed</span><span class="hint">Pull down ↓</span></div>
        <div class="items">
          <div class="it"><span>Keyframes v2</span><span>just now</span></div>
          <div class="it"><span>Yutapon cubes</span><span>2m ago</span></div>
        </div>
      </div>
      <button type="button" class="demo-btn">Simulate pull & snap ↓</button>
    </div>`;
  }

  setup() {
    this.bar = this.$('.topbar');
    this.list = this.$('.list');
    this.clipP = this.$('.clip-p');
    this.shP = this.$('.sh-p');
    this.bgP = this.$('.bg-p');
    this.neckSh = this.$('.neck-sh');
    this.outP = this.$('.out-p');
    this.hintEl = this.$('.hint');

    this.pull = new Spring(0, 380, 17);
    this.recoil = new Spring(0, 440, 11); // elastic snap-back ripple on facing card edges after separation!
    this.dragging = false;
    this.snapped = false;
    this.count = 0;
    this.t = 0;

    let startY = 0;
    this.list.addEventListener('pointerdown', (e) => {
      this.dragging = true; this.snapped = false;
      startY = e.clientY;
      this.list.setPointerCapture(e.pointerId);
    });
    this.list.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      const dy = clamp(e.clientY - startY, 0, 118);
      const eased = dy < 72 ? dy : 72 + (dy - 72) * 0.48;
      this.pull.to = eased;
      this.pull.x = eased;
      this.hintEl.textContent = eased >= 58 ? 'Release to snap!' : 'Keep pulling ↓';
    });
    const end = () => {
      if (!this.dragging) return;
      this.dragging = false;
      const reached = this.pull.x >= 56;
      this.pull.to = 0;
      if (reached) this.snapRefresh();
      else this.hintEl.textContent = 'Pull down ↓';
    };
    this.list.addEventListener('pointerup', end);
    this.list.addEventListener('pointercancel', end);
    this.$('.demo-btn').addEventListener('click', () => this.simulatePull());
    this.drawShape(0, 0);
  }

  simulatePull() {
    this.snapped = false;
    this.pull.to = 78;
    this.hintEl.textContent = 'Release to snap!';
    later(340, () => {
      this.pull.to = 0;
      this.snapRefresh();
    });
  }

  snapRefresh() {
    this.snapped = true;
    this.count++;
    this.hintEl.textContent = `Updated #${this.count}`;
    // Trigger juicy elastic recoil ripple on the separated facing edges!
    this.recoil.x = 13; this.recoil.v = -160; this.recoil.to = 0;
    const c = at(this.bar, 0.5, 1);
    // Surrounding naturally-tapered anime liquid splash plumes + arcing cel teardrops around perimeter & flanks (zero card overlap!)
    liquidBurst(c.x, c.y + 8, { halfW: 130, topH: 48, life: 0.52 });
    sfx('basha', c.x + 4, c.y - 76, { size: 126, rot: -0.1, life: 0.46 });
    later(420, () => {
      const q = at(this.list, 1, 0);
      kira(q.x - 8, q.y + 4, { r: 14, life: 0.78 });
      ticks(q.x + 4, q.y - 6, { dir: -0.7, n: 2, r: 4, len: 10 });
    });
    this.emit('refresh', { count: this.count });
  }

  // Rounded rectangle helper (with optional center edge bulge `bulgeTop` / `bulgeBot` for post-snap liquid recoil!)
  rrect(x, y, w, h, r, bulgeTop = 0, bulgeBot = 0) {
    const mx = x + w / 2;
    return `M${(x + r).toFixed(1)} ${y.toFixed(1)} ` +
      (Math.abs(bulgeTop) > 0.2 ? `Q${mx.toFixed(1)} ${(y - bulgeTop).toFixed(1)} ${(x + w - r).toFixed(1)} ${y.toFixed(1)} ` : `L${(x + w - r).toFixed(1)} ${y.toFixed(1)} `) +
      `Q${(x + w).toFixed(1)} ${y.toFixed(1)} ${(x + w).toFixed(1)} ${(y + r).toFixed(1)} ` +
      `L${(x + w).toFixed(1)} ${(y + h - r).toFixed(1)} ` +
      `Q${(x + w).toFixed(1)} ${(y + h).toFixed(1)} ${(x + w - r).toFixed(1)} ${(y + h).toFixed(1)} ` +
      (Math.abs(bulgeBot) > 0.2 ? `Q${mx.toFixed(1)} ${(y + h + bulgeBot).toFixed(1)} ${(x + r).toFixed(1)} ${(y + h).toFixed(1)} ` : `L${(x + r).toFixed(1)} ${(y + h).toFixed(1)} `) +
      `Q${x.toFixed(1)} ${(y + h).toFixed(1)} ${x.toFixed(1)} ${(y + h - r).toFixed(1)} ` +
      `L${x.toFixed(1)} ${(y + r).toFixed(1)} ` +
      `Q${x.toFixed(1)} ${y.toFixed(1)} ${(x + r).toFixed(1)} ${y.toFixed(1)}Z`;
  }

  // ONE UNIFIED SINGLE-CONTOUR PATH fusing topbar + liquid waist + list card (ZERO interior borders!)
  unifiedPath(ox, oy, w, barH, listY, listH, y) {
    const r1 = 14, r2 = 16;
    const cx = ox + w / 2;
    const yTop = oy + barH;
    const yBot = oy + listY;
    const span = yBot - yTop;
    const t = clamp(y / 84);
    const wobX = Math.sin(this.t * 11) * 1.1 * clamp(Math.abs(this.pull.v) / 140, 0, 1);

    // Wide horizontally-tangent fillets melting smoothly out of the topbar & Feed card!
    const topW = lerp(100, 88, t);
    const botW = lerp(96, 84, t);
    const neckW = lerp(46, 12.5, t ** 1.18);
    const yMid = yTop + span * 0.51;
    const fTop = topW * 0.44, fBot = botW * 0.44, waistH = span * 0.25;

    const x0 = ox, x1 = ox + w;
    // Trace ONE unbroken clockwise silhouette around topbar → right liquid curve → Feed card → left liquid curve → back to topbar!
    return [
      `M${(x0 + r1).toFixed(1)} ${oy.toFixed(1)}`,
      `L${(x1 - r1).toFixed(1)} ${oy.toFixed(1)}`,
      `Q${x1.toFixed(1)} ${oy.toFixed(1)} ${x1.toFixed(1)} ${(oy + r1).toFixed(1)}`,
      `L${x1.toFixed(1)} ${(yTop - r1).toFixed(1)}`,
      `Q${x1.toFixed(1)} ${yTop.toFixed(1)} ${(x1 - r1).toFixed(1)} ${yTop.toFixed(1)}`,
      `L${(cx + topW).toFixed(1)} ${yTop.toFixed(1)}`,
      // Right fluid fillet curving down into the pinched waist and fanning seamlessly into Feed card's top border
      `C${(cx + fTop).toFixed(1)} ${yTop.toFixed(1)} ${(cx + neckW + wobX).toFixed(1)} ${(yMid - waistH).toFixed(1)} ${(cx + neckW + wobX).toFixed(1)} ${yMid.toFixed(1)}`,
      `C${(cx + neckW + wobX).toFixed(1)} ${(yMid + waistH).toFixed(1)} ${(cx + fBot).toFixed(1)} ${yBot.toFixed(1)} ${(cx + botW).toFixed(1)} ${yBot.toFixed(1)}`,
      `L${(x1 - r2).toFixed(1)} ${yBot.toFixed(1)}`,
      `Q${x1.toFixed(1)} ${yBot.toFixed(1)} ${x1.toFixed(1)} ${(yBot + r2).toFixed(1)}`,
      `L${x1.toFixed(1)} ${(yBot + listH - r2).toFixed(1)}`,
      `Q${x1.toFixed(1)} ${(yBot + listH).toFixed(1)} ${(x1 - r2).toFixed(1)} ${(yBot + listH).toFixed(1)}`,
      `L${(x0 + r2).toFixed(1)} ${(yBot + listH).toFixed(1)}`,
      `Q${x0.toFixed(1)} ${(yBot + listH).toFixed(1)} ${x0.toFixed(1)} ${(yBot + listH - r2).toFixed(1)}`,
      `L${x0.toFixed(1)} ${(yBot + r2).toFixed(1)}`,
      `Q${x0.toFixed(1)} ${yBot.toFixed(1)} ${(x0 + r2).toFixed(1)} ${yBot.toFixed(1)}`,
      `L${(cx - botW).toFixed(1)} ${yBot.toFixed(1)}`,
      // Left fluid fillet curving up through waist and fanning seamlessly back into topbar's bottom border
      `C${(cx - fBot).toFixed(1)} ${yBot.toFixed(1)} ${(cx - neckW + wobX).toFixed(1)} ${(yMid + waistH).toFixed(1)} ${(cx - neckW + wobX).toFixed(1)} ${yMid.toFixed(1)}`,
      `C${(cx - neckW + wobX).toFixed(1)} ${(yMid - waistH).toFixed(1)} ${(cx - fTop).toFixed(1)} ${yTop.toFixed(1)} ${(cx - topW).toFixed(1)} ${yTop.toFixed(1)}`,
      `L${(x0 + r1).toFixed(1)} ${yTop.toFixed(1)}`,
      `Q${x0.toFixed(1)} ${yTop.toFixed(1)} ${x0.toFixed(1)} ${(yTop - r1).toFixed(1)}`,
      `L${x0.toFixed(1)} ${(oy + r1).toFixed(1)}`,
      `Q${x0.toFixed(1)} ${oy.toFixed(1)} ${(x0 + r1).toFixed(1)} ${oy.toFixed(1)}Z`,
    ].join(' ');
  }

  drawShape(y, rec) {
    const w = 256, barH = this.bar.offsetHeight || 46, listH = this.list.offsetHeight || 120;
    const listY = barH + 12 + y;
    const connected = y > 2 && !this.snapped;

    if (connected) {
      const mainD = this.unifiedPath(0, 0, w, barH, listY, listH, y);
      const shD = this.unifiedPath(5.5, 6.5, w, barH, listY, listH, y);
      this.bgP.setAttribute('d', mainD);
      this.clipP.setAttribute('d', mainD);
      this.outP.setAttribute('d', mainD);
      this.shP.setAttribute('d', shD);

      // Subtle tapered two-tone cel crescent hugging ONLY the right curve of the white liquid waist (fades to 0 at both joins!)
      const cx = w / 2, yTop = barH, yBot = listY, span = yBot - yTop, t = clamp(y / 84);
      const topW = lerp(100, 88, t), botW = lerp(96, 84, t), neckW = lerp(46, 12.5, t ** 1.18);
      const yMid = yTop + span * 0.51, waistH = span * 0.25, fTop = topW * 0.44, fBot = botW * 0.44;
      const band = Math.min(9.5, neckW * 0.42 + 3.0);
      const shadeD =
        `M${(cx + topW).toFixed(1)} ${yTop.toFixed(1)} ` +
        `C${(cx + fTop).toFixed(1)} ${yTop.toFixed(1)} ${(cx + neckW).toFixed(1)} ${(yMid - waistH).toFixed(1)} ${(cx + neckW).toFixed(1)} ${yMid.toFixed(1)} ` +
        `C${(cx + neckW).toFixed(1)} ${(yMid + waistH).toFixed(1)} ${(cx + fBot).toFixed(1)} ${yBot.toFixed(1)} ${(cx + botW).toFixed(1)} ${yBot.toFixed(1)} ` +
        `C${(cx + fBot - band * 0.5).toFixed(1)} ${yBot.toFixed(1)} ${(cx + neckW - band).toFixed(1)} ${(yMid + waistH * 0.92).toFixed(1)} ${(cx + neckW - band).toFixed(1)} ${yMid.toFixed(1)} ` +
        `C${(cx + neckW - band).toFixed(1)} ${(yMid - waistH * 0.92).toFixed(1)} ${(cx + fTop - band * 0.5).toFixed(1)} ${yTop.toFixed(1)} ${(cx + topW).toFixed(1)} ${yTop.toFixed(1)}Z`;
      this.neckSh.setAttribute('d', shadeD);
    } else {
      const b1 = this.rrect(0, 0, w, barH, 14, 0, rec * 0.7);
      const b2 = this.rrect(0, listY, w, listH, 16, rec, 0);
      const s1 = this.rrect(5.5, 6.5, w, barH, 14, 0, rec * 0.7);
      const s2 = this.rrect(5.5, listY + 6.5, w, listH, 16, rec, 0);
      this.bgP.setAttribute('d', `${b1} ${b2}`);
      this.clipP.setAttribute('d', `${b1} ${b2}`);
      this.outP.setAttribute('d', `${b1} ${b2}`);
      this.shP.setAttribute('d', `${s1} ${s2}`);
      this.neckSh.setAttribute('d', '');
    }
  }

  frame(dt) {
    this.t += dt;
    const y = Math.max(0, this.pull.step(dt));
    const rec = this.recoil.step(dt);
    this.list.style.transform = y < 0.2 ? '' : `translateY(${y.toFixed(1)}px)`;
    this.drawShape(y, rec);
  }
}
fx.define('sakuga-pull-refresh', SakugaPullRefresh);
}
component(window.SakugaFX);
})();
// Sakuga Radio: a radio group. The picked dot springs in, a fan of wedges goes off it, two puffs drift away, and a hollow ポン pops up.
//
// One file, no dependencies. Load it with a script tag, and list the choices as <option>s inside it:
//   <sakuga-radio label="Plan"><option value="a" selected>Option A</option><option value="b">Option B</option></sakuga-radio>
// Read el.value. It fires change. With a name, it is sent with its form.
(() => {
function component(fx) {
const { Spring, later, at, esc, ticks, lines, puff, sfx, hollow } = fx;
let count = 0;

class SakugaRadio extends fx.Base {
  static formAssociated = true;
  static fromChildren = true;
  static observedAttributes = ['value', 'disabled'];
  static css = `
    .rad { display: grid; gap: 12px; }
    label { display: flex; align-items: center; gap: 12px; cursor: pointer; user-select: none; -webkit-user-select: none; }
    input { position: absolute; opacity: 0; width: 1px; height: 1px; margin: 0; }
    .dot { display: grid; place-items: center; flex: none; width: 32px; height: 32px; border: var(--sk-bw) solid var(--sk-ink); border-radius: 50%; background: var(--sk-card); will-change: transform; }
    .dot::after { content: ""; width: 19px; height: 19px; border-radius: 50%; background: var(--sk-pri); scale: var(--d, 0); }
    input:focus-visible + .dot { outline: 2.5px solid var(--sk-acc); outline-offset: 3px; }
    :host([disabled]) label { opacity: .5; cursor: not-allowed; }`;
  get value() { return this.rows ? (this.rows.find((r) => r.inp.checked)?.inp.value ?? '') : this.getAttribute('value') || ''; }
  set value(v) { if (!this.rows) { this.setAttribute('value', v); return; } for (const r of this.rows) r.inp.checked = r.inp.value === String(v); this.settle(true); }
  get disabled() { return this.hasAttribute('disabled'); }
  set disabled(v) { this.toggleAttribute('disabled', !!v); }
  attributeChangedCallback(name, _, v) { if (!this.rows) return; if (name === 'value') this.value = v; else for (const r of this.rows) r.inp.disabled = this.disabled; }
  render() {
    const name = 'sk-radio-' + ++count, want = this.getAttribute('value');
    const opts = [...this.querySelectorAll('option')].map((o, i) => ({ v: o.value || String(i), t: o.textContent.trim(), on: want !== null ? (o.value || String(i)) === want : o.selected }));
    if (!opts.length) opts.push({ v: 'a', t: 'Option A', on: true }, { v: 'b', t: 'Option B', on: false });
    return `<div class="rad" role="radiogroup" part="group" aria-label="${esc(this.getAttribute('label') || 'Options')}">${opts.map((o) => `<label part="option"><input type="radio" name="${name}" value="${esc(o.v)}"${o.on ? ' checked' : ''}${this.disabled ? ' disabled' : ''}><span class="dot" part="dot"></span>${esc(o.t)}</label>`).join('')}</div>`;
  }
  settle(quiet) { for (const r of this.rows) { r.s.to = r.inp.checked ? 1 : 0; if (quiet) r.s.x = r.s.to; } this.internals.setFormValue(this.value || null); }
  setup() {
    this.rows = this.$$('label').map((l) => ({ inp: l.querySelector('input'), dot: l.querySelector('.dot'), s: new Spring(0, 520, 14) }));
    this.settle(true);
    for (const r of this.rows) r.inp.addEventListener('change', () => {
      this.settle(); const c = at(r.dot);
      ticks(c.x, c.y, { dir: -2.3, n: 4, r: 20, len: 15, fan: 0.36, life: 0.5 }); lines(c.x - 26, c.y + 18, { n: 3, dir: 2.6, len: 26, spread: 6 });
      puff(c.x + 26, c.y - 22, { size: 8, n: 3, vx: 16, vy: -14, life: 0.7 }); later(120, () => puff(c.x + 78, c.y + 2, { size: 7, n: 3, vx: 10, vy: -10, life: 0.6 }));
      sfx('pon', c.x + 70, c.y - 76, { size: 86, rot: 0.06, life: 0.8, ...hollow() });
      this.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }
  frame(dt) { for (const r of this.rows) r.dot.style.setProperty('--d', Math.max(0, r.s.step(dt)).toFixed(3)); }
}
fx.define('sakuga-radio', SakugaRadio);
}

component(window.SakugaFX);
})();
// Sakuga Rating: five stars that pop in one after another. The last one lit gets a fan of wedges and a hollow ポン;
// five stars gets a burst behind it as well.
//
// One file, no dependencies. Load it with a script tag and use <sakuga-rating label="Rating"></sakuga-rating>.
// Read el.value (0 to 5). It fires change. Clicking the lit star again clears it. With a name, it is sent with its form.
(() => {
function component(fx) {
const { Spring, clamp, later, at, esc, puff, ticks, burst, shards, sfx, kira, hollow } = fx;
const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l2.9 6 6.5.9-4.7 4.6 1.1 6.5L12 17.5l-5.8 3.1 1.1-6.5L2.6 9.5l6.5-.9z"/></svg>';

class SakugaRating extends fx.Base {
  static formAssociated = true;
  static observedAttributes = ['value', 'disabled'];
  static css = `
    .stars { display: flex; }
    button { width: 44px; height: 44px; padding: 2px; border: 0; background: none; cursor: pointer; will-change: transform; }
    button:disabled { cursor: not-allowed; opacity: .5; }
    svg { width: 100%; height: 100%; fill: var(--sk-card); stroke: var(--sk-ink); stroke-width: 2.3; stroke-linejoin: round; overflow: visible; }
    .lit svg { fill: var(--sk-pri); }`;
  get value() { return this.score ?? +(this.getAttribute('value') || 0); }
  set value(n) { if (this.btns) this.set(clamp(Math.round(+n || 0), 0, 5), true); else this.setAttribute('value', n); }
  get disabled() { return this.hasAttribute('disabled'); }
  set disabled(v) { this.toggleAttribute('disabled', !!v); }
  attributeChangedCallback(name, _, v) { if (!this.btns) return; if (name === 'value') this.value = v; else for (const b of this.btns) b.disabled = this.disabled; }
  render() { return `<div class="stars" role="radiogroup" part="stars" aria-label="${esc(this.getAttribute('label') || 'Rating')}">${[1, 2, 3, 4, 5].map((n) => `<button type="button" role="radio" part="star" aria-checked="false" tabindex="-1" aria-label="${n} star${n > 1 ? 's' : ''}"${this.disabled ? ' disabled' : ''}>${STAR}</button>`).join('')}</div>`; }
  set(n, quiet) {
    const was = this.score; this.score = n; this.internals.setFormValue(n ? String(n) : null);
    this.btns.forEach((b, i) => {
      b.setAttribute('aria-checked', String(i + 1 === n)); b.tabIndex = (n ? i + 1 === n : i === 0) ? 0 : -1;
      if (quiet) { b.classList.toggle('lit', i < n); return; }
      later(Math.max(0, i - was) * 60, () => {   // they light one after another
        b.classList.toggle('lit', i < n); if (!(i < n && i >= was)) return;
        this.sp[i].x = 0.35; const c = at(b); puff(c.x, c.y + 14, { size: 5, n: 2, life: 0.4 });
        if (i !== n - 1) return;
        ticks(c.x, c.y, { dir: -Math.PI / 2, n: 9, r: 20, len: n === 5 ? 26 : 17, fan: 0.698, life: 0.55 }); if (n === 5) { burst(c.x, c.y, { r: 46, life: 0.4, layer: this.back }); shards(c.x, c.y, { n: 6, size: 5, arc: 6.28 }); }
          sfx('pon', c.x + 20, c.y - 56, { size: n === 5 ? 120 : 92, rot: 0.08, life: 0.85, ...hollow() }); later(300, () => kira(c.x - 22, c.y - 30, { r: 8 }));
      });
    });
    if (!quiet) this.dispatchEvent(new Event('change', { bubbles: true }));
  }
  setup() {
    this.btns = this.$$('button'); this.sp = this.btns.map(() => new Spring(1, 560, 12)); this.back = this.backLayer(); this.score = 0;
    this.btns.forEach((b, i) => {
      b.addEventListener('click', () => this.set(this.score === i + 1 ? 0 : i + 1));
      b.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (!d) return; e.preventDefault(); const n = clamp((this.score || (d > 0 ? 0 : 2)) + d, 1, 5); this.set(n); this.btns[n - 1].focus(); });
    });
    this.set(clamp(Math.round(+this.getAttribute('value') || 0), 0, 5), true);
  }
  frame(dt) { if (this.hasAttribute('hub')) return this.rest(); this.btns.forEach((b, i) => { const y = this.sp[i].step(dt); b.style.transform = Math.abs(y - 1) < 0.001 ? '' : `scale(${y}) rotate(${(1 - y) * -34}deg)`; }); }
}
fx.define('sakuga-rating', SakugaRating);
}

component(window.SakugaFX);
})();
// Sakuga Select Dropdown: click slices the seam beneath the trigger with a pink katana crescent (シュパッ!),
// options cascade down on staggered key-animation smear frames (パタパタ), and picking snaps shut with a smoke-ring clap (パチン!).
(() => {
function component(fx) {
const { Spring, later, at, esc, squashy, seamSlash, shards, puff, lines, ticks, ring, donut, sfx, hollow } = fx;

class SakugaSelect extends fx.Base {
  static delegates = true;
  static formAssociated = true;
  static fromChildren = true;
  static observedAttributes = ['value', 'placeholder'];
  static css = `
    :host { display: inline-block; position: relative; min-width: 196px; }
    .sel { position: relative; width: 100%; }
    .trig { position: relative; width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 11px 18px; border: var(--sk-bw) solid var(--sk-ink); border-radius: 999px; background: var(--sk-card); color: var(--sk-ink); font: 800 16px/1.1 -apple-system, "Segoe UI", system-ui, sans-serif; box-shadow: 5px 6px 0 var(--sk-soft); cursor: pointer; user-select: none; will-change: transform; }
    .chev { width: 12px; height: 12px; fill: var(--sk-ink); transition: transform .18s cubic-bezier(.3,1.6,.5,1); }
    .sel.open .chev { transform: rotate(180deg); }
    .menu { position: relative; margin-top: 8px; border: var(--sk-bw) solid var(--sk-ink); border-radius: 14px; background: var(--sk-card); box-shadow: var(--sk-sh); overflow: hidden; transform-origin: 50% 0%; }
    .menu.closed { display: none; }
    .opt { position: relative; display: flex; align-items: center; justify-content: space-between; width: 100%; padding: 11px 16px; border: 0; border-top: 2.2px solid var(--sk-ink); background: var(--sk-card); color: var(--sk-ink); font: 700 16px/1.15 -apple-system, "Segoe UI", system-ui, sans-serif; text-align: left; cursor: pointer; will-change: transform; }
    .opt:first-child { border-top: 0; }
    .opt:hover, .opt:focus-visible { background: #efeeff; outline: none; }
    .opt[aria-selected="true"] { background: var(--sk-soft); color: var(--sk-ink); }
    .chk { width: 20px; height: 15px; fill: none; stroke: var(--sk-acc); stroke-width: 4.2; stroke-linecap: round; stroke-linejoin: round; opacity: 0; transform: scale(.4); transition: transform .16s cubic-bezier(.3,1.8,.5,1), opacity .1s; }
    .opt[aria-selected="true"] .chk { opacity: 1; transform: scale(1); }
    :host([hub]) { min-width:0; }
    :host([hub]) :is(.trig,.opt) { font:inherit; padding:var(--sp-2) var(--sp-3); min-height:36px; border-radius:var(--radius-sm); box-shadow:none; }
    :host([hub]) .trig { color:var(--sk-control-ink); background:var(--sk-paper); border:var(--sk-rule); border-radius:var(--sk-corner); min-height:var(--sk-height); padding:4px var(--sk-gap); font-size:var(--sk-type); font-weight:550; box-shadow:var(--sk-shadow); }
    :host([hub]) .chev { fill:none; stroke:currentColor; stroke-width:2; }
    :host([hub]) .menu { border:var(--sk-rule); border-radius:var(--sk-corner); box-shadow:var(--sk-shadow); }
    :host([hub]) .opt[aria-selected=true] { background:var(--sk-fill-ink); color:var(--sk-contrast); }
    :host([hub]) .opt:is(:hover,:focus-visible) { color:var(--bg); background:var(--accent); }
  `;

  get value() { return this._val ?? ''; }
  set value(v) { this._val = v; this.syncUI(); }

  render() {
    const opts = [...this.querySelectorAll('option')].map((o) => ({ v: o.value || o.textContent.trim(), t: o.textContent.trim() }));
    if (!opts.length) opts.push(...['Flash', 'Pro', 'Ultra'].map((t) => ({ v: t.toLowerCase(), t })));
    this._opts = opts;
    const ph = esc(this.getAttribute('placeholder') || 'Choose model');
    return `<div class="sel">
      <button type="button" class="trig" aria-haspopup="listbox" aria-expanded="false">
        <span class="lbl">${ph}</span>
        <svg class="chev" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 4l4 5 4-5${this.hasAttribute('hub') ? '' : 'z'}"/></svg>
      </button>
      <div class="menu closed" role="listbox">
        ${opts.map((o, i) => `<button type="button" class="opt" role="option" data-v="${esc(o.v)}" data-i="${i}" aria-selected="false"><span>${esc(o.t)}</span><svg class="chk" viewBox="0 0 20 15" aria-hidden="true"><path d="M2.5 7.5l4.8 4.8L17.5 2.5"/></svg></button>`).join('')}
      </div>
    </div>`;
  }

  setup() {
    this.sel = this.$('.sel');
    this.trig = this.$('.trig');
    this.lbl = this.$('.lbl');
    this.menu = this.$('.menu');
    this.opts = this.$$('.opt');
    this.tsq = squashy(this.trig, { low: 0.72, wide: 0.28 });
    this.rowSprings = this.opts.map(() => new Spring(0, 380, 17));
    this.menuSc = new Spring(1, 420, 18);
    this.open = false;
    this.seq = 0;
    this._val = this.getAttribute('value') || '';
    this.syncUI();
    if (this.hasAttribute('hub')) {
      this.addEventListener('focusout', () => queueMicrotask(() => { if (!this.root.activeElement) this.close(false); }));
      this.root.addEventListener('keydown', e => {
        if (e.key !== 'Escape' || !this.open) return;
        e.preventDefault();
        e.stopPropagation();
        this.close(false);
        this.trig.focus();
      }, true);
    }

    this.trig.addEventListener('click', () => (this.open ? this.close(true) : this.openMenu()));
    this.trig.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!this.open) this.openMenu(); else this.opts[0]?.focus(); }
    });
    this.opts.forEach((btn, i) => {
      btn.addEventListener('click', () => this.pick(btn.dataset.v, i));
      btn.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown') { e.preventDefault(); this.opts[(i + 1) % this.opts.length].focus(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); this.opts[(i - 1 + this.opts.length) % this.opts.length].focus(); }
        else if (e.key === 'Escape') { e.preventDefault(); this.close(true); this.trig.focus(); }
      });
    });
  }

  syncUI() {
    if (!this.opts) return;
    const found = this._opts.find((o) => o.v === this._val);
    this.lbl.textContent = found ? found.t : (this.getAttribute('placeholder') || 'Choose model');
    if (this.hasAttribute('hub')) this.trig.setAttribute('aria-label', this.getAttribute('label') + ' · ' + this.lbl.textContent);
    this.opts.forEach((b) => b.setAttribute('aria-selected', String(b.dataset.v === this._val)));
    this.internals?.setFormValue(this._val);
  }

  // Beat 2 & 3: Katana Seam-Slash (シュパッ!) → Smear-Frame Cascade (パタパタ)
  openMenu() {
    const n = ++this.seq;
    this.open = true;
    this.sel.classList.add('open');
    this.trig.setAttribute('aria-expanded', 'true');
    if (this.hasAttribute('hub')) {
      this.menu.classList.remove('closed');
      (this.opts.find(b => b.dataset.v === this.value) || this.opts[0]).focus();
      return;
    }
    this.tsq.s.x = 0.72; this.tsq.pop.x = 1.1;

    const c = at(this.trig);
    // Beat 2: Dual-arc Katana Seam-Slash (hot-pink belly crescent + wide sweeping white+lavender+pink blade arc + splinters + シュパッ!)
    seamSlash(c.x, c.y + c.h / 2, c.w, { life: 0.135 });
    shards(c.x - c.w * 0.42, c.y + c.h / 2 + 24, { n: 4, speed: 145, size: 5.2, dir: -2.4, arc: 1.3, life: 0.16 });
    shards(c.x + c.w * 0.48, c.y + c.h / 2 - 4,  { n: 4, speed: 155, size: 5.2, dir: -0.5, arc: 1.3, life: 0.16 });
    sfx('shupa', c.x + c.w * 0.20, c.y + c.h / 2 + 54, { size: 114, rot: -0.14, life: 0.135 });

    // Beat 3: Staggered smear cascade 140ms after the seam slice (clean handoff with zero slash overlap!)
    later(140, () => {
      if (n !== this.seq || !this.open) return;
      this.menu.classList.remove('closed');
      this.menuSc.x = 0.62; this.menuSc.to = 1;
      const mc = at(this.menu);
      puff(mc.x - mc.w / 2 - 18, mc.y - mc.h / 2 - 10, { size: 10, n: 4, vx: -18, vy: -14, life: 0.34 });
      puff(mc.x + mc.w / 2 + 16, mc.y - mc.h / 2 - 10, { size: 8.5, n: 3, vx: 18, vy: -14, life: 0.34 });
      sfx('patapata', mc.x + mc.w / 2 + 54, mc.y + 4, { size: 98, rot: 0.08, life: 0.34, ...hollow() });
      this.rowSprings.forEach((sp, i) => {
        sp.x = -54; sp.v = 0; sp.to = 0;
        later(i * 42, () => {
          if (n !== this.seq || !this.open) return;
          sp.v = 780;
          const rb = at(this.opts[i]);
          lines(rb.x, rb.y - 16, { n: 7, dir: Math.PI / 2, len: 42, spread: rb.w * 0.48, life: 0.19 });
          if (i === this.opts.length - 1) {
            later(55, () => {
              const b = at(this.menu);
              puff(b.x - b.w / 2 - 10, b.y + b.h / 2 + 4, { size: 11, n: 4, vx: -20, vy: 8, life: 0.36 });
              puff(b.x + b.w / 2 + 10, b.y + b.h / 2 + 4, { size: 11, n: 4, vx:  20, vy: 8, life: 0.36 });
            });
          }
        });
      });
    });
  }

  pick(val, idx) {
    const n = ++this.seq;
    this._val = val;
    this.syncUI();
    if (this.hasAttribute('hub')) {
      this.close(false);
      this.trig.focus();
      this.emit('change', { value: val });
      return;
    }
    const rb = at(this.opts[idx]);
    ticks(rb.x + rb.w / 2 + 10, rb.y, { dir: 0, n: 3, r: 4, len: 15, fan: 0.48, life: 0.42 });
    this.emit('change', { value: val });
    later(190, () => { if (n === this.seq) this.close(true); });
  }

  // Beat 4: Smoke-ring snap shut (パチン!)
  close(withFx = true) {
    if (!this.open) return;
    this.open = false;
    this.sel.classList.remove('open');
    this.trig.setAttribute('aria-expanded', 'false');
    if (withFx) {
      const c = at(this.menu), tc = at(this.trig);
      ring(c.x, c.y, { rx: c.w * 0.68, ry: 22, life: 0.44, w: 9 });
      donut(tc.x, tc.y + tc.h / 2 + 18, { r: 34, vx: 0, vy: 12, tilt: 0, life: 0.65 });
      sfx('pachin', tc.x + 12, tc.y + tc.h / 2 + 54, { size: 112, rot: -0.06, life: 0.78 });
      this.tsq.s.x = 0.8; this.tsq.pop.x = 1.1;
    }
    this.menu.classList.add('closed');
  }

  frame(dt) {
    if (this.hasAttribute('hub')) return this.rest();
    this.tsq.step(dt);
    const ms = this.menuSc.step(dt);
    if (this.open && !this.menu.classList.contains('closed')) {
      this.menu.style.transform = Math.abs(ms - 1) < 0.002 ? '' : `scaleY(${ms.toFixed(3)})`;
      this.rowSprings.forEach((sp, i) => {
        const y = sp.step(dt), st = 1 + Math.min(0.45, Math.abs(sp.v) * 0.00055);
        this.opts[i].style.transform = Math.abs(y) < 0.2 && Math.abs(sp.v) < 2 ? '' : `translateY(${y.toFixed(1)}px) scale(${(1 / Math.sqrt(st)).toFixed(3)}, ${st.toFixed(3)})`;
      });
    }
  }
}
fx.define('sakuga-select', SakugaSelect);
}
component(window.SakugaFX);
})();
// Sakuga Slider: a range slider with a cloud behind the thumb.
// The value rides in a bubble that leans with the drag. The thumb stretches into a teardrop and lags on a spring. Drag fast and a bank of
// cumulus rolls up behind it with speed lines and chips, and シュッ. Let go at speed and a crescent flies on ahead, with two puffs left behind.
//
// One file, no dependencies. Load it with a script tag and use <sakuga-slider value="30" label="Volume"></sakuga-slider>.
// Read el.value. It fires input while it moves and change when it is let go. With a name, it is sent with its form.
(() => {
function component(fx) {
const { Spring, clamp, rnd, later, at, esc, puff, lines, shards, slash, burst, ticks, wob, sfx } = fx;

class SakugaSlider extends fx.Base {
  static delegates = true;
  static formAssociated = true;
  static observedAttributes = ['value', 'min', 'max', 'step', 'disabled', 'label', 'unit'];
  static css = `
    :host { margin: 30px 0 0; }
    .sld { position: relative; width: var(--sk-slider-width, 230px); max-width: 100%; height: 46px; }
    .trk { position: absolute; left: 0; right: 0; top: 16px; height: 14px; border: var(--sk-bw) solid var(--sk-ink); border-radius: 7px; background: var(--sk-card); overflow: hidden; }
    .trk i { display: block; height: 100%; width: calc(var(--v, 0) * 100% + 6px); max-width: 100%; background: var(--sk-pri); }
    .th { position: absolute; top: 9px; left: 0; width: 28px; height: 28px; border-radius: 50%; background: #fff; border: var(--sk-bw) solid var(--sk-ink); will-change: transform; }
    .val { position: absolute; top: -30px; left: -9px; min-width: 46px; padding: 3px 4px; border: 2.6px solid var(--sk-ink); border-radius: 9px; background: var(--sk-card); text-align: center; font: 800 13px/1.1 -apple-system, "Segoe UI", system-ui, sans-serif; white-space: nowrap; transform-origin: 50% 160%; will-change: transform; }
    .val::after { content: ""; position: absolute; left: 50%; top: 100%; margin-left: -5px; border: 5px solid transparent; border-top: 7px solid var(--sk-ink); }
    input { position: absolute; inset: -8px 0; width: 100%; height: calc(100% + 16px); margin: 0; opacity: 0; cursor: ew-resize; }
    input:disabled { cursor: not-allowed; } :host([disabled]) .sld { opacity: .5; }
    .sld:has(input:focus-visible) { outline: 2.5px solid var(--sk-acc); outline-offset: 6px; border-radius: 8px; }`;
  get value() { return this.r ? this.r.value : this.getAttribute('value') || '50'; }
  set value(v) { if (this.r) { this.r.value = v; this.sync(); } else this.setAttribute('value', v); }
  get valueAsNumber() { return +this.value; }
  get disabled() { return this.hasAttribute('disabled'); }
  set disabled(v) { this.toggleAttribute('disabled', !!v); }
  attributeChangedCallback(name, _, v) {
    if (!this.r) return;
    if (name === 'value') { this.r.value = v; this.sync(); }
    else if (name === 'label') this.r.setAttribute('aria-label', v || 'Slider');
    else if (name === 'disabled') this.r.disabled = this.disabled;
    else if (name === 'unit') this.sync();
    else { if (v === null) this.r.removeAttribute(name); else this.r.setAttribute(name, v); this.sync(); }
  }
  render() {
    const a = (n, d) => esc(this.getAttribute(n) ?? d);
    return `<div class="sld" part="slider"><div class="trk"><i></i></div><span class="val" aria-hidden="true"></span><span class="th" part="thumb"></span>
      <input type="range" min="${a('min', 0)}" max="${a('max', 100)}" step="${a('step', 1)}" value="${a('value', 50)}" aria-label="${a('label', 'Slider')}"${this.disabled ? ' disabled' : ''}></div>`;
  }
  frac() { const r = this.r, lo = +r.min || 0, hi = r.max === '' ? 100 : +r.max; return hi > lo ? (+r.value - lo) / (hi - lo) : 0; }
  sync() { this.s.to = this.frac(); this.val.textContent = this.r.value + (this.getAttribute('unit') ?? '%'); this.internals.setFormValue(this.r.value); }
  setup() {
    const box = this.box = this.$('.sld'), r = this.r = this.$('input'); this.th = this.$('.th'); this.val = this.$('.val');
    this.s = new Spring(0, 420, 30); this.sync(); this.s.x = this.s.to; this.acc = 0; this.peak = 0; this.said = 0; this.t = 0;
    r.addEventListener('input', () => this.sync());
    r.addEventListener('change', () => {
      const c = at(this.th), dir = Math.sign(this.peak) || 1;
      if (Math.abs(this.peak) > 1.3) { slash(c.x + dir * 34, c.y, { len: 150, ang: dir > 0 ? 0 : Math.PI, thick: 12, life: 0.5, col: '#b8b3ff' }); burst(c.x + dir * 4, c.y, { r: 24, spikes: 11, life: 0.28 }); shards(c.x + dir * 10, c.y, { n: 4, size: 4, dir: dir > 0 ? 0 : Math.PI, arc: 2.4 }); ticks(c.x + dir * 52, c.y - 30, { dir: dir > 0 ? -0.6 : -2.5, n: 3, r: 4, len: 10 });
        later(520, () => { puff(c.x - dir * 60, c.y - 34, { size: 11, n: 4, vy: -10, life: 0.8 }); puff(c.x - dir * 22, c.y - 22, { size: 6, n: 3, vy: -8, life: 0.6 }); wob(c.x - dir * 82, c.y - 34, { dir: -1, r: 9 }); }); }
      if (this.frac() >= 1 || this.frac() <= 0) shards(c.x, c.y, { n: 5, dir: dir > 0 ? Math.PI : 0, arc: 2 });
      this.peak = 0; this.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }
  frame(dt) {
    this.t += dt; const W = this.box.clientWidth - 28, x = this.s.step(dt), v = this.s.v, st = 1 + Math.min(1.5, Math.abs(v) * 0.3);
    this.th.style.transformOrigin = v > 0 ? '100% 50%' : '0 50%'; this.th.style.transform = `translateX(${x * W}px) scale(${st}, ${1 / Math.sqrt(st)})`;
    this.val.style.transform = `translateX(${x * W - (this.val.offsetWidth - 46) / 2}px) rotate(${clamp(-v * 5, -14, 14)}deg)`; this.box.style.setProperty('--v', clamp(x));
    if (Math.abs(v) > Math.abs(this.peak)) this.peak = v; else this.peak *= 0.96;
    if (Math.abs(v) > 0.35) {   // fast: a bank of cloud rolls up behind the thumb, with speed lines and chips
      this.acc += dt * Math.abs(v) * 20; const c = at(this.th), dir = Math.sign(v), big = Math.min(1, Math.abs(v) / 2.4);
      while (this.acc > 1) { this.acc -= 1; puff(c.x - dir * rnd(14, 30), c.y - rnd(2, 12) - big * 8, { size: rnd(6, 9) + big * 9, n: 4, vx: -dir * rnd(26, 70), vy: -rnd(22, 58) * (0.5 + big), life: rnd(0.7, 1.15) });
        lines(c.x - dir * 16, c.y + rnd(-4, 12), { n: 1, dir: dir > 0 ? Math.PI : 0, len: 50 + big * 50, spread: 2, life: 0.24 }); if (Math.random() < 0.3) shards(c.x - dir * 20, c.y + 6, { n: 1, size: 3.5, speed: 120, dir: dir > 0 ? Math.PI + 0.5 : -0.5, arc: 1 }); }
      if (Math.abs(v) > 1.5 && this.t - this.said > 1.1) { this.said = this.t; sfx('shu', c.x - dir * 6, c.y - 78, { size: 104, life: 0.75, rot: -0.16, col: '#5a4fd8', edge: '#ffffff' }); }
    }
  }
}
fx.define('sakuga-slider', SakugaSlider);
}

component(window.SakugaFX);
})();
// Sakuga Mecha-Lock Sortable List (<sakuga-sortable>):
// Full 60fps direct pointer drag-and-drop sorting (+ keyboard ArrowUp/ArrowDown + Demo swap button!):
// Grab & drag any row to lift in crisp 3D tilt (フワッ + airy dust wisps), scrub smoothly across siblings as hot-pink target brackets track live and crossed rows hop-smear out of the way,
// then release to slam-lock into the slot with symmetrical twin horizontal exhaust steam jets, 4 corner pink starburst wedges, 3D cubes & ガチャン!!
(() => {
function component(fx) {
const { Spring, clamp, later, at, esc, mechaExhaust, yutaponCubes, puff, windRibbon, kira, sfx } = fx;

const DEFAULT_ROWS = ['01 · Keyframes', '02 · In-betweens', '03 · Compositing'];
const SLOT_H = 58; // 48px row + 10px gap

class SakugaSortable extends fx.Base {
  static delegates = true;
  static css = `
    :host { display: inline-block; width: 224px; }
    .wrap { position: relative; display: flex; flex-direction: column; align-items: center; gap: 10px; user-select: none; -webkit-user-select: none; }
    .list { position: relative; width: 100%; display: flex; flex-direction: column; gap: 10px; }
    .item { position: relative; z-index: 2; width: 100%; height: 48px; padding: 0 14px; border: var(--sk-bw) solid var(--sk-ink); border-radius: 12px; background: var(--sk-card); color: var(--sk-ink); box-shadow: 4px 5px 0 var(--sk-soft); display: flex; align-items: center; gap: 10px; font: 800 13.5px/1 -apple-system, "Segoe UI", system-ui, sans-serif; cursor: grab; touch-action: none; will-change: transform; transition: box-shadow .1s; }
    .item:focus-visible { outline: 3px solid var(--sk-acc); outline-offset: 2px; }
    .item.lifted { z-index: 10; box-shadow: 9px 14px 0 var(--sk-soft); cursor: grabbing; }
    .item.hop { z-index: 5; }
    .grip { display: grid; grid-template-columns: repeat(2, 4px); gap: 3px; flex: none; opacity: .88; }
    .grip i { width: 4px; height: 4px; border-radius: 50%; background: var(--sk-ink); display: block; }
    .target-br { position: absolute; z-index: 7; left: -6px; right: -6px; height: 56px; pointer-events: none; opacity: 0; transition: top .11s cubic-bezier(.22,1,.36,1), opacity .08s; }
    .target-br.show { opacity: 1; }
    .target-br svg { width: 100%; height: 100%; overflow: visible; }
    .target-br path { fill: none; stroke: var(--sk-acc); stroke-width: 3.6; stroke-linecap: square; }
    .foot { display: flex; align-items: center; gap: 8px; }
    .hint { font: 700 11px/1 -apple-system, "Segoe UI", system-ui, sans-serif; color: var(--sk-dim); }
    .demo-btn { padding: 6px 11px; border: 2px solid var(--sk-ink); border-radius: 9px; background: var(--sk-card); color: var(--sk-ink); font: 700 11.5px/1 -apple-system, "Segoe UI", system-ui, sans-serif; cursor: pointer; }
    .demo-btn:hover { background: #efeeff; }
  `;

  render() {
    return `<div class="wrap">
      <div class="list" part="list">
        <div class="target-br" aria-hidden="true">
          <svg viewBox="0 0 236 56" preserveAspectRatio="none">
            <path d="M14 2H2v12M222 2h12v12M2 42v12h12M234 42v12h-12"/>
          </svg>
        </div>
      </div>
      <div class="foot">
        <span class="hint">Drag rows</span>
        <button class="demo-btn" type="button">Demo swap ⇅</button>
      </div>
    </div>`;
  }

  setup() {
    this.list = this.$('.list');
    this.br = this.$('.target-br');
    this.back = this.backLayer();
    this.items = [...DEFAULT_ROWS];
    this.seq = 0;
    this.drag = null;
    this.rowEls = [];
    this.rx = [];
    this.ry = [];
    this.rrot = [];
    this.rsy = [];
    this.rebuildRows();

    this.$('.demo-btn').addEventListener('click', () => this.simulateSwap(0, 1));
  }

  rebuildRows() {
    this.list.querySelectorAll('.item').forEach((n) => n.remove());
    this.rowEls = this.items.map((label, i) => {
      const el = document.createElement('div');
      el.className = 'item';
      el.dataset.i = String(i);
      el.setAttribute('role', 'listitem');
      el.setAttribute('tabindex', '0');
      el.setAttribute('aria-label', `${label}, drag or press Arrow Up/Down to reorder`);
      el.innerHTML = `<span class="grip" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></span><span>${esc(label)}</span>`;
      this.bindRow(el);
      this.list.append(el);
      return el;
    });
    this.rx = this.rowEls.map(() => new Spring(0, 440, 22));
    this.ry = this.rowEls.map(() => new Spring(0, 420, 22));
    this.rrot = this.rowEls.map(() => new Spring(0, 360, 17));
    this.rsy = this.rowEls.map(() => new Spring(1, 500, 16));
  }

  bindRow(el) {
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      const fromIdx = +el.dataset.i;
      this.seq++; // cancel any demo swap in flight
      el.setPointerCapture && (() => { try { el.setPointerCapture(e.pointerId); } catch {} })();
      this.drag = {
        el,
        pointerId: e.pointerId,
        fromIdx,
        overIdx: fromIdx,
        startX: e.clientX,
        startY: e.clientY,
        lastY: e.clientY,
        dx: 0,
        dy: 0,
        active: false,
      };
    });

    el.addEventListener('pointermove', (e) => {
      const d = this.drag;
      if (!d || d.el !== el || d.pointerId !== e.pointerId) return;
      const rawDx = e.clientX - d.startX;
      const rawDy = e.clientY - d.startY;

      if (!d.active && Math.hypot(rawDx, rawDy) >= 4) {
        d.active = true;
        el.classList.add('lifted');
        this.rrot[d.fromIdx].to = -4.5;
        this.br.style.top = `${d.fromIdx * SLOT_H - 4}px`;
        this.br.classList.add('show');
        const ra = at(el);
        puff(ra.x - ra.w * 0.44, ra.y - 16, { size: 8.5, n: 3, vx: -16, vy: -12, life: 0.18, layer: this.back });
        puff(ra.x + ra.w * 0.46, ra.y + 12, { size: 7.5, n: 3, vx:  14, vy:  -6, life: 0.18, layer: this.back });
        sfx('fuwa', ra.x + 8, ra.y - 48, { size: 78, rot: -0.08, life: 0.18, col: fx.P.shade });
      }
      if (!d.active) return;

      const minY = -d.fromIdx * SLOT_H - 18;
      const maxY = (this.items.length - 1 - d.fromIdx) * SLOT_H + 18;
      d.dx = clamp(rawDx * 0.16, -14, 14);
      d.dy = clamp(rawDy, minY, maxY);
      const vy = e.clientY - d.lastY;
      d.lastY = e.clientY;
      // Direct zero-latency tracking under cursor with subtle dynamic velocity tilt
      this.rx[d.fromIdx].x = this.rx[d.fromIdx].to = d.dx;
      this.ry[d.fromIdx].x = this.ry[d.fromIdx].to = d.dy;
      this.rrot[d.fromIdx].to = clamp(-4.2 + vy * 0.28, -9.5, 4.5);

      const nextOver = clamp(Math.round(d.fromIdx + d.dy / SLOT_H), 0, this.items.length - 1);
      if (nextOver !== d.overIdx) {
        const dir = nextOver > d.overIdx ? 1 : -1;
        d.overIdx = nextOver;
        this.br.style.top = `${nextOver * SLOT_H - 4}px`;

        // Smoothly spring-shift every sibling & fire hop-smear wind ribbons on crossed rows!
        for (let i = 0; i < this.rowEls.length; i++) {
          if (i === d.fromIdx) continue;
          let targetY = 0;
          if (nextOver > d.fromIdx && i > d.fromIdx && i <= nextOver) targetY = -SLOT_H;
          else if (nextOver < d.fromIdx && i >= nextOver && i < d.fromIdx) targetY = SLOT_H;

          if (this.ry[i].to !== targetY) {
            this.ry[i].to = targetY;
            this.rowEls[i].classList.add('hop');
            this.rrot[i].x = dir * -9;
            this.rrot[i].to = 0;
            const rb = at(this.rowEls[i]);
            windRibbon(rb.x - rb.w * 0.42, rb.y + 12, { len: 110, ang: dir > 0 ? 2.65 : -2.65, curl: -0.7 * dir, thick: 8, life: 0.16 });
            windRibbon(rb.x + rb.w * 0.36, rb.y - 10, { len: 102, ang: dir > 0 ? 0.45 : -0.45, curl:  0.8 * dir, thick: 8, life: 0.16 });
          }
        }
      }
    });

    const finishDrag = (e) => {
      const d = this.drag;
      if (!d || d.el !== el || d.pointerId !== e.pointerId) return;
      this.drag = null;
      try { el.releasePointerCapture(e.pointerId); } catch {}
      el.classList.remove('lifted');
      this.br.classList.remove('show');
      if (!d.active) return;

      const { fromIdx, overIdx, dx, dy } = d;
      const residualY = dy - (overIdx - fromIdx) * SLOT_H;
      if (overIdx !== fromIdx) {
        this.commitMechaLock(fromIdx, overIdx, dx, residualY);
      } else {
        // Dropped back in same slot — crisp spring settle home
        this.rx[fromIdx].to = 0;
        this.ry[fromIdx].to = 0;
        this.rrot[fromIdx].to = 0;
        this.rsy[fromIdx].x = 0.90; this.rsy[fromIdx].to = 1;
      }
    };

    el.addEventListener('pointerup', finishDrag);
    el.addEventListener('pointercancel', finishDrag);

    // Keyboard sorting support (ArrowUp / ArrowDown)
    el.addEventListener('keydown', (e) => {
      const cur = +el.dataset.i;
      if (e.key === 'ArrowUp' && cur > 0) {
        e.preventDefault();
        this.simulateSwap(cur, cur - 1, true);
      } else if (e.key === 'ArrowDown' && cur < this.items.length - 1) {
        e.preventDefault();
        this.simulateSwap(cur, cur + 1, true);
      }
    });
  }

  // Commits a reorder cleanly from the exact release offset with full Mecha-Lock impact slam FX!
  commitMechaLock(fromIdx, toIdx, startX = 0, startY = 0, refocus = false) {
    const n = ++this.seq;
    const [moved] = this.items.splice(fromIdx, 1);
    this.items.splice(toIdx, 0, moved);
    this.rebuildRows();

    const locked = this.rowEls[toIdx];
    this.rx[toIdx].x = startX; this.rx[toIdx].to = 0;
    this.ry[toIdx].x = startY; this.ry[toIdx].to = 0;
    this.rsy[toIdx].x = 0.78;  this.rsy[toIdx].to = 1;
    if (refocus) locked.focus({ preventScroll: true });

    const rl = at(locked);
    mechaExhaust(rl.x, rl.y, rl.w * 0.5, { life: 0.28, layer: this.back });
    yutaponCubes(rl.x, at(this.rowEls[0]).y - 34, { n: 2, speed: 125, size: 10.5, life: 0.29, grav: 150, spread: 56, dir: -1.55, arc: 1.4, focal: 175 });
    yutaponCubes(rl.x, at(this.rowEls[this.rowEls.length - 1]).y + 38, { n: 3, speed: 125, size: 10.5, life: 0.29, grav: 160, spread: 64, dir: 1.55, arc: 1.4, focal: 175 });
    sfx('gachan', rl.x + 2, at(this.rowEls[0]).y - 54, { size: 138, rot: -0.07, life: 0.28 });

    later(320, () => {
      if (n !== this.seq || !this.rowEls[toIdx]) return;
      const rDone = at(this.rowEls[toIdx]);
      kira(rDone.x + rDone.w * 0.5 + 10, rDone.y - 16, { r: 17, life: 0.85 });
      kira(rDone.x + rDone.w * 0.5 + 22, rDone.y + 8,  { r: 9.5, life: 0.72 });
      kira(rDone.x - rDone.w * 0.5 - 10, rDone.y + 18, { r: 13, life: 0.78 });
    });

    this.emit('reorder', { items: [...this.items], from: fromIdx, to: toIdx });
  }

  // Programmatic / Demo swap preview (also driven by keyboard ArrowUp/Down)
  simulateSwap(fromIdx = 0, toIdx = 1, refocus = false) {
    if (this.drag?.active) return;
    if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || fromIdx >= this.items.length || toIdx >= this.items.length) return;
    const n = ++this.seq;
    const a = this.rowEls[fromIdx], b = this.rowEls[toIdx];
    const ra = at(a), rb = at(b);
    const dy = (toIdx - fromIdx) * SLOT_H;

    // Beat 2: LIFT!
    a.classList.add('lifted');
    this.ry[fromIdx].to = -6;
    this.rrot[fromIdx].to = -5.2;
    puff(ra.x - ra.w * 0.44, ra.y - 16, { size: 8.5, n: 3, vx: -16, vy: -12, life: 0.18, layer: this.back });
    puff(ra.x + ra.w * 0.46, ra.y + 12, { size: 7.5, n: 3, vx:  14, vy:  -6, life: 0.18, layer: this.back });
    sfx('fuwa', ra.x + 8, ra.y - 48, { size: 82, rot: -0.08, life: 0.17, col: fx.P.shade });

    // Beat 3: DRAG ACROSS + SWAP SMEAR + PINK BRACKETS!
    later(185, () => {
      if (n !== this.seq) return;
      b.classList.add('hop');
      this.ry[fromIdx].to = dy * 0.78;
      this.rrot[fromIdx].to = -2.2;
      this.ry[toIdx].to = -dy;
      this.rrot[toIdx].x = -10; this.rrot[toIdx].to = 0;
      this.br.style.top = `${toIdx * SLOT_H - 4}px`;
      this.br.classList.add('show');
      windRibbon(rb.x - rb.w * 0.42, rb.y + 16, { len: 122, ang: 2.65, curl: -0.75, thick: 8.5, life: 0.17 });
      windRibbon(rb.x + rb.w * 0.36, rb.y - 12, { len: 112, ang: 0.45, curl:  0.85, thick: 8.5, life: 0.17 });
    });

    // Beat 4 → 5: MECHA LOCK SLAM!
    later(375, () => {
      if (n !== this.seq) return;
      this.br.classList.remove('show');
      const residualY = this.ry[fromIdx].x - dy;
      this.commitMechaLock(fromIdx, toIdx, 0, residualY, refocus);
    });
  }

  frame(dt) {
    for (let i = 0; i < this.rowEls.length; i++) {
      const isDragged = this.drag?.active && this.drag.fromIdx === i;
      const x = isDragged ? this.drag.dx : this.rx[i].step(dt);
      const y = isDragged ? this.drag.dy : this.ry[i].step(dt);
      const r = this.rrot[i].step(dt);
      const sy = this.rsy[i].step(dt);
      const liftSc = isDragged ? 1.03 : 1;
      const sx = (1 + (1 - sy) * 0.16) * liftSc;
      const syf = sy * liftSc;
      const still = !isDragged && Math.abs(x) < 0.2 && Math.abs(y) < 0.2 && Math.abs(r) < 0.08 && Math.abs(sy - 1) < 0.002;
      this.rowEls[i].style.transform = still ? '' : `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${r.toFixed(2)}deg) scale(${sx.toFixed(3)}, ${syf.toFixed(3)})`;
    }
  }
}
fx.define('sakuga-sortable', SakugaSortable);
}
component(window.SakugaFX);
})();
// Sakuga Combo-Slash Star Rating (<sakuga-star-rating>):
// empty (5 hollow outlined stars) → hover charge (lavender highlight + curved wind swoosh)
// → Z-slash chain (blazing hot-pink/white Z katana ribbon + 2-facet cel crystals + シャキン!)
// → 5-star nova (Gainax 4-point cross-nova star gleam off star 5 + billowing mini-clouds + pink micro-stars + キラァン!!)
// → rated (clean filled hot-pink stars + twin top-right sparkles)
(() => {
function component(fx) {
const { Spring, clamp, out, inn, later, at, add, P, zSlash, starNova, puff, shards, kira, sfx } = fx;

const STAR_D = 'M12 1.8l3.1 6.3 7 1-5 4.9 1.2 7L12 17.7 5.7 21l1.2-7-5-4.9 7-1z';

class SakugaStarRating extends fx.Base {
  static delegates = true;
  static observedAttributes = ['value'];
  static css = `
    :host { display: inline-block; }
    .pill { position: relative; display: inline-flex; align-items: center; gap: 4px; padding: 8px 14px; border: var(--sk-bw) solid var(--sk-ink); border-radius: 999px; background: var(--sk-card); box-shadow: 5px 6px 0 var(--sk-soft); user-select: none; -webkit-user-select: none; will-change: transform; }
    .star { position: relative; width: 32px; height: 32px; padding: 2px; border: 0; background: transparent; cursor: pointer; touch-action: manipulation; display: inline-flex; align-items: center; justify-content: center; will-change: transform; }
    .star svg { width: 26px; height: 26px; overflow: visible; }
    .star path { fill: var(--sk-card); stroke: var(--sk-ink); stroke-width: 2.3; stroke-linejoin: round; transition: fill .08s; }
    .star.hov path { fill: var(--sk-soft); }
    .star.on path { fill: var(--sk-acc); }
  `;

  get value() { return this._val || 0; }
  set value(v) { this.rate(clamp(Math.round(+v || 0), 0, 5), false); }

  render() {
    return `<div class="pill" part="pill" role="radiogroup" aria-label="Star rating">
      ${[1, 2, 3, 4, 5].map((i) => `<button class="star" type="button" role="radio" data-i="${i}" aria-label="${i} star${i > 1 ? 's' : ''}" aria-checked="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${STAR_D}"/></svg></button>`).join('')}
    </div>`;
  }

  setup() {
    this.pill = this.$('.pill');
    this.stars = this.$$('.star');
    this.back = this.backLayer();
    this._val = 0;
    this._hov = 0;
    this.seq = 0;
    this.sy = new Spring(1, 500, 15);
    this.pop = new Spring(1, 360, 13);
    this.starSc = this.stars.map(() => new Spring(1, 520, 13));
    if (this.hasAttribute('hub')) { this.value = this.getAttribute('value'); return; }

    this.stars.forEach((btn, idx) => {
      const i = idx + 1;
      btn.addEventListener('pointerenter', () => this.hover(i));
      btn.addEventListener('click', () => this.rate(i, true));
    });
    this.pill.addEventListener('pointerleave', () => this.hover(0));
  }

  sync() {
    this.stars.forEach((btn, idx) => {
      const i = idx + 1;
      const isOn = i <= this._val;
      const isHov = !isOn && i <= this._hov;
      btn.classList.toggle('on', isOn);
      btn.classList.toggle('hov', isHov);
      btn.setAttribute('aria-checked', String(i === this._val));
    });
  }

  // Beat 2: Hover charge — flat-lavender highlight + sweeping curved lavender wind swoosh arc under the pill!
  hover(n) {
    if (n === this._hov) return;
    this._hov = n;
    this.sync();
    if (n > 0) {
      const c = at(this.pill);
      this.starSc[n - 1].x = 1.22; this.starSc[n - 1].to = 1;
      add(0.22, (k) => {
        const head = out(clamp(k / 0.34)), tail = inn(clamp((k - 0.30) / 0.70));
        if (head - tail < 0.04) return;
        const g = fx.g, hw = c.w * 0.56;
        const p = new Path2D();
        p.moveTo(c.x - hw * 1.05, c.y + 4);
        p.bezierCurveTo(c.x - hw * 0.92, c.y + 52, c.x + hw * 0.45, c.y + 54, c.x + hw * 1.06, c.y + 2);
        p.bezierCurveTo(c.x + hw * 0.35, c.y + 38, c.x - hw * 0.72, c.y + 36, c.x - hw * 1.05, c.y + 4);
        p.closePath();
        g.save();
        g.fillStyle = P.shade; g.fill(p);
        g.strokeStyle = P.ink; g.lineWidth = 2.0 * (1 - tail * 0.8);
        g.beginPath(); g.moveTo(c.x - hw * 0.25, c.y + 44); g.quadraticCurveTo(c.x + hw * 0.48, c.y + 42, c.x + hw * 0.94, c.y + 16); g.stroke();
        g.restore();
      }, this.back);
    }
  }

  // Programmatic full 5-beat demo sequence (hover → Z-slash chain → 5-star nova → clean rated)
  simulateFiveStar() {
    const n = ++this.seq;
    this._val = 0; this._hov = 0; this.sync();
    this.hover(4);
    later(180, () => {
      if (n !== this.seq) return;
      this.rate(5, true, true);
    });
  }

  rate(val, withFx = true, fromDemo = false) {
    const n = fromDemo ? this.seq : ++this.seq;
    this._hov = 0;
    if (!withFx) { this._val = val; this.sync(); return; }

    const c = at(this.pill);
    // Beat 3: Z-SLASH CHAIN! Blazing hot-pink/white Z-shaped katana slash across stars + cel crystal splinters + シャキン!
    this.sy.x = 0.82; this.sy.to = 1;
    this.pop.x = 1.12; this.pop.to = 1;
    this.stars.forEach((_, idx) => { if (idx < val) { this.starSc[idx].x = 1.32; this.starSc[idx].to = 1; } });
    zSlash(c.x, c.y, c.w, c.h, { life: 0.20 });
    sfx('shakin', c.x + 2, c.y - 68, { size: 122, rot: -0.09, life: 0.20 });

    // Beat 4: STAMP + 5-STAR GAINAX CROSS-NOVA GLEAM!
    later(210, () => {
      if (n !== this.seq) return;
      this._val = val;
      this.sync();
      this.sy.x = 0.86; this.sy.to = 1;
      this.pop.x = 1.14; this.pop.to = 1;
      const tip = at(this.stars[Math.max(0, val - 1)]);
      if (val >= 5) {
        starNova(tip.x + 6, tip.y, { r: 84, life: 0.28 });
        puff(c.x - c.w * 0.44, c.y + 32, { size: 15, n: 4, vx: -26, vy: 10, life: 0.28 });
        puff(c.x - c.w * 0.42, c.y - 32, { size: 9,  n: 3, vx: -14, vy: -8, life: 0.26, layer: this.back });
        puff(c.x + c.w * 0.48, c.y - 34, { size: 14, n: 4, vx:  24, vy: -12, life: 0.28, layer: this.back });
        puff(c.x + c.w * 0.46, c.y + 32, { size: 9,  n: 3, vx:  18, vy:  8, life: 0.26 });
        shards(c.x, c.y + 24, { n: 4, speed: 125, size: 5.5, dir: Math.PI / 2, arc: 1.6, grav: 120, life: 0.28 });
        sfx('kiraan', c.x - 4, c.y - 72, { size: 132, rot: -0.08, life: 0.27 });
      } else {
        kira(tip.x + 12, tip.y - 16, { r: 24, life: 0.42 });
      }

      // Beat 5: CLEAN RATED! Settled crisp pill + twin delicate hot-pink sparkles at top-right!
      later(320, () => {
        if (n !== this.seq) return;
        const tr = at(this.pill, 1, 0);
        kira(tr.x - 4, tr.y - 14, { r: 14, life: 0.80 });
        later(55, () => kira(tr.x + 12, tr.y - 2, { r: 8.5, life: 0.65 }));
      });
    });

    this.emit('change', { value: val });
  }

  frame(dt) {
    if (this.hasAttribute('hub')) return this.rest();
    const y = this.sy.step(dt), p = this.pop.step(dt);
    const still = Math.abs(y - 1) < 0.001 && Math.abs(this.sy.v) < 0.01 && Math.abs(p - 1) < 0.001;
    this.pill.style.transform = still ? '' : `scale(${((1 + (1 - y) * 0.2) * p).toFixed(3)}, ${(y * p).toFixed(3)})`;
    for (let i = 0; i < this.stars.length; i++) {
      const s = this.starSc[i].step(dt);
      this.stars[i].style.transform = Math.abs(s - 1) < 0.002 ? '' : `scale(${s.toFixed(3)})`;
    }
  }
}
fx.define('sakuga-star-rating', SakugaStarRating);
}
component(window.SakugaFX);
})();
// Sakuga Kinetic Stepper: pressing − or + squashes the cap with pink wedges & bezel dust,
// and launches the digit vertically on crisp multi-image key-animation afterimage echoes + カチャッ!
(() => {
function component(fx) {
const { Spring, clamp, back, inn, at, esc, add, P, afterimageRoll, puff, sfx } = fx;

class SakugaStepper extends fx.Base {
  static delegates = true;
  static formAssociated = true;
  static observedAttributes = ['value', 'min', 'max'];
  static css = `
    :host { display: inline-block; }
    .pill { position: relative; display: inline-flex; align-items: center; gap: 6px; padding: 6px 8px; border: var(--sk-bw) solid var(--sk-ink); border-radius: 999px; background: var(--sk-card); color: var(--sk-ink); box-shadow: 5px 6px 0 var(--sk-soft); user-select: none; -webkit-user-select: none; will-change: transform; }
    .cap { position: relative; width: 42px; height: 42px; border: 0; border-radius: 50%; background: transparent; color: var(--sk-ink); font: 900 24px/1 -apple-system, "Segoe UI", system-ui, sans-serif; display: flex; align-items: center; justify-content: center; cursor: pointer; touch-action: manipulation; will-change: transform; transition: background .12s; }
    .cap:hover { background: #efeeff; }
    .cap.hit { background: var(--sk-soft); }
    .cap:disabled { opacity: .35; cursor: not-allowed; }
    .readout { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-width: 78px; font: 900 26px/1 -apple-system, "Segoe UI", system-ui, sans-serif; font-variant-numeric: tabular-nums; color: var(--sk-ink); }
    .br { color: var(--sk-ink); font-weight: 800; opacity: .82; font-size: 23px; }
    :host([hub]) .pill { border:0; background:none; padding:0; gap:3px; box-shadow:none; }
    :host([hub]) .cap { display:var(--hub-cap,none); width:34px; height:34px; font-size:19px; border-radius:5px; background:var(--sk-soft); }
    :host([hub]) .cap:hover { background:var(--sk-ink); color:var(--sk-card); }
    .num { display: inline-block; min-width: 34px; text-align: center; will-change: transform; }
  `;

  get min() { return +(this.getAttribute('min') ?? 0); }
  get max() { return +(this.getAttribute('max') ?? 99); }
  get value() { return this._v ?? +(this.getAttribute('value') ?? 4); }
  set value(v) { this._v = clamp(Math.round(+v || 0), this.min, this.max); this.sync(); }

  render() {
    const v = String(this.value).padStart(2, '0');
    return `<div class="pill" part="stepper" role="spinbutton" tabindex="0" aria-valuemin="${this.min}" aria-valuemax="${this.max}" aria-valuenow="${this.value}">
      <button type="button" class="cap dec" aria-label="Decrease">−</button>
      <div class="readout"><span class="br">[</span><span class="num">${esc(v)}</span><span class="br">]</span></div>
      <button type="button" class="cap inc" aria-label="Increase">+</button>
    </div>`;
  }

  setup() {
    this.pill = this.$('.pill');
    this.bDec = this.$('.dec');
    this.bInc = this.$('.inc');
    if (this.hasAttribute('hub')) {
      const input = this.querySelector('input');
      this.pill.removeAttribute('role');
      this.pill.removeAttribute('tabindex');
      this.$('.readout').replaceWith(document.createElement('slot'));
      for (const [button, direction] of [[this.bDec, -1], [this.bInc, 1]]) {
        button.setAttribute('aria-label', this.getAttribute('label') + (direction < 0 ? ' 감소' : ' 증가'));
        button.onclick = () => {
          if (input.disabled || input.readOnly) return;
          const previous = input.value;
          input.stepUp(direction);
          if (previous === input.value) return;
          input.dispatchEvent(new Event('input', {bubbles:true}));
          input.dispatchEvent(new Event('change', {bubbles:true}));
          window.hubSakuga?.feedback(button, 'pin');
        };
      }
      return;
    }
    this.numEl = this.$('.num');
    this._v = +(this.getAttribute('value') ?? 4);
    this.ps = new Spring(1, 480, 16);
    this.ptilt = new Spring(0, 300, 12);
    this.ny = new Spring(0, 520, 18);
    this.sync();

    this.bDec.addEventListener('click', () => this.step(-1));
    this.bInc.addEventListener('click', () => this.step(1));
    this.pill.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowUp' || e.key === 'ArrowRight') { e.preventDefault(); this.step(1); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') { e.preventDefault(); this.step(-1); }
    });
  }

  sync() {
    if (!this.numEl) return;
    const s = String(this._v).padStart(2, '0');
    this.numEl.textContent = s;
    this.pill.setAttribute('aria-valuenow', String(this._v));
    this.bDec.disabled = this._v <= this.min;
    this.bInc.disabled = this._v >= this.max;
    this.internals?.setFormValue(String(this._v));
  }

  step(delta) {
    const prev = this._v;
    const next = clamp(prev + delta, this.min, this.max);
    if (next === prev) {
      this.ptilt.x = delta * 5; this.ptilt.to = 0;
      return;
    }
    this._v = next;
    this.sync();

    const btn = delta > 0 ? this.bInc : this.bDec;
    btn.classList.add('hit');
    fx.later(160, () => btn.classList.remove('hit'));

    // Pill squash & tilt kick
    this.ps.x = 0.84; this.ps.to = 1;
    this.ptilt.x = delta * 3.8; this.ptilt.to = 0;
    this.ny.x = delta > 0 ? 14 : -14; this.ny.to = 0;

    const nc = at(this.numEl), bc = at(btn);
    const prevTxt = String(prev).padStart(2, '0'), nextTxt = String(next).padStart(2, '0');
    const dir = delta > 0 ? -1 : 1; // + launches upward, - launches downward!

    afterimageRoll(nc.x, nc.y - 12, prevTxt, nextTxt, { dir, dist: 96, life: 0.48 });
    // Bold sculpted hot-pink impact wedges radiating off the pressed +/- cap (matching concept-f right panel!)
    add(0.32, (k, t) => {
      const s = back(clamp(t / 0.06)) * (1 - inn(clamp((k - 0.48) / 0.52)));
      if (s < 0.08) return;
      const g = fx.g;
      const specs = delta > 0
        ? [[-1.02, 16, 42, 11], [-0.42, 16, 28, 8.5], [0.95, 16, 32, 9.5]]
        : [[-2.12, 16, 42, 11], [-2.72, 16, 28, 8.5], [2.19, 16, 32, 9.5]];
      for (const [ang, r0, len, w] of specs) {
        const ca = Math.cos(ang), sa = Math.sin(ang), nx = -sa, ny = ca;
        const x0 = bc.x + ca * r0, y0 = bc.y + sa * r0;
        const x1 = x0 + ca * len * s, y1 = y0 + sa * len * s;
        g.beginPath();
        g.moveTo(x0, y0); g.lineTo(x1 + nx * w * 0.5 * s, y1 + ny * w * 0.5 * s); g.lineTo(x1 - nx * w * 0.5 * s, y1 - ny * w * 0.5 * s);
        g.closePath(); g.fillStyle = P.accent; g.fill();
      }
    });
    puff(bc.x + delta * 26, bc.y + 16, { size: 7.0, n: 3, vx: delta * 18, vy: 8, life: 0.36 });
    sfx('kacha', nc.x + delta * 82, nc.y + dir * 48, { size: 96, rot: delta > 0 ? 0.14 : -0.14, life: 0.44 });
    this.emit('change', { value: next, prev });
  }

  frame(dt) {
    if (this.hasAttribute('hub')) return this.rest();
    const s = this.ps.step(dt), r = this.ptilt.step(dt), ny = this.ny.step(dt);
    const still = Math.abs(s - 1) < 0.001 && Math.abs(this.ps.v) < 0.01 && Math.abs(r) < 0.02;
    this.pill.style.transform = still ? '' : `rotate(${r.toFixed(2)}deg) scale(${(1 + (1 - s) * 0.24).toFixed(3)}, ${s.toFixed(3)})`;
    this.numEl.style.transform = Math.abs(ny) < 0.2 && Math.abs(this.ny.v) < 1 ? '' : `translateY(${ny.toFixed(1)}px)`;
  }
}
fx.define('sakuga-stepper', SakugaStepper);
}
component(window.SakugaFX);
})();
// Sakuga Swipe Card Deck: flicking a card sends the REAL outgoing card whipping off-axis with rounded leading corners,
// while Nakamura-style razor-tapered dry-brush smear wisps & curling two-tone wind ribbons trail cleanly behind it (+ ヒュン!).
(() => {
function component(fx) {
const { Spring, clamp, later, at, esc, dryBrushFangs, windRibbon, lines, ticks, wob, puff, sfx } = fx;

const CARDS = [
  { num: 'Card 01', tag: 'Impact Frame',   note: 'Drag or flick left / right' },
  { num: 'Card 02', tag: 'Yutapon Cubes',  note: 'Projected 3D cel rubble' },
  { num: 'Card 03', tag: 'Kutsuna Bolt',   note: 'Branching lightning on twos' },
  { num: 'Card 04', tag: 'Focus Cut-In',   note: 'Radial 集中線 speed wedges' },
];

class SakugaSwipeDeck extends fx.Base {
  static css = `
    :host { display: inline-block; width: 224px; }
    .wrap { display: flex; flex-direction: column; align-items: center; gap: 14px; user-select: none; -webkit-user-select: none; }
    .deck { position: relative; width: 210px; height: 158px; }
    .card { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; padding: 18px; border: var(--sk-bw) solid var(--sk-ink); border-radius: 18px; background: var(--sk-card); color: var(--sk-ink); box-shadow: 5px 6px 0 var(--sk-soft); will-change: transform; }
    .card.back2 { transform: translate(0, 14px) scale(.92); z-index: 1; opacity: .95; }
    .card.back1 { transform: translate(0, 7px) scale(.96); z-index: 2; }
    .card.top { z-index: 3; cursor: grab; touch-action: none; }
    .card.top:active { cursor: grabbing; }
    .card.fly { z-index: 5; pointer-events: none; display: none; }
    .num { font: 900 22px/1.1 -apple-system, "Segoe UI", system-ui, sans-serif; color: var(--sk-ink); }
    .tag { padding: 3px 10px; border: 2px solid var(--sk-ink); border-radius: 999px; background: var(--sk-soft); font: 800 11.5px/1.1 -apple-system, "Segoe UI", system-ui, sans-serif; color: var(--sk-ink); }
    .note { margin-top: 4px; font: 600 12px/1.2 -apple-system, "Segoe UI", system-ui, sans-serif; color: var(--sk-dim); text-align: center; }
    .btns { display: flex; gap: 8px; }
    .btns button { padding: 6px 13px; border: 2.2px solid var(--sk-ink); border-radius: 10px; background: var(--sk-card); color: var(--sk-ink); font: 800 12.5px/1 -apple-system, "Segoe UI", system-ui, sans-serif; cursor: pointer; }
    .btns button:hover { background: #efeeff; }
  `;

  render() {
    return `<div class="wrap">
      <div class="deck" part="deck">
        <div class="card back2"></div>
        <div class="card back1"></div>
        <div class="card top" tabindex="0" role="button" aria-label="Swipe card"></div>
        <div class="card fly" aria-hidden="true"></div>
      </div>
      <div class="btns">
        <button type="button" data-dir="-1">← Flick left</button>
        <button type="button" data-dir="1">Flick right →</button>
      </div>
    </div>`;
  }

  setup() {
    this.cTop = this.$('.card.top');
    this.cB1 = this.$('.card.back1');
    this.cB2 = this.$('.card.back2');
    this.cFly = this.$('.card.fly');
    this.back = this.backLayer();
    this.idx = 0;
    this.x = new Spring(0, 340, 18);
    this.sc = new Spring(1, 380, 15);
    this.fly = null;
    this.dragging = false;
    this.lastX = 0;
    this.vx = 0;
    this.paintCards();

    let startX = 0;
    this.cTop.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      startX = this.lastX = e.clientX;
      this.vx = 0;
      this.cTop.setPointerCapture(e.pointerId);
    });
    this.cTop.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - startX;
      this.vx = e.clientX - this.lastX;
      this.lastX = e.clientX;
      this.x.x = this.x.to = dx;
      if (Math.abs(this.vx) > 9) {
        const c = at(this.cTop), dir = Math.sign(this.vx);
        lines(c.x - dir * c.w * 0.45, c.y, { n: 2, dir: dir > 0 ? Math.PI : 0, len: 52, spread: 42, life: 0.2 });
      }
    });
    const end = () => {
      if (!this.dragging) return;
      this.dragging = false;
      if (Math.abs(this.x.x) > 58 || Math.abs(this.vx) > 13) {
        this.flick(Math.sign(this.x.x || this.vx) || 1);
      } else {
        this.x.to = 0;
      }
    };
    this.cTop.addEventListener('pointerup', end);
    this.cTop.addEventListener('pointercancel', end);
    this.cTop.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') { e.preventDefault(); this.flick(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); this.flick(-1); }
    });
    this.$$('.btns button').forEach((b) => b.addEventListener('click', () => this.flick(+b.dataset.dir)));
  }

  paintCard(el, card) {
    el.innerHTML = `<div class="num">${esc(card.num)}</div><div class="tag">${esc(card.tag)}</div><div class="note">${esc(card.note)}</div>`;
  }
  paintCards() {
    this.paintCard(this.cTop, CARDS[this.idx % CARDS.length]);
    this.paintCard(this.cB1, CARDS[(this.idx + 1) % CARDS.length]);
    this.paintCard(this.cB2, CARDS[(this.idx + 2) % CARDS.length]);
  }

  flick(dir = 1) {
    const c = at(this.cTop);
    // Launch the ACTUAL outgoing card cleanly with rounded corners + stretch + skew, shrinking out cleanly (zero blunt cut-off!)
    this.paintCard(this.cFly, CARDS[this.idx % CARDS.length]);
    this.cFly.style.display = 'flex';
    this.fly = { t: 0, life: 0.24, dir, x0: this.x.x };

    // Jagged anime dry-brush smear fangs tearing cleanly off the exiting card's trailing edge (drawn visibly in foreground right behind the departing edge!) + twin curling wind ribbons + ヒュン!
    dryBrushFangs(c.x - dir * (c.w * 0.32), c.y, c.h * 0.92, { dir, len: 148, life: 0.24 });
    windRibbon(c.x + dir * (c.w * 0.34), c.y + 34, { len: 138, ang: dir > 0 ? -0.18 : Math.PI + 0.18, curl: dir, thick: 11, life: 0.34 });
    windRibbon(c.x - dir * (c.w * 0.56), c.y - 34, { len: 86, ang: dir > 0 ? 0.14 : Math.PI - 0.14, curl: -dir, thick: 8.5, life: 0.30, layer: this.back });
    ticks(c.x + dir * (c.w * 0.62), c.y - c.h * 0.44, { dir: dir > 0 ? -0.55 : -2.6, n: 3, r: 6, len: 14, life: 0.30 });
    ticks(c.x + dir * (c.w * 0.62), c.y + c.h * 0.44, { dir: dir > 0 ? 0.55 : 2.6, n: 2, r: 6, len: 12, life: 0.28 });
    sfx('hyun', c.x + dir * 20, c.y - c.h / 2 - 46, { size: 128, rot: dir > 0 ? -0.14 : 0.14, life: 0.38 });

    // Advance card cleanly and spring next card up with bounce overshoot
    this.idx = (this.idx + 1) % CARDS.length;
    this.paintCards();
    this.x.x = -dir * 22; this.x.v = dir * 190; this.x.to = 0;
    this.sc.x = 0.88; this.sc.v = 3.2; this.sc.to = 1;
    later(95, () => {
      const nc = at(this.cTop);
      wob(nc.x - nc.w / 2 - 10, nc.y, { dir: -1, r: 14, life: 0.35 });
      wob(nc.x + nc.w / 2 + 10, nc.y, { dir: 1, r: 14, life: 0.35 });
      puff(nc.x - dir * (nc.w * 0.42), nc.y + nc.h * 0.42, { size: 8, n: 3, vx: -dir * 18, vy: 8, life: 0.55 });
    });
    this.emit('swipe', { dir, index: this.idx, card: CARDS[this.idx] });
  }

  frame(dt) {
    const x = this.x.step(dt), s = this.sc.step(dt);
    const v = this.dragging ? this.vx * 18 : this.x.v;
    const stretch = 1 + Math.min(0.24, Math.abs(v) * 0.0004);
    const rot = clamp(x * 0.09, -15, 15);
    const still = !this.dragging && Math.abs(x) < 0.2 && Math.abs(this.x.v) < 1 && Math.abs(s - 1) < 0.002;
    this.cTop.style.transform = still ? '' : `translateX(${x.toFixed(1)}px) rotate(${rot.toFixed(2)}deg) scale(${(s * stretch).toFixed(3)}, ${(s / Math.sqrt(stretch)).toFixed(3)})`;

    if (this.fly) {
      this.fly.t += dt;
      const k = clamp(this.fly.t / this.fly.life);
      if (k >= 1) {
        this.fly = null;
        this.cFly.style.display = 'none';
      } else {
        const d = this.fly.dir;
        const p = fx.out(k);
        const shrink = 1 - fx.inn(clamp((k - 0.38) / 0.62));
        const fxX = this.fly.x0 + d * p * 165;
        const fxY = -Math.sin(p * Math.PI) * 14;
        const sx = (1.18 + p * 0.22) * shrink;
        const sy = Math.max(0.05, (0.92 - p * 0.34) * shrink);
        this.cFly.style.transform = `translate(${fxX.toFixed(1)}px, ${fxY.toFixed(1)}px) rotate(${(d * (6 + p * 8)).toFixed(1)}deg) skewX(${(-d * 14 * p).toFixed(1)}deg) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
      }
    }
  }
}
fx.define('sakuga-swipe-deck', SakugaSwipeDeck);
}
component(window.SakugaFX);
})();
// Sakuga Tabs: the raised tab itself slides to the one you pick, stretching as it goes, and lands with wedges above it, a puff at the side
// it came from and speed lines behind it.
//
// One file, no dependencies. Load it with a script tag, and list the tabs as <option>s inside it:
//   <sakuga-tabs label="Sections"><option>Home</option><option>Profile</option><option>Settings</option></sakuga-tabs>
// Read el.selected (the index) and el.value. It fires change; show the matching panel there.
(() => {
function component(fx) {
const { Spring, later, at, esc, ticks, puff, lines } = fx;

class SakugaTabs extends fx.Base {
  static fromChildren = true;
  static observedAttributes = ['selected'];
  static css = `
    :host { margin-top: 10px; }
    .tabs { position: relative; display: flex; border: var(--sk-bw) solid var(--sk-ink); border-radius: 12px; background: var(--sk-card); box-shadow: var(--sk-sh); }
    .ind { position: absolute; top: -11px; bottom: -1px; left: 0; width: 10px; border: var(--sk-bw) solid var(--sk-ink); border-bottom: 0; border-radius: 13px 13px 0 0; background: var(--sk-card); margin: 0 0 0 calc(var(--sk-bw) * -1); will-change: transform, width; }
    button { position: relative; padding: 10px 15px; border: 0; border-left: 2.4px solid var(--sk-ink); background: none; font: 600 15px/1.2 -apple-system, "Segoe UI", system-ui, sans-serif; white-space: nowrap; cursor: pointer; transition: translate .18s cubic-bezier(.3, 1.6, .5, 1); }
    button:first-of-type { border-left-color: transparent; }
    button[aria-selected=true] { font-weight: 800; translate: 0 -5px; border-left-color: transparent; } button[aria-selected=true] + button { border-left-color: transparent; }`;
  get selected() { return this.tabs ? this.tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true') : +(this.getAttribute('selected') || 0); }
  set selected(i) { if (this.tabs) this.go(+i, true); else this.setAttribute('selected', i); }
  get value() { const t = this.tabs?.[this.selected]; return t ? t.dataset.value : ''; }
  attributeChangedCallback(_, __, v) { if (this.tabs && +v !== this.selected) this.go(+v || 0, true); }
  render() {
    const opts = [...this.querySelectorAll('option')].map((o, i) => ({ v: o.value || String(i), t: o.textContent.trim() }));
    if (!opts.length) opts.push(...['Home', 'Profile', 'Settings'].map((t) => ({ v: t.toLowerCase(), t })));
    return `<div class="tabs" role="tablist" part="tabs" aria-label="${esc(this.getAttribute('label') || 'Tabs')}"><span class="ind" part="indicator"></span>${opts.map((o) => `<button type="button" role="tab" part="tab" aria-selected="false" tabindex="-1" data-value="${esc(o.v)}">${esc(o.t)}</button>`).join('')}</div>`;
  }
  go(i, quiet) {
    const tabs = this.tabs; i = Math.max(0, Math.min(tabs.length - 1, i)); if (i === this.selected && !quiet) return;
    tabs.forEach((t, n) => { t.setAttribute('aria-selected', String(n === i)); t.tabIndex = n === i ? 0 : -1; });
    const t = tabs[i]; this.dir = Math.sign(t.offsetLeft - this.sx.to) || 1; this.sx.to = t.offsetLeft; this.sw.to = t.offsetWidth;
    if (quiet) { this.sx.x = this.sx.to; this.sw.x = this.sw.to; this.sx.v = 0; } else { this.pending = true; this.up.x = -5; this.dispatchEvent(new CustomEvent('change', { bubbles: true, detail: { index: i, value: t.dataset.value, label: t.textContent } })); }
  }
  setup() {
    this.ind = this.$('.ind'); this.tabs = this.$$('button[role=tab]');
    this.sx = new Spring(0, 320, 23); this.sw = new Spring(10, 320, 26); this.up = new Spring(0, 420, 13); this.pending = false; this.dir = 1;
    this.tabs.forEach((t, i) => {
      t.addEventListener('click', () => this.go(i));
      t.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowLeft: -1, Home: -99, End: 99 }[e.key]; if (!d) return; e.preventDefault(); const n = Math.abs(d) > 1 ? (d < 0 ? 0 : this.tabs.length - 1) : (i + d + this.tabs.length) % this.tabs.length; this.go(n); this.tabs[n].focus(); });
    });
    this.go(+(this.getAttribute('selected') || 0), true);
    let tabRoRaf = 0;
    new ResizeObserver(() => {
      if (tabRoRaf) return;
      tabRoRaf = requestAnimationFrame(() => { tabRoRaf = 0; if (this.isConnected) this.go(this.selected, true); });
    }).observe(this.$('.tabs'));
  }
  frame(dt) {
    const sx = this.sx, x = sx.step(dt), w = this.sw.step(dt) + Math.min(46, Math.abs(sx.v) * 0.06), u = this.up.step(dt);
    this.ind.style.transform = `translate(${x - (sx.v < 0 ? 0 : w - this.sw.x)}px, ${u}px)`; this.ind.style.width = w + 'px';
    if (this.pending && Math.abs(x - sx.to) < 3) {   // it has landed
      this.pending = false; this.up.x = -7; const c = at(this.tabs[this.selected]), dir = this.dir;
      ticks(c.x, c.y - c.h / 2 - 12, { dir: -Math.PI / 2, n: 3, r: 4, len: 15, fan: 0.5, life: 0.5 }); puff(c.x - dir * (c.w / 2 + 12), c.y - 6, { size: 9, n: 4, vx: -dir * 20, vy: -12, life: 0.7 });
      later(90, () => puff(c.x - dir * (c.w / 2 + 20), c.y + 14, { size: 6, n: 3, vx: -dir * 14, life: 0.55 })); lines(c.x - dir * c.w / 2, c.y, { n: 4, dir: dir > 0 ? Math.PI : 0, len: 34, spread: 10 });
    }
  }
}
fx.define('sakuga-tabs', SakugaTabs);
}

component(window.SakugaFX);
})();
// Sakuga Toast: a notification that streaks in from the left as a smear with speed lines behind it, lands in a cloud of dust with ズザッ
// in dotted letters, wobbles, and after a while leaves by shrinking.
//
// One file, no dependencies. Load it with a script tag, put <sakuga-toast></sakuga-toast> where the toast should appear, and call
// el.show('Saved successfully!'). It is a role="status" region, so the message is read out. The host keeps its place on the page while
// the toast is hidden; position it yourself (for example position: fixed; bottom: 24px; left: 24px).
(() => {
function component(fx) {
const { Spring, rnd, at, esc, lines, puff, shards, ticks, sfx, wob, dotted } = fx;

class SakugaToast extends fx.Base {
  static css = `
    :host { width: 236px; height: 56px; }
    .toast { position: absolute; left: 0; bottom: 0; display: flex; align-items: center; gap: 10px; width: 236px; padding: 12px 14px; border: var(--sk-bw) solid var(--sk-ink); border-radius: var(--sk-r); background: var(--sk-card); box-shadow: var(--sk-sh); font-weight: 700; font-size: 15px; white-space: nowrap; visibility: hidden; will-change: transform; }
    .toast.on { visibility: visible; }
    .ic { display: grid; place-items: center; flex: none; width: 28px; height: 28px; border-radius: 50%; background: var(--sk-pri); border: 2.4px solid var(--sk-ink); }
    .ic svg { width: 15px; height: 15px; fill: none; stroke: var(--sk-on-pri); stroke-width: 4; stroke-linecap: round; stroke-linejoin: round; }
    .msg { overflow: hidden; text-overflow: ellipsis; }
    .x { margin-left: auto; flex: none; width: 26px; height: 26px; padding: 0; border: 0; border-radius: 50%; background: none; font-weight: 900; font-size: 15px; cursor: pointer; }`;
  get open() { return this.state > 0 && this.state < 3; }
  render() { return `<div class="toast" part="toast"><span class="ic" aria-hidden="true"><svg viewBox="0 0 20 20"><path d="M3.5 10.5l4.5 4.5 8.5-10"/></svg></span><span class="msg" role="status"></span><button class="x" type="button" part="close" aria-label="Dismiss">✕</button></div>`; }
  setup() {
    this.toast = this.$('.toast'); this.msg = this.$('.msg'); this.sx = new Spring(-280, 280, 18); this.ss = new Spring(1, 420, 26); this.state = 0; this.at0 = 0; this.t = 0;
    this.$('.x').addEventListener('click', () => this.hide());
  }
  // show a message. It stays for the duration attribute (2.6 seconds by default), or until hide().
  show(text) {
    if (!this.toast) return; this.msg.textContent = text ?? this.getAttribute('message') ?? 'Saved successfully!';
    this.toast.classList.add('on'); this.sx.x = -280; this.sx.v = 1000; this.sx.to = 0; this.ss.x = 1; this.ss.to = 1; this.ss.k = 420; this.state = 1;
    if (fx.calm) { this.sx.x = 0; this.sx.v = 0; }
  }
  hide() { if (!this.open) return; this.state = 3; this.ss.to = 0; this.ss.k = 500; const c = at(this.toast); puff(c.x, c.y, { size: 9, n: 4, life: 0.5 }); }
  frame(dt) {
    this.t += dt; if (!this.state) return; const x = this.sx.step(dt), sc = this.ss.step(dt), st = 1 + Math.min(1.5, Math.abs(this.sx.v) * 0.0017);
    this.toast.style.transform = `translateX(${x}px) scale(${st * sc}, ${sc / Math.sqrt(st)})`;
    if (this.state === 1) { const c = at(this.toast); if (Math.random() < 0.8) lines(c.x - c.w / 2 - 6, c.y + rnd(-14, 14), { n: 1, dir: Math.PI, len: 80, spread: 2, life: 0.22 });
      if (x > -10) { this.state = 2; this.at0 = this.t;   // it lands
        lines(c.x - c.w / 2 - 4, c.y, { n: 9, dir: Math.PI, len: 70, spread: 18, life: 0.4 }); for (const u of [-0.5, -0.36, -0.2]) puff(c.x + c.w * u, c.y + c.h / 2 + 4, { size: rnd(8, 12), n: 4, vx: -rnd(10, 30), vy: -8, life: rnd(0.7, 1) });
          puff(c.x + c.w / 2 + 8, c.y + 10, { size: 7, n: 3, vx: 20, life: 0.6 }); shards(c.x - c.w / 2, c.y + 12, { n: 4, size: 4, dir: Math.PI + 0.5, arc: 1.6 }); ticks(c.x + 30, c.y + c.h / 2 + 12, { dir: 0.5, n: 2, r: 4, len: 16 });
          sfx('zuza', c.x - 34, c.y - 58, { size: 124, rot: -0.1, ...dotted() }); wob(c.x + c.w / 2 + 6, c.y, { dir: 1 }); } }
    else if (this.state === 2 && this.t - this.at0 > (+this.getAttribute('duration') || 2.6)) this.hide();
    else if (this.state === 3 && (sc < 0.03 || fx.calm)) { this.state = 0; this.toast.classList.remove('on'); this.toast.style.transform = ''; }
  }
}
fx.define('sakuga-toast', SakugaToast);
}

component(window.SakugaFX);
})();
// Sakuga Tooltip: a help button whose hint springs out of it like a speech bubble, with puffs either side, a ring off the button and a
// hollow カチッ.
//
// One file, no dependencies. Load it with a script tag and use <sakuga-tooltip text="Helpful hint!"></sakuga-tooltip>.
// It shows on hover, on focus and on tap, and Escape closes it. Whatever you put inside it replaces the "?" on the button.
(() => {
function component(fx) {
const { Spring, later, at, esc, puff, ticks, ring, sfx, squashy, hollow } = fx;
let count = 0;

class SakugaTooltip extends fx.Base {
  static delegates = true;
  static observedAttributes = ['text', 'label'];
  static css = `
    :host { margin-top: 60px; }
    .tip { position: absolute; left: 50%; bottom: calc(100% + 16px); width: max-content; max-width: 220px; min-width: 120px; padding: 11px 14px; border: var(--sk-bw) solid var(--sk-ink); border-radius: 13px; background: var(--sk-card); box-shadow: var(--sk-sh); font-size: 16px; font-weight: 800; text-align: center; translate: -50% 0; transform-origin: 50% 120%; transform: scale(0); will-change: transform; pointer-events: none; }
    .tip::after { content: ""; position: absolute; left: 50%; top: 100%; margin-left: -9px; border: 9px solid transparent; border-top: 12px solid var(--sk-ink); }
    .tip::before { content: ""; position: absolute; left: 50%; top: calc(100% - 4.5px); margin-left: -6px; border: 6px solid transparent; border-top: 8.5px solid var(--sk-card); z-index: 1; }
    .help { display: grid; place-items: center; width: 42px; height: 42px; padding: 0; border: var(--sk-bw) solid var(--sk-ink); border-radius: 50%; background: var(--sk-card); box-shadow: 4px 5px 0 var(--sk-soft); font-weight: 900; cursor: pointer; }`;
  get open() { return !!this.isOpen; }
  attributeChangedCallback(name, _, v) { if (!this.b) return; if (name === 'text') this.tip.textContent = v || ''; else this.b.setAttribute('aria-label', v || 'Help'); }
  render() { const id = 'sk-tip-' + ++count; return `<div class="tip" role="tooltip" id="${id}" part="tip">${esc(this.getAttribute('text') || 'Helpful hint!')}</div><button class="help" type="button" part="button" aria-describedby="${id}" aria-label="${esc(this.getAttribute('label') || 'Help')}"><slot>?</slot></button>`; }
  setup() {
    const b = this.b = this.$('.help'); this.tip = this.$('.tip'); this.s = new Spring(0, 460, 15); this.bs = squashy(b, { low: 0.78, wide: 0.3 }); this.isOpen = false;
    b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') this.show(true); }); b.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') this.show(false); });
    b.addEventListener('focus', () => this.show(true)); b.addEventListener('blur', () => this.show(false)); b.addEventListener('click', () => this.show(!this.isOpen || this.root.activeElement === b));
    b.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.show(false); });
  }
  show(on = true) {
    if (on === this.isOpen) return; this.isOpen = on; this.s.to = on ? 1 : 0; this.s.d = on ? 15 : 34; if (!on) return; this.bs.s.v += 2;
    later(120, () => { if (!this.isOpen) return; const c = at(this.tip), q = at(this.b);
      puff(c.x - c.w / 2 - 8, c.y - 12, { size: 8, n: 4, vx: -14, vy: -10, life: 0.8 }); puff(c.x + c.w / 2 + 10, c.y + 12, { size: 8, n: 4, vx: 14, vy: -6, life: 0.8 }); puff(c.x - c.w / 2 - 4, c.y + 22, { size: 5, n: 3, vx: -10, life: 0.6 });
      ticks(c.x + c.w / 2 - 2, c.y - c.h / 2 - 6, { dir: -1.0, n: 3, r: 5, len: 16, fan: 0.36, life: 0.5 }); ring(q.x, q.y - q.h / 2 - 3, { rx: 22, ry: 5, life: 0.5, w: 3 }); sfx('kachi', c.x + 6, c.y - 46, { size: 96, rot: -0.08, life: 0.8, ...hollow() }); });
  }
  hide() { this.show(false); }
  frame(dt) { this.bs.step(dt); const y = Math.max(0, this.s.step(dt)); this.tip.style.transform = `scale(${y}) rotate(${(1 - y) * -10}deg)`; }
}
fx.define('sakuga-tooltip', SakugaTooltip);
}

component(window.SakugaFX);
})();
