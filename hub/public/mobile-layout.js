// visualViewport also shrinks on iOS when the keyboard overlays the layout viewport.
// Ignore pinch zoom so zooming does not resize the application underneath the user.
(() => {
  const mobile = matchMedia('(max-width: 760px)');
  const root = document.documentElement;
  let frame = 0;
  function update() {
    frame = 0;
    const viewport = window.visualViewport;
    if (!mobile.matches) { root.style.removeProperty('--mobile-vh'); return; }
    if (viewport && Math.abs(viewport.scale - 1) > 0.01) return;
    root.style.setProperty('--mobile-vh', `${Math.round(viewport?.height || innerHeight)}px`);
  }
  function schedule() { if (!frame) frame = requestAnimationFrame(update); }
  window.addEventListener('resize', schedule, { passive: true });
  window.visualViewport?.addEventListener('resize', schedule, { passive: true });
  mobile.addEventListener('change', schedule);
  update();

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
      el.style.cssText = 'position:fixed;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom,0px));z-index:9999;padding:8px 12px;border-radius:10px;background:var(--warn,#d97706);color:#fff;font-size:12.5px;font-weight:600;text-align:center;box-shadow:0 4px 16px rgba(0,0,0,.28)';
      el.textContent = '네트워크 오프라인 — 연결이 복구되면 자동으로 다시 동기화됩니다.';
      document.body.appendChild(el);
    }
  };
  window.addEventListener('offline', syncOfflineBanner);
  window.addEventListener('online', syncOfflineBanner);
  syncOfflineBanner();
})();
