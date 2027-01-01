// Shared Astryx-aligned UI primitives: Icons, Floating Toast, MoreMenu popover, Dialogs, Split ResizeHandle
'use strict';
(function () {
  window.writeHubClipboard = async (text, button = document.activeElement) => {
    const point = window.hubStyleFx?.copyPoint?.(button);
    await navigator.clipboard.writeText(text);
    if (button?.querySelector?.('[data-hub-icon="copy"]')) iconMotion(button,'copy');
    window.hubStyleFx?.copied?.(point);
  };
  const setMotion = mode => {
    document.documentElement.dataset.motion = ['soft','off'].includes(mode) ? mode : 'standard';
  };
  try { setMotion(localStorage.getItem('ach-motion')); } catch { setMotion(); }
  const reduced = () => document.documentElement.dataset.motion !== 'standard' ||
    !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  function burst(anchor, star = false) {
    if (document.documentElement.dataset.theme === 'matrix') return window.hubAscii?.feedback(anchor,star?'pin':'done');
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
    star: '<span class="ico" aria-hidden="true"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.1 8.3 22 9.3 17 14.1 18.2 21 12 17.7 5.8 21 7 14.1 2 9.3 8.9 8.3 12 2"/></svg></span>',
    starFill: '<span class="ico" aria-hidden="true"><svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.1 8.3 22 9.3 17 14.1 18.2 21 12 17.7 5.8 21 7 14.1 2 9.3 8.9 8.3 12 2"/></svg></span>',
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
    download: svg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="3" x2="12" y2="15"/>',14),
    mail: svg('<path d="M3 6h18v14H3z"/><path d="M3 6l9 7 9-7"/>',15),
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
    indent: svg('<path d="M3 4h18M3 20h18M12 9h9m-9 6h9M3 9l4 3-4 3"/>',16,2),
    outdent: svg('<path d="M3 4h18M3 20h18M12 9h9m-9 6h9M7 9l-4 3 4 3"/>',16,2),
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
  // Animate the existing glyph, keeping the control's size and hit area fixed.
  function iconMotion(button, action) {
    if (document.documentElement.dataset.theme === 'matrix') return;
    if (!button?.isConnected || document.hidden || reduced() || window.hubVfx?.level() === 'off') return;
    const svg = button.querySelector('svg[data-hub-icon]');
    if (!svg?.animate) return;
    const kind = action || svg.dataset.hubIcon;
    if (!action && ['send','copy','mic'].includes(kind)) return;
    if (!action && ['trash','mail'].includes(kind) && button.matches(':hover') && matchMedia('(hover:hover)').matches) return;
    const soft = window.hubVfx?.level() === 'subtle';
    const play = (el, frames, duration, origin = 'center') => {
      if (!el) return;
      el.getAnimations().find(a => a.id === 'hub-glyph')?.cancel();
      el.style.transformOrigin = origin;
      return el.animate(frames, {id:'hub-glyph',duration,easing:'cubic-bezier(.22,.66,.34,1)'});
    };
    const [first, second, third] = svg.children;
    if (soft) return play(svg, {opacity:[1,.55,1]}, 145);
    switch (kind) {
      case 'send':
        return play(svg.parentElement, [
          {transform:'none',opacity:1},
          {transform:'translate(-1px,1px) scale(.93)',opacity:1,offset:.18},
          {transform:'translate(13px,-13px) scale(.7)',opacity:0,offset:.55},
          {transform:'translate(-8px,8px) scale(.8)',opacity:0,offset:.56},
          {transform:'none'}
        ], 285);
      case 'queued': return play(svg,{translate:['0 0','0 2px','0 0'],opacity:[1,.48,1]},185);
      case 'bell':
        play(second,{rotate:['0deg','18deg','-12deg','5deg','0deg']},345,'50% 45%');
        return play(svg,{rotate:['0deg','-15deg','11deg','-6deg','0deg']},320,'50% 16%');
      case 'trash': return play(first,{rotate:['0deg','-32deg','-22deg','0deg']},345,'15% 25%');
      case 'upload': case 'download':
        const y = kind==='upload' ? -4 : 4;
        for (const part of [second,third]) play(part, {translate:['0 0','0 '+y+'px','0 '+(-y)+'px','0 0'],
          opacity:[1,0,0,1],offset:[0,.4,.41,1]},330);
        break;
      case 'plus': return play(svg,{rotate:['0deg','195deg','180deg'],scale:[.85,1.14,1],offset:[0,.65,1]},320);
      case 'star': case 'starFill': return play(svg,{scale:[.74,1.24,1],rotate:['0deg','11deg','0deg']},240);
      case 'pin': case 'unpin': case 'unpinAll': return play(svg,{scale:[1,.8,1.08,1]},220);
      case 'refresh': return play(svg,{rotate:['0deg','360deg']},390);
      case 'branch':
        play(svg.lastElementChild,{opacity:[.2,1]},200);
        return play(second,{scale:[.45,1.2,1],opacity:[0,1,1]},260,'75% 33%');
      case 'copy': return play(first,{translate:['-2px -2px','1px 1px','0 0']},230);
      case 'play': return play(first,{translate:['0 0','2px 0','0 0']},180);
      case 'search': return play(svg,{translate:['0 0','-2px 1px','1px -1px','0 0']},260);
      case 'mail': return play(second,{scale:['1 1','1 -.8','1 -.8','1 1']},340,'50% 25%');
      case 'mic': return play(first,{scale:[1,.76,1.08,1]},310,'50% 40%');
      case 'clip': return play(svg,{rotate:['0deg','-10deg','5deg','0deg']},240);
      case 'clock': return play(second,{rotate:['0deg','360deg']},440);
      case 'layers': return play(first,{translate:['0 0','0 -2px','0 0']},200);
      default: return play(svg,{scale:[1,.86,1]},170);
    }
  }
  window.hubMotion.icon = iconMotion;
  document.addEventListener('click', e => {
    const button = e.target.closest?.('button,a[download],label.filebtn,[role=menuitem],[role=button],[role=tab]');
    if (!button || button.matches(':disabled,[aria-disabled=true],.chat-send-btn') || e.target.matches?.('input[type=file]')) return;
    const redraw = button.querySelector('[data-hub-icon^=star],[data-hub-icon=pin],[data-hub-icon=unpin]');
    if (redraw) requestAnimationFrame(()=>iconMotion(button));
    else iconMotion(button);
  },true);
  // Numeric glyphs share a 9 by 5 grid. Keep the original SVG for other themes and forced colors.
  const digitIcons = {
    star:'    8/8018 8108/  1   1/  1 8 1/ 80   08',
    starFill:'    8/800888008/  88888/  88888/ 88   88',
    home:'    8/  80908/890   098/ 01 0 10/ 8800088',
    grid:'8008 8008/1001 1001/ /1001 1001/8008 8008',
    terminal:'88/  00/    8/  00/88  10001',
    calendar:'  1   1/800000008/8 8 0 8 8/8 0 8 0 8/800000008',
    chart:'       8/    8  8/ 8  8  8/ 8  8  8/800000008',
    gpu:'  1 1 1/ 8000008/81 888 18/ 8000008/  1 1 1',
    refresh:'  8000  1/ 8   0888/1/ 8     8/  80008',
    clip:'  800008/ 8  1  1/ 8  8008/ 8      1/  800008',
    pin:' 8000008/  1   1/ 8000008/    1/    1',
    unpin:'8  00008/  8   1/ 8008008/    1 8/    1  8',
    unpinAll:'88 0011/ 88  11/ 0088088/   11 88/   11  88',
    mic:'   808/   101/ 1 808 1/  80008/    8',
    assistant:'  1   1/ 8000008/81 0 0 18/ 8 888 8/  10001',
    folder:'8000/1   80008/100000001/1       1/800000008',
    split:'800080008/1   1   1/1   1   1/1   1   1/800080008',
    eye:'   000/ 88   88/8   8   8/ 88   88/   000',
    code:'  8  1 8/ 8   1  8/8   1   8/ 8 1   8/  81  8',
    copy:'800008/1 800008/1 1    1/801    1/  800008',
    reply:'   08/ 08/80000008/ 08    1/   08  1',
    close:'88     88/  80 08/    8/  80 08/88     88',
    clock:'  80008/ 8  1  8/1   80  1/ 8    18/  80008',
    settings:'  8 8 8/ 8000008/80  0  08/ 8000008/  8 8 8',
    more:' / /80 80 80/ / ',
    trash:'   000/800000008/ 1 1 1 1/ 1 1 1 1/  80008',
    edit:'      80/    88 1/   88 8/ 88 8/8008',
    external:'    80008/ 00  80 1/1  80   1/1 0    1/80000008',
    upload:'    8/  80808/ 8  1  8/    1/800000008',
    download:'    1/ 8  1  8/  80808/    8/800000008',
    mail:'800000008/18     81/1  808  1/1       1/800000008',
    keyboard:'800000008/101010101/110101011/1  000  1/800000008',
    help:'  80008/ 8     8/     80/    8/    0',
    chevDown:' /08     80/  80 08/    8/ ',
    chevUp:' /    8/  80 08/08     80/ ',
    plus:'    8/    8/800080008/    8/    8',
    swap:' 8/80000001/ / 10000008/       8',
    play:' 80/ 8008/ 8000008/ 8008/ 80',
    flask:'  80008/   1 1/  8   8/ 8000008/800000008',
    search:' 80008/8     8/8     8/ 80008 8/        8',
    globe:'  80008/ 8 0 0 8/800000008/ 8 0 0 8/  80008',
    phone:' 800008/ 1    1/ 1    1/ 1 00 1/ 800008',
    chevRight:'  8/   80/     80/   80/  8',
    indent:'800000008/8    0008/ 08/8    0008/800000008',
    outdent:'800000008/  8  0008/80/  8  0008/800000008',
    chevLeft:'     8/   08/ 08/   08/     8',
    arrowLeft:'   8/ 08/800000008/ 08/   8',
    arrowUp:'    8/  80808/ 8  1  8/    1/    8',
    arrowUpRight:'   800008/      8 1/    8   1/  8/8',
    sun:'    1/ 8 080 8/1 8   8 1/ 8 080 8/    1',
    moon:'  8000/ 8 1/1  08/ 8   0008/  80008',
    font:' 080/8   8/80008 000/8   8 108/8   8 008',
    server:'800000008/108    01/800000008/108    01/800000008',
    monitor:'800000008/1       1/800000008/    1/  80008',
    bell:'   080/  8   8/ 1     1/800000008/   080',
    layers:'  8000008/ / 8000008/ /8000008',
    check:'        8/      88/8    8/ 88 8/   8',
    chat:'800000008/1       1/1 8 8 8 1/800000008/  08',
    list:'8  800008/ /8  800008/ /8  800008',
    send:'88/ 80808/  8800008/ 80808/88',
    spark:'    0/   818/880   088/   818/    0',
    branch:'80    80/10    81/1000008/1/80',
  };
  for (const [name, icon] of Object.entries(UI_ICO)) {
    const glyph = digitIcons[name]?.split('/').map(row=>row.padEnd(9)).join('&#10;') || '';
    UI_ICO[name] = icon.replace('<svg ', '<svg data-hub-icon="' + name + '" ').replace('<span class="ico"', '<span class="ico" data-ascii="'+glyph+'"');
  }
  window.hubDigitIcon = name => digitIcons[name]?.replaceAll('/', '\n');
  const toolbarIcons = { btnMenu:'list', mBtnNew:'plus', btnSideNew:'plus', btnSideCollapse:'split',
    btnPhone:'phone', btnEventInbox:'bell', btnSideMore:'more', btnLang:'globe', btnShortcuts:'help', btnSideReopen:'split' };
  for (const [id, name] of Object.entries(toolbarIcons)) {
    const el = document.getElementById(id);
    if (el) el.dataset.ascii = window.hubDigitIcon(name);
    el?.querySelector('svg')?.setAttribute('data-hub-icon', name);
  }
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
      if (it.heading || it.divider) {
        const el = document.createElement('div');
        el.className = it.heading ? 'mm-heading' : 'mm-div';
        if (it.heading) el.textContent = it.heading; else el.setAttribute('role', 'separator');
        menu.append(el);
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
    if (clean.some((it) => it.desc)) window.HUB_TOOLS_MENU?.enhance?.(menu, clean);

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
      // Flip to the opposite side of the pointer instead of covering it at the bottom/right edges.
      const flipX = point.clientX + mw > innerWidth - 8, flipY = point.clientY + mh > innerHeight - 8;
      left = Math.max(8, Math.min(flipX ? point.clientX - mw : point.clientX, innerWidth - mw - 8));
      top = Math.max(8, Math.min(flipY ? point.clientY - mh : point.clientY, innerHeight - mh - 8));
      menu.style.transformOrigin = `${flipX ? 'right' : 'left'} ${flipY ? 'bottom' : 'top'}`;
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
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMoreMenu(); anchorEl?.focus?.(); return; }
      if (!menu.contains(e.target) && e.target !== anchorEl) return;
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
      if (!t || (t instanceof Node && menu.contains(t))) return;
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
    return place;
  }

  window.confirmHubMessage = detail => window.confirmHubAction({title:'작업 확인',detail,action:'확인'});
  window.confirmHubAction = ({ title, target, detail, action = '삭제', infoOnly = false }) => new Promise(resolve => {
    if (document.querySelector('dialog.hub-confirm[open]')) return resolve(false);
    const d = document.createElement('dialog');
    d.className = 'pj-dialog est-dialog hub-confirm';
    d.setAttribute('aria-label', title);
    d.innerHTML = `<form method="dialog"><div class="hub-confirm-text">
      <h3>${esc(title)}</h3>
      ${target?'<strong>'+esc(target)+'</strong>':''}<p>${esc(String(detail??''))}</p></div>
      <div class="row">${infoOnly?'':'<button type="submit" value="cancel" autofocus>취소</button>'}
      <button type="submit" class="${target&&!infoOnly?'danger':'primary'}" value="ok"${infoOnly?' autofocus':''}>${esc(action)}</button></div></form>`;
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
    let composing = false, pendingEnter = false;
    let compTimer = null, composedEnterAt = 0;
    const fire = () => {
      if (composing || !el.isConnected || el.disabled || el.readOnly) return;
      onSubmit();
    };
    const flush = () => {
      if (!pendingEnter) return;
      composedEnterAt = Date.now();
      pendingEnter = false;
      clearTimeout(compTimer);
      compTimer = setTimeout(fire, 15);
    };
    el.addEventListener('compositionstart', () => { composing = true; pendingEnter = false; composedEnterAt = 0; clearTimeout(compTimer); });
    el.addEventListener('compositionend', () => { composing = false; flush(); });
    el.addEventListener('blur', () => { composing = pendingEnter = false; clearTimeout(compTimer); });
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
      if (composing || e.isComposing || e.keyCode === 229 || e.key === 'Process') {
        pendingEnter = true;
        clearTimeout(compTimer);
        if (!composing) compTimer = setTimeout(flush, 80);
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
  // recalls this session's earlier prompts (newest first), ↓ on the last
  // line goes forward and back to the draft. Shift/Alt/Ctrl+↑↓, IME composition and an open picker
  // are left alone. Stored in this browser only (localStorage), never sent to the terminal.
  const HISTORY_MAX = 100;
  function lsRead(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } }
  function lsWrite(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } }
  function promptStorageKey(type, key, scope = '') {
    // A relay can serve many hubs on one origin. Keep local keys compatible.
    const prefix = typeof hubRelayPrefix === 'string' && hubRelayPrefix ? hubRelayPrefix + '/' : '';
    return `ccd.${type}.${scope}${prefix}${key}`;
  }
  function promptHistoryList(key) {
    const own = lsRead(promptStorageKey('inputHistory', key), []);
    const out = [];
    for (const x of [...(Array.isArray(own) ? own : [])].reverse()) {
      if (typeof x === 'string' && x && !out.includes(x)) out.push(x);
    }
    return out;
  }
  function rememberPrompt(key, sent) {
    const text = String(sent || '');
    if (!text.trim()) return;
    const k = promptStorageKey('inputHistory', key);
    const h = lsRead(k, []);
    const list = (Array.isArray(h) ? h : []).filter((x) => x !== text);
    list.push(text);
    lsWrite(k, list.slice(-HISTORY_MAX));
  }
  function bindPromptHistory(el, key, { onChange, getValue = () => el.value, getHistory = () => [], draftScope = '', fallbackDraft, lifetime } = {}) {
    if (!el || !key) return { sent() {} };
    const draftKey = promptStorageKey('draft', key, draftScope);
    const changed = () => { try { onChange?.(); } catch {} };
    let lastSaved = '';
    if (!el.value) {
      const d = lastSaved = lsRead(draftKey, fallbackDraft || '');
      if (typeof d === 'string' && d) { el.value = d; changed(); }
    }
    let pos = -1; // index into the history while browsing, -1 = editing the draft
    let stash = '';
    let shown = '';
    let timer, pending;
    function flush() {
      if (pending===undefined) return;
      if (timer) clearTimeout(timer);
      const saved = lsWrite(draftKey, pending);
      if (saved) lastSaved = pending || '';
      pending=undefined;
      return saved;
    }
    if(lifetime) {
      const opts={signal:lifetime};
      lifetime.addEventListener('abort',flush,{once:true});
      window.addEventListener('pagehide',flush,opts);
      window.addEventListener('offline',flush,opts);
      document.addEventListener('visibilitychange',()=>{if(document.hidden)flush();},opts);
      el.addEventListener('blur',flush,opts);
    }
    el.addEventListener('input', () => {
      pos=-1;
      pending=getValue() || null;
      if(!lifetime) return flush();
      clearTimeout(timer);
      timer=setTimeout(flush,130);
    }, { signal:lifetime });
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
    }, { capture:true, signal:lifetime });
    return {
      clearDraft() {
        if (timer) clearTimeout(timer);
        pending = undefined;
        // Sending from an older tab must not discard another editor's draft.
        const stored = lsRead(draftKey, '');
        if (stored && stored !== lastSaved) return false;
        lastSaved = '';
        return !stored || lsWrite(draftKey, null);
      },
      saveDraftIfEmpty() {
        if (lsRead(draftKey, '') || !getValue()) return false;
        pending = getValue();
        return flush();
      },
      sent(text, { preserveNewerDraft = false } = {}) {
        pos = -1; stash = ''; shown = '';
        flush();
        rememberPrompt(key, text);
        const savedDraft = lsRead(draftKey, '');
        if (!preserveNewerDraft || (typeof savedDraft === 'string' && (savedDraft === text || savedDraft.trim() === text))) {
          if (lsWrite(draftKey, null)) lastSaved = '';
        }
      },
    };
  }
  window.bindPromptHistory = bindPromptHistory;
  window.promptHistoryList = promptHistoryList;
  window.savePromptDraft = (key, text) => {
    if (key && text) lsWrite(promptStorageKey('draft', key), text);
  };

  function isTauriHost() {
    return document.documentElement.classList.contains('is-tauri') || !!window.__TAURI_INTERNALS__?.invoke;
  }
  window.isTauriHost = isTauriHost;

  function bindPromptSave(dlg, inp, onSave, place) {
    const form = dlg.querySelector('form');
    const ok = form.querySelector('[value=ok]');
    const cancel = form.querySelector('[value=cancel]');
    const status = form.querySelector('[role=status]');
    let copy = false;
    function report(message) {
      status.textContent = message;
      place?.();
    }
    form.addEventListener('submit', async event => {
      if (event.submitter === cancel) return;
      event.preventDefault();
      if (ok.disabled) return;
      ok.disabled = true;
      inp.readOnly = true;
      cancel.textContent = '닫기';
      try {
        if (copy) {
          await writeHubClipboard(inp.value, ok);
          if (dlg.open) report('수정안을 복사했습니다.');
          return;
        }
        report('저장 중…');
        const failure = await onSave(inp.value.trim());
        if (!dlg.open) return;
        if (!failure) return dlg.close('ok');
        copy = !!failure.copyOnly;
        ok.textContent = copy ? '수정안 복사' : '다시 저장';
        report(failure.error);
      } catch {
        if (dlg.open) {
          report(copy ? '직접 복사할 수 있도록 내용을 선택했습니다.' : '저장하지 못했습니다.');
          if (copy) inp.select();
        }
      } finally {
        if (dlg.open) {
          ok.disabled = false;
          inp.readOnly = copy;
          if (!copy) cancel.textContent = '취소';
          inp.focus({preventScroll:true});
        }
      }
    });
    inp.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey) || e.isComposing || e.repeat) return;
      e.preventDefault();
      if (!ok.disabled && !copy) form.requestSubmit(ok);
    });
  }

  function promptHubInput({ title = '입력', label = '', placeholder = '', value = '', action = '확인', copyOnly = false, multiline = false, onSave } = {}) {
    return new Promise((resolve) => {
      const dlg = document.createElement('dialog');
      dlg.className = 'pj-dialog hub-prompt-dialog';
      dlg.setAttribute('aria-label', title);
      dlg.innerHTML = `<form method="dialog" class="hub-prompt-form">
        <h3 style="margin:0 0 8px;font-size:15px">${esc(title)}</h3>
        ${label || onSave ? `<p class="ums" ${onSave ? 'role="status"' : ''} style="margin:0 0 8px">${esc(label)}</p>` : ''}
        ${copyOnly || multiline ? '<textarea '+(copyOnly?'readonly ':'')+'rows="6" data-hub-prompt-in autofocus>'+esc(value)+'</textarea>' :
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
      const place = showNearTrigger(dlg);
      if (onSave) bindPromptSave(dlg, inp, onSave, place);
      inp?.focus();
      inp?.select?.();
    });
  }
  window.promptHubInput = promptHubInput;

  async function openExternalUrl(href, { privateLink = false } = {}) {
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
    // With noopener, window.open can return null even for a successful launch.
    // Never copy a sign-in URL to the clipboard on a blocked popup.
    if (privateLink) {
      const tab = window.open('about:blank', '_blank');
      if (!tab) return false;
      tab.opener = null;
      const link = tab.document.createElement('a');
      link.rel = 'noreferrer';
      link.href = abs;
      link.click();
      return true;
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

// A hand-drawn workstation. Each line occupies one row of the same character grid.
function hubDigits(picture) {
  // Each stroke occupies a pair of columns and rows. Keep the pitch fixed in both sizes.
  const strokes = {' ':0,'.':4,"'":1,'-':3,'_':12,'|':5,':':5,'/':6,'\\':9,'(':6,')':9,
    '<':6,'>':9,'[':7,']':11,'+':7,'~':6,'^':3,'v':12,'*':15,'!':5,'?':11};
  const ink = '1801098016180010';
  return picture.split('\n').flatMap((line,y) => [0,2].map(row => {
    let out = '';
    for (let x=0;x<line.length;x++) {
      const bits = (strokes[line[x]] ?? 15) >> row, i = x*3 + y*7 + row;
      out += (bits & 1 ? ink[i%16] : ' ') + (bits & 2 ? ink[(i+1)%16] : ' ');
    }
    return out.trimEnd();
  })).join('\n');
}

// Project meridians and an inclined ring using the existing numeral texture.
function matrixGlobe(ctx, atlas, cell, w, h) {
  const r=Math.min(w*.142,h*.39,102);
  if (r<30) return;
  const cx=w*.775, cy=h*.5;
  const shade=ctx.createRadialGradient(cx,cy,0,cx,cy,r*1.55);
  const bg=getComputedStyle(document.documentElement).getPropertyValue('--ax-bg').trim();
  if (!bg) return;
  shade.addColorStop(0,bg);
  shade.addColorStop(.64,bg);
  shade.addColorStop(1,'transparent');
  const grid=[], ring=[];
  const gap=r>65?6:5;
  const bands=Math.round(Math.PI*r/gap);
  for(let i=1;i<bands;i++){
    const lat=i*Math.PI/bands, y=Math.cos(lat), radius=Math.sin(lat);
    const n=8*Math.max(1,Math.round(radius*bands/4));
    for(let j=0;j<n;j++){
      const a=2*Math.PI*j/n;
      grid.push([Math.cos(a)*radius,y,Math.sin(a)*radius,
        (i*7+j*13)%40,j%8===0 || i%5===0]);
    }
  }
  for(let i=0;i<Math.round(r*1.6);i++){
    const a=i/(r*1.6)*Math.PI*2;
    ring.push([Math.cos(a)*1.42, Math.sin(a)*.27,i%40]);
  }
  function digit(x,y,n,k,size,alpha) {
    ctx.globalAlpha=alpha;
    ctx.drawImage(atlas,n*cell,atlas.height-k*cell,cell,cell,
      (x*.95+y*.31)*r-size/2,(y*.95-x*.31)*r-size/2,size,size);
  }
  return t=>{
    const a=t*.21, c=Math.cos(a),s=Math.sin(a);
    ctx.save();
    ctx.globalAlpha=.96;
    ctx.fillStyle=shade;
    ctx.fillRect(cx-r*1.55,cy-r*1.55,3.1*r,3.1*r);
    ctx.translate(cx,cy);
    for(const [x,y,z,n,line] of grid){
      const depth=z*c+x*s;
      if(depth<=0) continue;
      const u=x*c-z*s;
      const light=(depth-u-y)*.55;
      const ridge=Math.cos(8*x-3*y)*Math.sin(y*6+3*z)>.12;
      const k=line ? (light>.63?1:2) : ridge?3:5;
      digit(u,y*.97+depth*.24,n,k,gap+depth*3,
        Math.min(1,(line ? .85 : ridge ? .68 : .38)*(.83+light*.48)));
    }
    for(const [x,y,n] of ring){
      if(y<0 && Math.abs(x)<1) continue;
      const lead=(n+Math.floor(t*12))%40;
      digit(x,y,n,lead<3?1:3,gap+1,lead<3?1:.64);
    }
    ctx.restore();
  };
}

// Cache luminous digit trails once. Only the strip positions change during playback.
function rainSurface(canvas, banner) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};
  const atlas = document.createElement('canvas'), ink = atlas.getContext('2d');
  const scale = banner ? Math.min(2, devicePixelRatio || 1) : 1;
  const pitch = 16, rows = 34, count = 40, length = pitch*rows;
  atlas.width=count*pitch*scale;
  atlas.height=length*scale;
  ink.scale(scale,scale);
  ink.textAlign='center';
  ink.textBaseline='middle';
  for (let n=0;n<count;n++) {
    const height=13+(n*7)%21;
    for (let j=0;j<height;j++) {
      const a=Math.pow(1-j/height,1.55);
      ink.globalAlpha=a*(j<4?1:.45+.55*Math.random());
      ink.font=(j<3?'bold ':'')+'14px monospace';
      ink.fillStyle=j===0?'#f2fff6':j<3?'#97ffb5':j<7?'#48ff7b':'#10ef5a';
      ink.shadowColor='#18ff60';
      ink.shadowBlur=j<4?6*scale:0;
      ink.fillText(String(Math.floor(Math.random()*10)),pitch*(n+.5),length-pitch*(j+.5));
    }
  }
  const columns=[];
  let w,h,globe,lastTime=0,visible=true;
  const visibility=banner && new IntersectionObserver(([entry])=>{
    visible=entry.isIntersecting;
    if (visible) draw(lastTime);
  });
  if (visibility) visibility.observe(canvas);
  const resize=new ResizeObserver(([entry])=>{
    if (!entry.target.isConnected) return;
    w=Math.round(entry.contentRect.width);
    h=Math.round(entry.contentRect.height);
    if (!w || !h) return;
    canvas.width=w*scale;
    canvas.height=h*scale;
    ctx.setTransform(scale,0,0,scale,0,0);
    columns.length=0;
    const step=banner && w<520?8:10;
    const fadeStart=w<=450 ? .53 : w<=760 ? .44 : .33;
    for(let layer=0;layer<2;layer++){
      for(let x=layer*4;x<w;x+=step){
        const size=layer?10+Math.floor(Math.random()*4):8;
        const period=h+size*(10+Math.random()*13);
        // Fade only the background rain. Keep the digits forming the orbit legible.
        const fade=banner ? Math.min(1,Math.max(.03,(x/w-fadeStart)/.24)) : 1;
        columns.push({x,size,period,offset:Math.random()*period,rate:(layer?46:22)*(1+Math.random()*1.4),
          source:Math.floor(Math.random()*count),alpha:fade*(layer ? .5+.5*Math.random() : .16+.18*Math.random())});
      }
    }
    if (banner) globe=matrixGlobe(ctx,atlas,pitch*scale,w,h);
    draw(lastTime);
  });
  function draw(t) {
    lastTime=t;
    if (!visible || !w || !h) return;
    ctx.clearRect(0,0,w,h);
    for(const c of columns){
      const d=c.offset+c.rate*t, y=Math.floor((d%c.period)/c.size)*c.size;
      const n=(c.source+Math.floor(d/c.period))%count;
      ctx.globalAlpha=c.alpha;
      ctx.drawImage(atlas,n*pitch*scale,0,pitch*scale,length*scale,c.x,y-c.size*rows,c.size,c.size*rows);
    }
    if (banner) globe?.(t);
    else window.hubMatrixPreview?.(canvas);
  }
  resize.observe(canvas);
  draw.dispose=()=>{
    resize.disconnect();
    if (visibility) visibility.disconnect();
  };
  return draw;
}

// One clock for the workspace and home banner. Static frames respect reduced motion.
const matrixRain = (() => {
  const root=document.documentElement;
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const contrast=matchMedia('(forced-colors: active)');
  let field, hero, timer, clock=0;
  // The settings control samples the same frame, including the paused state.
  window.hubMatrixPreview = (source=field?.el) => {
    const sample=document.getElementById('matrixSample');
    if (!sample || !source || !source.width || !source.height) return;
    const ctx=sample.getContext('2d');
    if (!ctx) return;
    const w=sample.width, h=sample.height;
    ctx.clearRect(0,0,w,h);
    ctx.drawImage(source,Math.max(0,(source.width-w)/2),Math.max(0,(source.height-h)/2),w,h,0,0,w,h);
  };
  function surface(parent,cls) {
    const el=document.createElement('canvas');
    el.className=cls;
    el.setAttribute('aria-hidden','true');
    parent.prepend(el);
    const paint=rainSurface(el,cls==='ax-land');
    return {el,paint,dispose(){paint.dispose?.();el.remove();}};
  }
  function tick() {
    clearTimeout(timer);
    if (hero && !hero.el.isConnected) { hero.dispose(); hero=null; }
    if (!field || document.hidden || window.hubMotion.reduced() || root.dataset.vfx==='off' ||
        root.dataset.matrixRain==='still') return;
    const soft=root.dataset.vfx==='subtle' || root.dataset.matrixRain==='soft';
    const ms=soft?128:80;
    clock+=ms*(soft ? .00055 : .001);
    field.paint(clock*.45);
    hero?.paint(clock);
    timer=setTimeout(tick,ms);
  }
  function sync() {
    if (root.dataset.theme!=='matrix' || root.dataset.matrixRain==='off' || contrast.matches) {
      clearTimeout(timer);
      field?.dispose();
      hero?.dispose();
      hero=field=null;
      return;
    }
    field ||= surface(document.body,'ax-rain');
    const host=document.querySelector('#view .h-hero');
    if (hero && hero.el.parentNode!==host) {hero.dispose();hero=null;}
    if (host && !hero) hero=surface(host,'ax-land');
    tick();
  }
  new MutationObserver(sync).observe(root,{attributes:true,attributeFilter:['data-theme','data-motion','data-vfx','data-matrix-rain']});
  for (const query of [reduce,contrast]) query.addEventListener('change',sync);
  document.addEventListener('visibilitychange',sync);
  return sync;
})();

window.hubAsciiLandscape = host => {
  if (!host || document.documentElement.dataset.theme !== 'matrix') return;
  if (!host.querySelector('.ax-word')) {
    const title=document.createElement('span');
    title.className='ax-word';
    title.setAttribute('aria-hidden','true');
    title.textContent=hubDigits(` ###### ##      ####   ##   ## ##   ## ######
##      ##       ##    ##   ## ##   ## ##   ##
##      ##       ##    ##   ## ##   ## ##   ##
##      ##       ##    ####### ##   ## ######
##      ##       ##    ##   ## ##   ## ##   ##
##      ##       ##    ##   ## ##   ## ##   ##
 ###### ####### ####   ##   ##  #####  ######`);
    host.querySelector('.h-hero-txt').prepend(title);
  }
  matrixRain();
};

// Keep the glyph geometry local. No web fonts or network requests are required.
(function () {
  const root=document.documentElement;
  const contrast=matchMedia('(forced-colors: active)');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const enabled=()=>root.dataset.theme==='neural'&&!contrast.matches;
  // Decouple typography animation from navEffect so toggling nav animations never freezes neural text.
  const typeMotion=()=>!window.hubMotion.reduced()&&root.dataset.vfx!=='off';
  const modeOf=()=>{const m=root.dataset.neuralMode;return m==='dendrite'||m==='particle'?m:'both';};
  const flowOf=()=>{const f=root.dataset.neuralFlow;return f==='soft'||f==='still'||f==='off'?f:'auto';};
  const mobile=()=>innerWidth<600;
  const lowCore=()=>(navigator.hardwareConcurrency||8)<=4;
  const readPalette=()=>{
    const style=getComputedStyle(root);
    const get=(k,fb)=>style.getPropertyValue(k).trim()||fb;
    return [get('--accent','#69eed2'),get('--link','#86caff'),get('--neural-blue','#699fff'),get('--neural-violet','#c686ff')];
  };
  const treeCache=new Map();
  function dendrites(data,w,h,size){
    let seed=317;
    const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
    const step=Math.max(1.55,size*(w<400?.04:.031));
    const cols=Math.ceil(w/step)+4;
    const nodes=[],map=new Map();
    const ink=(u,v)=>{
      const rx=Math.round(u),ry=Math.round(v);
      if(rx<0||rx>=w||ry<0||ry>=h)return false;
      return data[4*(rx+w*ry)+3]>96;
    };
    for(let j=1;j*step<h-1;j++)for(let i=1;i*step<w-1;i++){
      const u=i*step,v=j*step;
      if(!ink(u,v))continue;
      const id=i+j*cols;
      const node={
        id,x:u+(rand()-.5)*step*.94,y:v+(rand()-.5)*step*.94,
        ox:rand()*w,oy:rand()*h,weight:1,
        tone:Math.min(3,Math.max(0,Math.floor((u/w)*4)))
      };
      map.set(id,node);nodes.push(node);
    }
    const deltas=[1,-1,cols,-cols,cols+1,-cols-1,cols-1,-cols+1];
    for(const n of nodes)n.near=deltas.map(d=>map.get(n.id+d)).filter(Boolean);
    // Each disconnected letter stroke grows from an independent seed.
    const order=[];
    for(const first of nodes){
      if(first.seen)continue;
      const group=[first];first.seen=true;
      for(const n of group)for(const q of n.near)if(!q.seen){q.seen=true;group.push(q);}
      const rootNode=group[Math.floor(group.length*(.22+.56*rand()))];
      rootNode.cost=0;
      const queue=[rootNode];
      for(let i=0;i<queue.length;i++){
        let k=i;
        for(let hIdx=i+1;hIdx<queue.length;hIdx++)if(queue[hIdx].cost<queue[k].cost)k=hIdx;
        const n=queue[k];queue[k]=queue[i];queue[i]=n;
        for(const q of n.near){
          if(q.done)continue;
          const cost=n.cost+(Math.hypot(q.x-n.x,q.y-n.y)/step+.45)*(.64+rand()*.88)*(q.near.length<7?1.7:1);
          if(q.cost==null)queue.push(q);
          if(q.cost==null||q.cost>cost){q.cost=cost;q.parent=n;}
        }
        n.done=true;
      }
      const delay=rand()*.13,span=.63+rand()*.22,max=queue.at(-1).cost||1;
      for(const n of queue){
        n.time=delay+span*n.cost/max;
        n.near=null;
        order.push(n);
      }
    }
    for(let i=order.length-1;i>=0;i--){
      const n=order[i];
      if(n.parent)n.parent.weight+=n.weight;
      n.width=step*(.26+.094*Math.min(4,Math.log(n.weight)));
      n.radius=n.weight===1?step*(.22+.39*rand()):rand()>.85?step*.32:0;
    }
    return {order,step};
  }
  function buildTree(text,w,h){
    const label=String(text||'Agent CLI Hub').trim()||'Agent CLI Hub';
    const key=`${label}|${w}|${h}`;
    if(treeCache.has(key)){
      const hit=treeCache.get(key);
      treeCache.delete(key);
      treeCache.set(key,hit);
      return hit;
    }
    const off=document.createElement('canvas');
    off.width=w;off.height=h;
    const octx=off.getContext('2d');
    if(!octx)return {order:[],step:2};
    const isCjk=/[\u3131-\uD79D\u4E00-\u9FFF]/.test(label);
    let size=Math.round(Math.min(h*(isCjk?.58:.56),Math.max(24,w/Math.max(3.2,label.length*(isCjk?.96:.58)))));
    const fontFor=s=>`800 ${s}px system-ui,"Malgun Gothic","Apple SD Gothic Neo","Noto Sans CJK KR",sans-serif`;
    octx.font=fontFor(size);
    const maxW=w*.9;
    const measured=octx.measureText(label).width;
    if(measured>maxW&&measured>0){
      size=Math.max(18,Math.floor(size*(maxW/measured)));
      octx.font=fontFor(size);
    }
    octx.textAlign='center';
    octx.textBaseline='middle';
    octx.fillStyle='#fff';
    octx.fillText(label,w/2,h*0.49,maxW);
    const built=dendrites(octx.getImageData(0,0,w,h).data,w,h,size);
    if(treeCache.size>=12)treeCache.delete(treeCache.keys().next().value);
    treeCache.set(key,built);
    return built;
  }
  function drawBranches(ctx,tree,t,w,h,colors){
    ctx.save();
    const z=.89+.11*(1-Math.pow(1-t,2));
    ctx.translate(w/2,h/2);ctx.scale(z,z);ctx.translate(-w/2,-h/2);
    const gradient=ctx.createLinearGradient(w*.08,0,w*.92,0);
    colors.forEach((v,i)=>gradient.addColorStop(i/(colors.length-1),v));
    ctx.fillStyle=ctx.strokeStyle=gradient;
    ctx.lineCap='round';
    for(const n of tree.order){
      const a=n.parent||n;
      if(t<a.time)continue;
      const p=Math.min(1,(t-a.time)/Math.max(.001,n.time-a.time));
      const u=a.x+p*(n.x-a.x),v=a.y+p*(n.y-a.y);
      ctx.lineWidth=n.width;
      ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(u,v);ctx.stroke();
      if(n.radius||p<1){
        ctx.beginPath();ctx.arc(u,v,p<1?n.width*1.18:n.radius,0,7);ctx.fill();
      }
    }
    ctx.restore();
  }
  function drawParticles(ctx,tree,t,w,h,colors,solid){
    const dotBase=Math.max(2,tree.step*(solid?.58:.48));
    if(solid){
      for(let c=0;c<colors.length;c++){
        ctx.fillStyle=colors[c];
        for(const n of tree.order){
          if(n.tone!==c)continue;
          const ease=Math.max(0,1-Math.min(1,t*1.32-n.time*.34))**3;
          const x=n.x+(n.ox-n.x)*ease;
          const y=n.y+(n.oy-n.y)*ease;
          const r=dotBase*(.72+.45*(1-ease))*(n.weight>1?1.08:.86);
          ctx.globalAlpha=Math.min(1,.32+.68*(1-ease));
          ctx.fillRect(x-r/2,y-r/2,r,r);
        }
      }
      ctx.globalAlpha=1;
      return;
    }
    if(t>=.74)return;
    ctx.fillStyle=colors[0];
    ctx.globalAlpha=Math.min(.82,(.74-t)*3);
    for(const n of tree.order){
      const drift=Math.max(0,1-t*2.5+n.time*.63)**3;
      ctx.fillRect(n.x+(n.ox-n.x)*drift,n.y+(n.oy-n.y)*drift,2.5,2.5);
    }
    ctx.globalAlpha=1;
  }
  const canvasFrames=new WeakMap();
  function renderText(canvas,text,opts={}){
    if(!canvas||!canvas.getContext)return;
    const prev=canvasFrames.get(canvas);
    if(prev)cancelAnimationFrame(prev);
    const ctx=canvas.getContext('2d');
    if(!ctx)return;
    const w=canvas.width||1000,h=canvas.height||200;
    const colors=opts.colors||readPalette();
    const mode=opts.mode||modeOf();
    const tree=buildTree(text,w,h);
    const animate=!opts.still&&typeMotion()&&!document.hidden;
    const dur=Math.max(400,Number(opts.duration)||1750);
    const started=performance.now();
    const frameFn=now=>{
      if(!canvas.isConnected&&!opts.detached)return;
      if(!opts.detached&&!enabled())return;
      const t=animate?Math.min(1,Math.max(0,(now-started)/dur)):1;
      ctx.clearRect(0,0,w,h);
      if(mode==='particle'){
        drawParticles(ctx,tree,t,w,h,colors,true);
      } else {
        if(mode==='both'&&(root.dataset.vfx==='vivid'||opts.particles))drawParticles(ctx,tree,t,w,h,colors,false);
        drawBranches(ctx,tree,t,w,h,colors);
      }
      if(t<1)canvasFrames.set(canvas,requestAnimationFrame(frameFn));
      else canvasFrames.delete(canvas);
    };
    frameFn(started);
  }
  // Ambient background synaptic network canvas (.nx-field)
  const ambient=(()=>{
    let banner,phase=0,pointer;
    function aim(e){
      if(flowOf()!=='auto'||root.dataset.vfx!=='vivid'||root.dataset.navEffect==='plain')return;
      pointer=e.type==='pointerout'&&!e.relatedTarget?null:{x:e.clientX,y:e.clientY,at:performance.now()};
    }
    function paintBanner(colors,mode,advance,speed){
      if(!banner?.isConnected){banner=null;return;}
      const c=banner.getContext('2d');
      if(!c)return;
      if(advance)phase+=.019*speed;
      const time=phase;
      c.setTransform(2,0,0,2,0,0);
      c.clearRect(0,0,480,180);
      c.lineCap='round';
      function bead(x,y,r,color,alpha){
        c.globalAlpha=alpha;c.fillStyle=color;
        c.beginPath();c.arc(x,y,r,0,7);c.fill();
      }
      // Split each axon into tapered branches. A travelling pulse follows the same curve.
      function fork(x,y,a,len,depth,k,offset,color){
        const ex=x+Math.cos(a)*len,ey=y+Math.sin(a)*len;
        const mx=(x+ex)/2+Math.sin(k)*9,my=(y+ey)/2+Math.cos(k)*13;
        c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(mx,my,ex,ey);
        c.lineWidth=.5+depth*.46;c.strokeStyle=color;c.globalAlpha=.25+depth*.11;c.stroke();
        const t=(time+offset)%1,u=1-t;
        if(t<.34){
          const v=t/.34,s=1-v;
          const px=s*s*x+2*s*v*mx+v*v*ex,py=s*s*y+2*s*v*my+v*v*ey;
          bead(px,py,4,color,.13);bead(px,py,1.45,color,.95);
        }
        if(!depth){bead(ex,ey,1.45,color,.45+.4*u);return;}
        for(const d of [-1,1])fork(ex,ey,a+d*(.24+.28*Math.sin(k+d)**2),len*.68,depth-1,k*2+d,offset+.66,color);
      }
      if(mode!=='particle'){
        for(let i=0;i<10;i++)fork(225,87,i*.628+.1,62+30*Math.cos(i*.628)**2,3,i,1+i*.137,colors[[2,3,3,1,0,0,0,1,2,3][i]]);
        for(const r of [22,13,8,5,3])bead(225,87,r,colors[1],Math.min(1,38/(r*r)));
        bead(225,87,2.5,colors[0],1);
      }
      if(mode!=='dendrite'){
        for(let i=0;i<115;i++){
          const a=i*2.4+time*(.35+i%4*.1),r=14+1.86*i;
          const x=225+Math.cos(a)*r,y=87+Math.sin(a)*r*.32+Math.cos(i)*14;
          const light=.5+.4*Math.cos(i+time*4);
          bead(x,y,1+i%3*.42,colors[i%4],light);
          if(i%4===0)bead(x,y,5,colors[i%4],light*.18);
        }
      }
    }
    let canvas,ctx,resize,timer,nodes=[],pulses=[],w=0,h=0,dpr=1;
    function seed(){
      nodes=[];pulses=[];
      if(!w||!h)return;
      const compact=mobile()||lowCore();
      const count=compact?32:Math.min(110,Math.max(50,Math.round(w*h/13000)));
      for(let i=0;i<count;i++){
        const ang=Math.random()*Math.PI*2;
        const spd=(.14+.34*Math.random())*(compact?.78:1);
        nodes.push({
          x:Math.random()*w,y:Math.random()*h,
          vx:Math.cos(ang)*spd,vy:Math.sin(ang)*spd,
          r:1.3+Math.random()*1.8,tone:i%4,phase:Math.random()*Math.PI*2
        });
      }
    }
    function draw(advance){
      if(!ctx||!w||!h)return;
      const colors=readPalette();
      const mode=modeOf();
      const compact=mobile()||lowCore();
      const maxDist=compact?125:192;
      const soft=flowOf()==='soft'||root.dataset.vfx==='subtle';
      const stepScale=soft?.6:1;
      paintBanner(colors,mode,advance,stepScale);
      ctx.clearRect(0,0,w,h);
      for(const n of nodes){
        if(advance){
          n.x+=n.vx*stepScale;n.y+=n.vy*stepScale;n.phase+=.028*stepScale;
          if(n.x<-24)n.x=w+24;else if(n.x>w+24)n.x=-24;
          if(n.y<-24)n.y=h+24;else if(n.y>h+24)n.y=-24;
        }
      }
      const reach=advance&&pointer&&!soft&&root.dataset.navEffect!=='plain'
        ?Math.max(0,1-(performance.now()-pointer.at)/1100):0;
      if(reach){
        for(const n of nodes){
          const d=Math.hypot(pointer.x-n.x,pointer.y-n.y);
          if(d>185)continue;
          const gain=reach*(1-d/185);
          ctx.globalAlpha=gain*.8;
          ctx.strokeStyle=ctx.fillStyle=colors[n.tone];
          ctx.beginPath();ctx.arc(n.x,n.y,n.r+gain*7,0,7);ctx.fill();
          if(mode==='particle')continue;
          ctx.beginPath();ctx.moveTo(n.x,n.y);ctx.lineTo(pointer.x,pointer.y);ctx.stroke();
        }
      }
      if(mode!=='particle'){
        const vivid=root.dataset.vfx==='vivid'&&!soft;
        function trace(a,b){
          ctx.beginPath();ctx.moveTo(a.x,a.y);
          let length=Math.hypot(b.x-a.x,b.y-a.y);
          if(vivid&&(a.tone+b.tone)%3){
            const dx=b.x-a.x,dy=b.y-a.y;
            const corner=Math.min(Math.abs(dx),Math.abs(dy),32);
            ctx.lineTo(b.x-Math.sign(dx)*corner,a.y);
            ctx.lineTo(b.x,a.y+Math.sign(dy)*corner);
            length=Math.abs(dx)+Math.abs(dy)-(2-Math.SQRT2)*corner;
          }
          ctx.lineTo(b.x,b.y);
          return length;
        }
        ctx.lineWidth=vivid?1.45:1;
        const maxDistSq=maxDist*maxDist;
        for(let i=0;i<nodes.length;i++){
          const a=nodes[i];
          for(let j=i+1;j<nodes.length;j++){
            const b=nodes[j];
            const dx=b.x-a.x,dy=b.y-a.y,dSq=dx*dx+dy*dy;
            if(dSq>maxDistSq)continue;
            const alpha=(1-Math.sqrt(dSq)/maxDist)*(mode==='dendrite'?.57:.43);
            ctx.globalAlpha=vivid?Math.min(.78,alpha*1.65):alpha;
            ctx.strokeStyle=colors[(a.tone+b.tone)%colors.length];
            trace(a,b);ctx.stroke();
            if(advance&&pulses.length<(compact?5:10)&&Math.random()<(vivid?.014:.0032)*stepScale){
              pulses.push({a,b,t:0,color:colors[a.tone]});
            }
          }
        }
        if(pulses.length){
          const next=[];
          for(const p of pulses){
            if(advance)p.t+=.038*stepScale;
            if(p.t>=1||Math.hypot(p.a.x-p.b.x,p.a.y-p.b.y)>maxDist)continue;
            const len=trace(p.a,p.b);
            ctx.globalAlpha=Math.sin(p.t*Math.PI);
            ctx.strokeStyle=p.color;
            ctx.setLineDash([vivid?18:5,len+24]);
            ctx.lineDashOffset=-(len*p.t);
            ctx.lineWidth=vivid?3:2;
            ctx.stroke();
            ctx.setLineDash([]);ctx.lineDashOffset=0;ctx.lineWidth=vivid?1.45:1;
            next.push(p);
          }
          pulses=next;
        }
      }
      for(const n of nodes){
        const glow=.55+.45*Math.sin(n.phase);
        ctx.globalAlpha=(mode==='particle'?.34+.38*glow:.28+.3*glow);
        ctx.fillStyle=colors[n.tone];
        const rad=mode==='particle'?n.r*1.15:n.r;
        ctx.beginPath();ctx.arc(n.x,n.y,rad,0,7);ctx.fill();
        if(!soft&&root.dataset.vfx==='vivid'){
          ctx.globalAlpha*=.24;
          ctx.beginPath();ctx.arc(n.x,n.y,rad*3,0,7);ctx.fill();
          if(mode!=='dendrite'){
            ctx.globalAlpha=glow*.85;
            ctx.fillRect(n.x+Math.sin(n.phase)*13,n.y+Math.cos(n.phase)*9,2.5,2.5);
          }
        }
      }
      ctx.globalAlpha=1;
    }
    function tick(){
      clearTimeout(timer);
      if(!canvas||!canvas.isConnected||!enabled()||flowOf()==='off')return;
      if(document.hidden||window.hubMotion.reduced()||root.dataset.vfx==='off'||flowOf()==='still'){
        draw(false);
        return;
      }
      draw(true);
      const ms=flowOf()==='soft'||root.dataset.vfx==='subtle'?85:mobile()||lowCore()?68:45;
      timer=setTimeout(tick,ms);
    }
    function dispose(){
      clearTimeout(timer);timer=null;
      resize?.disconnect();resize=null;
      canvas?.remove();canvas=null;ctx=null;
      banner?.remove();banner=null;pointer=null;
      document.removeEventListener('pointermove',aim);
      document.removeEventListener('pointerout',aim);
      nodes=[];pulses=[];w=0;h=0;
    }
    function sync(){
      if(!enabled()||flowOf()==='off'){dispose();return;}
      if(!canvas||!canvas.isConnected){
        dispose();
        canvas=document.createElement('canvas');
        canvas.className='nx-field';
        document.addEventListener('pointermove',aim,{passive:true});
        document.addEventListener('pointerout',aim,{passive:true});
        canvas.setAttribute('aria-hidden','true');
        document.body.prepend(canvas);
        ctx=canvas.getContext('2d');
        resize=new ResizeObserver(([entry])=>{
          if(!entry.target.isConnected)return;
          dpr=Math.min(2,devicePixelRatio||1);
          w=Math.max(1,Math.round(entry.contentRect.width));
          h=Math.max(1,Math.round(entry.contentRect.height));
          canvas.width=Math.round(w*dpr);
          canvas.height=Math.round(h*dpr);
          if(ctx)ctx.setTransform(dpr,0,0,dpr,0,0);
          seed();
          draw(false);
        });
        resize.observe(canvas);
        w=innerWidth;h=innerHeight;dpr=Math.min(2,devicePixelRatio||1);
        canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
        if(ctx)ctx.setTransform(dpr,0,0,dpr,0,0);
        seed();
      }
      const hero=document.querySelector('#view .h-hero');
      if(hero&&banner?.parentElement!==hero){
        banner?.remove();
        banner=document.createElement('canvas');
        banner.className='nx-axon';
        banner.width=960;banner.height=360;
        banner.setAttribute('aria-hidden','true');
        hero.prepend(banner);
      }
      tick();
    }
    document.addEventListener('visibilitychange',tick);
    return {sync,dispose,redraw:()=>draw(false)};
  })();

  let current, currentCanvas, currentText='', lastMode=modeOf(), lastMotion=typeMotion();
  function sync(){
    ambient.sync();
    const previewHost=document.getElementById('neuralPreviewHost');
    const setting=document.getElementById('hubStyle');
    const hero=document.querySelector('#view .h-hero-txt');
    const host=enabled()&&(hero||previewHost||setting?.parentElement);
    const mode=modeOf();
    const motionNow=typeMotion();
    const modeChanged=mode!==lastMode;
    const motionStopped=!motionNow&&lastMotion;
    lastMode=mode;
    lastMotion=motionNow;
    const h1Text=hero?.querySelector('h1')?.textContent?.trim();
    const nextText=hero?(hero.dataset.neuralText||(h1Text&&h1Text!=='홈'?h1Text:'Agent CLI Hub')):'Agent CLI Hub';
    if(current&&current.parentElement===host){
      if(current.id==='neuralReplay')current.disabled=!motionNow;
      if(currentCanvas&&(modeChanged||motionStopped||nextText!==currentText)){
        currentText=nextText;
        renderText(currentCanvas,currentText);
      }
      return;
    }
    if(currentCanvas){
      const prev=canvasFrames.get(currentCanvas);
      if(prev)cancelAnimationFrame(prev);
      canvasFrames.delete(currentCanvas);
    }
    current?.remove();
    current=null;currentCanvas=null;
    if(!host)return;
    const canvas=document.createElement('canvas');
    canvas.width=1000;
    canvas.height=200;
    canvas.className='neural-type';
    canvas.setAttribute('aria-hidden','true');
    currentCanvas=canvas;
    currentText=nextText;
    current=canvas;
    if(!hero){
      current=document.createElement('button');
      current.id='neuralReplay';
      current.type='button';
      current.disabled=!typeMotion();
      current.title='글자 효과 다시 보기';
      current.setAttribute('aria-label',current.title);
      current.onclick=()=>renderText(canvas,currentText);
      current.append(canvas);
    }
    host.append(current);
    renderText(canvas,currentText);
  }
  sync.renderText=renderText;
  sync.disposeAmbient=()=>ambient.dispose();
  window.hubNeural=sync;
  new MutationObserver(()=>{
    sync();
    if(enabled())ambient.redraw();
  }).observe(root,{attributes:true,attributeFilter:['data-theme','data-motion','data-nav-effect','data-vfx','data-neural-mode','data-neural-flow']});
  contrast.addEventListener('change',sync);
  reduced.addEventListener('change',sync);

  // Full interactive VFX engine for the Neural & Particle theme.
  window.hubNeuralFx=(()=>{
    const fxEnabled=()=>enabled()&&!window.hubMotion.reduced()&&root.dataset.vfx!=='off'&&root.dataset.navEffect!=='plain';
    const vivid=()=>root.dataset.vfx==='vivid';
    const active=new Set();
    const replies=new WeakSet();
    const lastTrail=new WeakMap();
    const clear=()=>{
      for(const a of active)a.cancel();
      active.clear();
      document.querySelectorAll('.nx-fx,.nx-scan,.nx-streak').forEach(el=>el.remove());
    };
    function play(el,frames,duration,transient=false){
      if(!fxEnabled()||active.size>=(mobile()?14:28))return;
      if(transient===true)document.body.append(el);
      else if(transient)transient.prepend(el);
      const anim=el.animate(frames,{duration,easing:'cubic-bezier(.2,.72,.3,1)'});
      active.add(anim);
      anim.onfinish=anim.oncancel=()=>{
        active.delete(anim);
        if(transient)el.remove();
      };
    }
    const toneColor=tone=>{
      if(tone==='danger')return 'var(--danger,#ef645b)';
      if(tone==='warm'||tone==='violet')return 'var(--neural-violet,#c686ff)';
      if(tone==='link')return 'var(--link,#86caff)';
      return 'var(--accent,#69eed2)';
    };
    function signal(el,tone='accent',edge='0 -2px'){
      if(!fxEnabled()||!el?.isConnected)return false;
      const c=toneColor(tone);
      play(el,[{boxShadow:`inset ${edge} ${c}`},{boxShadow:`inset ${edge} transparent`}],vivid()?420:240);
      return true;
    }
    // The outer animation owns cleanup. Draw only while the burst is mounted.
    let lastBurst=-Infinity,angle=Math.random()*Math.PI*2;
    let previous,bag=[],bagMode;
    function pattern(mode){
      if(!bag.length||mode!==bagMode){
        bagMode=mode;
        const particles=['pop','fan','spiral','shards'];
        const network=['branches','circuit'];
        bag=mode==='particle'?particles:mode==='dendrite'?network:particles.concat(network);
      }
      const choices=bag.filter(v=>v!==previous);
      previous=choices[Math.floor(Math.random()*choices.length)];
      bag.splice(bag.indexOf(previous),1);
      return previous;
    }
    function discharge(x,y,kind){
      const start=performance.now();
      if(!fxEnabled()||start-lastBurst<60||!Number.isFinite(x+y)||
          x<0||y<0||x>innerWidth||y>innerHeight)return;
      lastBurst=start;
      const big=/send|done|handoff/.test(kind),small=/trail|reply/.test(kind);
      const radius=(vivid()?(big?152:small?54:108):38)*(mobile()?.79:1);
      const life=vivid()?(big?740:small?400:620):290;
      const shape=pattern(modeOf()),colors=readPalette();
      if(/error|stop/.test(kind))colors[0]=getComputedStyle(root).getPropertyValue('--danger').trim();
      const layer=document.createElement('canvas'),c=layer.getContext('2d');
      if(!c)return;
      layer.className='nx-fx';
      layer.dataset.burst=shape;
      layer.setAttribute('aria-hidden','true');
      layer.width=layer.height=Math.ceil(radius*2*Math.min(devicePixelRatio,2));
      layer.style.cssText='left:'+x+'px;top:'+y+'px;width:'+radius*2+'px;height:'+radius*2+'px;transform:translate(-50%,-50%)';
      c.translate(layer.width/2,layer.height/2);
      c.scale(layer.width/240,layer.height/240);
      c.globalCompositeOperation='lighter';
      c.lineCap='round';
      // Sample once so every fragment keeps its trajectory between frames.
      angle=(angle+1.8+Math.random()*1.4)%(Math.PI*2);
      const inward=shape==='fan'&&Math.min(x,y,innerWidth-x,innerHeight-y)<radius;
      const rotation=inward?Math.atan2(innerHeight/2-y,innerWidth/2-x)+Math.random()-.5:angle;
      const network=shape==='circuit'||shape==='branches';
      const count=network?5+Math.floor(Math.random()*4):vivid()?(big?48:34):14;
      const spin=Math.random()<.5?-1:1;
      const seeds=Array.from({length:count},(_,i)=>{
        const jitter=Math.random()-.5;
        let a=(i+jitter*.7)*Math.PI*2/count;
        if(shape==='fan')a=jitter*1.55;
        if(shape==='shards')a=i%2*Math.PI+jitter*.63;
        if(shape==='spiral')a=i%3*Math.PI*2/3+jitter*.17;
        return {a,r:(shape==='spiral'?16+88*i/count:46+Math.random()*55),size:1.3+Math.random()*2.3,color:colors[i%4]};
      });
      play(layer,[{opacity:1},{opacity:1,offset:.85},{opacity:0}],life,true);
      function paint(now){
        if(!layer.isConnected)return;
        const t=Math.max(0,Math.min(1,(now-start)/life)),out=1-(1-t)**3;
        c.clearRect(-120,-120,240,240);
        for(const {a,r,size,color} of seeds){
          c.save();
          c.fillStyle=c.strokeStyle=color;
          c.globalAlpha=1-t*t;
          if(shape==='pop'||shape==='fan')c.translate(0,t*t*17);
          const spiral=shape==='spiral';
          c.rotate(rotation+a+(spiral?spin*(out*3.6-r*.035):0));
          const d=5+r*out;
          if(network){
            const bend=spin*(size*10-21);
            c.lineWidth=2;
            c.setLineDash([125,140]);
            c.lineDashOffset=125*(1-out)-110*t*t;
            c.beginPath();c.moveTo(4,0);
            if(shape==='circuit'){
              c.lineTo(22,0);c.lineTo(37,15);c.lineTo(r,15);
              c.moveTo(18,-6);c.lineTo(34,-22);c.lineTo(r*.8,-22);
            }else{
              c.quadraticCurveTo(r*.55,bend*3,r,bend);
              c.moveTo(r*.525,bend*1.75);c.quadraticCurveTo(r*.64,bend,r*.85,-bend*2);
            }
            c.stroke();
            if(out>.73){c.beginPath();c.arc(r,shape==='circuit'?15:bend,3,0,7);c.fill();}
          }else if(shape==='shards'){
            c.beginPath();c.moveTo(d,0);c.lineTo(d*(.32+t*.62),-size);
            c.lineTo(d*.74,size);c.fill();
          }else{
            if(spiral||shape==='fan'){
              c.lineWidth=size*.8;c.beginPath();
              c.moveTo(d,0);c.lineTo(d-22*(1-t),spiral?-spin*12*(1-t):0);c.stroke();
            }
            c.beginPath();c.arc(d,0,size*(1-t*.7),0,7);c.fill();
            c.globalAlpha*=.19;c.beginPath();c.arc(d,0,size*2.6,0,7);c.fill();
          }
          c.restore();
        }
        if(shape==='pop'){
          c.globalAlpha=(1-t)**3;c.strokeStyle=colors[0];c.lineWidth=3;
          c.beginPath();c.arc(0,0,6+62*out,0,7);c.stroke();c.globalAlpha=1;
        }
        if(t<1)requestAnimationFrame(paint);
      }
      paint(start);
    }
    function emit(x,y,kind='click',el){
      if(!fxEnabled())return false;
      if(kind==='tab'&&root.dataset.navEffect!=='full')return signal(el);
      if(el?.matches?.('select,input[type=range],#neuralMode,#neuralFlow,#neuralReplay'))return signal(el);
      if(vivid()){
        discharge(x,y,kind);
        if(el&&kind!=='trail')signal(el,/error|stop/.test(kind)?'danger':'accent');
        return true;
      }
      if(el?.closest?.('.chat-shell,.chat-scroll,.msg,.chat-reply-in')||
          document.elementFromPoint(x,y)?.closest('.chat-shell,.chat-scroll,.msg,.chat-reply-in')){
        const control=el?.closest?.('button,.att-chip,.msg-bubble,.chat-reply-in')||el;
        if(control)signal(control,kind==='copy'?'warm':'accent');
        return true;
      }
      if(el?.closest?.('.cmdk-box,.slash-menu,.more-menu,.chat-q-rail,.settings-index')||
          (kind==='tab'&&el?.matches?.('.srow-open,.snav-item,.nav-item'))){
        return signal(el,/error|stop/.test(kind)?'danger':/approval|pin|copy|handoff/.test(kind)?'warm':'accent');
      }
      discharge(x,y,kind);
      return true;
    }
    const point=el=>{
      if(!fxEnabled()||!el?.isConnected)return;
      const r=el.getBoundingClientRect();
      if(r.width&&r.height&&r.bottom>0&&r.top<innerHeight)
        return {x:r.left+r.width/2,y:Math.max(10,r.top+Math.min(20,r.height/2)),el};
    };
    const feedback=(el,kind)=>{const p=point(el);if(p)emit(p.x,p.y,kind,el);};
    function send(input){
      if(!fxEnabled()||!input?.value?.trim()||!input.isConnected)return;
      const host=input.closest('.chat-reply-in,.sk-compose-demo');
      if(!host||!vivid())return signal(host||input);
      const bounds=host.getBoundingClientRect();
      discharge(bounds.right-Math.min(42,bounds.width/2),bounds.top+10,'send');
      const scan=document.createElement('i');
      scan.className='nx-scan';
      scan.setAttribute('aria-hidden','true');
      play(scan,[
        {transform:'scaleX(.04)',opacity:.5},
        {transform:'scaleX(1)',opacity:1,offset:.7},
        {transform:'scaleX(1)',opacity:0}
      ],490,host);
    }
    function typing(el,type=''){
      if(!vivid()||el?.type==='password')return;
      const host=el?.closest?.('.chat-reply-in,.sk-compose-demo')||el;
      signal(host,String(type).startsWith('delete')?'link':'accent','0 -1px');
    }
    function reply(el){
      const bubble=el?.closest?.('.msg-bubble');
      if(!bubble||replies.has(bubble)||!fxEnabled())return;
      replies.add(bubble);
      const edge=bubble.getBoundingClientRect();
      discharge(edge.left+6,edge.top+12,'reply');
      signal(bubble,'link','2px 0');
    }
    function arrive(row){
      const bubble=row?.querySelector('.msg-bubble');
      signal(bubble,'warm',row?.classList.contains('user')?'-3px 0':'3px 0');
    }
    function streak(slot,x,y,dx,dy,size,ms){
      const node=document.createElement('i');
      node.className=`nx-streak nx-${slot}`;
      node.setAttribute('aria-hidden','true');
      const vertical=dy!==0;
      const w=vertical?4:size,h=vertical?size:3;
      node.style.cssText=`left:${Math.round(x)}px;top:${Math.round(y)}px;width:${w}px;height:${h}px`;
      node.style.setProperty('--angle',(vertical?(dy>0?180:0):(dx>0?90:270))+'deg');
      const offset=n=>`translate(${dx*n}px,${dy*n}px)`;
      document.querySelector(`.nx-streak.nx-${slot}`)?.getAnimations().forEach(a=>a.cancel());
      play(node,[
        {opacity:.18,transform:offset(0)},
        {opacity:vivid()?1:.6,offset:.3},
        {opacity:.88,transform:offset(.85),offset:.78},
        {opacity:0,transform:offset(1)}
      ],ms,true);
    }
    function glide(el,from){
      if(!fxEnabled()||root.dataset.navEffect!=='full'||!el?.isConnected)return;
      if(!from)return signal(el);
      const r=el.getBoundingClientRect(),dy=r.top-from.top,dx=r.left-from.left;
      discharge(r.left+r.width/2,r.top+r.height/2,'tab');
      if(Math.abs(dy)>Math.abs(dx))streak('nav',r.left+1,from.top,0,dy,Math.min(28,r.height),210);
      else{
        const width=Math.min(48,r.width,from.width);
        streak('nav',from.left+(from.width-width)/2,r.bottom-3,dx+(r.width-from.width)/2,0,width,230);
      }
    }
    function traceDot(dot,from){
      if(!fxEnabled()||root.dataset.navEffect!=='full'||!dot||!from||dot===from)return;
      const r=from.getBoundingClientRect();
      streak('question',r.left+(r.width-4)/2,r.top,0,dot.offsetTop-from.offsetTop,r.height,150);
    }
    function reveal(host,selector,direction=0,duration=180){
      if(!fxEnabled()||root.dataset.navEffect!=='full'||!host?.isConnected)return;
      for(const el of [...host.querySelectorAll(selector)].slice(0,5)){
        play(el,[{opacity:.68,translate:direction?Math.sign(direction)*5+'px 0':'0 3px'},{opacity:1,translate:'0 0'}],duration);
      }
    }
    function chatInk(el,dir=1,_,speed=1){
      if(!fxEnabled()||root.dataset.navEffect!=='full')return;
      const scroll=el?.closest('.chat-scroll')||el?.closest('.chat-shell')?.querySelector('.chat-scroll');
      if(!scroll?.isConnected)return;
      if(!vivid())return signal(scroll,'link',dir>0?'0 -2px':'0 2px');
      const r=scroll.getBoundingClientRect(),size=Math.min(110,r.height*.26);
      if(r.height<60||r.width<100)return;
      const y=dir>0?r.top:r.bottom-size,dy=dir*(r.height-size);
      streak('left',r.left+1,y,0,dy,size,360-80*speed);
      streak('right',r.left+scroll.clientWidth-5,y,0,dy,size,390-80*speed);
    }
    function trail(el,e){
      if(!fxEnabled()||!el||!vivid()||performance.now()-(lastTrail.get(el)??-100)<42)return;
      lastTrail.set(el,performance.now());
      discharge(e.clientX,e.clientY,'trail');
    }
    function status(el,state){
      if(!el)return;
      if(!state)delete el.dataset.nxState;
      else if(state!==el.dataset.nxState)el.dataset.nxState=state;
    }
    function meter(el,n){
      const bar=el?.firstElementChild;
      if(!fxEnabled()||!bar?.isConnected)return;
      play(bar,[{filter:'brightness(1)'},{filter:'brightness(1.55)',offset:.35},{filter:'brightness(1)'}],n===100?600:340);
    }
    return {
      enabled:fxEnabled,vivid,clear,emit,feedback,send,typing,glide,reveal,chatInk,trail,status,meter,signal,reply,
      caret:window.hubCaret,copyPoint:point,copied:p=>p&&emit(p.x,p.y,'copy',p.el),
      traceDot,arrive,
      swipe:(el,dx,y,on)=>{if(on)trail(el,{clientX:dx>0?24:innerWidth-24,clientY:y});},
      palette:el=>reveal(el,'.cmdk-item'),
      depart:el=>{if(el)chatInk(el,-1);},split:el=>feedback(el,'split'),handoff:el=>feedback(el,'handoff'),
      rewrite:el=>feedback(el,'rewrite'),imageZoom:el=>feedback(el,'zoom')
    };
  })();
})();

Object.defineProperty(window, 'hubStyleFx', {
  get: () => {
    const t = document.documentElement.dataset.theme;
    return t === 'matrix' ? window.hubAscii : t === 'neural' ? window.hubNeuralFx : window.hubSakuga;
  }
});
window.hubCaret = (() => {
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
  caret.prepare = caretMirror;
  return caret;
})();

// Character feedback is deliberately short-lived and never contains message content.
window.hubAscii = (() => {
  const root = document.documentElement, active = new Set();
  const highContrast = matchMedia('(forced-colors: active)');
  const enabled = () => root.dataset.theme === 'matrix' && root.dataset.vfx !== 'off' && root.dataset.navEffect !== 'plain' &&
    !highContrast.matches && !window.hubMotion.reduced() && !document.hidden && !!Element.prototype.animate;
  const vivid = () => root.dataset.vfx === 'vivid';
  const clear = () => { for (const a of active) a.cancel(); active.clear(); };
  const mobile = () => innerWidth < 600;
  function play(el, frames, duration, transient = false) {
    if (!enabled() || active.size >= (mobile() ? 18 : 32)) return;
    if (transient === true) document.body.append(el);
    else if (transient) transient.prepend(el);
    const anim = el.animate(frames, {duration, easing:'cubic-bezier(.2,.72,.3,1)'});
    active.add(anim);
    anim.onfinish = anim.oncancel = () => {
      active.delete(anim);
      if (transient) el.remove();
    };
  }
  function glyph(x,y,mark,dx=0,dy=-25,tone='accent',duration=380) {
    if (!enabled() || !Number.isFinite(x+y) || x<0 || y<0 || x>innerWidth || y>innerHeight) return;
    const el = document.createElement('span');
    el.className = mark.includes('\n') ? 'ax-fx ax-drawing' : 'ax-fx';
    el.setAttribute('aria-hidden','true');
    el.textContent = /[^0-9\s]/.test(mark) ? hubDigits(mark) : mark;
    el.style.left = Math.round(x)+'px';
    el.style.top = Math.round(y)+'px';
    el.style.color = 'var(--ax-'+tone+')';
    const move = (t,s) => 'translate(-50%,-50%) translate('+dx*t+'px,'+dy*t+'px) scale('+s+')';
    play(el, [{opacity:.5,transform:move(0,.7)}, {opacity:1,transform:move(.46,1),offset:.32},
      {opacity:0,transform:move(1,.94)}],vivid()?duration:240,true);
  }
  const point = el => {
    if (!enabled() || !el?.isConnected) return;
    const r = el.getBoundingClientRect();
    if (r.width && r.height && r.bottom>0 && r.top<innerHeight)
      return {x:r.left+r.width/2,y:Math.max(10,r.top+Math.min(20,r.height/2)),el};
  };
  const marks = {
    approval:'help', done:'check', error:'close', attach:'clip', attachment:'clip', unread:'bell',
    tab:'chevRight', stop:'close', send:'send', pin:'pin', unpin:'unpin', edit:'edit', quote:'chat',
    branch:'branch', landing:'download', count:'chart', milestone:'spark', copy:'copy', handoff:'swap',
    zoom:'plus', split:'split', reply:'reply', rewrite:'refresh', thinking:'more', tool:'code',
    streaming:'terminal', click:'plus', switch:'check'
  };
  const markFor = kind => window.hubDigitIcon(marks[kind] || 'plus');
  function emit(x,y,kind='click',el) {
    if (!enabled()) return false;
    if (kind==='tab' && root.dataset.navEffect!=='full') return signal(el);
    if (el?.matches?.('select,input[type=range],#matrixToggle')) return signal(el);
    if (el?.closest?.('.chat-shell,.chat-scroll,.msg,.chat-reply-in') ||
        document.elementFromPoint(x,y)?.closest('.chat-shell,.chat-scroll,.msg,.chat-reply-in')) {
      const control = el?.closest?.('button,.att-chip,.msg-bubble,.chat-reply-in') || el;
      if (control) signal(control, kind==='copy' ? 'warm' : 'accent');
      return true;
    }
    if (kind!=='copy' && (el?.matches('[data-copy-mi],[data-copy],[data-direct-copy],[data-copy-code],[data-sandbox-copy]') ||
        el?.querySelector('[data-hub-icon=copy]'))) return false;
    const off = kind==='switch' && el?.matches('[aria-checked=false],input[type=checkbox]:not(:checked)');
    const mark = off ? window.hubDigitIcon('close') : markFor(kind);
    const tone = /error|stop/.test(kind)?'danger':/approval|pin|copy|unread|handoff/.test(kind)?'warm':'accent';
    const burst = kind==='copy' || kind==='done';
    if (el?.closest?.('.cmdk-box,.slash-menu,.more-menu,.chat-q-rail,.settings-index') ||
        (kind==='tab' && el?.matches?.('.srow-open,.snav-item,.nav-item'))) return signal(el,tone);
    const sample = el?.closest?.('.ax-samples button')?.querySelector('b');
    const d = y<42 ? 1 : -1;
    if (sample) {
      const b=sample.getBoundingClientRect();
      x=b.left+b.width/2;
      y=b.top+b.height/2;
      play(sample,[{color:'var(--ax-fg)',textShadow:'0 0 6px var(--ax-accent)'},{color:'var(--ax-accent)',textShadow:'none'}],420);
      signal(el,tone);
      if (!vivid()) return true;
    } else glyph(x,y+8*d,mark,0,(vivid()?36:16)*d,tone,burst?520:360);
    if (!vivid() || kind==='switch') return true;
    const count = burst ? 10 : kind==='send'?5:2;
    for(let i=0;i<count;i++) {
      const a = 2*Math.PI*i/count, r = sample ? (i%2?9:13) : burst ? (i%2?38:57) : 23;
      glyph(x,y,sample ? String(i%2) : '+.*:.'[i%5],Math.cos(a)*r,Math.sin(a)*r+(sample?0:6*d),i%2?tone:'link',burst?510:285);
    }
    return true;
  }
  const feedback = (el,kind) => { const p=point(el); if (p) emit(p.x,p.y,kind,el); };
  function samples(host) {
    const examples={copy:'복사',reply:'답변',attachment:'첨부',pin:'고정',split:'분할',handoff:'인계',quote:'인용',stop:'중단'};
    const panel=document.createElement('details');
    panel.className='ax-samples';
    panel.innerHTML='<summary>문자 효과 더 보기</summary><div></div>';
    for(const [kind,label] of Object.entries(examples)) {
      const b=document.createElement('button'), icon=document.createElement('b');
      b.type='button';
      b.className='ghost';
      icon.setAttribute('aria-hidden','true');
      icon.textContent=markFor(kind);
      b.append(icon,label);
      b.onclick=()=>feedback(b,kind);
      panel.lastChild.append(b);
    }
    host.after(panel);
  }
  // Paint feedback on the control edge. Never insert moving glyphs over text.
  function signal(el, tone='accent', edge='0 -2px') {
    if (!enabled() || !el?.isConnected) return false;
    play(el,[{boxShadow:'inset '+edge+' var(--ax-'+tone+')'},
      {boxShadow:'inset '+edge+' transparent'}],vivid()?420:220);
    return true;
  }
  function send(input) {
    if (!enabled() || !input.value.trim() || !input.isConnected) return;
    const host = input.closest('.chat-reply-in,.sk-compose-demo');
    if (!host || !vivid()) return signal(host || input);
    const scan = document.createElement('i');
    scan.className='ax-scan';
    scan.setAttribute('aria-hidden','true');
    play(scan,[{transform:'scaleX(.035)',opacity:.45},
      {transform:'scaleX(1)',opacity:1,offset:.72},
      {transform:'scaleX(1)',opacity:0}],510,host);
  }
  function typing(el, type='') {
    if (!vivid() || el.type==='password') return;
    const host = el.closest('.chat-reply-in,.sk-compose-demo') || el;
    signal(host,type.startsWith('delete') ? 'link' : 'accent','0 -1px');
  }
  const replies = new WeakSet();
  function reply(el) {
    const bubble = el?.closest('.msg-bubble');
    if (!bubble || replies.has(bubble) || !enabled()) return;
    replies.add(bubble);
    signal(bubble,'link','2px 0');
  }
  // Animate only the edge of the control. The destination may be remounted on a tab switch.
  function streak(slot,x,y,dx,dy,size,ms) {
    const node=document.createElement('i');
    node.className='ax-streak ax-'+slot;
    node.setAttribute('aria-hidden','true');
    const vertical=dy!==0;
    const w=vertical?5:size,h=vertical?size:4;
    node.style.cssText='left:'+Math.round(x)+'px;top:'+Math.round(y)+'px;width:'+w+'px;height:'+h+'px';
    node.style.setProperty('--angle',(vertical ? (dy>0?180:0) : (dx>0?90:270))+'deg');
    const offset=n=>'translate('+dx*n+'px,'+dy*n+'px)';
    document.querySelector('.ax-streak.ax-'+slot)?.getAnimations().forEach(a=>a.cancel());
    play(node,[{opacity:.16,transform:offset(0)},{opacity:vivid()?1:.6,offset:.28},
      {opacity:.88,transform:offset(.86),offset:.78},{opacity:0,transform:offset(1)}],ms,true);
  }
  function glide(el,from) {
    if (!enabled() || root.dataset.navEffect!=='full' || !el?.isConnected) return;
    if (!from) return signal(el);
    const r=el.getBoundingClientRect(), dy=r.top-from.top, dx=r.left-from.left;
    if(Math.abs(dy)>Math.abs(dx)){
      streak('nav',r.left+1,from.top,0,dy,Math.min(28,r.height),210);
    } else {
      const width=Math.min(44,r.width,from.width);
      streak('nav',from.left+(from.width-width)/2,r.bottom-4,dx+(r.width-from.width)/2,0,width,230);
    }
  }
  function traceDot(dot,from) {
    if (!enabled() || root.dataset.navEffect!=='full' || !dot || !from || dot===from) return;
    const r=from.getBoundingClientRect();
    streak('question',r.left+(r.width-5)/2,r.top,0,dot.offsetTop-from.offsetTop,r.height,145);
  }
  function reveal(host,selector,direction=0,duration=180) {
    if (!enabled() || root.dataset.navEffect!=='full' || !host?.isConnected) return;
    for (const el of [...host.querySelectorAll(selector)].slice(0,5)) {
      play(el,[{opacity:.68,translate:direction?Math.sign(direction)*5+'px 0':'0 3px'},{opacity:1,translate:'0 0'}],duration);
    }
  }
  function chatInk(el,dir=1,_,speed=1) {
    if (!enabled() || root.dataset.navEffect!=='full') return;
    const scroll=el?.closest('.chat-scroll') || el?.closest('.chat-shell')?.querySelector('.chat-scroll');
    if (!scroll?.isConnected) return;
    if (!vivid()) return signal(scroll,'link',dir>0?'0 -2px':'0 2px');
    const r=scroll.getBoundingClientRect(), size=Math.min(110,r.height*.26);
    if (r.height<60 || r.width<100) return;
    const y=dir>0?r.top:r.bottom-size, dy=dir*(r.height-size);
    streak('left',r.left+1,y,0,dy,size,370-80*speed);
    streak('right',r.left+scroll.clientWidth-6,y,0,dy,size,395-80*speed);
  }
  function arrive(row) {
    const bubble=row?.querySelector('.msg-bubble');
    signal(bubble,'warm',row?.classList.contains('user')?'-3px 0':'3px 0');
  }
  const last=new WeakMap();
  function trail(el,e) {
    if (!enabled() || !el || !vivid() || performance.now()-(last.get(el)??-100)<40) return;
    last.set(el,performance.now());
    glyph(e.clientX,e.clientY,'*',0,-11,'warm',260);
  }
  function status(el,state) {
    if (!el) return;
    if (!state) { delete el.dataset.axState; return; }
    if (state!==el.dataset.axState) {
      el.dataset.axState=state;
    }
  }
  function meter(el,n) {
    const bar=el?.firstElementChild;
    if (!enabled() || !bar?.isConnected) return;
    play(bar,[{filter:'brightness(1)'},{filter:'brightness(1.75)',offset:.32},
      {filter:'brightness(1)'}],n===100?630:360);
  }
  const art = {
    gpu:String.raw`        .  | | | | | |  .
    .--+-----------------+--.
    |  | .-------------. |  |
 .--'  | |             | |  '---.
   ----| |  ###   ###  | |----  *
 *-----| |  ###   ###  | |---.
   ----| |             | |   '---*
 .-----| |  ###   ###  | |----
 |  .--| |  ###   ###  | |------.
 *  |  | |             | |  .--'
    *  | '-------------' |  |
    .--+-----------------+--*
    |    | | | | | | | |
    *    ' ' ' ' ' ' ' '`,
    search:String.raw`     +----     ______
     |       /##----##\
            /#        #\
  .--      |#   .--.   #|   --
     .---  |#   ----   #|  ----.
  '--      |#   '--'   #|   --
            \#        #/
     |       \##____###\
     +----     ------ \##\
                        \##\
         .-------        \##\
                          \#'`,
    apps:String.raw`             ___
         ___/   \___
     ___/   \___/   \___
    /   \___/   \___/   \
   /____/   \___/   \____\
    \   \___/   \___/   /
     \__/   \___/   \__/
       |\___  |  ___/|
       |    \_|_/    |
       | ##   |    .'|
       | ##   |  .'  |
        \___  |  ___/
            \_|_/`,
    folder:String.raw`      _________
     /#########\_________
    /___________________/|
   |   ________________| |
   |  |----------------|-|
   |  |________________|_|__
   | /                     /
   |/      +      ###     /
   /       +___   ###    /
  /        |            /
 /         +___   ###  /
/_____________________/`,
  };
  function emblem(name) {
    return `<span class="ax-emblem" aria-hidden="true" data-digits="${hubDigits(art[name])}"></span>`;
  }
  return {enabled,clear,emit,feedback,samples,send,typing,glide,reveal,chatInk,trail,status,meter,signal,reply,emblem,
    caret:window.hubCaret,copyPoint:point,copied:p=>p&&emit(p.x,p.y,'copy',p.el),
    traceDot,arrive,
    swipe:(el,dx,y,on)=>{if(on) trail(el,{clientX:dx>0?24:innerWidth-24,clientY:y});},
    palette:el=>reveal(el,'.cmdk-item'),
    depart:el=>{if(el)chatInk(el,-1);},split:el=>feedback(el,'split'),handoff:el=>feedback(el,'handoff'),
    rewrite:el=>feedback(el,'rewrite'),imageZoom:el=>feedback(el,'zoom')
  };
})();

(() => {
  // Only user-driven scrolling should trigger feedback. Ignore automatic follow while streaming.
  const scrolls = new WeakMap();
  function trackScroll(e) {
    const el = e.target.closest?.('.chat-scroll');
    if (!el || !window.hubStyleFx?.enabled() || window.hubVfx.level() === 'subtle') return;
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
    if (dt > 150 || Math.abs(dy) < 34 || now-state.last < 270 || !window.hubStyleFx?.enabled()) return;
    state.last = now;
    window.hubStyleFx.chatInk(e.target, Math.sign(dy), null, Math.min(1,Math.abs(dy)/Math.max(90,dt*5)));
  },true);
})();
