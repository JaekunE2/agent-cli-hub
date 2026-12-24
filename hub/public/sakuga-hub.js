// Sakuga VFX v2. Keep Hub's native focus, form and permission handlers.
(() => {
  const fx = window.SakugaFX;
  Object.assign(fx.tune, { theme: 'Manga Ink', accent: '#777982', onTwos: false });
  fx.applyTune();
  const enabled = () => document.documentElement.dataset.style === 'sakuga'
    && window.hubVfx.level() !== 'off' && !window.hubMotion.reduced();

  function toggle(button, play = false) {
    const track = button.querySelector('i');
    if (!track || !enabled()) return;
    const checked = button.matches('[aria-checked=true],[aria-pressed=true],.on:not([aria-checked],[aria-pressed])');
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
    if (on) document.querySelectorAll('.smart-switch, .sw').forEach(button => toggle(button));
    else {
      document.querySelectorAll('.smart-switch sakuga-toggle, .sw sakuga-toggle, sakuga-agent-status[compact], .vfx-kana, .sk-ink-hit, .sk-ink-scroll').forEach(el => el.remove());
      document.querySelectorAll('.sk-samples').forEach(el => { el.open = false; });
    }
  }
  function meter(el, percent) {
    if (!enabled() || window.hubVfx.level() === 'subtle' || !el.getClientRects().length) return;
    const {x,y} = fx.at(el, percent / 100);
    if (percent === 100) {
      fx.kira(x,y,{r:14});
      fx.ring(x,y,{rx:20,ry:8,w:2,life:.35});
    } else if (percent > 0) {
      const dir = percent < Number(el.getAttribute('aria-valuenow')) ? -1 : 1;
      fx.windSpear(x,y,{dir,len:24,thick:3,life:.25});
    }
  }
  function palette(el) {
    if (!enabled()) return;
    const {x,y,w,h} = fx.at(el);
    fx.focusLines(x,y,{rx:w/2,ry:h/2,outer:w*.64,n:18,life:.29});
  }
  let lastDrag;
  document.addEventListener('dragover', e => {
    if (!enabled() || window.hubVfx.level() === 'subtle' || !e.target.closest?.('.dropping')) return;
    const x = e.pageX, y = e.pageY;
    const prev = lastDrag;
    lastDrag = {x,y};
    if (!prev || Math.hypot(x-prev.x,y-prev.y) < 9) return;
    fx.windRibbon(x,y,{ang:Math.atan2(prev.y-y,prev.x-x),len:35,curl:.32,thick:4,life:.24});
  }, true);
  document.addEventListener('dragend', () => { lastDrag = null; }, true);
  document.addEventListener('drop', e => {
    lastDrag = null;
    if (!enabled() || !e.dataTransfer?.types.includes('Files')) return;
    fx.yutaponCubes(e.pageX,e.pageY,{n:6,size:7,speed:92,life:.46,spread:8});
  }, true);
  document.addEventListener('animationstart', e => {
    if (!enabled() || !e.target.matches('.toast-item,.more-menu,.slash-menu')) return;
    if (!['sakuga-pop','sakuga-unfold'].includes(e.animationName)) return;
    const {x,y} = fx.at(e.target, .15, 0);
    if (e.target.matches('.danger')) {
      fx.animeBolt(x-11,y+6,x+12,y-3,{width:3,life:.23});
      fx.ring(x,y,{rx:20,ry:9,w:2,life:.3});
      return;
    }
    fx.smokeRingWisp(x,y,{r:13,life:.45});
  });
  document.addEventListener('change', e => {
    const el = e.target;
    if (!enabled() || !el.matches('.settings-groups :is(select,[type=checkbox],[type=radio])')) return;
    const row = el.closest('label,.row') || el;
    if (!row.getClientRects().length) return;
    row.animate([{boxShadow:'inset 0 0 0 0 transparent'},
      {boxShadow:'inset 0 0 18px 4px color-mix(in srgb,var(--accent) 20%,transparent)',offset:.3},
      {boxShadow:'inset 0 0 32px 8px transparent'}],{duration:330,easing:'ease-out'});
  });
  // Only user-driven scrolling should leave ink. Ignore automatic follow while streaming.
  const scrolls = new WeakMap();
  function trackScroll(e) {
    const el = e.target.closest?.('.chat-scroll');
    if (!el || !enabled() || window.hubVfx.level() === 'subtle') return;
    const state = scrolls.get(el) || {last:-Infinity};
    state.top = el.scrollTop;
    state.at = performance.now();
    scrolls.set(el,state);
  }
  for (const name of ['wheel','touchmove']) document.addEventListener(name,trackScroll,{passive:true,capture:true});
  document.addEventListener('scroll', e => {
    const state = scrolls.get(e.target);
    if (!state) return;
    const now = performance.now();
    const dy = e.target.scrollTop - state.top;
    const dt = now - state.at;
    if (dt > 150 || Math.abs(dy) < 34 || now-state.last < 270 || !enabled()) return;
    state.last = now;
    chatInk(e.target, Math.sign(dy), null, Math.min(1,Math.abs(dy)/Math.max(90,dt*5)));
  },true);
  // Measure the caret after the composer has resized and scrolled.
  const caretMirrors = new WeakMap();
  function caretMirror(doc) {
    if (caretMirrors.has(doc)) return caretMirrors.get(doc);
    // Isolate layout. Adding/removing a body child per keystroke invalidates Hub styles.
    const host = doc.createElement('div');
    host.style.cssText = 'position:fixed;inset:0 auto auto 0;visibility:hidden;pointer-events:none;contain:strict;width:0;height:0';
    host.setAttribute('aria-hidden','true');
    const mirror = doc.createElement('div'), tail = doc.createElement('span');
    const head = doc.createTextNode('');
    mirror.style.boxSizing = 'border-box';
    mirror.append(head,tail);
    host.attachShadow({mode:'closed'}).append(mirror);
    doc.body.append(host);
    const parts = {mirror,head,tail};
    caretMirrors.set(doc,parts);
    return parts;
  }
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
      const {mirror,head,tail} = caretMirror(doc);
      const css = doc.defaultView.getComputedStyle(el);
      for (const key of ['font','lineHeight','letterSpacing','wordSpacing','textIndent','textAlign','textTransform',
        'direction','tabSize','padding','wordBreak','overflowWrap','whiteSpace']) mirror.style[key] = css[key];
      mirror.style.width = el.clientWidth + 'px';
      if (el.tagName === 'INPUT') mirror.style.whiteSpace = 'pre';
      head.data = el.value.slice(0, i);
      tail.textContent = el.value.slice(i) || '\u200b';
      const rect = tail.getClientRects()[0];
      head.data = tail.textContent = '';
      if (!rect) return;
      x = box.left + el.clientLeft + rect.left - el.scrollLeft;
      y = el.tagName === 'INPUT' ? box.top + (box.height - rect.height)/2
        : box.top + el.clientTop + rect.top - el.scrollTop;
    }
    if (x < box.left || x > box.right || y < box.top || y > box.bottom) return;
    return {x, y};
  }
  // Specific actions take precedence over the button's generic role.
  const accents = [
    ['#btnSideNew,#mBtnNew', 'don', (x,y) => { fx.groundSlamSmoke(x,y+6,{halfW:19,height:16,bolts:false,life:.48});fx.burst(x,y,{r:17,spikes:9,life:.24});fx.scatter(x,y,22,vivid); }],
    ['[data-chat-retry],[data-att-retry],[data-review-retry]', 'doon', (x,y) => { fx.ignitionFlare(x,y,{r:24,life:.25}); }],
    ['[data-live-stop],[data-structured-stop],[data-chat-pipeline-cancel]', 'zuza', (x,y) => { fx.brakeDust(x,y,{scale:.28,life:.42}); }],
    ['[data-fork-mi],[data-ed-fork]', 'bashi', (x,y) => { fx.animeBolt(x-21,y+6,x+21,y-6,{width:4,life:.32}); }],
    ['[data-copy-mi],[data-copy],[data-direct-copy],[data-copy-code]', 'kachi', (x,y) => { fx.impactFlash(x,y,{r:22,life:.24}); }],
    ['[data-quote-mi],[data-direct-quote]', 'shupa', (x,y) => { fx.smearTrail(x-12,y,14,8,{tail:35,travel:30,life:.3}); }],
    ['[data-edit-mi]', 'supa', (x,y) => { fx.dryBrushFangs(x,y,12,{len:28,life:.24}); }],
    ['[data-turn-open-diff]', 'zubaan', (x,y) => { fx.zSlash(x,y,48,18,{life:.29}); }],
    ['[data-load-older]', 'patapata', (x,y) => { fx.scrollUnfurl(x,y,44,28,{life:.32}); }],
    ['[data-chat-quote-clear],[data-remove-command]', 'kyu', (x,y) => { fx.suctionLines(x,y,9,5,{n:7,len:15,life:.24}); }],
    ['.att-chip-rm,[data-att-rm]', 'fuwa', (x,y) => { fx.puff(x,y,{n:4,size:6,life:.38});fx.smokeRingWisp(x,y,{r:10,life:.42});fx.ring(x,y,{rx:18,ry:6,w:2,life:.28}); }],
    ['[data-apath],[data-work-file],[data-tool-jump-path]', 'kasha', (x,y) => { fx.slashWrap(x,y,42,16,{life:.27}); }],
    ['[data-art-refresh],[data-av-refresh],[data-memory-refresh]', 'hyururu', (x,y) => { fx.capeVortex(x,y,{scale:.26,life:.34}); }],
    ['[data-chat-mic]', 'pon', (x,y) => { fx.donut(x,y,{r:9,vx:0,vy:-18,life:.4}); }],
    ['.scroll-bottom-btn,[data-new-output]', 'byun', (x,y) => { fx.zipTail(x,y,{height:36,width:10,life:.29}); }],
    ['[data-pin-jump],[data-open-parent-sid]', 'hyun', (x,y) => { fx.itanoContrail(t=>[x-23+46*t,y-10*Math.sin(t*Math.PI)],{life:.38,width:5,cardW:12,cardH:6}); }],
    ['[data-drw-close],[data-br-close]', 'shun', (x,y) => { fx.dialogZipDismiss(x,y,{bladeW:12,bladeH:26,tailH:36,life:.29}); }],
    ['[data-fav]', 'kiraan', (x,y) => { fx.starNova(x,y,{r:19,life:.32});fx.scatter(x,y,19,vivid); }],
    ['[data-cal="prev"],[data-cal="next"]', 'shu', (x,y,target) => { fx.windSpear(x,y,{dir:target.dataset.cal==="prev"?-1:1,len:34,thick:3,life:.26}); }],
    ['[data-cal="today"]', 'ka', (x,y) => { fx.impactRays(x,y,{innerR:10,outerR:27,life:.29}); }],
    ['[data-cal="addev"]', 'bon', (x,y) => { fx.inkBurst(x,y,{r:21,spikes:9,life:.28});fx.scatter(x,y,21,vivid); }],
    ['[data-cal="addtask"]', 'basa', (x,y) => { fx.inkBurst(x,y,{r:18,spikes:7,life:.26});fx.scatter(x,y,18,vivid); }],
    ['[data-cit],[data-cday],[data-cal-day]', 'kacha', (x,y) => { fx.pebble(x,y,{size:4,vy:-25,life:.35,drift:5}); }],
    ['#btnSideCollapse', 'shururu', (x,y) => { fx.scrollRollShut(x,y,38,23,{life:.32}); }],
    ['#btnSideReopen,#btnMenu', 'buon', (x,y) => { fx.windRibbon(x,y,{len:52,thick:4,life:.32}); }],
    ['#btnEventInbox', 'basha', (x,y) => { fx.splashCrown(x,y+5,{w:32,h:18,life:.42}); }],
    ['#btnMultiMonitor', 'gogo', (x,y) => { fx.beamJet(x,y+12,{height:36,width:9,life:.34}); }],
    ['.srow-open', 'shubaba', (x,y) => { fx.afterimageDash(x-19,x+16,y,{w:15,h:8,r:4,life:.27}); }],
    ['.smart-chip,.slash-option', 'katakata', (x,y) => { fx.lines(x,y,{n:4,len:23,spread:11,life:.26}); }],
    ['.h-stat', 'pachin', (x,y) => { fx.wob(x,y,{r:9,life:.35}); }],
    ['[data-live-toggle]', 'dododo', (x,y) => { fx.smokePlume(x-6,y,{startR:3,len:26,headR:7,life:.45}); }],
    ['[data-ed-rewind]', 'zuza', (x,y) => { fx.windRibbon(x,y,{ang:Math.PI,len:43,curl:.4,thick:5,life:.3}); }],
    ['[data-cal="more"],#btnSideMore', 'basha', (x,y) => { fx.splash(x,y,{w:19,h:12,life:.34}); }],
  ];
  // Thin out secondary particles during rapid actions without delaying the controls.
  let lastHit = -Infinity, streak = 0;
  const crowded = () => streak >= 3 && performance.now()-lastHit < 240;
  // Touch browsers can defer :active until release. Leave scroll and taps native.
  let pressedCard;
  function clearPress() {
    pressedCard?.classList.remove('ink-press');
    pressedCard = null;
  }
  for (const event of ['pointerup','pointercancel']) {
    document.addEventListener(event, e => { if (e.isPrimary) clearPress(); }, true);
  }
  window.addEventListener('blur', clearPress);
  document.addEventListener('pointerdown', e => {
    if (e.isPrimary && e.pointerType === 'touch') {
      clearPress();
      pressedCard = e.target.closest?.('.h-stat,.m-row,.srow,.snav-item,.snav-subitem,.app-tile,[data-home-attention]');
      pressedCard?.classList.add('ink-press');
    }
    const now = performance.now();
    streak = now-lastHit < 240 ? streak+1 : 0;
    lastHit = now;
  }, {passive:true,capture:true});
  function accent(target,x,y,subtle) {
    const rule = accents.find(([selector]) => target.matches(selector));
    if (!rule) return;
    if (subtle || crowded()) fx.ticks(x,y,{n:2,r:3,len:5,life:.18});
    else rule[2](x,y,target);
    return rule[1];
  }
  function countField(e) {
    const field = e.target;
    if (!field.matches('#delMaxSess,#delMaxDay') || !enabled()) return;
    if (e.type === 'focusin') { field.dataset.skStart = field.value; return; }
    const old = field.dataset.skStart;
    field.dataset.skStart = field.value;
    if (!old || old === field.value || !field.validity.valid || !field.value || window.hubVfx.level() === 'subtle') return;
    const {x,y} = fx.at(field,.5,0);
    fx.afterimageRoll(x,y-10,old,field.value,{dist:14,font:'bold 12px system-ui',life:.32});
  }
  document.addEventListener('focusin', countField);
  document.addEventListener('change', countField);
  // Follow the active edge without moving the hit area or retaining rebuilt rows.
  let ink, lane, lastX, lastY, lastAt = 0;
  function glide(row, origin) {
    if (!row || !enabled() || row.matches(':disabled,[aria-disabled=true]')) return;
    const list = row.closest('#side,.cmdk-list,.slash-menu,.more-menu,.ts-subagent-list');
    if (!list) return;
    const r = row.getBoundingClientRect();
    if (!r.height) return;
    const y = r.top + r.height / 2;
    const now = performance.now();
    const same = lane === list && now - lastAt < 850;
    if (same && Math.abs(lastY-y) < 2 && Math.abs(lastX-r.left) < 2 && ink?.isConnected) return;
    const previous = origin || !same && list.querySelector('.sel,.on,[aria-selected=true]')?.getBoundingClientRect();
    let x = same ? lastX : previous?.height ? previous.left : r.left;
    let from = same ? lastY : previous?.height ? previous.top + previous.height/2 : y;
    if (ink?.isConnected) {
      if (same) {
        const box = ink.getBoundingClientRect();
        x = box.left;
        from = box.top + box.height/2;
      }
      ink.remove();
    }
    lane = list;
    lastAt = now;
    lastX = r.left;
    lastY = y;
    const soft = window.hubVfx.level() === 'subtle';
    const limit = soft ? 45 : 280;
    const dy = Math.max(-limit, Math.min(limit, from-y));
    const dx = Math.max(-limit, Math.min(limit, x-r.left));
    const streak = document.createElement('i');
    ink = streak;
    streak.className = 'sk-glide';
    streak.setAttribute('aria-hidden','true');
    streak.style.left = r.left + 'px';
    const height = Math.min(42,r.height);
    streak.style.top = y - height/2 + 'px';
    streak.style.width = r.width + 'px';
    streak.style.height = height + 'px';
    document.body.append(streak);
    const pose = (t,h,opacity,offset) => ({
      transform: `translate(${dx*t}px,${dy*t}px) scaleY(${h})`, opacity: soft ? opacity*.52 : opacity, offset
    });
    streak.animate([
      pose(1,.68,.35,0),
      pose(.52,soft ? 1 : 1 + Math.min(.8,Math.abs(dy)/150),.92,.29),
      pose(soft ? 0 : -.018,.96,1,.56),
      pose(0,1,.84,.72),
      pose(0,.94,0,1)
    ], {duration: soft ? 250 : 330 + Math.abs(dy)*.32, easing:'ease-in-out'})
      .onfinish = () => streak.remove();
  }
  function follow(e) {
    const row = e.target.closest?.('#side [data-key]');
    if (!row || !enabled() || e.target.closest('.srow-end,[data-fav]')) return;
    const key = row.dataset.key;
    const before = row.getBoundingClientRect();
    requestAnimationFrame(() => {
      if (!enabled()) return;
      const matches = document.querySelectorAll('#side .sel[data-key="' + CSS.escape(key) + '"]');
      const selected = [...matches].filter(n => n.offsetHeight).sort((a,b) =>
        Math.abs(a.getBoundingClientRect().top-before.top) - Math.abs(b.getBoundingClientRect().top-before.top))[0];
      if (!selected) return;
      ink?.remove();
      selected.animate([
        { boxShadow: 'inset 0 0 var(--text)' },
        { boxShadow: 'inset 6px 0 var(--text)', offset: .28 },
        { boxShadow: 'inset 0 0 var(--text)' }
      ], { duration: 320, easing: 'ease-out', id: 'sk-selected' });
    });
  }
  document.addEventListener('click', follow, true);
  function traceDot(dot, from) {
    if (!enabled() || !dot || !from || dot === from) return;
    const dy = from.offsetTop - dot.offsetTop;
    const soft = window.hubVfx.level() === 'subtle';
    dot.animate([
      { translate: '0 ' + dy + 'px', scale: '1 1' },
      { translate: '0 ' + dy*.36 + 'px', scale: soft ? '1 1.4' : '.85 2.8', offset: .48 },
      { translate: '0 0', scale: '1 1' }
    ], { duration: 165, easing: 'ease-out', id: 'sk-question' });
  }
  function chatInk(container, direction, bubble, speed = 1) {
    const shell = container.closest('.chat-shell');
    if (!shell || !enabled()) return;
    const box = container.getBoundingClientRect();
    const origin = shell.getBoundingClientRect();
    const hit = bubble?.getBoundingClientRect();
    const soft = window.hubVfx.level() === 'subtle';
    const layer = document.createElement('div');
    const cls = hit ? 'sk-ink-hit' : 'sk-ink-scroll';
    shell.querySelector('.' + cls)?.remove();
    layer.className = cls;
    layer.setAttribute('aria-hidden','true');
    layer.style.cssText = `position:absolute;pointer-events:none;overflow:hidden;z-index:12;color:var(--text);
      left:${box.left-origin.left}px;top:${box.top-origin.top}px;width:${box.width}px;height:${box.height}px`;
    if (hit) {
      const w = Math.min(hit.width, 190);
      const y = Math.min(box.height-9, hit.bottom-box.top+2);
      layer.innerHTML = `<svg style="position:absolute;left:${hit.right-box.left-w}px;top:${y}px"
        width="${w}" height="9" viewBox="0 0 190 9" preserveAspectRatio="none" fill="currentColor">
        <path d="M0 6 Q80 0 189 3 Q152 8 83 5 L109 7 Q53 4 0 6Z"/>
      </svg>`;
    } else {
      layer.innerHTML = ['left','right'].map((edge,i) => `
        <svg width="${box.width < 550 ? 16 : 26}" height="32%" viewBox="0 0 24 180" preserveAspectRatio="none"
          fill="currentColor" style="position:absolute;top:34%;${edge}:1px;transform:scale(${i ? -1 : 1},${direction})">
          <path d="M15 0 Q1 104 7 176 Q9 184 11 151 Q7 111 15 0Z"/>
          <path opacity=".62" d="M21 42 Q13 107 17 133 Q17 95 21 42Z M3 65 Q0 98 3 120Z"/>
        </svg>`).join('');
    }
    shell.append(layer);
    if (!hit) [...layer.children].forEach((art,i) => art.animate([
      {translate:`0 ${-direction*205}%`},
      {translate:`0 ${direction*205}%`}
    ], {duration:405-95*speed,delay:i*26,fill:'both',easing:'cubic-bezier(.28,.08,.57,.96)'}));
    const peak = soft ? .22 : hit ? .65 : .24 + .36*speed;
    layer.animate([
      {clipPath:hit ? 'inset(0 0 0 100%)' : 'inset(0)',opacity:.12},
      {clipPath:'inset(0)',opacity:peak,offset:.34},
      {clipPath:'inset(0)',opacity:peak*.84,offset:.55},
      {clipPath:'inset(0)',opacity:0}
    ], {duration:hit ? 560 : 340,easing:'ease-in-out'}).onfinish = () => layer.remove();
  }
  function arrive(row, container) {
    if (!enabled()) return;
    const dot = container.closest('.chat-shell')?.querySelector('.chat-q-dot.on');
    const bubble = row.querySelector('.msg-bubble');
    const soft = window.hubVfx.level() === 'subtle';
    if (bubble) chatInk(container, 1, bubble);
    dot?.animate([{ scale: soft ? '1.25' : '1.45' }, { scale: '1' }], { duration: 300, easing: 'ease-out' });
    bubble?.animate([
      { translate: soft ? '1px' : '3px' }, { translate: '0' }
    ], { duration: 245, easing: 'ease-out', id: 'sk-arrive' });
  }
  // Complete the action at its destination, including keyboard and swipe actions.
  const recent = new WeakMap();
  function feedback(el, kind) {
    if (!el?.isConnected || !enabled()) return;
    const now = performance.now();
    const owner = kind === 'attachment' ? el.parentElement : el;
    if (now - (recent.get(owner) ?? -Infinity) < 240) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height || rect.bottom <= 0 || rect.top >= innerHeight) return;
    recent.set(owner,now);
    const soft = window.hubVfx.level() === 'subtle';
    const id = 'sk-result';
    el.getAnimations().find(a => a.id === id)?.cancel();
    const play = frames => el.animate(frames, {id,duration:soft ? 160 : 290,easing:'ease-out'});
    if (soft) return play([{opacity:.74},{opacity:1}]);
    if (kind === 'pin' || kind === 'unpin') {
      const {x,y} = fx.at(el);
      if (kind === 'unpin') return fx.puff(x,y,{n:3,size:4,vy:-32,life:.25});
      fx.ticks(x,y,{dir:-Math.PI/2,n:5,r:8,len:8,fan:2.4,life:.28});
      return play([{translate:'0 -4px'},{translate:'0 2px',offset:.5},{translate:'0 0'}]);
    }
    if (kind === 'unread') {
      const {x,y} = fx.at(el,.75,.4);
      return fx.ticks(x,y,{dir:-1.9,n:4,r:6,len:10,fan:1.5,life:.42});
    }
    if (kind === 'landing') {
      const {x,y} = fx.at(el,.16,0);
      fx.brakeDust(x,y,{scale:.25,life:.32});
      return play([{translate:'0 -5px'},{translate:'0 2px',offset:.62},{translate:'0 0'}]);
    }
    if (kind === 'stop') {
      const {x,y} = fx.at(el);
      fx.suctionLines(x,y,22,12,{n:9,len:18,life:.32});
      for (const dir of [-1,1]) fx.puff(x+dir*20,y,{n:3,size:4,vx:-dir*65,vy:-4,life:.31});
      return;
    }
    if (kind === 'milestone') {
      const {x,y} = fx.at(el,.5,.5);
      fx.smokeRingWisp(x,y,{r:26,life:.46});
      fx.ticks(x,y,{r:18,len:10,n:7,fan:Math.PI*2,life:.4});
      return play([{filter:'contrast(1.8)',offset:0},{filter:'contrast(1)',offset:.23},{filter:'none'}]);
    }
    if (kind === 'branch') {
      return play([{opacity:.55,translate:'0 8px'},{opacity:1,translate:'0 0'}]);
    }
    if (kind === 'count') {
      return play([{translate:'0 4px',opacity:.55},{translate:'0 -1px',offset:.65},{translate:'0 0'}]);
    }
    if (kind === 'edit') {
      return play([{boxShadow:'inset 3px 0 var(--accent)'},{boxShadow:'inset 0 0 transparent'}]);
    }
    if (kind === 'quote') {
      return play([{translate:'10px 0',opacity:.45},{translate:'-1px 0',opacity:1,offset:.7},{translate:'0 0'}]);
    }
    if (kind === 'attachment') {
      const weight = Math.min(1,Math.log2(1 + Number(el.dataset.bytes || 0)/65536)/8);
      const ground = fx.at(el,.24,1);
      fx.groundSlamSmoke(ground.x,ground.y,{halfW:12+weight*16,height:7+weight*10,bolts:false,life:.32});
      play([{translate:'0 -'+(3+weight*6)+'px'},{translate:'0 2px',offset:.58},{translate:'0 0'}]);
    }
  }
  // Per-composer rhythm, never retain draft text.
  const rhythm = new WeakMap();
  // Keep the original particles, but repaint only a small area around the caret.
  let typingLayer;
  function typing(el, type, {x,y}) {
    if (!typingLayer) {
      const canvas = document.createElement('canvas');
      canvas.className = 'sakuga-typing';
      canvas.setAttribute('aria-hidden','true');
      document.body.append(canvas);
      typingLayer = fx.backLayer(canvas);
    }
    const layer = typingLayer;
    layer.c.style.left = Math.round(x - scrollX) + 'px';
    layer.c.style.top = Math.round(y - scrollY) + 'px';
    const now = performance.now();
    const prev = rhythm.get(el);
    const speed = prev ? Math.max(0, Math.min(1,(410-now+prev.at)/270)) : 0;
    const fast = speed > .55;
    const step = ((prev?.step ?? -1) + 1) % 5;
    rhythm.set(el,{at:now,step});
    const dir = x - scrollX < 40 ? 1 : x - scrollX > innerWidth-40 ? -1 : step%2 ? 1 : -1;
    if (type === 'insertLineBreak' || type === 'insertParagraph') {
      fx.smokePlume(x,y,{layer,ang:-Math.PI/2+dir*.35,startR:1,len:12,headR:4,life:.34});
      return;
    }
    if (type === 'insertFromPaste') {
      fx.ring(x,y-3,{layer,rx:10,ry:4,w:1.5,life:.26});
      return;
    }
    if (!fast && step === 2) {
      fx.donut(x,y-2,{layer,r:6,vx:dir*14,vy:-38,tilt:dir*.35,life:.34});
      return;
    }
    if (!fast && step === 3) {
      fx.smokePlume(x,y,{layer,ang:-Math.PI/2+dir*.64,startR:1,len:10,headR:3.4,life:.31});
      return;
    }
    const drift = fast ? -22 : dir*(10+step*2);
    fx.puff(x,y,{layer,size:2.1+speed*1.6,n:fast ? 2 : 4,spread:fast ? .6 : .95,
      vx:drift,vy:fast ? -19 : -27,life:fast ? .22 : .31});
    if (fast && step%2) {
      fx.windRibbon(x-6,y-5,{layer,ang:-2.8+Math.random()*.55,len:11+speed*9,thick:1.7,curl:.13,life:.19});
    } else if (!fast && step === 4) {
      fx.puff(x+dir*4,y-3,{layer,size:1.5,n:2,vx:dir*23,vy:-38,life:.32});
    }
  }
  // Run only for user-initiated changes. Leave the layout and pointer targets in place.
  const pending = new WeakMap();
  function reveal(root, selector, direction = 0, delay = 0) {
    if (!root || !enabled()) return;
    clearTimeout(pending.get(root));
    const paint = () => {
      if (!root.isConnected || !enabled()) return;
      const soft = window.hubVfx.level() === 'subtle';
      const limit = soft ? 1 : 5;
      const bounds = root.getBoundingClientRect();
      let i = 0;
      for (const el of root.querySelectorAll(selector)) {
        const r = el.getBoundingClientRect();
        if (!r.width || r.bottom <= Math.max(0,bounds.top)) continue;
        if (r.top >= Math.min(innerHeight,bounds.bottom)) break;
        const id = 'sk-reveal';
        el.getAnimations().find(a=>a.id===id)?.cancel();
        const shift = direction ? 12*direction+'px 0' : '0 6px';
        el.animate([{opacity:.54,translate:soft?'0 0':shift},{opacity:1,translate:'0 0'}],
          {id,duration:soft?130:205,delay:i*27,fill:'backwards',easing:'cubic-bezier(.2,.75,.3,1)'});
        if (++i >= limit) break;
      }
    };
    if (delay) pending.set(root,setTimeout(paint,delay));
    else paint();
  }
  document.addEventListener('click', e => {
    const detail = e.target.closest?.('summary')?.parentElement;
    if (!detail?.matches('.toolgrp,.chat-work-card,.cal-upcoming,.settings-advanced,.sk-samples') || !enabled()) return;
    requestAnimationFrame(()=>{
      if (!detail.isConnected || !detail.open) return;
      const rows = detail.querySelector('.toolgrp-body,.chat-work-body');
      reveal(rows || detail, rows ? ':scope > *' : ':scope > :not(summary)');
    });
  }, true);

  function swipe(msg, dx, y, ready) {
    if (!enabled() || window.hubVfx.level() === 'subtle') return;
    const r = msg.getBoundingClientRect();
    const x = (dx > 0 ? r.left : r.right) + scrollX;
    const dir = dx > 0 ? 1 : -1;
    if (ready) fx.windSpear(x,y+scrollY,{dir,len:30,thick:3,life:.22});
    else fx.ticks(x,y+scrollY,{dir:dir>0?0:Math.PI,r:2,len:5,n:2,life:.16});
  }
  // Snapshot before clipboard permissions resolve or a menu disappears.
  let clickPoint;
  document.addEventListener('click', e => {
    if (!enabled()) return;
    clickPoint = e.detail ? {x:e.pageX,y:e.pageY} : null;
    setTimeout(() => { clickPoint = null; }, 0);
  }, true);
  function copyPoint(button) {
    if (!enabled()) return;
    if (button?._swipePoint || clickPoint) return button?._swipePoint || clickPoint;
    if (button !== document.body && button?.isConnected && button.getClientRects().length) return fx.at(button);
  }
  let layerTimer;
  function copied(point) {
    if (!point || !enabled()) return;
    const {x,y} = point;
    if (window.hubVfx.level() === 'subtle') fx.burst(x,y,{r:16,spikes:8,life:.2});
    else {
      fx.inkBurst(x,y,{r:36+Math.random()*6,spikes:10+Math.floor(Math.random()*5),doubleLayer:true,life:.29});
      if (!crowded()) {
        const target = document.elementFromPoint(x-scrollX,y-scrollY)?.closest('button');
        target?.animate([{filter:'grayscale(1) contrast(2) invert(1)'},{filter:'none'}],{duration:85,easing:'steps(2,end)'});
      }
      if (!crowded()) fx.scatter(x,y,38,vivid);
      fx.smokeRingWisp(x,y,{r:25+Math.random()*5,life:.41});
    }
    aboveModal();
  }
  function aboveModal() {
    // Native modal dialogs cover even the highest z-index.
    if (!document.querySelector('dialog:modal')) return;
    const canvas = document.querySelector('canvas.sakuga-fx');
    if (!canvas?.showPopover) return;
    clearTimeout(layerTimer);
    canvas.popover = 'manual';
    if (!canvas.matches(':popover-open')) canvas.showPopover();
    layerTimer = setTimeout(() => canvas.removeAttribute('popover'), 720);
  }
  const trails = new WeakMap();
  function trail(ghost,e) {
    if (!enabled() || window.hubVfx.level() === 'subtle') return;
    const prev = trails.get(ghost);
    const now = performance.now(), x = e.pageX, y = e.pageY;
    if (prev && (now-prev.at < 50 || Math.hypot(x-prev.x,y-prev.y)<8)) return;
    trails.set(ghost,{x,y,at:now});
    if (prev && now-prev.at > 220) return;
    if (prev && Math.abs(prev.x-x)>42 && !crowded()) {
      fx.smearTrail(prev.x,prev.y,9,4,{dir:Math.sign(x-prev.x),tail:22,travel:Math.min(55,Math.abs(prev.x-x)),life:.17});
    } else if (prev) fx.windRibbon(x,y,{ang:Math.atan2(prev.y-y,prev.x-x),len:28,thick:3,curl:.28,life:.22});
  }
  const strokes = new WeakMap();
  function reply(el, done = false, agent) {
    if (!el || !enabled() || document.hidden || window.hubVfx.level() === 'subtle') return;
    if (!done && crowded()) return;
    const now = performance.now();
    if (!done && now-(strokes.get(el) ?? -Infinity)<650) return;
    strokes.set(el,now);
    requestAnimationFrame(()=>{
      if (!el.isConnected || !enabled()) return;
      const viewport = el.closest('.chat-scroll');
      const tree = document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
      tree.currentNode = el;
      let node = el;
      while (node.lastChild) node = node.lastChild;
      tree.currentNode = node;
      while (node && (node.nodeType!==3 || !node.data.trim() || node.parentElement.closest('button,svg,[hidden],.msg-acts'))) node = tree.previousNode();
      if (!node) return;
      const range = document.createRange();
      range.setStart(node,node.data.trimEnd().length);
      range.collapse(true);
      const r = range.getBoundingClientRect();
      const box = viewport?.getBoundingClientRect();
      if (!r.height || r.bottom>innerHeight || r.top<0 || (box && (r.bottom>box.bottom || r.top<box.top))) return;
      const x = r.right + scrollX, y = r.bottom + scrollY;
      if (done) {
        signature(x+5,y-6,agent);
        fx.inkBurst(x+4,y-2,{r:10,spikes:8,life:.24});
        fx.slash(x-11,y,{len:33,ang:-.04,thick:3,life:.4});
      } else fx.slash(x-3,y-1,{len:13,ang:-.25,thick:2,life:.22});
    });
  }
  // Carry only the old bubble silhouettes across a session switch, never draft or message text.
  function depart(scroll) {
    if (!scroll || !enabled() || window.hubVfx.level() === 'subtle') return;
    const box = scroll.getBoundingClientRect();
    // Finish hit testing before any overlay invalidates the outgoing chat's layout.
    const bubbles = new Set();
    for (const fraction of [.2,.5,.8]) {
      const bubble = document.elementFromPoint(box.left+box.width*.4,box.top+box.height*fraction)?.closest('.msg')?.querySelector('.msg-bubble');
      if (bubble && scroll.contains(bubble)) bubbles.add(bubble);
    }
    const rects = Array.from(bubbles, bubble => bubble.getBoundingClientRect());
    return signal => rects.forEach(rect => {
      const ghost = document.createElement('i');
      const top = Math.max(rect.top,box.top);
      const height = Math.min(rect.bottom,box.bottom)-top;
      if (height < 8) return;
      ghost.setAttribute('aria-hidden','true');
      ghost.style.cssText = `position:fixed;pointer-events:none;z-index:12;left:${rect.left}px;top:${top}px;
        width:${rect.width}px;height:${height}px;background:var(--text);border-radius:var(--radius-md)`;
      document.body.append(ghost);
      signal.addEventListener('abort', () => ghost.remove(), {once:true});
      ghost.animate([{opacity:.09,translate:'0 0'},{opacity:0,translate:'-42px 0'}],
        {duration:120,easing:'ease-out',fill:'both'}).onfinish = () => ghost.remove();
    });
  }
  function vivid() {
    return enabled() && !document.hidden && window.hubVfx.level() === 'vivid';
  }
  function imageZoom(img,event) {
    if (!vivid()) return;
    const b = img.getBoundingClientRect();
    const x = event.clientX, y = event.clientY;
    if (!b.width || !b.height) return;
    img.animate([{scale:'.96',transformOrigin:(x-b.left)+'px '+(y-b.top)+'px'}, {scale:'1'}],
      {duration:190,easing:'ease-out'});
    fx.focusLines(x+scrollX,y+scrollY,{rx:32,ry:25,outer:72,n:12,life:.24});
    aboveModal();
  }
  function handoff(el,agent) {
    if (!el || !vivid()) return;
    const card=el.closest('.msg-direct-a');
    const from=card?.previousElementSibling;
    const end=fx.at(card?.querySelector('.msg-av') || el,.12,.5);
    if (!end.w || end.y<scrollY || end.y>innerHeight+scrollY) return;
    if (from?.matches('.msg-direct-q,.msg-direct-a')) {
      const start=fx.at(from,.65,1);
      if (Math.hypot(end.x-start.x,end.y-start.y)<innerWidth)
        fx.itanoContrail(t=>[start.x+(end.x-start.x)*t,start.y+(end.y-start.y)*t-12*Math.sin(t*Math.PI)],
          {life:.35,width:4,cardW:8,cardH:5});
    }
    signature(end.x,end.y,agent);
  }
  function signature(x,y,agent) {
    if (agent==='codex') fx.slash(x,y,{len:21,ang:-.6,thick:3,life:.26});
    else if (agent==='claude') fx.ticks(x,y,{dir:-1.6,n:6,r:5,len:8,fan:2.6,life:.3});
    else if (agent==='agy') fx.windRibbon(x,y,{len:26,ang:-1.2,thick:4,curl:.8,life:.32});
  }
  function split(button) {
    if (!vivid() || !button?.isConnected) return;
    const {x,y}=fx.at(button);
    for (const sign of [-1,1]) fx.windRibbon(x,y,{len:46,ang:sign*.52,curl:sign*.32,thick:4,life:.34});
  }
  function rewrite(el, vertical = false) {
    if (!el || !vivid()) return;
    el.animate([{clipPath: vertical ? 'inset(0 0 98%)' : 'inset(0 98% 0 0)',opacity:.5},
      {clipPath:'inset(0)',opacity:1}],{duration:vertical?300:210,easing:'ease-out'});
  }
  // Follow the actual selection, without reading its contents or modifying it.
  document.addEventListener('pointerup',e=>{
    if (!vivid() || !e.target.closest?.('.msg-bubble')) return;
    const sel = getSelection();
    if (!sel?.rangeCount || sel.isCollapsed || !sel.anchorNode?.parentElement?.closest('.msg-bubble')) return;
    const range = sel.getRangeAt(0).cloneRange();
    range.collapse(sel.focusNode===range.startContainer && sel.focusOffset===range.startOffset);
    const r=range.getBoundingClientRect();
    if (r.height) fx.slash(r.left+scrollX-8,r.bottom+scrollY-1,{len:23,ang:-.06,thick:3,life:.3});
  },true);
  document.addEventListener('pointermove', e=>{
    if (e.buttons && e.target.matches?.('#sideResize.dragging,.chat-pv-resizer.dragging'))
      trail(e.target,e);
  },{passive:true,capture:true});
  document.addEventListener('lostpointercapture',e=>{
    if (!e.target.matches?.('#sideResize,.chat-pv-resizer') || !trails.has(e.target)) return;
    trails.delete(e.target);
    if (vivid()) e.target.animate([{scale:'1.75 1'},{scale:'.8 1',offset:.55},{scale:'1'}],{duration:195});
  },true);
  window.hubSakuga = { rewrite, imageZoom, handoff, split, depart, trail, reply, copyPoint, copied, reveal, swipe, typing, feedback, chatInk, traceDot, arrive, glide, accent, caret, enabled, toggle, status, sync, meter, palette };
  new MutationObserver(sync).observe(document.documentElement, {
    attributes: true, attributeFilter: ['data-style','data-vfx','data-motion'],
  });
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', sync);
  sync();
})();
