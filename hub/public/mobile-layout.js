// visualViewport also shrinks on iOS when the keyboard overlays the layout viewport.
// Ignore pinch zoom so zooming does not resize the application underneath the user.
(() => {
  const mobile = matchMedia('(max-width: 760px)');
  const root = document.documentElement;
  let frame = 0, lastHeight = 0, lastWidth = 0;
  function update() {
    frame = 0;
    const viewport = window.visualViewport;
    if (!mobile.matches) { lastHeight = 0; root.style.removeProperty('--mobile-vh'); root.removeAttribute('data-short-viewport'); return; }
    if (viewport && Math.abs(viewport.scale - 1) > 0.01) return;
    const height = Math.round(viewport?.height || innerHeight);
    // Fractional mobile browser chrome changes can oscillate by a couple of CSS pixels.
    if (!height || (innerWidth === lastWidth && Math.abs(height - lastHeight) <= 2)) return;
    lastHeight = height;
    lastWidth = innerWidth;
    root.toggleAttribute('data-short-viewport', height <= 540 || innerHeight - height > 120);
    root.style.setProperty('--mobile-vh', height + 'px');
  }
  function schedule() { if (!frame) frame = requestAnimationFrame(update); }
  window.addEventListener('resize', schedule, { passive: true });
  window.visualViewport?.addEventListener('resize', schedule, { passive: true });
  window.visualViewport?.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('orientationchange', () => setTimeout(schedule, 120), { passive: true });
  mobile.addEventListener('change', schedule);
  update();

  function placeChatTools(host) {
    const tools = host.querySelector('[data-chat-tools]');
    const next = host.querySelector(mobile.matches ? '.chat-reply-in .filebtn' : '[data-chat-settings]');
    if (tools && next && tools.nextElementSibling !== next) next.before(tools);
  }
  window.placeChatTools = placeChatTools;
  mobile.addEventListener('change', () => document.querySelectorAll('.chat-reply-bar').forEach(placeChatTools));

  // The shaded surface owns the entire tap, including the final click.
  const shade=document.createElement('div');
  shade.className='hub-menu-shade';
  shade.setAttribute('aria-hidden','true');
  // Keep the menu shield before popovers so its sibling selector stays local.
  document.body.prepend(shade);
  shade.addEventListener('pointerdown',event=>event.preventDefault());
  window.addEventListener('click',event=>{
    if(event.target!==shade)return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const server=document.getElementById('srvStatusPop');
    if(server) return server.closePopover();
    if(document.querySelector('.more-menu:not([hidden])')) return closeMoreMenu();
    document.querySelector('#topAppFloat .taf-panel:not([hidden]) [data-taf-close],#dotsFloat .df-panel:not([hidden]) [data-df-close],#pkFloat .pkf-panel:not([hidden]) [data-pkf-close]')?.click();
  },true);

  function messageMenu(bubble) {
    const row=bubble.closest('.msg');
    const buttons=[...row.querySelectorAll('.msg-acts button:not(:disabled,[data-msg-more])')];
    const copy=buttons.find(b=>b.matches('[data-copy-mi],[data-msg-action=copy]'));
    const action=btn=>({
      label:btn.getAttribute('aria-label') || btn.title || btn.textContent,
      icon:btn.querySelector('svg')?.outerHTML,
      onClick:()=>{ if (row.isConnected) btn.click(); }
    });
    return [
      copy ? action(copy) : {label:'복사',onClick:()=>copyText(bubble.innerText)},
      {label:'공용 위키에 학습',icon:ICO.file,onClick:()=>openSharedLibrary({learn:true,draft:{title:'',text:bubble.innerText}})},
      {label:'텍스트 선택',onClick:()=>window.getSelection()?.selectAllChildren(bubble)},
      ...buttons.filter(b=>b!==copy).map(action)
    ];
  }

  document.addEventListener('click',event=>{
    const trigger=event.target.closest('[data-msg-more]');
    if (!trigger) return;
    const bubble=trigger.closest('.msg').querySelector('.msg-bubble');
    if (bubble) openMoreMenu(trigger,messageMenu(bubble),'chat-hold-menu');
  });
  const nativePaste=new WeakSet();
  function inputMenu(input) {
    const {value,selectionStart:start,selectionEnd:end}=input;
    const text=value.slice(start,end);
    const insert=next=>{
      if (!input.isConnected || input.disabled || input.readOnly || input.value!==value) return;
      if (input.maxLength>=0 && value.length+next.length-(end-start)>input.maxLength)
        return toast('입력 가능한 길이를 초과했습니다.');
      input.setRangeText(next,start,end,'end');
      input.dispatchEvent(new Event('input',{bubbles:true}));
    };
    const clipboard=navigator.clipboard;
    return [
      {label:'붙여넣기',onClick:async()=>{
        try {
          if (!clipboard.read) {
            const text=await clipboard.readText();
            return text ? insert(text) : toast('클립보드에 텍스트가 없습니다.');
          }
          const data=new DataTransfer();
          for (const item of await clipboard.read()) {
            const image=item.types.find(t=>/^image\/(png|jpeg|webp)$/.test(t));
            if (image) data.items.add(new File([await item.getType(image)],'clipboard.'+image.split('/')[1],{type:image}));
            else if (item.types.includes('text/plain')) data.setData('text/plain',await (await item.getType('text/plain')).text());
          }
          if (!input.isConnected || input.value!==value) return;
          if (!input.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}))) return;
          const plain=data.getData('text/plain');
          if (plain) insert(plain);
          else toast('붙여넣을 텍스트나 이미지가 없습니다.');
        } catch {
          nativePaste.add(input);
          toast('클립보드에 접근할 수 없습니다. 입력창을 다시 길게 눌러 기기 메뉴를 이용하세요.');
        }
      }},
      text && {label:'복사',onClick:()=>copyText(text)},
      text && clipboard?.writeText && {label:'잘라내기',onClick:async()=>{
        try { await window.writeHubClipboard(text); insert(''); }
        catch { toast('복사하지 못해 입력 내용을 유지했습니다.'); }
      }},
      value && {label:'전체 선택',onClick:()=>input.select()}
    ].filter(Boolean);
  }

  let hold;
  function cancelHold() {
    clearTimeout(hold?.timer);
    hold=null;
  }
  function openHold() {
    if (!hold || hold.menu || !hold.anchor.isConnected) return;
    const {anchor,point}=hold;
    const editor=anchor.matches('textarea');
    const items=editor ? inputMenu(anchor) : messageMenu(anchor);
    if (!items.length) return;
    hold.menu=openMoreMenu(anchor,items,'chat-hold-menu',point);
    hold.menu?.setAttribute('aria-label',editor?'입력 작업':'메시지 작업');
  }
  function chatAnchor(el) {
    const field=el.closest('.chat-reply-in textarea:not(:disabled):not([readonly])');
    if (field) return !nativePaste.has(field) && (navigator.clipboard?.readText || navigator.clipboard?.read) ? field : null;
    if (el.closest('button,a,input,textarea,select,[contenteditable],img,video,pre,code,[data-apath],[role=button]')) return;
    if (window.getSelection()?.isCollapsed) return el.closest('.msg .msg-bubble');
  }
  document.addEventListener('touchstart',e=>{
    cancelHold();
    if (e.touches.length!==1 || e.defaultPrevented) return;
    const anchor=chatAnchor(e.target);
    if (!anchor) return;
    const {clientX,clientY}=e.touches[0];
    hold={anchor,point:{clientX,clientY,touch:true},timer:setTimeout(openHold,450)};
  },{passive:true});
  document.addEventListener('touchmove',e=>{
    if (!hold) return;
    const t=e.touches[0];
    if (e.touches.length!==1 || Math.hypot(t.clientX-hold.point.clientX,t.clientY-hold.point.clientY)>10) {
      if (hold.menu?.isConnected) closeMoreMenu();
      cancelHold();
    }
  },{passive:true});
  document.addEventListener('contextmenu',e=>{
    if (e.defaultPrevented || (!hold && e.pointerType!=='touch' && !mobile.matches && !e.target.closest('.msg .msg-bubble'))) return;
    const direct=!hold;
    if (direct) {
      const anchor=chatAnchor(e.target);
      if (!anchor) return;
      hold={anchor,point:{clientX:e.clientX,clientY:e.clientY,touch:true}};
    }
    if (!hold.anchor.contains(e.target)) return;
    openHold();
    if (hold.menu) e.preventDefault();
    if (direct) cancelHold();
  });
  document.addEventListener('touchend',e=>{
    if (hold?.menu && e.cancelable) e.preventDefault();
    cancelHold();
  },{passive:false});
  document.addEventListener('touchcancel',cancelHold,{passive:true});
  window.addEventListener('blur',cancelHold);

  // Left-edge swipe gesture for mobile sidebar drawer
  let touchStartX = 0, touchStartY = 0, trackingOpen = false, trackingClose = false;
  document.addEventListener('touchstart', (e) => {
    if (!mobile.matches || e.touches.length !== 1) return;
    const t = e.touches[0];
    touchStartX = t.clientX;
    touchStartY = t.clientY;
    const isOpen = document.body.classList.contains('drawer');
    trackingOpen = !isOpen && t.clientX <= 22 && !e.target.closest?.('dialog[open], .xterm, pre, table');
    trackingClose = isOpen && t.clientX <= 320;
  }, { passive: true });
  document.addEventListener('touchend', (e) => {
    if (!trackingOpen && !trackingClose) return;
    const t = e.changedTouches?.[0];
    const open = trackingOpen, close = trackingClose;
    trackingOpen = trackingClose = false;
    if (!t) return;
    const dx = t.clientX - touchStartX;
    const dy = Math.abs(t.clientY - touchStartY);
    if (dy > 48) return;
    if (open && dx > 64 && typeof setSidebarOpen === 'function') setSidebarOpen(true);
    else if (close && dx < -64 && typeof setSidebarOpen === 'function') setSidebarOpen(false);
  }, { passive: true });

  // Offline / online status banner
  const syncOfflineBanner = () => {
    let el = document.getElementById('hubOfflineBanner');
    if (navigator.onLine !== false) {
      if (el) el.remove();
      return;
    }
    if (!el) {
      el = document.createElement('div');
      el.id = 'hubOfflineBanner';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      el.style.cssText = 'position:fixed;left:12px;right:12px;top:calc(56px + env(safe-area-inset-top,0px));pointer-events:none;z-index:9999;padding:8px 12px;border-radius:10px;background:var(--warn,#d97706);color:#fff;font-size:12.5px;font-weight:600;text-align:center;box-shadow:0 4px 16px rgba(0,0,0,.28)';
      el.textContent = '네트워크 오프라인 — 연결이 복구되면 자동으로 다시 동기화됩니다.';
      document.body.appendChild(el);
      setTimeout(()=>el.remove(),5000);
    }
  };
  window.addEventListener('offline', syncOfflineBanner);
  window.addEventListener('online', syncOfflineBanner);
  syncOfflineBanner();
})();
