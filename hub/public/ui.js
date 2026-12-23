// Shared Astryx-aligned UI primitives: Icons, Floating Toast, MoreMenu popover, Dialogs, Split ResizeHandle
'use strict';
(function () {
  window.writeHubClipboard = async (text, button = document.activeElement) => {
    const point = window.hubSakuga?.copyPoint?.(button);
    await navigator.clipboard.writeText(text);
    window.hubSakuga?.copied?.(point);
  };
  const setMotion = mode => {
    document.documentElement.dataset.motion = ['soft','off'].includes(mode) ? mode : 'standard';
  };
  try { setMotion(localStorage.getItem('ach-motion')); } catch { setMotion(); }
  const reduced = () => document.documentElement.dataset.motion !== 'standard' ||
    !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  function burst(anchor, star = false) {
    if (!anchor?.isConnected || reduced() || !anchor.animate) return;
    const { left, top, width, height } = anchor.getBoundingClientRect();
    if (!width || !height) return;
    const count = star ? 6 : 16;
    for (let i = 0; i < count; i++) {
      const bit = document.createElement('span');
      bit.className = 'motion-bit';
      bit.setAttribute('aria-hidden', 'true');
      const angle = 2 * Math.PI * i / count;
      const radius = star ? 17 : 48 + 12 * (i % 3);
      bit.style.left = left + width / 2 + 'px';
      bit.style.top = top + height / 2 + 'px';
      bit.style.background = star ? 'var(--star)' : ['var(--accent)', 'var(--ok)', 'var(--warn)'][i % 3];
      document.body.append(bit);
      const x = Math.cos(angle) * radius, y = Math.sin(angle) * radius;
      const move = (x, y, r) => `translate(${x}px,${y}px) rotate(${r}deg)`;
      const anim = bit.animate([{ transform: 'none' },
        { transform: move(.75*x, .75*y, 90), offset: .45 },
        { transform: move(x, y + (star ? 0 : 44), 240), opacity: 0 }],
        { duration: star ? 320 : 650, easing: 'ease-out' });
      anim.onfinish = anim.oncancel = () => bit.remove();
    }
  }
  window.hubMotion = { reduced, setMotion, burst };
  const svg = (d, s = 14, sw = 1.8) =>
    `<span class="ico" aria-hidden="true"><svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${d}</svg></span>`;

  const UI_ICO = {
    home: svg('<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5"/>', 14),
    grid: svg('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>', 14),
    terminal: svg('<polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/>', 14, 1.9),
    calendar: svg('<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>', 14),
    chart: svg('<path d="M18 20V10M12 20V4M6 20v-6"/>', 14),
    gpu: svg('<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 1v3M15 1v3M9 20v3M15 20v3M20 9h3M20 14h3M1 9h3M1 14h3"/>', 14),
    refresh: svg('<path d="M21 12a9 9 0 1 1-2.6-6.4L21 8"/><path d="M21 3v5h-5"/>', 13, 2),
    star: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.1 8.3 22 9.3 17 14.1 18.2 21 12 17.7 5.8 21 7 14.1 2 9.3 8.9 8.3 12 2"/></svg>',
    starFill: '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.1 8.3 22 9.3 17 14.1 18.2 21 12 17.7 5.8 21 7 14.1 2 9.3 8.9 8.3 12 2"/></svg>',
    clip: svg('<path d="m21.4 11.1-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5"/>', 14),
    pin: svg('<path d="M8 3h8M9 3v6l-4 5v1h14v-1l-4-5V3M12 15v6"/>'),
    unpin: svg('<path d="M8 3h8m-1 0v6l3 3M9 9l-4 5v1h10m-3 0v6M3 3l18 18"/>',16,2),
    unpinAll: svg('<path d="M9 2h7m-1 0v5l2 2M8 8l-4 4v1h9m-3 0v6M19 5v4l3 4v1h-4m-4 3v5M2 2l20 20"/>',18,1.8),
    mic: svg('<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4M9 22h6"/>'),
    assistant: svg('<path d="M20 13v2a4 4 0 0 1-4 4H9l-5 3V8a4 4 0 0 1 4-4h4"/><path d="m18 2 1.3 3.7L23 7l-3.7 1.3L18 12l-1.3-3.7L13 7l3.7-1.3Z"/><path d="M8 11h3m-3 4h7"/>', 17),
    folder: svg('<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>', 14),
    split: svg('<rect x="3" y="3" width="18" height="18" rx="2"/><line x1="12" y1="3" x2="12" y2="21"/>', 14),
    eye: svg('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>', 14),
    code: svg('<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>', 14),
    copy: svg('<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>', 13),
    reply: svg('<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11"/>', 13, 2),
    close: svg('<path d="M18 6 6 18M6 6l12 12"/>', 14, 2),
    clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', 12, 2),
    settings: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1.02 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>', 14),
    more: svg('<circle cx="5" cy="12" r="1.5" fill="currentColor"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><circle cx="19" cy="12" r="1.5" fill="currentColor"/>', 15, 1.5),
    trash: svg('<path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>', 13),
    edit: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>', 13),
    external: svg('<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>', 13),
    upload: svg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>', 13),
    keyboard: svg('<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 13h.01M10 13h.01M14 13h.01M18 13h.01M8 16h8"/>', 14),
    help: svg('<circle cx="12" cy="12" r="9"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/>', 14),
    chevDown: svg('<path d="m6 9 6 6 6-6"/>', 13, 2),
    chevUp: svg('<path d="m18 15-6-6-6 6"/>', 13, 2),
    plus: svg('<path d="M12 5v14M5 12h14"/>', 13, 2),
    swap: svg('<path d="m16 3 4 4-4 4"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/>', 13),
    play: svg('<polygon points="6 4 20 12 6 20 6 4"/>', 12),
    flask: svg('<path d="M10 2v7.3L5 18a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-8.7V2"/><path d="M8.5 2h7"/><path d="M7 16h10"/>', 14),
    search: svg('<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>', 14, 1.9),
    globe: svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>', 14),
    phone: svg('<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M11 18h2"/>', 14),
    chevRight: svg('<path d="m9 18 6-6-6-6"/>', 13, 2),
    chevLeft: svg('<path d="m15 18-6-6 6-6"/>', 13, 2),
    arrowLeft: svg('<path d="M19 12H5"/><path d="m12 19-7-7 7-7"/>', 13, 2),
    arrowUp: svg('<path d="M12 19V5"/><path d="m5 12 7-7 7 7"/>', 13, 2),
    arrowUpRight: svg('<path d="M7 17 17 7"/><path d="M7 7h10v10"/>', 13, 2),
    sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>', 14),
    moon: svg('<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/>', 14),
    font: svg('<path d="M3 19 9 5l6 14M5 14h8M15 9h7m-3.5 0v10"/>',16),
    server: svg('<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h1m-1 9h1"/>',16),
    monitor: svg('<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>', 14),
    bell: svg('<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>', 14),
    layers: svg('<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>', 13),
    check: svg('<polyline points="20 6 9 17 4 12"/>', 13, 2.2),
    chat: svg('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>', 13),
    list: svg('<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="4" cy="6" r="1" fill="currentColor"/><circle cx="4" cy="12" r="1" fill="currentColor"/><circle cx="4" cy="18" r="1" fill="currentColor"/>', 14),
    send: svg('<path d="M22 2 11 13"/><path d="m22 2-7 20-4-9-9-4 20-7Z"/>', 15, 1.9),
    spark: svg('<path d="m12 3 1.9 5.8L20 10.7l-6.1 1.9L12 18.4l-1.9-5.8L4 10.7l6.1-1.9Z"/>', 13),
    branch: svg('<circle cx="6" cy="6" r="2.6"/><circle cx="18" cy="8" r="2.6"/><circle cx="6" cy="18" r="2.6"/><path d="M6 8.6v6.8"/><path d="M18 10.6a7.4 7.4 0 0 1-7.4 7.4H8.6"/>', 13),
  };
  window.UI_ICO = UI_ICO;

  // ---------- Floating Toast (replaces #bar badge injection) ----------
  function ensureToastHost() {
    let host = document.getElementById('toastHost');
    if (!host) {
      host = document.createElement('div');
      host.id = 'toastHost';
      host.className = 'toast-host';
      host.setAttribute('aria-live', 'polite');
      document.body.appendChild(host);
    }
    return host;
  }

  function showToast(msg, ms = 4000, tone = 'default', action = null) {
    const host = ensureToastHost();
    // Toast removal is animated. Evict synchronously so a burst cannot block the UI thread.
    while (host.children.length >= 4) host.removeChild(host.firstElementChild);
    const n = document.createElement('div');
    n.className = `toast-item${tone === 'danger' ? ' danger' : ''}`;
    n.setAttribute('role', tone === 'danger' ? 'alert' : 'status');
    const txt = document.createElement('span');
    txt.style.flex = '1';
    txt.textContent = String(msg ?? '');
    n.appendChild(txt);
    let timer = null;
    const arm = () => { if (ms > 0) timer = setTimeout(() => n.remove(), ms); };
    const disarm = () => { if (timer) { clearTimeout(timer); timer = null; } };
    arm();
    if (action) {
      n.addEventListener('mouseenter', disarm);
      n.addEventListener('mouseleave', arm);
    }
    const origRemove = n.remove.bind(n);
    let removing = false;
    n.remove = () => {
      if (removing) return;
      removing = true;
      disarm();
      if (!n.isConnected || reduced()) return origRemove();
      n.classList.add('toast-out');
      setTimeout(origRemove, 130);
    };
    if (action && action.label && action.onClick) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'toast-act';
      b.textContent = action.label;
      b.onclick = (e) => { e.stopPropagation(); n.remove(); action.onClick(); };
      n.appendChild(b);
    }
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'toast-close';
    closeBtn.setAttribute('aria-label', '알림 닫기');
    closeBtn.innerHTML = UI_ICO.close;
    closeBtn.onclick = (e) => { e.stopPropagation(); n.remove(); };
    n.appendChild(closeBtn);
    if (action && action.onBodyClick) {
      n.style.cursor = 'pointer';
      n.onclick = () => { n.remove(); action.onBodyClick(); };
    }
    host.appendChild(n);
    return n;
  }
  window.showToast = showToast;

  // ---------- Astryx MoreMenu Popover ----------
  let activeMenu = null;
  function closeMoreMenu() {
    if (!activeMenu) return;
    const { el, anchor, onDocClick, onKey, onScroll } = activeMenu;
    document.removeEventListener('click', onDocClick, true);
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', onScroll);
    window.removeEventListener('scroll', onScroll, true);
    if (anchor && !activeMenu.point) anchor.setAttribute('aria-expanded', 'false');
    el.remove();
    activeMenu = null;
  }
  window.closeMoreMenu = closeMoreMenu;

  function openMoreMenu(anchorEl, items, extraClass, point) {
    const sameAnchor = activeMenu && activeMenu.anchor === anchorEl;
    closeMoreMenu();
    if ((sameAnchor && !point) || !anchorEl || !items?.length) return null;

    const clean = [];
    for (const it of items) {
      if (!it) continue;
      if (it.divider) {
        if (clean.length && !clean[clean.length - 1].divider) clean.push(it);
      } else clean.push(it);
    }
    while (clean.length && clean[clean.length - 1].divider) clean.pop();
    if (!clean.length) return null;

    const menu = document.createElement('div');
    menu.className = 'more-menu';
    if (typeof extraClass === 'string' && extraClass) menu.classList.add(extraClass);
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', anchorEl.getAttribute('aria-label') || anchorEl.title || anchorEl.textContent.trim() || '더 보기');
    for (const it of clean) {
      if (it.heading) {
        const caption = document.createElement('div');
        caption.className = 'mm-heading';
        caption.textContent = it.heading;
        menu.append(caption);
        continue;
      }
      if (it.divider) {
        const div = document.createElement('div');
        div.className = 'mm-div';
        div.setAttribute('role', 'separator');
        menu.appendChild(div);
        continue;
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mm-item${it.tone === 'danger' ? ' danger' : ''}`;
      if (it.step) btn.classList.add('mm-step');
      const toggle = typeof it.checked === 'boolean';
      btn.setAttribute('role', toggle ? 'menuitemcheckbox' : 'menuitem');
      if (toggle) btn.setAttribute('aria-checked', String(it.checked));
      btn.tabIndex = -1;
      if (it.disabled) btn.disabled = true;
      btn.innerHTML = `${it.icon || ''}<span>${String(it.label ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))}</span>`;
      if (toggle) btn.insertAdjacentHTML('beforeend', '<span class="mm-check" aria-hidden="true">' + UI_ICO.check + '</span>');
      btn.onclick = (e) => {
        e.stopPropagation();
        closeMoreMenu();
        anchorEl.focus({ preventScroll: true });
        it.onClick?.(e);
      };
      menu.appendChild(btn);
    }
    document.body.appendChild(menu);

    const rect = anchorEl.getBoundingClientRect();
    const mw = menu.offsetWidth, mh = menu.offsetHeight;
    let left = rect.right - mw;
    let top = rect.bottom + 4;
    if (left < 8) left = Math.max(8, rect.left);
    if (left + mw > window.innerWidth - 8) left = window.innerWidth - mw - 8;
    if (top + mh > window.innerHeight - 8) top = Math.max(8, rect.top - mh - 4);
    top = Math.max(8, Math.min(top, window.innerHeight - mh - 8));
    if (point?.touch) {
      const vp = window.visualViewport;
      const y = vp?.offsetTop || 0, x = vp?.offsetLeft || 0;
      const bottom = y + (vp?.height || innerHeight) - 8;
      const right = x + (vp?.width || innerWidth) - 8;
      left = Math.max(x + 8, Math.min(point.clientX - mw / 2, right - mw));
      const below = point.clientY + 16;
      top = below + mh <= bottom ? below : Math.max(y + 8, point.clientY - mh - 16);
    } else if (point && (point.clientX || point.clientY)) {
      left = Math.max(8, Math.min(point.clientX, window.innerWidth - mw - 8));
      top = Math.max(8, Math.min(point.clientY, window.innerHeight - mh - 8));
    }
    menu.style.left = `${Math.round(left)}px`;
    menu.style.top = `${Math.round(top)}px`;
    if (!point) menu.style.transformOrigin = `${rect.left + rect.width / 2 - left}px ${top < rect.top ? 'bottom' : 'top'}`;
    if (!point && top < rect.top) menu.style.setProperty('--fold-edge', '65% 0 0 0');
    if (!point) anchorEl.setAttribute('aria-expanded', 'true');

    const focusables = () => [...menu.querySelectorAll('.mm-item:not(:disabled)')];
    const onDocClick = (e) => {
      if (menu.contains(e.target) || anchorEl.contains(e.target)) return;
      closeMoreMenu();
    };
    const onKey = (e) => {
      if (!menu.contains(e.target) && e.target !== anchorEl && !(point?.touch && e.key==='Escape')) return;
      if (e.key === 'Escape') { e.preventDefault(); closeMoreMenu(); anchorEl.focus(); return; }
      if (e.key === 'Tab') { closeMoreMenu(); anchorEl.focus({ preventScroll: true }); return; }
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
        e.preventDefault();
        const list = focusables();
        if (!list.length) return;
        const i = list.indexOf(document.activeElement);
        const next = e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1
          : e.key === 'ArrowDown' ? (i + 1) % list.length : (i <= 0 ? list.length - 1 : i - 1);
        list[next].focus();
      }
    };
    const onScroll = (e) => {
      const t = e?.target;
      if (!t || menu.contains(t)) return;
      if (t instanceof Element && t.closest('.chat-scroll, .xterm-viewport, .tsplit-body, .sidechat-msgs, .pj-subchat-msgs')) return;
      const restoreFocus = menu.contains(document.activeElement);
      closeMoreMenu();
      if (restoreFocus) anchorEl.focus({ preventScroll: true });
    };
    document.addEventListener('click', onDocClick, true);
    document.addEventListener('keydown', onKey, true);
    setTimeout(() => {
      if (activeMenu?.el !== menu) return;
      window.addEventListener('resize', onScroll);
      window.addEventListener('scroll', onScroll, true);
    }, 0);

    activeMenu = { el: menu, anchor: anchorEl, point: !!point, onDocClick, onKey, onScroll };
    if (point?.touch) menu.onmousedown = e => e.preventDefault();
    else focusables()[0]?.focus({ preventScroll: true });
    return menu;
  }
  window.openMoreMenu = openMoreMenu;
  window.openHubContextMenu = (event, anchor, items) => {
    if (event.defaultPrevented || !anchor || event.target.closest('input,textarea,select,[contenteditable]')) return;
    event.preventDefault();
    openMoreMenu(anchor, items, '', event);
  };

  function keyboardTabs(target) {
    return [...(target.closest('[data-keyboard-tabs]')?.querySelectorAll('[role="tab"]:not(:disabled)') || [])];
  }
  window.replaceTabbedContent = (root, html) => {
    const prevSysBody = root.querySelector('.sys-body');
    const savedScrolls = {
      rootTop: root.scrollTop,
      rootLeft: root.scrollLeft,
      sysTop: prevSysBody ? prevSysBody.scrollTop : 0,
      sysLeft: prevSysBody ? prevSysBody.scrollLeft : 0,
    };
    const active = document.activeElement;
    let restoreSel = '';
    if (active && root.contains(active)) {
      if (active.id) restoreSel = `#${CSS.escape(active.id)}`;
      else {
        const attr = active.getAttributeNames().find((name) => /^data-(?:systab|ufilt|usage-open|usage-retry|agy-limit|gtab|ghost-tab|gdev|gtoggle|gpu-edit-srv|gpu-probe-srv|gjob)$/.test(name));
        if (attr) restoreSel = `[${attr}="${CSS.escape(active.getAttribute(attr) || '')}"]`;
      }
    }
    const tabAttr = root.contains(active) && active.closest('[data-keyboard-tabs]') && active.matches('[role="tab"]')
      ? active.getAttributeNames().find(name => name.startsWith('data-')) : '';
    const selected = tabAttr ? active.getAttribute(tabAttr) : '';
    root.innerHTML = html;
    const nextSysBody = root.querySelector('.sys-body');
    if (nextSysBody && savedScrolls.sysTop) nextSysBody.scrollTop = savedScrolls.sysTop;
    if (nextSysBody && savedScrolls.sysLeft) nextSysBody.scrollLeft = savedScrolls.sysLeft;
    if (savedScrolls.rootTop) root.scrollTop = savedScrolls.rootTop;
    if (savedScrolls.rootLeft) root.scrollLeft = savedScrolls.rootLeft;
    if (tabAttr) {
      const replacement = root.querySelector(`[role="tab"][${tabAttr}="${CSS.escape(selected)}"]`);
      if (replacement) {
        keyboardTabs(replacement).forEach(tab => { tab.tabIndex = tab === replacement ? 0 : -1; });
        replacement.focus({ preventScroll: true });
      }
    } else if (restoreSel) {
      root.querySelector(restoreSel)?.focus?.({ preventScroll: true });
    }
  };
  document.addEventListener('keydown', e => {
    if (!e.target.matches?.('[role="tab"]') || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const tabs = keyboardTabs(e.target);
    const index = tabs.indexOf(e.target);
    if (index < 0) return;
    const next = {
      ArrowRight: (index + 1) % tabs.length,
      ArrowLeft: (index + tabs.length - 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }[e.key];
    if (!Number.isInteger(next)) return;
    e.preventDefault();
    tabs.forEach(tab => { tab.tabIndex = tab === tabs[next] ? 0 : -1; });
    tabs[next].focus();
  });
  document.addEventListener('focusout', e => {
    if (!e.target.matches?.('[role="tab"]')) return;
    const tabs = keyboardTabs(e.target);
    if (tabs.includes(e.relatedTarget)) return;
    tabs.forEach(tab => { tab.tabIndex = tab.getAttribute('aria-selected') === 'true' ? 0 : -1; });
  });

  // Preserve a distinguishing suffix when similar session names are truncated.
  window.sessionTitleHTML = value => {
    const name = String(value || ''), chars = Array.from(name);
    const tail = chars.length > 11 ? chars.splice(-5).join('') : '';
    return `<span class="session-title-parts" title="${esc(name)}"><span>${esc(chars.join(''))}</span>${tail ? `<span>${esc(tail)}</span>` : ''}</span>`;
  };

  // Remember the activation point even when an action removes its menu or awaits a request.
  let activation;
  function rememberActivation(e) {
    if (!e.isTrusted) return;
    if (e.detail>0 || e.type==='contextmenu') {
      activation={at:performance.now(),x:e.clientX,y:e.clientY,gap:e.pointerType==='touch'?28:16};
      return;
    }
    const el=e.target.closest?.('button,a,input,select,summary,[role=button],[role=menuitem]')||e.target;
    const rect=el.getBoundingClientRect?.();
    if(!rect)return;
    activation={at:performance.now(),x:rect.left+rect.width/2,y:rect.top+rect.height/2,gap:16};
  }
  document.addEventListener('click',rememberActivation,true);
  document.addEventListener('contextmenu',rememberActivation,true);
  document.addEventListener('keydown',e=>{
    if(e.key==='Enter'||e.key===' ') rememberActivation(e);
    else activation=null;
  },true);

  function showNearTrigger(dialog) {
    const point=activation;
    activation=null;
    dialog.showModal();
    if(!point||performance.now()-point.at>4000)return;
    const vp=window.visualViewport;
    function place() {
      const w=vp?.width||innerWidth,h=vp?.height||innerHeight;
      const x=vp?.offsetLeft||0,y=vp?.offsetTop||0;
      const pad=12;
      dialog.style.maxWidth=Math.max(1,w-pad*2)+'px';
      dialog.style.maxHeight=Math.max(1,h-pad*2)+'px';
      const clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
      const width=dialog.offsetWidth,height=dialog.offsetHeight;
      const roomAbove=point.y-y-pad-point.gap;
      const above=roomAbove>=height||roomAbove>h/2;
      const left=clamp(point.x-width+94,x+pad,x+w-width-pad);
      const top=clamp(above?point.y-point.gap-height:point.y+point.gap,y+pad,y+h-height-pad);
      dialog.classList.toggle('hub-actions-left',point.x-left<width/2);
      Object.assign(dialog.style,{position:'fixed',inset:'auto',margin:'0',left:left+'px',top:top+'px'});
    }
    place();
    const bounds=vp||window;
    bounds.addEventListener('resize',place);
    dialog.addEventListener('close',()=>bounds.removeEventListener('resize',place),{once:true});
  }

  window.confirmHubMessage = detail => window.confirmHubAction({title:'작업 확인',detail,action:'확인'});
  window.confirmHubAction = ({ title, target, detail, action = '삭제' }) => new Promise(resolve => {
    if (document.querySelector('dialog.hub-confirm[open]')) return resolve(false);
    const d = document.createElement('dialog');
    d.className = 'pj-dialog est-dialog hub-confirm';
    d.setAttribute('aria-label', title);
    d.innerHTML = `<form method="dialog"><div class="hub-confirm-text">
      <h3>${esc(title)}</h3>
      ${target?'<strong>'+esc(target)+'</strong>':''}<p>${esc(String(detail??''))}</p></div>
      <div class="row"><button type="submit" value="cancel" autofocus>취소</button>
      <button type="submit" class="${target?'danger':'primary'}" value="ok">${esc(action)}</button></div></form>`;
    d.onclose = () => { d.remove(); resolve(d.returnValue === 'ok'); };
    document.body.append(d);
    showNearTrigger(d);
  });

  // ---------- Lightweight Estimate Dialog (replaces window.prompt) ----------
  function openEstimateDialog({ title = '예상 시간 설정', initialValue = '', job={}, clockOffset, onSubmit }) {
    const d = document.createElement('dialog');
    d.className = 'pj-dialog est-dialog';
    d.setAttribute('aria-label', title);
    const escTxt = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    d.innerHTML = `<form>
      <div class="dlg-head"><h3>${escTxt(title)}</h3><button type="button" class="ghost icon-btn btn-sm" data-cancel aria-label="닫기">${UI_ICO.close}</button></div>
      <div class="row" style="gap:6px">
        <button type="button" class="btn-sm" data-preset="30m">30분</button>
        <button type="button" class="btn-sm" data-preset="1h">1시간</button>
        <button type="button" class="btn-sm" data-preset="2h">2시간</button>
        <button type="button" class="btn-sm" data-preset="4h">4시간</button>
      </div>
      <label>직접 입력 (예: 90m, 1h30m 또는 종료 시각 01:30)<input name="val" placeholder="예: 90m 또는 01:30" value="${escTxt(initialValue)}" aria-describedby="gpuEstimate" required></label>
      <output id="gpuEstimate" role="status" class="ums"></output>
      <div class="dlg-foot"><button type="button" data-cancel>취소</button><button class="primary" type="submit">적용</button></div>
    </form>`;
    document.body.appendChild(d);
    const inp = d.querySelector('input[name=val]');
    const submitBtn = d.querySelector('button[type=submit]');
    d.querySelectorAll('[data-cancel]').forEach((b) => (b.onclick = () => d.close()));
    const hint = d.querySelector('#gpuEstimate');
    let saving=false;
    const preview=()=>{
      const v=inp.value.trim();
      const now=Date.now();
      const offset=clockOffset??new Date().getTimezoneOffset();
      const min=v.includes(':') ? gpuTime.until(v,job.grantedAt,now,offset) : gpuTime.duration(v);
      submitBtn.disabled=!min || saving;
      inp.setAttribute('aria-invalid',String(!!v && !min));
      if (!min) {
        hint.textContent=v?'90m, 1h30m 또는 00:00~23:59로 입력하세요.':'배정 시점부터의 전체 시간 또는 Hub 기준 종료 시각을 입력하세요.';
        return;
      }
      const ms=min*60000;
      const end=job.grantedAt ? gpuTime.finish(job.grantedAt,ms,now) : (job.expectedStart || now)+ms;
      const day=new Date(end-offset*60000).toLocaleString(uiLocale(),{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'UTC',hourCycle:'h23'});
      hint.textContent=`${job.grantedAt||job.expectedStart?'예상 종료':'지금 배정 시 종료'} · ${day} (Hub) · ${min}분`+
        (job.grantedAt && job.grantedAt+ms<now+300000?' · 실행 중에는 최소 5분의 여유를 둡니다.':'');
    };
    inp.oninput=preview;
    preview();
    d.querySelectorAll('[data-preset]').forEach((b) => (b.onclick = () => {
      inp.value = b.dataset.preset;
      preview();
      inp.focus();
      inp.select();
    }));
    d.onclose = () => d.remove();
    d.querySelector('form').onsubmit = async (e) => {
      e.preventDefault();
      const v = inp.value.trim();
      preview();
      if (!v || submitBtn.disabled) return;
      saving=submitBtn.disabled=inp.disabled=true;
      try {
        const res = await onSubmit?.(v);
        if (res !== false) d.close();
      } catch {
        hint.textContent='예상 시간을 저장하지 못했습니다. 작업 상태를 확인하세요.';
      } finally {
        saving=inp.disabled=submitBtn.disabled=false;
      }
    };
    d.showModal();
    inp.focus();
    inp.select();
    return d;
  }
  window.openEstimateDialog = openEstimateDialog;

  // ---------- Split Panel ResizeHandle ----------
  function bindSplitResizer(splitEl, leftEl, storageKey = 'ach.splitPct') {
    const handle = splitEl?.querySelector('.split-resizer');
    if (!handle || !leftEl) return;
    try {
      const saved = Number(localStorage.getItem(storageKey));
      if (saved >= 28 && saved <= 78) leftEl.style.flex = `0 0 ${saved}%`;
    } catch {}
    handle.addEventListener('pointerdown', (e) => {
      if (window.innerWidth <= 960) return;
      e.preventDefault();
      handle.setPointerCapture?.(e.pointerId);
      handle.classList.add('dragging');
      const rect = splitEl.getBoundingClientRect();
      const move = (ev) => {
        const pct = Math.max(28, Math.min(78, ((ev.clientX - rect.left) / rect.width) * 100));
        leftEl.style.flex = `0 0 ${pct.toFixed(1)}%`;
        try { localStorage.setItem(storageKey, pct.toFixed(1)); } catch {}
      };
      const up = () => {
        handle.classList.remove('dragging');
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.dispatchEvent(new Event('resize'));
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
    });
  }
  window.bindSplitResizer = bindSplitResizer;

  // ---------- Korean/CJK IME-safe single-Enter submit ----------
  function bindEnterSubmit(el, onSubmit) {
    if (!el || typeof onSubmit !== 'function') return;
    let pendingEnter = false;
    let compTimer = null;
    let composedEnterAt = 0;
    const fire = () => {
      if (!el.isConnected || el.disabled || el.readOnly) return;
      onSubmit();
    };
    const flush = () => {
      if (!pendingEnter) return;
      composedEnterAt = Date.now();
      pendingEnter = false;
      clearTimeout(compTimer);
      compTimer = null;
      setTimeout(fire, 15);
    };
    el.addEventListener('compositionend', flush);
    el.addEventListener('compositionstart', () => { composedEnterAt = 0; });
    el.addEventListener('keydown', (e) => {
      if (e.defaultPrevented) return;
      const isEnter = e.key === 'Enter' || e.code === 'Enter' || e.code === 'NumpadEnter';
      if (!isEnter || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) {
        if (e.key !== 'Process') {
          pendingEnter = false;
          clearTimeout(compTimer);
        }
        return;
      }
      e.preventDefault();
      // Some IMEs emit a second composing or plain Enter after compositionend.
      if (e.repeat || Date.now() - composedEnterAt < 180) return;
      if (e.isComposing || e.keyCode === 229 || e.key === 'Process') {
        pendingEnter = true;
        clearTimeout(compTimer);
        compTimer = setTimeout(flush, 80);
        return;
      }
      pendingEnter = false;
      fire();
    });
  }
  window.bindEnterSubmit = bindEnterSubmit;

  function messageQuoteText(value) {
    const characters = Array.from(String(value || '').trim());
    return { text: characters.slice(0, 2400).join(''), truncated: characters.length > 2400 };
  }
  function messageQuoteBlock(quote) {
    return `> [참조 #${quote.index}]\n${quote.text.split(/\r?\n/).map(line => '> ' + line).join('\n')}`;
  }
  function parseMessageQuote(text) {
    const match = /^> \[참조 #(\d+)(?: · [^\r\n\]]+)?\]\r?\n((?:>[^\r\n]*(?:\r?\n|$))+)(?:\r?\n|$)/.exec(text);
    if (!match) return null;
    const index = Number(match[1]);
    if (!Number.isSafeInteger(index) || index < 1) return null;
    return {
      index,
      text: match[2].split(/\r?\n/).filter(line => line.startsWith('>')).map(line => line.replace(/^> ?/, '')).join('\n'),
      rest: text.slice(match[0].length),
    };
  }
  function messageQuoteHTML(quote, action = '') {
    const label = `참조 #${quote.index}`;
    return `<blockquote class="msg-reference-quote">${action ? `<button type="button" class="ghost btn-sm msg-reference" ${action}>${label}</button>` : `<span class="msg-reference">${label}</span>`}<div>${esc(quote.text)}</div></blockquote>`;
  }
  function selectedMessageText(row) {
    const selection = window.getSelection();
    const bubble = row?.querySelector('.msg-bubble');
    if (!bubble || !selection || selection.isCollapsed || !bubble.contains(selection.anchorNode) || !bubble.contains(selection.focusNode)) return '';
    return selection.toString().trim();
  }
  const selectionHosts = new WeakMap();
  let activeSelectionHost;
  let draggingMessageSelection = false;
  const updateMessageSelection = () => {
    if (draggingMessageSelection) return;
    const node = window.getSelection()?.anchorNode;
    const host = (node?.nodeType === 1 ? node : node?.parentElement)?.closest('[data-message-selection]');
    if (activeSelectionHost && activeSelectionHost !== host) selectionHosts.get(activeSelectionHost)?.clear();
    activeSelectionHost = host;
    if (host) selectionHosts.get(host)?.update();
  };
  document.addEventListener('selectionchange', updateMessageSelection);
  document.addEventListener('pointerdown', event => {
    if (event.button === 0 && !event.target.closest('.chat-selection-actions')) {
      draggingMessageSelection = !!event.target.closest('[data-message-selection] .msg-bubble');
    }
  }, true);
  const finishMessageSelection = () => {
    if (!draggingMessageSelection) return;
    draggingMessageSelection = false;
    requestAnimationFrame(updateMessageSelection);
  };
  document.addEventListener('pointerup', finishMessageSelection);
  document.addEventListener('pointercancel', finishMessageSelection);
  window.addEventListener('blur', finishMessageSelection);
  function bindMessageSelection(host, rowSelector, selectQuote, askSideQuestion) {
    const actions = document.createElement('div');
    actions.className = 'chat-selection-actions';
    actions.setAttribute('role', 'group');
    actions.setAttribute('aria-label', '선택한 텍스트 작업');
    let selectedRow, text, sideText;
    const clear = () => { actions.remove(); selectedRow = null; };
    const addAction = (label, run) => {
      const button = Object.assign(document.createElement('button'), { type: 'button', className: 'ghost btn-sm', textContent: label });
      button.onpointerdown = event => event.preventDefault();
      button.onclick = () => {
        if (selectedRow?.isConnected) run();
        clear();
        window.getSelection()?.removeAllRanges();
      };
      actions.append(button);
      return button;
    };
    const quoteButton = addAction('이 부분에 답장', () => selectQuote(selectedRow, text));
    const sideButton = askSideQuestion && addAction('사이드 질문', () => askSideQuestion(sideText));
    const update = () => {
      const selection = window.getSelection();
      const node = selection?.anchorNode;
      const row = (node?.nodeType === 1 ? node : node?.parentElement)?.closest(rowSelector);
      const bubble = host.contains(row) && row.querySelector('.msg-bubble');
      if (!bubble || selection.isCollapsed) return clear();
      text = selectedMessageText(row);
      sideText = sideButton && host.contains(selection.focusNode) ? selection.toString().trim() : '';
      const showSide = sideText.length >= 2;
      if (!text && !showSide) return clear();
      quoteButton.hidden = !text;
      if (sideButton) sideButton.hidden = !showSide;
      selectedRow = row;
      if (bubble.nextElementSibling !== actions) bubble.after(actions);
    };
    host.dataset.messageSelection = '';
    selectionHosts.set(host, { update, clear });
    host.addEventListener('keyup', event => {
      if (event.key === 'Escape') clear();
    });
  }
  function quoteControls(bar, jump, input) {
    if (!bar || !jump) return () => {};
    const expand = document.createElement('button');
    expand.type = 'button';
    expand.className = 'ghost btn-sm';
    jump.after(expand);
    const show = open => {
      bar.classList.toggle('quote-expanded', open);
      expand.textContent = open ? '접기' : '펼치기';
      expand.setAttribute('aria-expanded',String(open));
      expand.setAttribute('aria-label',open ? '참조 접기' : '참조 펼치기');
    };
    expand.onclick = () => {
      const open = !bar.classList.contains('quote-expanded');
      show(open);
      jump.textContent = open ? jump.title : jump.dataset.preview;
      jump.setAttribute('aria-label','원문으로 이동 · ' + jump.textContent);
    };
    jump.addEventListener('click', () => input.focus({preventScroll:true}));
    return () => {
      jump.dataset.preview = jump.textContent;
      jump.setAttribute('aria-label', '원문으로 이동 · ' + jump.textContent);
      expand.hidden = !jump.title;
      show(false);
    };
  }
  window.messageQuote = { controls:quoteControls, normalize: messageQuoteText, block: messageQuoteBlock, parse: parseMessageQuote, html: messageQuoteHTML, selection: selectedMessageText, bind: bindMessageSelection };

  // Prompt boxes remember, per session, the unsent draft and what was sent: ↑ on the first line
  // recalls earlier prompts (newest first, then the shared history of all sessions), ↓ on the last
  // line goes forward and back to the draft. Shift/Alt/Ctrl+↑↓, IME composition and an open picker
  // are left alone. Stored in this browser only (localStorage), never sent to the terminal.
  const HISTORY_MAX = 100;
  function lsRead(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } }
  function lsWrite(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch {} }
  function promptHistoryList(key) {
    const own = lsRead(`ccd.inputHistory.${key}`, []);
    const out = [];
    for (const x of [...(Array.isArray(own) ? own : [])].reverse()) {
      if (typeof x === 'string' && x && !out.includes(x)) out.push(x);
    }
    return out;
  }
  function rememberPrompt(key, sent) {
    const text = String(sent || '');
    if (!text.trim()) return;
    const k = `ccd.inputHistory.${key}`;
    const h = lsRead(k, []);
    const list = (Array.isArray(h) ? h : []).filter((x) => x !== text);
    list.push(text);
    lsWrite(k, list.slice(-HISTORY_MAX));
  }
  function bindPromptHistory(el, key, { onChange, getValue = () => el.value, getHistory = () => [], draftScope = '', fallbackDraft } = {}) {
    if (!el || !key) return { sent() {} };
    const draftKey = `ccd.draft.${draftScope}${key}`;
    const changed = () => { try { onChange?.(); } catch {} };
    if (!el.value) {
      const d = lsRead(draftKey, fallbackDraft || '');
      if (typeof d === 'string' && d) { el.value = d; changed(); }
    }
    let pos = -1; // index into the history while browsing, -1 = editing the draft
    let stash = '';
    let shown = '';
    el.addEventListener('input', () => { pos = -1; lsWrite(draftKey, getValue() || null); });
    el.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      if (e.defaultPrevented || e.isComposing || e.keyCode === 229 || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;
      const v = el.value;
      const browsing = pos !== -1 && v === shown;
      if (!browsing) pos = -1;
      if (!browsing) {
        const a = el.selectionStart ?? 0, b = el.selectionEnd ?? 0;
        if (a !== b) return;
        if (e.key === 'ArrowUp' && v.lastIndexOf('\n', a - 1) !== -1) return; // not on the first line: move the caret
        if (e.key === 'ArrowDown') return; // nothing to go forward to
      }
      const h = [...new Set([...promptHistoryList(key), ...getHistory()])].slice(0, HISTORY_MAX);
      if (!h.length) return;
      let next;
      if (e.key === 'ArrowUp') {
        if (pos === -1) stash = getValue();
        if (pos >= h.length - 1) { e.preventDefault(); e.stopImmediatePropagation(); return; }
        pos += 1;
        next = h[pos];
      } else {
        pos -= 1;
        next = pos === -1 ? stash : h[pos];
      }
      e.preventDefault();
      e.stopImmediatePropagation();
      el.value = next;
      el.setSelectionRange(next.length, next.length);
      changed();
      shown = pos === -1 ? '' : el.value;
    }, true);
    return {
      clearDraft() { lsWrite(draftKey, null); },
      sent(text, { preserveNewerDraft = false } = {}) {
        pos = -1; stash = ''; shown = '';
        rememberPrompt(key, text);
        const savedDraft = lsRead(draftKey, '');
        if (!preserveNewerDraft || (typeof savedDraft === 'string' && savedDraft.trim() === text)) lsWrite(draftKey, null);
      },
    };
  }
  window.bindPromptHistory = bindPromptHistory;
  window.promptHistoryList = promptHistoryList;

  function isTauriHost() {
    return document.documentElement.classList.contains('is-tauri') || !!window.__TAURI_INTERNALS__?.invoke;
  }
  window.isTauriHost = isTauriHost;

  function promptHubInput({ title = '입력', label = '', placeholder = '', value = '', action = '확인', copyOnly = false } = {}) {
    return new Promise((resolve) => {
      const dlg = document.createElement('dialog');
      dlg.className = 'pj-dialog hub-prompt-dialog';
      dlg.setAttribute('aria-label', title);
      dlg.innerHTML = `<form method="dialog" class="hub-prompt-form">
        <h3 style="margin:0 0 8px;font-size:15px">${esc(title)}</h3>
        ${label ? `<p class="ums" style="margin:0 0 8px">${esc(label)}</p>` : ''}
        ${copyOnly ? '<textarea readonly rows="6" data-hub-prompt-in autofocus>'+esc(value)+'</textarea>' :
          '<input type="text" data-hub-prompt-in style="width:100%;margin-bottom:12px" placeholder="'+esc(placeholder)+'" value="'+esc(value)+'" autofocus>'}
        <div class="row" style="justify-content:flex-end;gap:8px">
          <button type="submit" value="cancel" class="ghost btn-sm" formnovalidate>취소</button>
          <button type="submit" value="ok" class="primary btn-sm">${esc(action)}</button>
        </div>
      </form>`;
      document.body.append(dlg);
      const inp = dlg.querySelector('[data-hub-prompt-in]');
      dlg.addEventListener('close', () => {
        const rv = dlg.returnValue;
        dlg.returnValue = '';
        const val = rv === 'ok' ? inp.value.trim() : null;
        dlg.remove();
        resolve(val);
      });
      showNearTrigger(dlg);
      inp?.focus();
      inp?.select?.();
    });
  }
  window.promptHubInput = promptHubInput;

  async function openExternalUrl(href) {
    const raw = String(href || '').trim();
    if (!raw) return false;
    let abs = '';
    try { abs = new URL(raw, location.href).href; } catch { return false; }
    if (!/^https?:\/\//i.test(abs)) return false;
    const isTauri = isTauriHost();
    const isLocal = ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname);
    if (isTauri && isLocal) {
      try {
        const tok = (typeof TOKEN !== 'undefined' && TOKEN) || window.TOKEN || localStorage.getItem('hub-token') || localStorage.getItem('ccd-token') || '';
        const r = await actionFetch('/api/open-url', {
          method: 'POST',
          credentials: 'same-origin', headers: tok ? { 'x-token': tok, 'content-type': 'application/json' } : { 'content-type': 'application/json' },
          body: JSON.stringify({ url: abs }),
        });
        if (r.ok) return true;
      } catch {}
    }
    const w = window.open(abs, '_blank', 'noopener,noreferrer');
    if (!w) { try { await navigator.clipboard?.writeText?.(abs); window.toast?.('외부 링크를 열지 못해 주소를 복사했습니다.', 2600); } catch {} } return !!w;
  }
  window.openExternalUrl = openExternalUrl;

  // Assistant frames don't bubble clicks to the desktop shell.
  window.bindAssistantLinks = (feed, selector) => {
    if (!feed) return;
    if (feed.ownerDocument !== document) feed.addEventListener('click', e => {
      const link = e.target.closest('a[href]');
      if (!link || e.defaultPrevented || link.hasAttribute('download') || !isTauriHost()) return;
      if (!/^https?:\/\//i.test(link.getAttribute('href'))) return;
      e.preventDefault();
      void openExternalUrl(link.href);
    });
    function linkText(node) {
      const text = node.data;
      if (!/https?:\/\//i.test(text)) return;
      const pattern = /\[([^\[\]\n]+)\]\((https?:\/\/(?:[^\s()<>"'`]+|\([^\s()]*\))+)\)|https?:\/\/[^\s<>"'`]+/gi;
      const fragment = feed.ownerDocument.createDocumentFragment();
      let start = 0;
      for (const match of text.matchAll(pattern)) {
        let url = match[2] || match[0].replace(/[.,;:!?。，、！？”’\]}]+$/u, '');
        if (!match[2] && url.endsWith(')')) {
          const extra = url.split(')').length - url.split('(').length;
          if (extra > 0) url = url.slice(0, -Math.min(extra, url.match(/\)+$/)[0].length));
        }
        try { new URL(url); } catch { continue; }
        const a = feed.ownerDocument.createElement('a');
        a.href = url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = match[1] || url;
        fragment.append(text.slice(start, match.index), a);
        start = match.index + (match[2] ? match[0].length : url.length);
      }
      if (start) {
        if (node.parentElement.matches('article.mine>span,.msg.user>.bubble')) node.parentElement.dataset.originalText = text;
        fragment.append(text.slice(start));
        node.replaceWith(fragment);
      }
    }
    const render = body => {
      for (const node of [...body.childNodes]) if (node.nodeType === 3) linkText(node);
    };
    feed.querySelectorAll(selector).forEach(render);
    new MutationObserver(records => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node.nodeType === 3 && node.parentElement?.matches(selector)) linkText(node);
          if (node.nodeType !== 1) continue;
          if (node.matches(selector)) render(node);
          node.querySelectorAll(selector).forEach(render);
        }
      }
    }).observe(feed, {childList:true, subtree:true});
  };

  document.addEventListener('click', (e) => {
    const a = e.target?.closest?.('a[href]');
    if (!a || a.hasAttribute('download')) return;
    const isFramed = (() => { try { return window.top !== window; } catch { return true; } })(); const isRelayOrPwa = Boolean(isFramed || window.HUB_RELAY || window.HUB_RELAY_BASE || location.pathname.startsWith('/h/') || window.matchMedia?.('(display-mode: standalone)').matches || window.navigator?.standalone); if (!isTauriHost()) { if (!isRelayOrPwa) return; const rawH = (a.getAttribute('href') || '').trim(); if (!/^https?:\/\//i.test(rawH) || /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):\d{4,5}/i.test(rawH)) return; if (a.origin === location.origin && !a.target) return; const win = window.open(a.href, '_blank'); if (win) { e.preventDefault(); try { win.opener = null; } catch {} return; } a.target = isFramed ? '_top' : '_self'; a.rel = 'noopener noreferrer'; return; }
    const rawHref = (a.getAttribute('href') || '').trim();
    if (!rawHref || rawHref.startsWith('#') || /^javascript:/i.test(rawHref)) return;
    const isExternalScheme = /^https?:\/\//i.test(rawHref);
    const isBlankTarget = a.target === '_blank';
    if (!isExternalScheme && !isBlankTarget) return;
    if (!/^https?:\/\//i.test(a.href || '')) return;
    e.preventDefault();
    void openExternalUrl(a.href);
  }, true);

  window.addEventListener('message', (e) => {
    const data = e.data;
    if (!data || data.type !== 'hub-open-external' || typeof data.url !== 'string') return;
    const url = data.url.trim();
    if (!/^https?:\/\//i.test(url)) return;
    const frames = document.querySelectorAll('iframe');
    let fromChildFrame = false;
    for (const f of frames) {
      if (f.contentWindow === e.source) { fromChildFrame = true; break; }
    }
    if (!fromChildFrame) return;
    void openExternalUrl(url);
  });

  if (window.__TAURI_INTERNALS__?.invoke) {
    const tb = document.getElementById('tauriTitlebar');
    if (tb) {
      document.documentElement.classList.add('is-tauri');
      tb.hidden = false;
      const invokeWin = (action) => window.__TAURI_INTERNALS__.invoke('window_action', { action }).catch(() => {});
      document.getElementById('tauriTbDrag')?.addEventListener('mousedown', (e) => {
        if (e.button === 0 && e.detail === 1) invokeWin('drag');
      });
      document.getElementById('tauriTbDrag')?.addEventListener('dblclick', () => invokeWin('toggle-maximize'));
      tb.querySelectorAll('[data-tauri-win]').forEach((btn) => {
        btn.addEventListener('click', () => invokeWin(btn.dataset.tauriWin));
      });
    }
  }
})();
