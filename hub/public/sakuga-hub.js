// Sakuga VFX v2. Keep Hub's native focus, form and permission handlers.
(() => {
  const fx = window.SakugaFX;
  Object.assign(fx.tune, { theme: 'Manga Ink', accent: '#777982' });
  fx.applyTune();
  const enabled = () => document.documentElement.dataset.style === 'sakuga'
    && window.hubVfx.level() !== 'off' && !window.hubMotion.reduced();

  function toggle(button, play = false) {
    const track = button.querySelector('i');
    if (!track || !enabled()) return;
    const checked = button.getAttribute('aria-checked') === 'true';
    let sprite = track.querySelector('sakuga-toggle');
    if (!sprite) {
      sprite = document.createElement('sakuga-toggle');
      sprite.checked = play ? !checked : checked;
      sprite.inert = true;
      sprite.addEventListener('change', e => e.stopPropagation());
      track.append(sprite);
    }
    if (sprite.checked !== checked) sprite.flip();
  }

  function status(host, state) {
    if (!host) return;
    let badge = host.querySelector('sakuga-agent-status');
    if (!enabled() || !state) return badge?.remove();
    if (!badge) {
      badge = document.createElement('sakuga-agent-status');
      badge.setAttribute('aria-hidden','true');
      badge.inert = true;
      badge.setAttribute('compact','');
      host.append(badge);
    }
    if (badge.state === state) return;
    badge.state = state;
    badge.txt.textContent = { thinking: '추론 중', tool: '도구 실행 중', streaming: '답변 생성 중', done: '완료' }[state];
  }

  function sync() {
    const on = enabled();
    document.documentElement.classList.toggle('sk-live', on);
    if (on) document.querySelectorAll('.smart-switch').forEach(button => toggle(button));
    else {
      document.querySelectorAll('.smart-switch sakuga-toggle, sakuga-agent-status[compact], .vfx-kana').forEach(el => el.remove());
      document.querySelectorAll('.sk-samples').forEach(el => { el.open = false; });
    }
  }
  function meter(el, percent) {
    if (!enabled() || !el.getClientRects().length) return;
    const {x,y} = fx.at(el, percent / 100);
    if (percent === 100) fx.kira(x,y,{r:11});
    else fx.puff(x,y,{size:4,n:3,life:.36});
  }
  function palette(el) {
    if (!enabled()) return;
    const {x,y,w,h} = fx.at(el);
    fx.focusLines(x,y,{rx:w/2,ry:h/2,outer:w*.64,n:18,life:.29});
  }
  document.addEventListener('drop', e => {
    if (!enabled() || !e.dataTransfer?.types.includes('Files')) return;
    fx.yutaponCubes(e.pageX,e.pageY,{n:6,size:7,speed:92,life:.46,spread:8});
  }, true);
  document.addEventListener('animationstart', e => {
    if (!enabled() || !e.target.matches('.toast-item,.more-menu,.slash-menu')) return;
    if (!['sakuga-pop','sakuga-unfold'].includes(e.animationName)) return;
    const {x,y} = fx.at(e.target, .15, 0);
    fx.smokeRingWisp(x,y,{r:13,life:.45});
  });
  // Measure the caret after the composer has resized and scrolled.
  function caret(el) {
    const doc = el.ownerDocument, box = el.getBoundingClientRect();
    let x, y;
    if (el.isContentEditable) {
      const sel = doc.getSelection();
      if (!sel?.rangeCount || !el.contains(sel.focusNode)) return;
      const rect = sel.getRangeAt(0).getClientRects()[0];
      if (!rect) return;
      x = rect.left;
      y = rect.top;
    } else {
      const i = el.selectionEnd;
      if (i == null || el.value.length > 50000) return;
      const mirror = doc.createElement('div'), tail = doc.createElement('span');
      const css = doc.defaultView.getComputedStyle(el);
      mirror.style.cssText = 'position:fixed;inset:0 auto auto 0;visibility:hidden;pointer-events:none;box-sizing:border-box;margin:0;border:0;height:auto';
      for (const key of ['font','lineHeight','letterSpacing','wordSpacing','textIndent','textAlign','textTransform',
        'direction','tabSize','padding','wordBreak','overflowWrap','whiteSpace']) mirror.style[key] = css[key];
      mirror.style.width = el.clientWidth + 'px';
      if (el.tagName === 'INPUT') mirror.style.whiteSpace = 'pre';
      mirror.textContent = el.value.slice(0, i);
      tail.textContent = el.value.slice(i) || '\u200b';
      mirror.append(tail);
      doc.body.append(mirror);
      const rect = tail.getClientRects()[0];
      mirror.remove();
      if (!rect) return;
      x = box.left + el.clientLeft + rect.left - el.scrollLeft;
      y = el.tagName === 'INPUT' ? box.top + (box.height - rect.height)/2
        : box.top + el.clientTop + rect.top - el.scrollTop;
    }
    if (x < box.left || x > box.right || y < box.top || y > box.bottom) return;
    return {x, y};
  }
  window.hubSakuga = { caret, enabled, toggle, status, sync, meter, palette };
  new MutationObserver(sync).observe(document.documentElement, {
    attributes: true, attributeFilter: ['data-style','data-vfx','data-motion'],
  });
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', sync);
  sync();
})();
